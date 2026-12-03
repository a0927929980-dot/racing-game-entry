import { readGameTree } from '../vendor/makefun-game.ts';
import { segmentsIntersect, polylineSelfIntersects, polylinesIntersect } from './trackGeometry.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TAU,
  clamp,
  lerp,
  smoothstep,
  wrapAngle,
  angleDiff,
  lerpAngle,
} from '../game/src/core/math.js';
import { normalizeSeed, createRng } from '../game/src/core/rng.js';
import {
  DEFAULT_PROFILE,
  createStorage,
  sanitizeProfile,
  loadProfile,
  saveProfile,
  resetProfile,
} from '../game/src/core/storage.js';
import { TRACKS, TRACKS_BY_ID, getTrackDef } from '../game/src/data/tracks.js';
import { DISPLAY_SPEED_SCALE, DEFAULT_CAR_ID, CARS, CAR_BY_ID, getCarDef } from '../game/src/data/cars.js';
import { ITEM_CATEGORIES, ITEMS, ITEM_IDS, ITEM_BY_ID, getItemDef, rollItemForRank } from '../game/src/data/items.js';
import {
  MAX_UPGRADE_LEVEL,
  UPGRADE_COSTS,
  DEFAULT_CREDITS,
  DEFAULT_UPGRADES,
  UPGRADE_TRACKS,
  UPGRADE_BY_ID,
  clampUpgradeLevel,
  getUpgradeCost,
  getUpgradeEffects,
  getEffectiveCarStats,
  createDefaultProfile,
  purchaseUpgrade,
} from '../game/src/data/upgrades.js';
import { createTrackModel } from '../game/src/sim/trackModel.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const GAME_ROOT = join(REPO_ROOT, 'game');

function collectFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

test('Suite 1 — Track Spline Geometry (tracks.js & sim/trackModel.js)', () => {
  assert.equal(TRACKS.length, 3);
  assert.deepEqual(
    TRACKS.map((t) => t.id),
    ['night_city', 'desert_offroad', 'rainy_mountain'],
  );

  const difficulties = new Set(TRACKS.map((t) => t.difficulty));
  assert.equal(difficulties.size, 3, 'tracks must have distinct difficulty levels');

  const roadColors = new Set(TRACKS.map((t) => t.palette.road));
  assert.equal(roadColors.size, 3, 'tracks must have distinct palettes');

  for (const trackDef of TRACKS) {
    assert.equal(getTrackDef(trackDef.id).id, trackDef.id);
    assert.ok(['sunny', 'rain', 'night'].includes(trackDef.defaultWeather));
    assert.ok(trackDef.width >= 130 && trackDef.width <= 180);

    const model = createTrackModel(trackDef);
    assert.equal(model.points.length, 400);
    assert.ok(model.totalLength > 1500);
    assert.ok(model.itemZones.length >= 4);

    // Puddle validation
    for (const puddle of model.puddles) {
      assert.ok(puddle.s >= 0 && puddle.s < model.totalLength);
      assert.ok(puddle.radius > 0);
      assert.ok(
        Math.abs(puddle.d) + puddle.radius <= model.width * 0.5 + 1e-6,
        `${trackDef.id} puddle must stay inside track width`,
      );
    }
    if (trackDef.id === 'rainy_mountain') {
      assert.ok(model.puddles.length >= 4);
      assert.ok(model.puddles.every((p) => p.rainOnly === false));
    }

    // Uniform arc-length & closure
    const segLengths = [];
    let crossSign = null;
    for (let i = 0; i < model.points.length; i++) {
      const a = model.points[i];
      const b = model.points[(i + 1) % model.points.length];
      if (i > 0) {
        assert.ok(a.s > model.points[i - 1].s, 's must strictly increase');
      } else {
        assert.equal(a.s, 0);
      }
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      segLengths.push(segLen);
      assert.ok(Math.abs(segLen - model.ds) / model.ds < 0.03, `segment ${i} length uniform`);

      assert.ok(Math.abs(Math.hypot(a.tx, a.ty) - 1) < 1e-5);
      assert.ok(Math.abs(Math.hypot(a.nx, a.ny) - 1) < 1e-5);
      assert.ok(Math.abs(a.tx * a.nx + a.ty * a.ny) < 1e-5);

      const sign = Math.sign(a.tx * a.ny - a.ty * a.nx);
      assert.notEqual(sign, 0);
      if (crossSign === null) crossSign = sign;
      assert.equal(sign, crossSign, 'normal orientation must be consistent');
    }
    assert.ok(Math.max(...segLengths) - Math.min(...segLengths) < 1.0);

    const startPt = model.sampleAtS(0);
    const endPt = model.sampleAtS(model.totalLength - 1e-5);
    assert.ok(Math.hypot(startPt.x - endPt.x, startPt.y - endPt.y) < 0.5);
    assert.ok(startPt.tx * endPt.tx + startPt.ty * endPt.ty > 0.999);

    // Centerline & outer curb edges must not self-intersect or cross
    const halfOuter = model.width * 0.5 + model.curbWidth;
    const centerline = model.points.map((p) => ({ x: p.x, y: p.y }));
    const leftOuter = model.points.map((p) => ({ x: p.x - p.nx * halfOuter, y: p.y - p.ny * halfOuter }));
    const rightOuter = model.points.map((p) => ({ x: p.x + p.nx * halfOuter, y: p.y + p.ny * halfOuter }));

    assert.equal(polylineSelfIntersects(centerline, true), false, `${trackDef.id} centerline self-intersects`);
    assert.equal(polylineSelfIntersects(leftOuter, true), false, `${trackDef.id} left edge self-intersects`);
    assert.equal(polylineSelfIntersects(rightOuter, true), false, `${trackDef.id} right edge self-intersects`);
    assert.equal(polylinesIntersect(leftOuter, rightOuter, true, true), false, `${trackDef.id} edges cross`);

    // Non-adjacent centerline clearance
    const minArcSep = Math.max(model.width * 2, 10 * model.ds);
    const minIdxSep = Math.ceil(minArcSep / model.ds);
    let minClearance = Infinity;
    for (let i = 0; i < model.points.length; i++) {
      for (let j = i + minIdxSep; j < model.points.length; j++) {
        if (model.points.length - (j - i) < minIdxSep) continue;
        const d = Math.hypot(model.points[i].x - model.points[j].x, model.points[i].y - model.points[j].y);
        if (d < minClearance) minClearance = d;
      }
    }
    assert.ok(minClearance > model.width * 1.1, `${trackDef.id} min clearance ${minClearance} <= width*1.1`);

    // Round-trip sampleAtS <-> project across all 400 samples
    const lateralOffsets = [-model.width * 0.4, 0, model.width * 0.4];
    for (let i = 0; i < model.points.length; i++) {
      const pt = model.points[i];
      for (const d of lateralOffsets) {
        const pos = model.sampleAtS(pt.s, d);
        const proj = model.project(pos.x, pos.y);
        const projHint = model.project(pos.x, pos.y, i);

        const rawDiff = Math.abs(proj.s - pt.s);
        const circErr = Math.min(rawDiff, model.totalLength - rawDiff);
        assert.ok(circErr < model.ds * 0.5 && circErr < 6.5, `${trackDef.id} idx=${i} d=${d} sErr=${circErr}`);
        assert.ok(Math.abs(proj.d - d) < 1.0, `${trackDef.id} idx=${i} dErr=${Math.abs(proj.d - d)}`);
        assert.equal(proj.onTrack, true);
        assert.equal(proj.onCurb, false);
        assert.equal(proj.offTrack, false);

        const hintDiff = Math.abs(projHint.s - proj.s);
        const hintCircDiff = Math.min(hintDiff, model.totalLength - hintDiff);
        assert.ok(hintCircDiff < 1e-4);
        assert.ok(Math.abs(projHint.d - proj.d) < 1e-4);
      }
    }

    // Track / Curb / OffTrack boundary classification
    const pCenter = model.sampleAtS(100, 0);
    const pCurb = model.sampleAtS(100, model.width * 0.5 + 2);
    const pOff = model.sampleAtS(100, model.width * 0.5 + model.curbWidth + 5);

    const projCenter = model.project(pCenter.x, pCenter.y);
    assert.deepEqual(
      [projCenter.onTrack, projCenter.onCurb, projCenter.offTrack],
      [true, false, false],
    );
    const projCurb = model.project(pCurb.x, pCurb.y);
    assert.deepEqual(
      [projCurb.onTrack, projCurb.onCurb, projCurb.offTrack],
      [false, true, false],
    );
    const projOff = model.project(pOff.x, pOff.y);
    assert.deepEqual(
      [projOff.onTrack, projOff.onCurb, projOff.offTrack],
      [false, false, true],
    );

    // Regression: sampleAtS finite guards
    const nanPt = model.sampleAtS(NaN, NaN);
    assert.ok(Number.isFinite(nanPt.x) && Number.isFinite(nanPt.y) && Number.isFinite(nanPt.angle));
    const infPt = model.sampleAtS(Infinity, -Infinity);
    assert.ok(Number.isFinite(infPt.x) && Number.isFinite(infPt.y));

    // Regression: stale (delta = +-40) and out-of-range/invalid hintIdx must trigger global scan
    for (let i = 0; i < model.points.length; i += 4) {
      const pt = model.points[i];
      for (const badHint of [-50, -1, 400, 999, NaN, 1.5, '10', i + 40, i - 40]) {
        const proj = model.project(pt.x, pt.y, badHint);
        const rawDiff = Math.abs(proj.s - pt.s);
        const circErr = Math.min(rawDiff, model.totalLength - rawDiff);
        assert.ok(circErr < 1.0, `${trackDef.id} i=${i} hint=${badHint} sErr=${circErr}`);
        assert.ok(Math.abs(proj.d) < 1.0, `${trackDef.id} i=${i} hint=${badHint} d=${proj.d}`);
        assert.equal(proj.onTrack, true);
      }
    }

    // Regression: extreme inner-curb Newton refinement (< 1 px residual even at tightest hairpin)
    for (let i = 0; i < model.points.length; i += 2) {
      const pt = model.points[i];
      for (const d of [-halfOuter, halfOuter]) {
        const pos = model.sampleAtS(pt.s, d);
        const proj = model.project(pos.x, pos.y, i);
        const rawDiff = Math.abs(proj.s - pt.s);
        const circErr = Math.min(rawDiff, model.totalLength - rawDiff);
        assert.ok(circErr < 1.0, `${trackDef.id} extreme curb i=${i} d=${d} sErr=${circErr}`);
        assert.ok(Math.abs(proj.d - d) < 0.2, `${trackDef.id} extreme curb i=${i} d=${d} dErr=${Math.abs(proj.d - d)}`);
      }
    }
  }

  // Regression: rainy_mountain switchback cross-leg hintIdx must not lock onto wrong leg
  const rainyModel = createTrackModel(getTrackDef('rainy_mountain'));
  const switchPt = rainyModel.sampleAtS(152 * rainyModel.ds, 0);
  const switchProj = rainyModel.project(switchPt.x, switchPt.y, 275);
  assert.ok(Math.abs(switchProj.s - 152 * rainyModel.ds) < 1.0);
  assert.ok(Math.abs(switchProj.d) < 1.0);
  assert.equal(switchProj.onTrack, true);

  // Regression: project() non-finite coordinate guards return deterministic finite fallback
  for (const [nx, ny, nh] of [[NaN, NaN, NaN], [Infinity, -Infinity, null], [100, NaN, 0], [NaN, 100, 0]]) {
    const p = rainyModel.project(nx, ny, nh);
    assert.equal(p.s, 0);
    assert.equal(Object.is(p.d, 0), true);
    assert.equal(p.idx, 0);
    assert.equal(p.tangentAngle, rainyModel.points[0].angle);
    assert.equal(Number.isFinite(p.tangentAngle), true);
    assert.deepEqual([p.onTrack, p.onCurb, p.offTrack], [false, false, true]);
  }
});

