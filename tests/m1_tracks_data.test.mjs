import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TAU,
  clamp,
  lerp,
  smoothstep,
  wrapAngle,
  angleDiff,
  lerpAngle,
  segmentsIntersect,
  polylineSelfIntersects,
  polylinesIntersect,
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

  const sanitized = sanitizeProfile({
    credits: -999,
    upgrades: { engine: 99, turbo: -2, tires: 3.8, nitro: 'bad' },
    bestLaps: { night_city: 42100, bad: -5 },
    selectedMode: 'invalid_mode',
    muted: 'nope',
  });
  assert.equal(sanitized.credits, 0);
  assert.deepEqual(sanitized.upgrades, { engine: 5, turbo: 0, tires: 3, nitro: 0 });
  assert.deepEqual(sanitized.bestLaps, { night_city: 42100 });
  assert.equal(sanitized.selectedMode, DEFAULT_PROFILE.selectedMode);
  assert.equal(sanitized.muted, false);

  const loaded = loadProfile();
  assert.equal(loaded.credits, DEFAULT_PROFILE.credits);
  saveProfile({ ...loaded, credits: 750 });
  assert.equal(loadProfile().credits, 750);
  resetProfile();
  assert.equal(loadProfile().credits, DEFAULT_PROFILE.credits);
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

  // 3. Zero external URLs & CSP hazards in game/
  const allGameFiles = collectFiles(GAME_ROOT);
  const urlOrCspPattern = /https?:\/\/|['"`]\/\/[^/\s]|\beval\s*\(|new\s+Function\s*\(|document\.cookie|serviceWorker/;
  for (const file of allGameFiles) {
    const text = readFileSync(file, 'utf8');
    assert.equal(urlOrCspPattern.test(text), false, `Forbidden external URL or CSP hazard in ${file}`);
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
    assert.ok(buf1.byteLength <= 1_572_864, `dossier.json (${buf1.byteLength}) exceeds 1.5 MiB`);

    const parsed = JSON.parse(buf1.toString('utf8'));
    assert.equal(parsed.schema, 'makefun/dossier/v1');
    assert.ok(statSync(join(out1, 'game', 'index.html')).isFile());
  } finally {
    rmSync(out1, { recursive: true, force: true });
    rmSync(out2, { recursive: true, force: true });
  }
});