test('Suite 2 — Core Utilities (core/math.js, core/rng.js, core/storage.js)', () => {
  // Math helpers
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(lerp(10, 20, 0.25), 12.5);
  assert.equal(smoothstep(0, 10, -1), 0);
  assert.equal(smoothstep(0, 10, 11), 1);
  assert.equal(smoothstep(0, 10, 5), 0.5);

  for (const a of [-10 * Math.PI, -Math.PI, -0.001, 0, Math.PI, 3 * Math.PI, TAU * 4.5]) {
    const w = wrapAngle(a);
    assert.ok(w > -Math.PI && w <= Math.PI, `wrapAngle(${a}) = ${w} out of (-PI, PI]`);
  }
  assert.ok(Math.abs(angleDiff(Math.PI - 0.1, -Math.PI + 0.1) - 0.2) < 1e-9);
  assert.ok(Math.abs(lerpAngle(Math.PI - 0.2, -Math.PI + 0.2, 0.5) - Math.PI) < 1e-9);

  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }), true);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 3, y: 0 }, { x: 8, y: 0 }), true);

  // Regression: scale-invariant segmentsIntersect (short, large, and degenerate segments)
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 1e-5, y: 1e-5 }, { x: 0, y: 1e-5 }, { x: 0, y: 2e-5 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 1e-5, y: 1e-5 }, { x: 0, y: 1e-5 }, { x: 1e-5, y: 0 }), true);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 1000, y: 1000 }, { x: 500, y: 500 + 1e-10 }, { x: 500, y: 1000 }), true);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 1000, y: 1000 }, { x: 500, y: 500 + 1e-8 }, { x: 500, y: 1000 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 0 }), true);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 1e-7 }, { x: 5, y: 1e-7 }), false);
  assert.equal(segmentsIntersect({ x: 2, y: 3 }, { x: 2, y: 3 }, { x: 2, y: 3 }, { x: 2, y: 3 }), true);
  assert.equal(segmentsIntersect({ x: 2, y: 3 }, { x: 2, y: 3 }, { x: 2, y: 3 + 1e-7 }, { x: 2, y: 3 + 1e-7 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 1e-9, y: 0 }, { x: 0.5e-9, y: 0.5e-9 }, { x: 0.5e-9, y: 1 }), true);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10 + 0.9e-9, y: 10 + 0.9e-9 }, { x: 20, y: 20 }), false);

  // Regression: strict opposite-sign straddling when 0 < |d_i| <= eps (S = 1000 and S = 1e6)
  const cross1kA1 = { x: 400.38469580460264, y: -916.3471478459765 };
  const cross1kA2 = { x: -400.38469580460264, y: 916.3471478459765 };
  const cross1kB1 = { x: 9.16337984374498e-10, y: 4.0038069195764456e-10 };
  const cross1kB2 = { x: -458.1735739229882, y: -200.19234790230132 };
  assert.equal(segmentsIntersect(cross1kA1, cross1kA2, cross1kB1, cross1kB2), true);
  assert.equal(polylineSelfIntersects([cross1kA1, cross1kA2, cross1kB2, cross1kB1], true), true);
  assert.equal(polylinesIntersect([cross1kA1, cross1kA2], [cross1kB1, cross1kB2], false, false), true);

  const cross1mA1 = { x: 400384.6958046026, y: -916347.1478459765 };
  const cross1mA2 = { x: -100384.6958046026, y: 291634.7147845976 };
  const cross1mB1 = { x: 238235.56680154288, y: -525202.6207261963 };
  const cross1mB2 = { x: -223649.17078557267, y: -716677.1338711117 };
  assert.equal(segmentsIntersect(cross1mA1, cross1mA2, cross1mB1, cross1mB2), true);
  assert.equal(polylineSelfIntersects([cross1mA1, cross1mA2, cross1mB2, cross1mB1], true), true);
  assert.equal(polylinesIntersect([cross1mA1, cross1mA2], [cross1mB1, cross1mB2], false, false), true);

  // Regression: eps = 0 exact collinear, T-junction, point-on-segment, and zero-length containment
  assert.equal(segmentsIntersect({ x: 1, y: 1 }, { x: 11, y: 91 }, { x: 8, y: 64 }, { x: 8, y: 74 }, 0), true);
  assert.equal(segmentsIntersect({ x: 1, y: 1 }, { x: 11, y: 91 }, { x: 8, y: 64 }, { x: 8, y: 64 }, 0), true);
  assert.equal(segmentsIntersect({ x: 8, y: 64 }, { x: 8, y: 64 }, { x: 1, y: 1 }, { x: 11, y: 91 }, 0), true);
  assert.equal(
    polylineSelfIntersects([{ x: 1, y: 1 }, { x: 11, y: 91 }, { x: 20, y: 91 }, { x: 20, y: 64 }, { x: 8, y: 64 }], false, 0),
    true,
  );
  assert.equal(
    polylineSelfIntersects([{ x: 1, y: 1 }, { x: 11, y: 91 }, { x: 20, y: 91 }, { x: 20, y: 64 }, { x: 8, y: 64 }], true, 0),
    true,
  );
  assert.equal(segmentsIntersect({ x: 2064, y: 336 }, { x: -1161, y: -189 }, { x: 43, y: 7 }, { x: -2107, y: -343 }, 0), true);
  assert.equal(
    polylinesIntersect(
      [{ x: 2064, y: 336 }, { x: -1161, y: -189 }],
      [{ x: 43, y: 7 }, { x: -2107, y: -343 }],
      false,
      false,
      0,
    ),
    true,
  );
  assert.equal(segmentsIntersect({ x: 8, y: 64 }, { x: 8, y: 64 }, { x: 8, y: 64 }, { x: 8, y: 64 }, 0), true);
  assert.equal(segmentsIntersect({ x: 8, y: 64 }, { x: 8, y: 64 }, { x: 8, y: 65 }, { x: 8, y: 65 }, 0), false);
  assert.equal(segmentsIntersect({ x: 1, y: 1 }, { x: 11, y: 91 }, { x: 18, y: 154 }, { x: 18, y: 164 }, 0), false);
  assert.equal(segmentsIntersect({ x: 1, y: 1 }, { x: 11, y: 91 }, { x: 8, y: 65 }, { x: 8, y: 74 }, 0), false);

  // Non-finite coordinates (including partial NaN/Infinity endpoints) and invalid eps return false cleanly
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: Infinity, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 }), false);
  assert.equal(segmentsIntersect({ x: NaN, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: NaN, y: 0 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: Infinity, y: 0 }), false);
  assert.equal(segmentsIntersect({ x: 5, y: 0 }, { x: NaN, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }), false);
  assert.equal(segmentsIntersect({ x: 5, y: 0 }, { x: Infinity, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: NaN }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: NaN }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 0 }, { x: Infinity, y: 0 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: Infinity }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }), false);
  assert.equal(segmentsIntersect({ x: NaN, y: 0 }, { x: 5, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: NaN, y: 0 }, { x: 5, y: 0 }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 5, y: Infinity }), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 }, -1), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 }, NaN), false);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 }, Infinity), false);
  assert.equal(segmentsIntersect(null, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 }), false);

  // RNG
  assert.equal(normalizeSeed('race-seed'), normalizeSeed('race-seed'));
  const r1 = createRng(12345);
  const r2 = createRng(12345);
  const r3 = createRng(54321);
  const seq1 = Array.from({ length: 20 }, () => r1.next());
  const seq2 = Array.from({ length: 20 }, () => r2.next());
  const seq3 = Array.from({ length: 20 }, () => r3.next());
  assert.deepEqual(seq1, seq2);
  assert.notDeepEqual(seq1, seq3);

  const rBounds = createRng('bounds');
  for (let i = 0; i < 1000; i++) {
    const f = rBounds.next();
    assert.ok(f >= 0 && f < 1);
    const n = rBounds.int(2, 7);
    assert.ok(Number.isInteger(n) && n >= 2 && n <= 7);
    const v = rBounds.range(-3.5, 4.5);
    assert.ok(v >= -3.5 && v < 4.5);
  }
  const orig = [1, 2, 3, 4, 5];
  const shuffled = rBounds.shuffle(orig);
  assert.deepEqual(orig, [1, 2, 3, 4, 5]);
  assert.deepEqual([...shuffled].sort((a, b) => a - b), orig);

  // Storage (Node Map fallback + simulated hostile localStorage)
  const memStore = createStorage('test_ns_', null);
  assert.equal(memStore.hasPersistentStorage(), false);
  assert.equal(memStore.setJson('k', { credits: 500 }), true);
  assert.deepEqual(memStore.getJson('k'), { credits: 500 });
  memStore.remove('k');
  assert.equal(memStore.getJson('k', null), null);

  const corruptBacking = {
    getItem: () => '{broken-json',
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => { throw new Error('SecurityError'); },
  };
  const fallbackStore = createStorage('test_err_', corruptBacking);
  assert.deepEqual(fallbackStore.getJson('x', { ok: false }), { ok: false });
  assert.equal(fallbackStore.setJson('x', { saved: 42 }), true);
  // Corrupt backing returns fallback on getJson if backing returns corrupt string,
  // while memory-only or non-corrupt backing preserves written value:
  const quotaOnlyBacking = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => {},
  };
  const quotaStore = createStorage('test_quota_', quotaOnlyBacking);
  assert.equal(quotaStore.setJson('x', { saved: 42 }), true);
  assert.deepEqual(quotaStore.getJson('x'), { saved: 42 });

  // Regression: throwing getItem + throwing setItem still reads from in-memory fallback
  const securityBacking = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => { throw new Error('SecurityError'); },
  };
  const secStore = createStorage('test_sec_', securityBacking);
  assert.equal(secStore.setJson('k', { nested: { x: 42 } }), true);
  assert.deepEqual(secStore.getJson('k', null), { nested: { x: 42 } });

  // Regression: QuotaExceededError on setItem while backing.getItem still holds stale v1
  let backingVal = JSON.stringify({ v: 1 });
  const staleBacking = {
    getItem: () => backingVal,
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => { throw new Error('SecurityError'); },
  };
  const staleStore = createStorage('test_stale_', staleBacking);
  assert.deepEqual(staleStore.getJson('k'), { v: 1 });
  assert.equal(staleStore.setJson('k', { v: 2 }), true);
  assert.deepEqual(staleStore.getJson('k'), { v: 2 });
  staleStore.remove('k');
  assert.equal(staleStore.getJson('k', null), null);

  // Regression: remove()-throw followed by clear() on minimal mock without .length/.key()
  const minimalMap = new Map([
    ['test_min_x', JSON.stringify({ v: 1 })],
    ['test_min_profile', JSON.stringify({ credits: 500 })],
  ]);
  const minimalSelectiveBacking = {
    getItem: (k) => (minimalMap.has(k) ? minimalMap.get(k) : null),
    setItem: (k, v) => { minimalMap.set(k, v); },
    removeItem: (k) => {
      if (k === 'test_min_x') throw new Error('SecurityError');
      minimalMap.delete(k);
    },
  };
  const minStore = createStorage('test_min_', minimalSelectiveBacking);
  assert.deepEqual(minStore.getJson('x'), { v: 1 });
  minStore.remove('x');
  assert.equal(minStore.getJson('x', null), null);
  minStore.clear();
  assert.equal(minStore.getJson('x', null), null);
  assert.equal(minStore.setJson('x', { v: 2 }), true);
  assert.deepEqual(minStore.getJson('x', null), { v: 2 });

  let failFirstRemove = true;
  const transientMap = new Map([['test_tr_x', JSON.stringify({ v: 1 })]]);
  const transientBacking = {
    getItem: (k) => (transientMap.has(k) ? transientMap.get(k) : null),
    setItem: (k, v) => { transientMap.set(k, v); },
    removeItem: (k) => {
      if (failFirstRemove && k === 'test_tr_x') {
        failFirstRemove = false;
        throw new Error('SecurityError');
      }
      transientMap.delete(k);
    },
  };
  const transientStore = createStorage('test_tr_', transientBacking);
  transientStore.remove('x');
  transientStore.clear();
  assert.equal(transientMap.has('test_tr_x'), false);
  assert.equal(transientStore.getJson('x', null), null);

  // Regression: sanitizeProfile prototype-key safety & schema parity with createDefaultProfile()
  const sanitized = sanitizeProfile({
    credits: -999,
    upgrades: { engine: 99, turbo: -2, tires: 3.8, nitro: 'bad' },
    bestLaps: JSON.parse('{"night_city":42100,"bad":-5,"__proto__":500,"constructor":500,"toString":500,"valueOf":500,"hasOwnProperty":500}'),
    totalDriftScore: -250,
    racesCompleted: 4.9,
    selectedTrackId: 'toString',
    selectedCarId: 'constructor',
    selectedMode: 'invalid_mode',
    selectedWeather: 'storm',
    muted: 'nope',
  });
  assert.equal(sanitized.credits, 0);
  assert.deepEqual(sanitized.upgrades, { engine: 5, turbo: 0, tires: 3, nitro: 0 });
  assert.deepEqual(sanitized.bestLaps, { night_city: 42100 });
  assert.equal(Object.hasOwn(sanitized.bestLaps, 'toString'), false);
  assert.equal(Object.hasOwn(sanitized.bestLaps, 'constructor'), false);
  assert.equal(sanitized.totalDriftScore, 0);
  assert.equal(sanitized.racesCompleted, 4);
  assert.equal(sanitized.selectedTrackId, DEFAULT_PROFILE.selectedTrackId);
  assert.equal(sanitized.selectedCarId, DEFAULT_PROFILE.selectedCarId);
  assert.equal(sanitized.selectedMode, DEFAULT_PROFILE.selectedMode);
  assert.equal(sanitized.selectedWeather, 'night');
  assert.equal(sanitized.muted, false);

  assert.deepEqual(createDefaultProfile(), DEFAULT_PROFILE);
  const roundTripStore = createStorage('test_roundtrip_', null);
  const customProf = {
    ...createDefaultProfile(),
    totalDriftScore: 12345,
    racesCompleted: 7,
    selectedWeather: 'rain',
    muted: true,
  };
  const savedProf = roundTripStore.saveProfile(customProf);
  assert.deepEqual(savedProf, customProf);
  assert.deepEqual(roundTripStore.loadProfile(), customProf);

  const loaded = loadProfile();
  assert.equal(loaded.credits, DEFAULT_PROFILE.credits);
  saveProfile({ ...loaded, credits: 750 });
  assert.equal(loadProfile().credits, 750);
  resetProfile();
  assert.equal(loadProfile().credits, DEFAULT_PROFILE.credits);

  // Regression: sanitizeProfile -0 normalization, Array rejection, and multi-read getter TOCTOU
  const negZeroUpgrades = sanitizeProfile(JSON.parse('{"upgrades":{"engine":-0}}'));
  assert.deepStrictEqual(negZeroUpgrades, DEFAULT_PROFILE);

  const negZeroFields = sanitizeProfile(
    JSON.parse('{"credits":-0,"totalDriftScore":-0,"racesCompleted":-0,"upgrades":{"engine":-0,"turbo":-0,"tires":-0,"nitro":-0},"bestLaps":{"night_city":-0}}'),
  );
  assert.deepStrictEqual(negZeroFields, { ...DEFAULT_PROFILE, credits: 0 });
  assert.equal(Object.is(negZeroFields.credits, 0), true);
  assert.equal(Object.is(negZeroFields.totalDriftScore, 0), true);
  assert.equal(Object.is(negZeroFields.racesCompleted, 0), true);

  const arrProf = [];
  arrProf.credits = 999;
  arrProf.selectedTrackId = 'rainy_mountain';
  assert.deepStrictEqual(sanitizeProfile(arrProf), DEFAULT_PROFILE);

  const getterCounts = Object.fromEntries(
    [
      'credits',
      'upgrades',
      'bestLaps',
      'totalDriftScore',
      'racesCompleted',
      'selectedTrackId',
      'selectedCarId',
      'selectedMode',
      'selectedWeather',
      'muted',
    ].map((k) => [k, 0]),
  );
  const toctouProfile = {
    get credits() {
      return ++getterCounts.credits === 1 ? 650 : NaN;
    },
    get upgrades() {
      return ++getterCounts.upgrades === 1 ? { engine: 2, turbo: 1, tires: 0, nitro: 3 } : null;
    },
    get bestLaps() {
      return ++getterCounts.bestLaps === 1 ? { night_city: 41234 } : null;
    },
    get totalDriftScore() {
      return ++getterCounts.totalDriftScore === 1 ? 800 : NaN;
    },
    get racesCompleted() {
      return ++getterCounts.racesCompleted === 1 ? 5 : NaN;
    },
    get selectedTrackId() {
      return ++getterCounts.selectedTrackId === 1 ? 'desert_offroad' : 'INJECTED_TRACK';
    },
    get selectedCarId() {
      return ++getterCounts.selectedCarId === 1 ? 'vortex_x' : 'INJECTED_CAR';
    },
    get selectedMode() {
      return ++getterCounts.selectedMode === 1 ? 'time_trial' : 'invalid';
    },
    get selectedWeather() {
      return ++getterCounts.selectedWeather === 1 ? 'rain' : 'invalid';
    },
    get muted() {
      return ++getterCounts.muted === 1 ? true : 'invalid';
    },
  };
  const sanToctou = sanitizeProfile(toctouProfile);
  for (const [k, count] of Object.entries(getterCounts)) {
    assert.equal(count, 1, `sanitizeProfile must read ${k} once (got ${count})`);
  }
  assert.deepStrictEqual(sanToctou, {
    credits: 650,
    upgrades: { engine: 2, turbo: 1, tires: 0, nitro: 3 },
    bestLaps: { night_city: 41234 },
    totalDriftScore: 800,
    racesCompleted: 5,
    selectedTrackId: 'desert_offroad',
    selectedCarId: 'vortex_x',
    selectedMode: 'time_trial',
    selectedWeather: 'rain',
    muted: true,
  });

  // Regression: clear() retry on minimal non-enumerable backing must not resurrect untouched keys
  const retryMap = new Map([
    ['test_retry_a', JSON.stringify(1)],
    ['test_retry_b', JSON.stringify(2)],
  ]);
  let failRetryA = true;
  const retryBacking = {
    getItem: (k) => (retryMap.has(k) ? retryMap.get(k) : null),
    setItem: (k, v) => { retryMap.set(k, v); },
    removeItem: (k) => {
      if (failRetryA && k === 'test_retry_a') {
        failRetryA = false;
        throw new Error('SecurityError');
      }
      retryMap.delete(k);
    },
  };
  const retryStore = createStorage('test_retry_', retryBacking);
  assert.equal(retryStore.getJson('a'), 1);
  retryStore.clear();
  assert.equal(retryStore.getJson('b', null), null);
  retryStore.clear();
  assert.equal(retryStore.getJson('b', null), null, 'untouched key must not resurrect after 2nd clear on non-enumerable backing');
  assert.equal(retryStore.setJson('a', { restored: true }), true);
  assert.deepEqual(retryStore.getJson('a', null), { restored: true });

  // Enumerable backing resets backingClearFailed once enumeration + all removeItem succeed
  const enumMap = new Map([
    ['test_enum_a', JSON.stringify(1)],
    ['test_enum_b', JSON.stringify(2)],
  ]);
  let failEnumA = true;
  const enumBacking = {
    get length() {
      return enumMap.size;
    },
    key: (i) => Array.from(enumMap.keys())[i] ?? null,
    getItem: (k) => (enumMap.has(k) ? enumMap.get(k) : null),
    setItem: (k, v) => { enumMap.set(k, v); },
    removeItem: (k) => {
      if (failEnumA && k === 'test_enum_a') {
        failEnumA = false;
        throw new Error('SecurityError');
      }
      enumMap.delete(k);
    },
  };
  const enumStore = createStorage('test_enum_', enumBacking);
  assert.equal(enumStore.getJson('a'), 1);
  enumStore.clear();
  assert.equal(enumStore.getJson('b', null), null);
  enumStore.clear();
  assert.equal(enumMap.size, 0);
  assert.equal(enumStore.getJson('b', null), null);

  // Regression: getJson evicts stale memory cache on clean null after external wipe, while preserving error/dirty fallback
  const wipeMap = new Map();
  let throwOnGet = false;
  let throwOnSet = false;
  const wipeBacking = {
    get length() {
      return wipeMap.size;
    },
    key: (i) => Array.from(wipeMap.keys())[i] ?? null,
    getItem: (k) => {
      if (throwOnGet) throw new Error('SecurityError');
      return wipeMap.has(k) ? wipeMap.get(k) : null;
    },
    setItem: (k, v) => {
      if (throwOnSet) throw new Error('QuotaExceededError');
      wipeMap.set(k, v);
    },
    removeItem: (k) => wipeMap.delete(k),
  };
  const wipeStore = createStorage('test_wipe_', wipeBacking);
  assert.equal(wipeStore.setJson('k', { v: 2 }), true);
  throwOnGet = true;
  assert.deepEqual(wipeStore.getJson('k', null), { v: 2 });
  throwOnGet = false;
  wipeMap.set('test_wipe_k', '{corrupt');
  assert.deepEqual(wipeStore.getJson('k', null), { v: 2 });
  wipeMap.clear();
  assert.equal(wipeStore.getJson('k', null), null);
  assert.deepEqual(wipeStore.getJson('k', { empty: true }), { empty: true });
  throwOnGet = true;
  assert.equal(wipeStore.getJson('k', null), null);
  throwOnGet = false;
  assert.equal(wipeStore.setJson('dirtyKey', { v: 3 }), true);
  throwOnSet = true;
  assert.equal(wipeStore.setJson('dirtyKey', { v: 4 }), true);
  wipeMap.clear();
  assert.deepEqual(wipeStore.getJson('dirtyKey', null), { v: 4 });

  // Regression: clear() still removes knownKeys (including 'profile') when backing.key() throws
  const throwKeyMap = new Map([
    ['test_tk_profile', JSON.stringify({ credits: 777 })],
    ['test_tk_extra', JSON.stringify({ ok: true })],
  ]);
  const throwKeyBacking = {
    get length() {
      return throwKeyMap.size;
    },
    key: () => {
      throw new Error('KeyErr');
    },
    getItem: (k) => (throwKeyMap.has(k) ? throwKeyMap.get(k) : null),
    setItem: (k, v) => { throwKeyMap.set(k, v); },
    removeItem: (k) => throwKeyMap.delete(k),
  };
  const throwKeyStore = createStorage('test_tk_', throwKeyBacking);
  assert.deepEqual(throwKeyStore.getJson('extra', null), { ok: true });
  throwKeyStore.clear();
  assert.equal(throwKeyMap.has('test_tk_profile'), false);
  assert.equal(throwKeyMap.has('test_tk_extra'), false);
  assert.equal(throwKeyStore.getJson('profile', null), null);
  assert.equal(createStorage('test_tk_', throwKeyBacking).getJson('profile', null), null);

  // Partial key() throw still removes keys discovered before the throw plus knownKeys
  const partialKeyMap = new Map([
    ['test_pk_discovered', JSON.stringify(1)],
    ['test_pk_profile', JSON.stringify({ credits: 888 })],
  ]);
  const partialKeyBacking = {
    get length() {
      return partialKeyMap.size;
    },
    key: (i) => {
      if (i === 0) return 'test_pk_discovered';
      throw new Error('KeyErr');
    },
    getItem: (k) => (partialKeyMap.has(k) ? partialKeyMap.get(k) : null),
    setItem: (k, v) => { partialKeyMap.set(k, v); },
    removeItem: (k) => partialKeyMap.delete(k),
  };
  const partialKeyStore = createStorage('test_pk_', partialKeyBacking);
  partialKeyStore.clear();
  assert.equal(partialKeyMap.has('test_pk_discovered'), false);
  assert.equal(partialKeyMap.has('test_pk_profile'), false);
});

test('Suite 3 — Data Schemas (cars.js, items.js, upgrades.js)', () => {
  // 6 Cars
  assert.equal(DISPLAY_SPEED_SCALE, 0.42);
  assert.equal(DEFAULT_CAR_ID, 'apex_gt');
  assert.equal(CARS.length, 6);
  assert.deepEqual(
    CARS.map((c) => c.id),
    ['apex_gt', 'vortex_x', 'drift_86', 'dune_ranger', 'phantom_ev', 'iron_bull'],
  );

  const statTuples = new Set();
  const colors = new Set();
  for (const car of CARS) {
    assert.equal(getCarDef(car.id).id, car.id);
    assert.ok(Number.isInteger(car.stats.speed) && car.stats.speed >= 1 && car.stats.speed <= 10);
    assert.ok(Number.isInteger(car.stats.accel) && car.stats.accel >= 1 && car.stats.accel <= 10);
    assert.ok(Number.isInteger(car.stats.handling) && car.stats.handling >= 1 && car.stats.handling <= 10);
    statTuples.add(`${car.stats.speed}-${car.stats.accel}-${car.stats.handling}`);
    assert.match(car.visual.primaryColor, /^#[0-9A-Fa-f]{6}$/);
    colors.add(car.visual.primaryColor);
    for (const val of Object.values(car.physics)) {
      assert.ok(Number.isFinite(val) && val > 0);
    }
  }
  assert.equal(statTuples.size, 6, 'all 6 cars must have unique stat bar tuples');
  assert.equal(colors.size, 6, 'all 6 cars must have unique primary colors');

  assert.equal(Math.max(...CARS.map((c) => c.physics.maxSpeed)), CAR_BY_ID.vortex_x.physics.maxSpeed);
  assert.equal(Math.max(...CARS.map((c) => c.physics.accel)), CAR_BY_ID.phantom_ev.physics.accel);
  assert.equal(Math.max(...CARS.map((c) => c.physics.handling)), CAR_BY_ID.drift_86.physics.handling);
  assert.equal(Math.max(...CARS.map((c) => c.physics.driftBonus)), CAR_BY_ID.drift_86.physics.driftBonus);
  assert.equal(Math.max(...CARS.map((c) => c.physics.offroadResist)), CAR_BY_ID.dune_ranger.physics.offroadResist);
  assert.equal(Math.max(...CARS.map((c) => c.physics.mass)), CAR_BY_ID.iron_bull.physics.mass);
  assert.equal(Math.max(...CARS.map((c) => c.physics.nitroEfficiency)), CAR_BY_ID.iron_bull.physics.nitroEfficiency);

  // 8 Items
  assert.equal(ITEMS.length, 8);
  assert.deepEqual(ITEM_IDS, ['nitro', 'shield', 'banana', 'missile', 'oil', 'emp', 'magnet', 'phantom']);
  for (const item of ITEMS) {
    assert.equal(getItemDef(item.id).id, item.id);
    assert.ok(item.nameCn.length > 0 && item.nameEn.length > 0 && item.icon.length > 0);
    assert.match(item.color, /^#[0-9A-Fa-f]{6}$/);
    assert.ok(ITEM_CATEGORIES.includes(item.category));
    assert.equal(item.rankWeights.length, 6);
    assert.ok(item.rankWeights.every((w) => w >= 0));
  }
  for (let rankIdx = 0; rankIdx < 6; rankIdx++) {
    const sum = ITEMS.reduce((acc, it) => acc + it.rankWeights[rankIdx], 0);
    assert.ok(sum > 0);
  }

  const rngA = createRng(99);
  const rngB = createRng(99);
  for (let i = 0; i < 40; i++) {
    const rolledA = rollItemForRank(1, 6, rngA.next);
    const rolledB = rollItemForRank(1, 6, rngB.next);
    assert.equal(rolledA.id, rolledB.id);
    assert.ok(!['missile', 'magnet', 'phantom'].includes(rolledA.id), '1st place must not roll catch-up items');
  }

  const practiceRolled = new Set();
  const rngPractice = createRng(42);
  for (let i = 0; i < 200; i++) {
    practiceRolled.add(rollItemForRank(1, 1, rngPractice.next).id);
  }
  assert.equal(practiceRolled.size, 8, 'Free Practice must be able to roll all 8 items');

  // 4 Upgrades
  assert.equal(MAX_UPGRADE_LEVEL, 5);
  assert.equal(DEFAULT_CREDITS, 300);
  assert.deepEqual(UPGRADE_COSTS, [150, 250, 400, 600, 850]);
  assert.deepEqual(UPGRADE_TRACKS.map((u) => u.id), ['engine', 'turbo', 'tires', 'nitro']);
  assert.equal(getUpgradeCost('engine', 0), 150);
  assert.equal(getUpgradeCost('engine', 4), 850);
  assert.equal(getUpgradeCost('engine', 5), null);
  assert.equal(getUpgradeCost('unknown', 0), null);

  for (let lv = 0; lv < 5; lv++) {
    const curr = getUpgradeEffects({ engine: lv, turbo: lv, tires: lv, nitro: lv });
    const next = getUpgradeEffects({ engine: lv + 1, turbo: lv + 1, tires: lv + 1, nitro: lv + 1 });
    assert.ok(next.maxSpeedMult > curr.maxSpeedMult);
    assert.ok(next.accelMult > curr.accelMult);
    assert.ok(next.handlingMult > curr.handlingMult);
    assert.ok(next.surfacePenaltyReduction > curr.surfacePenaltyReduction);
    assert.ok(next.nitroDurationMult > curr.nitroDurationMult);
    assert.ok(next.driftChargeMult > curr.driftChargeMult);
  }

  const baseEff = getEffectiveCarStats('apex_gt', DEFAULT_UPGRADES);
  const maxEff = getEffectiveCarStats('apex_gt', { engine: 5, turbo: 5, tires: 5, nitro: 5 });
  assert.ok(maxEff.physics.maxSpeed > baseEff.physics.maxSpeed);
  assert.ok(maxEff.uiBars.total.speed > baseEff.uiBars.total.speed);
  assert.equal(CAR_BY_ID.apex_gt.physics.maxSpeed, 495, 'CARS must remain unmutated');

  let prof = createDefaultProfile();
  const buy1 = purchaseUpgrade(prof, 'engine');
  assert.equal(buy1.ok, true);
  assert.equal(buy1.cost, 150);
  assert.equal(buy1.profile.credits, 150);
  assert.equal(buy1.profile.upgrades.engine, 1);

  const buy2 = purchaseUpgrade(buy1.profile, 'engine');
  assert.equal(buy2.ok, false);
  assert.equal(buy2.reason, 'insufficient_credits');

  const maxProf = { ...prof, credits: 5000, upgrades: { engine: 5, turbo: 0, tires: 0, nitro: 0 } };
  const buyMax = purchaseUpgrade(maxProf, 'engine');
  assert.equal(buyMax.ok, false);
  assert.equal(buyMax.reason, 'max_level');

  // Regression: Prototype-key safety across all 4 lookup maps & finite rank guard
  assert.equal(Object.getPrototypeOf(CAR_BY_ID), null);
  assert.equal(Object.getPrototypeOf(ITEM_BY_ID), null);
  assert.equal(Object.getPrototypeOf(TRACKS_BY_ID), null);
  assert.equal(Object.getPrototypeOf(UPGRADE_BY_ID), null);

  for (const protoKey of ['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__']) {
    assert.equal(CAR_BY_ID[protoKey], undefined);
    assert.equal(ITEM_BY_ID[protoKey], undefined);
    assert.equal(TRACKS_BY_ID[protoKey], undefined);
    assert.equal(UPGRADE_BY_ID[protoKey], undefined);

    assert.equal(getCarDef(protoKey).id, DEFAULT_CAR_ID);
    assert.equal(getItemDef(protoKey), null);
    assert.equal(getTrackDef(protoKey).id, 'night_city');
    assert.equal(getUpgradeCost(protoKey, 0), null);

    const badBuy = purchaseUpgrade({ ...prof, credits: 500 }, protoKey);
    assert.equal(badBuy.ok, false);
    assert.equal(badBuy.reason, 'invalid_track');
    assert.equal(badBuy.profile.credits, 500);

    const eff = getEffectiveCarStats(protoKey, {});
    assert.equal(eff.carId, DEFAULT_CAR_ID);
    assert.ok(Number.isFinite(eff.physics.maxSpeed));
  }

  for (const badRank of [NaN, Infinity, -Infinity, undefined, null]) {
    const rolled = rollItemForRank(badRank, 6, () => 0.5);
    assert.ok(ITEM_IDS.includes(rolled.id));
  }

  // Regression: getEffectiveCarStats structural validation on non-string/malformed inputs
  const defaultStats = getEffectiveCarStats('apex_gt', {});
  for (const badCarOrId of [
    123,
    {},
    [],
    true,
    { stats: {} },
    { physics: {} },
    { stats: {}, physics: { maxSpeed: NaN } },
    null,
    undefined,
    'toString',
  ]) {
    const eff = getEffectiveCarStats(badCarOrId, {});
    assert.equal(eff.carId, DEFAULT_CAR_ID);
    assert.deepEqual(eff.physics, defaultStats.physics);
    assert.deepEqual(eff.uiBars, defaultStats.uiBars);
  }
  const vortexEff = getEffectiveCarStats(CAR_BY_ID.vortex_x, {});
  assert.equal(vortexEff.carId, 'vortex_x');
  assert.equal(vortexEff.physics.maxSpeed, CAR_BY_ID.vortex_x.physics.maxSpeed);

  // Regression: deep-freeze immutability across all exported data structures
  function collectUnfrozen(value, path, seen = new WeakSet()) {
    if (value === null || typeof value !== 'object' || seen.has(value)) return [];
    seen.add(value);
    const unfrozen = Object.isFrozen(value) ? [] : [path];
    for (const key of Object.getOwnPropertyNames(value)) {
      unfrozen.push(...collectUnfrozen(value[key], `${path}.${key}`, seen));
    }
    return unfrozen;
  }

  for (const [name, obj] of [
    ['CARS', CARS],
    ['CAR_BY_ID', CAR_BY_ID],
    ['ITEMS', ITEMS],
    ['ITEM_BY_ID', ITEM_BY_ID],
    ['UPGRADE_TRACKS', UPGRADE_TRACKS],
    ['UPGRADE_BY_ID', UPGRADE_BY_ID],
    ['UPGRADE_COSTS', UPGRADE_COSTS],
    ['TRACKS', TRACKS],
    ['TRACKS_BY_ID', TRACKS_BY_ID],
  ]) {
    assert.deepEqual(collectUnfrozen(obj, name), [], `${name} must have 0 unfrozen nested objects`);
  }
  assert.throws(() => {
    TRACKS[0].controlPoints[0].x = 99999;
  }, TypeError);
  assert.throws(() => {
    TRACKS[0].puddleSpecs[0].radius = 99999;
  }, TypeError);

  // Regression: getEffectiveCarStats TOCTOU getter trap & clampUpgradeLevel(-0)
  assert.equal(Object.is(clampUpgradeLevel(-0), 0), true);
  assert.equal(Object.is(getUpgradeEffects({ engine: -0 }).levels.engine, 0), true);

  let statsReads = 0;
  const toctouTrap = {
    id: 'trap_car',
    get stats() {
      return ++statsReads <= 5 ? { speed: 5, accel: 5, handling: 5 } : null;
    },
    physics: { ...CAR_BY_ID.apex_gt.physics },
  };
  const trapEff = getEffectiveCarStats(toctouTrap, {});
  assert.equal(statsReads, 1);
  assert.equal(trapEff.carId, 'trap_car');
  assert.ok(Number.isFinite(trapEff.uiBars.total.speed));
  assert.ok(Number.isFinite(trapEff.uiBars.total.accel));
  assert.ok(Number.isFinite(trapEff.uiBars.total.handling));
  assert.ok(Number.isFinite(trapEff.physics.maxSpeed));

  // Regression: rollItemForRank handles Symbol() RNG returns without throwing TypeError
  for (const totalRacers of [6, 1]) {
    const symRolled = rollItemForRank(1, totalRacers, () => Symbol());
    assert.ok(ITEM_IDS.includes(symRolled.id));
  }

  // Regression: purchaseUpgrade getter TOCTOU on profile.upgrades/credits & Array rejection
  let upgradeGetterReads = 0;
  let creditGetterReads = 0;
  let engineGetterReads = 0;
  const trapUpgradesObj = {
    get engine() {
      return ++engineGetterReads === 1 ? 0 : 5;
    },
    turbo: 0,
    tires: 0,
    nitro: 0,
  };
  const trapProfile = {
    get credits() {
      return ++creditGetterReads === 1 ? 500 : NaN;
    },
    get upgrades() {
      return ++upgradeGetterReads === 1 ? trapUpgradesObj : null;
    },
  };
  const trapBuy = purchaseUpgrade(trapProfile, 'engine');
  assert.equal(upgradeGetterReads, 1);
  assert.equal(creditGetterReads, 1);
  assert.equal(engineGetterReads, 1);
  assert.equal(trapBuy.ok, true);
  assert.equal(trapBuy.cost, 150);
  assert.equal(trapBuy.profile.credits, 350);
  assert.equal(trapBuy.profile.upgrades.engine, 1);

  const arrProfile = [99];
  arrProfile.credits = 500;
  const arrBuy = purchaseUpgrade(arrProfile, 'engine');
  assert.equal(arrBuy.ok, true);
  assert.equal(arrBuy.cost, 150);
  assert.equal(arrBuy.profile.credits, 150);
  assert.equal(arrBuy.profile.upgrades.engine, 1);
  assert.equal(Object.hasOwn(arrBuy.profile, '0'), false);

  const arrUpgradesBuy = purchaseUpgrade({ credits: 500, upgrades: [4] }, 'engine');
  assert.equal(arrUpgradesBuy.ok, true);
  assert.equal(arrUpgradesBuy.cost, 150);
  assert.equal(arrUpgradesBuy.profile.upgrades.engine, 1);

  // Regression: purchaseUpgrade preserves Object.prototype on JSON.parse "__proto__" keys
  const protoPolluteInput = JSON.parse('{"credits":500,"upgrades":{"engine":0},"__proto__":{"polluted":true}}');
  const protoPolluteBuy = purchaseUpgrade(protoPolluteInput, 'engine');
  assert.equal(protoPolluteBuy.ok, true);
  assert.equal(protoPolluteBuy.profile.credits, 350);
  assert.equal(protoPolluteBuy.profile.upgrades.engine, 1);
  assert.equal(Object.getPrototypeOf(protoPolluteBuy.profile), Object.prototype);
  assert.equal(protoPolluteBuy.profile.polluted, undefined);
  assert.equal(Object.hasOwn(protoPolluteBuy.profile, '__proto__'), true);

  const protoNullInput = JSON.parse('{"credits":500,"upgrades":{"engine":0},"__proto__":null}');
  const protoNullBuy = purchaseUpgrade(protoNullInput, 'engine');
  assert.equal(protoNullBuy.ok, true);
  assert.equal(protoNullBuy.profile.credits, 350);
  assert.equal(protoNullBuy.profile.upgrades.engine, 1);
  assert.equal(Object.getPrototypeOf(protoNullBuy.profile), Object.prototype);
  assert.equal(typeof protoNullBuy.profile.hasOwnProperty, 'function');

  // Regression: getUpgradeEffects ignores inherited prototype keys and reads own keys once
  const inheritedEffects = getUpgradeEffects(Object.create({ engine: 5, turbo: 4, tires: 3, nitro: 2 }));
  assert.deepEqual(inheritedEffects.levels, { engine: 0, turbo: 0, tires: 0, nitro: 0 });
  const effectReads = { engine: 0, turbo: 0, tires: 0, nitro: 0 };
  const getterUpgrades = {
    get engine() {
      return ++effectReads.engine === 1 ? 2 : 5;
    },
    get turbo() {
      return ++effectReads.turbo === 1 ? 1 : 5;
    },
    get tires() {
      return ++effectReads.tires === 1 ? 3 : 5;
    },
    get nitro() {
      return ++effectReads.nitro === 1 ? 4 : 5;
    },
  };
  const getterEffects = getUpgradeEffects(getterUpgrades);
  assert.deepEqual(effectReads, { engine: 1, turbo: 1, tires: 1, nitro: 1 });
  assert.deepEqual(getterEffects.levels, { engine: 2, turbo: 1, tires: 3, nitro: 4 });
});

test('Suite 4 — Kit Integrity, DOM-Free Purity, External URL Check & main.ts Determinism', () => {
  // 1. vendor/makefun-game.ts sha256
  const vendorBytes = readFileSync(join(REPO_ROOT, 'vendor', 'makefun-game.ts'));
  const vendorSha = createHash('sha256').update(vendorBytes).digest('hex');
  assert.equal(vendorSha, 'dc67187521b24025ff952f8c231485a6eb92d6d71d29edd2a08154ffb4376129');

  // 2. DOM-free purity in core/, data/, sim/
  const pureDirs = ['core', 'data', 'sim'].map((d) => join(GAME_ROOT, 'src', d));
  const forbiddenDomPattern = /\b(window|document|HTMLCanvasElement|CanvasRenderingContext2D|AudioContext|webkitAudioContext)\b/;
  const bareLocalStoragePattern = /(?<!globalThis\?\.)\blocalStorage\b/;

  for (const dir of pureDirs) {
    for (const file of collectFiles(dir)) {
      const text = readFileSync(file, 'utf8');
      assert.equal(forbiddenDomPattern.test(text), false, `Forbidden DOM/Audio ref in ${file}`);
      assert.equal(bareLocalStoragePattern.test(text), false, `Bare localStorage ref in ${file}`);
    }
  }

  // Ask V8 for the actual module graph, including static re-exports in the minified vendor bundle.
  const { files } = readGameTree(GAME_ROOT);
  const sources = files.filter(f => f.cls === 'source');
  const libraries = files.filter(f => f.cls === 'vendored');
  const js = files.filter(f => /\.m?js$/.test(f.path)).map(f => f.path);
  const moduleImports = JSON.parse(execFileSync(process.execPath, ['--experimental-vm-modules', '--no-warnings',
    '--input-type=module', '-e', `
      import { SourceTextModule } from 'node:vm';
      import { readFileSync } from 'node:fs';
      console.log(JSON.stringify(Object.fromEntries(process.argv.slice(1).map(path =>
        [path, new SourceTextModule(readFileSync(path, 'utf8')).dependencySpecifiers]))));
    `, ...js], { cwd: GAME_ROOT, encoding: 'utf8' }));
  assert.ok(libraries.some(f => f.path === 'vendor/three.module.min.js'));
  const bytes = sources.reduce((sum, f) => sum + f.bytes, 0);
  assert.ok(bytes <= 158_000, `Authored game source is ${bytes} bytes (source exceeds the 158,000-byte dossier text budget)`);
  for (const file of files) {
    if (file.cls === 'asset' || !/\.(?:m?js|html|css)$/.test(file.path)) continue;
    const source = readFileSync(join(GAME_ROOT, file.path), 'utf8');
    assert.doesNotMatch(source, /\beval\s*\(|\bnew\s+Function\s*\(/, file.path);
    if (file.cls === 'source') {
      assert.doesNotMatch(source.replaceAll('http://www.w3.org/2000/svg', ''), /https?:\/\/|['"`]\/\/[^/\s]|document\.cookie|serviceWorker/, file.path);
    }
    const refs = moduleImports[file.path] || [];
    if (file.path.endsWith('.html')) {
      for (const match of source.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/gi)) refs.push(match[1]);
    }
    if (file.path.endsWith('.css')) {
      for (const match of source.matchAll(/url\(\s*['"]?([^)'"]+)['"]?\s*\)/gi)) refs.push(match[1]);
    }
    for (const ref of refs) {
      if (ref.startsWith('data:') && !moduleImports[file.path]) continue;
      assert.doesNotMatch(ref, /^\/|^[\w+.-]+:/, `${file.path} → ${ref}`);
      if (moduleImports[file.path]) assert.match(ref, /^\.\.?\//, file.path);
      const dest = resolve(GAME_ROOT, dirname(file.path), ref);
      assert.ok(!relative(GAME_ROOT, dest).startsWith('..') && statSync(dest).isFile(), ref);
    }
  }

  // 4. Two-run node main.ts determinism & <= 1.5 MiB cap in tmpdir
  const out1 = mkdtempSync(join(tmpdir(), 'm1-dossier-1-'));
  const out2 = mkdtempSync(join(tmpdir(), 'm1-dossier-2-'));
  try {
    execFileSync(process.execPath, ['main.ts'], {
      cwd: REPO_ROOT,
      env: { ...process.env, MAKEFUN_OUTPUT_DIR: out1 },
      stdio: 'pipe',
    });
    execFileSync(process.execPath, ['main.ts'], {
      cwd: REPO_ROOT,
      env: { ...process.env, MAKEFUN_OUTPUT_DIR: out2 },
      stdio: 'pipe',
    });

    const buf1 = readFileSync(join(out1, 'dossier.json'));
    const buf2 = readFileSync(join(out2, 'dossier.json'));
    assert.equal(Buffer.compare(buf1, buf2), 0, 'two runs of main.ts must be byte-identical');
    assert.ok(buf1.byteLength <= 1_350_000, `dossier.json (${buf1.byteLength}) exceeds 1,350,000 bytes`);

    const parsed = JSON.parse(buf1.toString('utf8'));
    assert.equal(parsed.schema, 'makefun/dossier/v1');
    assert.doesNotMatch(parsed.text, /left out|lines not shown/);
    assert.ok(Buffer.byteLength(parsed.text) <= 158_000);
    assert.ok(parsed.text.includes(`Source files: ${sources.length} (${bytes} bytes)`));
    assert.ok(parsed.text.includes(`Vendored files: ${libraries.length} (${libraries.reduce((n, f) => n + f.bytes, 0)} bytes)`));
    for (const file of libraries) assert.ok(parsed.text.includes(`game/${file.path} (${file.bytes} bytes)`), file.path);
    for (const file of sources) {
      assert.ok(parsed.text.includes('### game/' + file.path + ' ('), file.path);
      assert.ok(parsed.text.includes(readFileSync(join(GAME_ROOT, file.path), 'utf8').trimEnd()), file.path);
    }
    for (const file of files.filter(f => f.cls === 'asset')) {
      assert.deepEqual(readFileSync(join(out1, 'game', file.path)), readFileSync(join(GAME_ROOT, file.path)));
    }
    assert.ok(statSync(join(out1, 'game', 'index.html')).isFile());
  } finally {
    rmSync(out1, { recursive: true, force: true });
    rmSync(out2, { recursive: true, force: true });
  }
});
