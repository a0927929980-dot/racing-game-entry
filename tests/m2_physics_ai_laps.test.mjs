import test from 'node:test';
import assert from 'node:assert/strict';

import { createRng } from '../game/src/core/rng.js';
import { TRACKS, getTrackDef } from '../game/src/data/tracks.js';
import { CARS } from '../game/src/data/cars.js';
import { ITEM_IDS } from '../game/src/data/items.js';
import { DEFAULT_UPGRADES } from '../game/src/data/upgrades.js';
import { createTrackModel } from '../game/src/sim/trackModel.js';
import {
  CAR_RADIUS,
  DRIFT_TIER_TIMES,
  NITRO_IGNITE_THRESHOLD,
  createCarState,
  resolveCarCollisions,
  stepCarPhysics,
} from '../game/src/sim/physics.js';
import {
  createGhostRecorder,
  getSectorIndex,
  rankRacers,
  sampleGhostAtTime,
  stepLapTracking,
} from '../game/src/sim/lapTracker.js';
import {
  AI_PERSONALITIES,
  AI_PERSONALITY_BY_ID,
  computeAiInput,
  getAiPersonality,
} from '../game/src/sim/aiController.js';

function assertFiniteCarState(car) {
  const numericKeys = [
    'x', 'y', 'vx', 'vy', 'angle', 'speed', 'steerAngle',
    'driftDir', 'driftTime', 'driftTier', 'driftScore', 'bankedDriftScore',
    'nitro', 'shieldTimer', 'phantomTimer', 'magnetTimer', 'spinTimer', 'slowTimer',
    'lap', 'maxSector', 'lapStartTime', 'totalProgress', 'rank', 'trackIdx', 's', 'd',
    'miniTurboTimer', 'miniTurboTier', 'boostTimer', 'slowMult', 'wobbleTimer', 'wallHitTimer',
    'visualSlipAngle',
  ];
  for (const key of numericKeys) {
    assert.equal(Number.isFinite(car[key]), true, `Expected finite ${key}, got ${car[key]}`);
  }
}

test('Suite 1 — Car Physics, 3-Tier Drift, Nitro, Weather, Offroad, Puddles & Collisions', () => {
  const nightTrack = createTrackModel(getTrackDef('night_city'));
  const desertTrack = createTrackModel(getTrackDef('desert_offroad'));
  const mountainTrack = createTrackModel(getTrackDef('rainy_mountain'));

  // 1.1 createCarState contract fields
  const initPt = nightTrack.sampleAtS(0, 0);
  const initCar = createCarState({
    id: 'p1',
    name: 'Player 1',
    isPlayer: true,
    carDefId: 'apex_gt',
    x: initPt.x,
    y: initPt.y,
    angle: initPt.angle,
    s: 0,
    d: 0,
    gridIndex: 0,
  });
  assert.equal(initCar.id, 'p1');
  assert.equal(initCar.isPlayer, true);
  assert.equal(initCar.nitro, 0);
  assert.equal(initCar.lap, 1);
  assert.equal(initCar.maxSector, 0);
  assert.deepEqual(initCar.lapTimes, []);
  assert.equal(initCar.bestLapMs, null);
  assert.equal(initCar.finished, false);
  assert.equal(initCar.finishTimeMs, null);
  assert.equal(initCar.activeItem, null);
  assertFiniteCarState(initCar);

  // 1.2 3-tier drift state machine + mini-turbo + drift_86 bonus
  const startDrift = nightTrack.sampleAtS(400, 0);
  const driftCar = createCarState({
    id: 'drift_apex',
    carDefId: 'apex_gt',
    x: startDrift.x,
    y: startDrift.y,
    angle: startDrift.angle,
    s: 400,
  });
  const drift86 = createCarState({
    id: 'drift_86_car',
    carDefId: 'drift_86',
    x: startDrift.x,
    y: startDrift.y,
    angle: startDrift.angle,
    s: 400,
  });

  const dt = 1 / 60;
  // Accelerate straight to > 55% maxSpeed (no track barrier interference, pass null track)
  for (let i = 0; i < 120; i++) {
    stepCarPhysics(driftCar, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
    stepCarPhysics(drift86, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
  }
  assert.ok(driftCar.speed > 495 * 0.55);

  const seenTiers = new Set();
  // Hold drift for 2.2s (132 ticks)
  for (let i = 0; i < 132; i++) {
    stepCarPhysics(driftCar, { throttle: 1, brake: 0, steer: 1, drift: true, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
    stepCarPhysics(drift86, { throttle: 1, brake: 0, steer: 1, drift: true, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
    if (driftCar.drifting) {
      seenTiers.add(driftCar.driftTier);
    }
  }
  assert.equal(driftCar.drifting, true);
  assert.ok(seenTiers.has(1) && seenTiers.has(2) && seenTiers.has(3), `Expected tiers 1,2,3; saw ${[...seenTiers]}`);
  assert.ok(driftCar.driftScore > 0);
  assert.ok(driftCar.driftTime >= DRIFT_TIER_TIMES[2]);

  // Clean release -> banks driftScore, awards nitro & triggers mini-turbo
  stepCarPhysics(driftCar, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
  stepCarPhysics(drift86, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
  assert.equal(driftCar.drifting, false);
  assert.equal(driftCar.driftScore, 0);
  assert.ok(driftCar.bankedDriftScore > 0);
  assert.ok(driftCar.nitro > 30);
  assert.equal(driftCar.miniTurboTier, 3);
  assert.ok(driftCar.miniTurboTimer > 1.0);
  assert.ok(drift86.bankedDriftScore > driftCar.bankedDriftScore, 'drift_86 should bank more drift score than apex_gt');
  assert.ok(drift86.nitro > driftCar.nitro, 'drift_86 should earn more drift nitro than apex_gt');

  // Step mini-turbo straight and verify speed exceeds base maxSpeed
  for (let i = 0; i < 20; i++) {
    stepCarPhysics(driftCar, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
  }
  assert.ok(driftCar.speed > 495, `Expected mini-turbo speed > 495, got ${driftCar.speed}`);

  // 1.3 Wall collision cancels unbanked drift and clamps |d| <= halfOuter + 6 with 0 s-jumps
  const halfOuterMountain = mountainTrack.width * 0.5 + mountainTrack.curbWidth;
  const wallPt = mountainTrack.sampleAtS(500, halfOuterMountain + 2);
  const wallCar = createCarState({
    id: 'wall_car',
    carDefId: 'apex_gt',
    x: wallPt.x,
    y: wallPt.y,
    angle: wallPt.angle + 0.45,
    s: 500,
    d: halfOuterMountain + 2,
  });
  wallCar.vx = Math.cos(wallCar.angle) * 320;
  wallCar.vy = Math.sin(wallCar.angle) * 320;
  wallCar.speed = 320;
  wallCar.drifting = true;
  wallCar.driftDir = 1;
  wallCar.driftTime = 1.3;
  wallCar.driftTier = 2;
  wallCar.driftScore = 250;
  wallCar.bankedDriftScore = 100;

  let prevWallS = wallCar.s;
  for (let i = 0; i < 15; i++) {
    stepCarPhysics(wallCar, { throttle: 1, brake: 0, steer: 0.4, drift: true, nitro: false }, mountainTrack, 'rain', DEFAULT_UPGRADES, dt);
    assert.ok(Math.abs(wallCar.d) <= halfOuterMountain + 6 + 1e-6, `Exceeded outer barrier: d=${wallCar.d}`);
    const ds = Math.abs(wallCar.s - prevWallS);
    assert.ok(ds < 300 || ds > mountainTrack.totalLength - 300, `Unexpected s jump: ${prevWallS} -> ${wallCar.s}`);
    prevWallS = wallCar.s;
  }
  assert.equal(wallCar.drifting, false);
  assert.equal(wallCar.driftScore, 0);
  assert.equal(wallCar.bankedDriftScore, 100);

  // 1.4 Nitro ignition threshold, speed boost & iron_bull burn efficiency
  const lowNitro = createCarState({ id: 'low_n', carDefId: 'apex_gt' });
  lowNitro.nitro = NITRO_IGNITE_THRESHOLD - 5;
  stepCarPhysics(lowNitro, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: true }, null, 'sunny', DEFAULT_UPGRADES, dt);
  assert.equal(lowNitro.nitroActive, false);

  const apexNitro = createCarState({ id: 'apex_n', carDefId: 'apex_gt' });
  const apexBase = createCarState({ id: 'apex_base', carDefId: 'apex_gt' });
  const bullNitro = createCarState({ id: 'bull_n', carDefId: 'iron_bull' });
  apexNitro.nitro = 80;
  bullNitro.nitro = 80;

  for (let i = 0; i < 60; i++) {
    stepCarPhysics(apexNitro, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: true }, null, 'sunny', DEFAULT_UPGRADES, dt);
    stepCarPhysics(apexBase, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
    stepCarPhysics(bullNitro, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: true }, null, 'sunny', DEFAULT_UPGRADES, dt);
  }
  assert.equal(apexNitro.nitroActive, true);
  assert.ok(apexNitro.speed > apexBase.speed * 1.15);
  assert.ok(bullNitro.nitro > apexNitro.nitro, 'iron_bull must burn nitro slower than apex_gt');

  for (let i = 0; i < 120; i++) {
    stepCarPhysics(apexNitro, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: true }, null, 'sunny', DEFAULT_UPGRADES, dt);
    if (apexNitro.nitro < 5) apexNitro.nitro = 80;
  }
  assert.ok(apexNitro.speed > 495 * 1.22 && apexNitro.speed <= 495 * 1.35);

  // 1.5 Weather grip (rain vs sunny)
  const sunnyTurn = createCarState({ id: 'sunny_t', carDefId: 'apex_gt', x: 0, y: 0, angle: 0 });
  const rainTurn = createCarState({ id: 'rain_t', carDefId: 'apex_gt', x: 0, y: 0, angle: 0 });
  sunnyTurn.vx = 380; sunnyTurn.speed = 380;
  rainTurn.vx = 380; rainTurn.speed = 380;
  for (let i = 0; i < 20; i++) {
    stepCarPhysics(sunnyTurn, { throttle: 1, brake: 0, steer: 0.9, drift: false, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
    stepCarPhysics(rainTurn, { throttle: 1, brake: 0, steer: 0.9, drift: false, nitro: false }, null, 'rain', DEFAULT_UPGRADES, dt);
  }
  const latVelSunny = Math.abs(-Math.sin(sunnyTurn.angle) * sunnyTurn.vx + Math.cos(sunnyTurn.angle) * sunnyTurn.vy);
  const latVelRain = Math.abs(-Math.sin(rainTurn.angle) * rainTurn.vx + Math.cos(rainTurn.angle) * rainTurn.vy);
  assert.ok(latVelRain > latVelSunny, `Rain should produce larger lateral slip (${latVelRain}) than sunny (${latVelSunny})`);

  // 1.6 Puddles: rainy_mountain (rainOnly: false) active in sunny; night_city (rainOnly: true) active only in rain
  const mPuddle = mountainTrack.puddles[0];
  const pCarMountain = createCarState({ id: 'pm', x: mPuddle.x, y: mPuddle.y, angle: 0 });
  stepCarPhysics(pCarMountain, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, mountainTrack, 'sunny', DEFAULT_UPGRADES, dt);
  assert.equal(pCarMountain.inPuddle, true);
  assert.equal(pCarMountain.surface, 'puddle');

  const nPuddle = nightTrack.puddles[0];
  const pCarNightDry = createCarState({ id: 'pnd', x: nPuddle.x, y: nPuddle.y, angle: 0 });
  stepCarPhysics(pCarNightDry, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, nightTrack, 'night', DEFAULT_UPGRADES, dt);
  assert.equal(pCarNightDry.inPuddle, false);

  const pCarNightRain = createCarState({ id: 'pnr', x: nPuddle.x, y: nPuddle.y, angle: 0 });
  stepCarPhysics(pCarNightRain, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, nightTrack, 'rain', DEFAULT_UPGRADES, dt);
  assert.equal(pCarNightRain.inPuddle, true);
  assert.equal(pCarNightRain.weather, 'rain');

  // 1.7 Offroad penalty & dune_ranger trait (inside offroad shoulder d = halfOuter + 3)
  const desertHalfOuter = desertTrack.width * 0.5 + desertTrack.curbWidth;
  const offStart = desertTrack.sampleAtS(100, desertHalfOuter + 3);
  const duneCar = createCarState({ id: 'dune', carDefId: 'dune_ranger', x: offStart.x, y: offStart.y, angle: offStart.angle, s: 100, d: desertHalfOuter + 3 });
  const apexOff = createCarState({ id: 'apex_off', carDefId: 'apex_gt', x: offStart.x, y: offStart.y, angle: offStart.angle, s: 100, d: desertHalfOuter + 3 });
  for (let i = 0; i < 120; i++) {
    for (const c of [duneCar, apexOff]) {
      const targetPt = desertTrack.sampleAtS(c.s + 80, desertHalfOuter + 3);
      const err = Math.atan2(targetPt.y - c.y, targetPt.x - c.x) - c.angle;
      const wrappedErr = Math.atan2(Math.sin(err), Math.cos(err));
      stepCarPhysics(c, { throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, wrappedErr * 2)), drift: false, nitro: false }, desertTrack, 'sunny', DEFAULT_UPGRADES, dt);
    }
  }
  assert.equal(duneCar.surface, 'offroad');
  assert.equal(apexOff.surface, 'offroad');
  assert.ok(duneCar.speed > apexOff.speed + 50, `dune_ranger (${duneCar.speed}) should outrun apex_gt (${apexOff.speed}) offroad`);

  // 1.8 resolveCarCollisions (mass weighting & phantomTimer)
  const heavy = createCarState({ id: 'bull', carDefId: 'iron_bull', x: 100, y: 100 });
  const light = createCarState({ id: 'd86', carDefId: 'drift_86', x: 110, y: 100 });
  heavy.vx = 100;
  light.vx = -50;
  resolveCarCollisions([heavy, light]);
  const distSep = Math.hypot(light.x - heavy.x, light.y - heavy.y);
  assert.ok(distSep >= CAR_RADIUS * 2 - 1e-4);
  const heavyMoved = Math.abs(heavy.x - 100);
  const lightMoved = Math.abs(light.x - 110);
  assert.ok(heavyMoved < lightMoved, `Heavier iron_bull (${heavyMoved}) must move less than drift_86 (${lightMoved})`);

  const pA = createCarState({ id: 'pa', x: 200, y: 200 });
  const pB = createCarState({ id: 'pb', x: 205, y: 200 });
  pA.phantomTimer = 2.0;
  resolveCarCollisions([pA, pB]);
  assert.equal(pA.x, 200);
  assert.equal(pB.x, 205);

  // 1.9 Hostile / NaN / Symbol / __proto__ guards
  const badCar = createCarState({ id: 'bad', carDefId: '__proto__' });
  assert.equal(badCar.carDefId, 'apex_gt');
  const protoUpgrades = Object.create({ engine: 5, turbo: 5, tires: 5, nitro: 5 });
  const cleanCar = createCarState({ id: 'clean', carDefId: 'apex_gt' });
  const symInput = { throttle: NaN, brake: Infinity, steer: Symbol('bad'), drift: 'yes', nitro: 1 };
  for (const badDt of [NaN, -1, 5, Infinity]) {
    stepCarPhysics(badCar, symInput, nightTrack, 'invalid', protoUpgrades, badDt);
    assertFiniteCarState(badCar);
  }
  // Wait: put back cleanCar vs badCar check before 1.10!
  stepCarPhysics(cleanCar, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
  stepCarPhysics(badCar, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', protoUpgrades, dt);
  assert.ok(Math.abs(badCar.speed - cleanCar.speed) < 1e-6, 'Inherited prototype upgrades must be ignored');

  // 1.10 phantom_ev instant torque & upgrade scaling
  const evCar = createCarState({ id: 'ev', carDefId: 'phantom_ev' });
  const stdCar = createCarState({ id: 'std', carDefId: 'apex_gt' });
  const maxUpCar = createCarState({ id: 'up', carDefId: 'apex_gt' });
  const maxUpgrades = { engine: 5, turbo: 5, tires: 5, nitro: 5 };
  for (let i = 0; i < 30; i++) {
    stepCarPhysics(evCar, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
    stepCarPhysics(stdCar, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', DEFAULT_UPGRADES, dt);
    stepCarPhysics(maxUpCar, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false }, null, 'sunny', maxUpgrades, dt);
  }
  assert.ok(evCar.speed > stdCar.speed + 40, `phantom_ev (${evCar.speed}) should launch faster than apex_gt (${stdCar.speed})`);
  assert.ok(maxUpCar.speed > stdCar.speed, `Upgraded apex_gt (${maxUpCar.speed}) should out-accelerate stock (${stdCar.speed})`);
});

test('Suite 2 — Anti-Cheat Lap Tracker, Pre-Start Grid, Ranking & Ghost Interpolation', () => {
  const track = createTrackModel(getTrackDef('night_city'));
  const L = track.totalLength;

  // 2.1 Pre-start grid behind s = 0 on all 3 tracks
  for (const tDef of TRACKS) {
    const tm = createTrackModel(tDef);
    const len = tm.totalLength;
    const gridCars = [0, 1, 2, 3, 4, 5].map((i) =>
      createCarState({ id: `g${i}`, s: len - 35 - i * 45, gridIndex: i }),
    );
    const ranks = stepLapTracking(gridCars, tm, 16, 3);
    assert.deepEqual(ranks.map((c) => c.id), ['g0', 'g1', 'g2', 'g3', 'g4', 'g5']);
    assert.deepEqual(ranks.map((c) => c.rank), [1, 2, 3, 4, 5, 6]);
    assert.ok(gridCars[0].totalProgress < 0 && gridCars[0].totalProgress > gridCars[1].totalProgress);

    // Crossing s = 0 forward keeps lap === 1 and strictly increases totalProgress
    const prevProg = gridCars[0].totalProgress;
    gridCars[0].s = 5;
    stepLapTracking(gridCars, tm, 500, 3);
    assert.equal(gridCars[0].lap, 1);
    assert.equal(gridCars[0].lapTimes.length, 0);
    assert.equal(gridCars[0].maxSector, 0);
    assert.ok(gridCars[0].totalProgress > prevProg);
  }

  // 2.2 Valid 4-sector 3-lap progression + sub-step crossing tie-breaking
  const r1 = createCarState({ id: 'r1', isPlayer: true, s: 10 });
  const r2 = createCarState({ id: 'r2', s: 10 });
  const ghost = createGhostRecorder({ sampleIntervalMs: 50 });
  let tMs = 0;
  stepLapTracking([r1, r2], track, tMs, 3, ghost);
  for (let lap = 0; lap < 3; lap++) {
    for (const frac of [0.26, 0.51, 0.76]) {
      tMs += 2500;
      r1.s = L * frac;
      r2.s = L * frac;
      stepLapTracking([r1, r2], track, tMs, 3, ghost);
    }
    tMs += 2500;
    // Both cross on same tick; r1 further past start line (closer to s=0 earlier? Wait: prevS = 0.76*L, r1 is at s=80, r2 is at s=20 -> r1 crossed earlier!)
    r1.s = 80;
    r2.s = 20;
    stepLapTracking([r1, r2], track, tMs, 3, ghost);
  }
  assert.equal(r1.finished, true);
  assert.equal(r2.finished, true);
  assert.equal(r1.lap, 3);
  assert.equal(r1.lapTimes.length, 3);
  assert.equal(r1.bestLapMs, Math.min(...r1.lapTimes));
  const sumLaps = r1.lapTimes.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sumLaps - r1.finishTimeMs) < 1e-6);
  assert.ok(r1.finishTimeMs < r2.finishTimeMs, 'Sub-step crossing must give r1 earlier finishTimeMs');
  assert.deepEqual(rankRacers([r2, r1]).map((c) => c.id), ['r1', 'r2']);

  // 2.3 Anti-cheat: reverse crossing rejected
  const revCar = createCarState({ id: 'rev', s: 25 });
  stepLapTracking([revCar], track, 0, 3);
  revCar.s = L - 25;
  stepLapTracking([revCar], track, 100, 3);
  assert.ok(revCar.totalProgress < 0, `Reverse crossing must drop totalProgress < 0, got ${revCar.totalProgress}`);
  revCar.s = 25;
  stepLapTracking([revCar], track, 200, 3);
  assert.equal(revCar.lap, 1);
  assert.equal(revCar.lapTimes.length, 0);

  // 2.4 Anti-cheat: shortcut skipping rejected
  for (const seq of [
    [0.52, 0.78, 0.02], // skip sector 1
    [0.78, 0.02],       // skip sectors 1, 2
    [0.27, 0.52, 0.02], // skip sector 3
    [0.27, 0.02, 0.78, 0.02], // partial + reverse
  ]) {
    const cheat = createCarState({ id: 'cheat', s: 10 });
    stepLapTracking([cheat], track, 0, 3);
    for (let k = 0; k < seq.length; k++) {
      cheat.s = L * seq[k];
      stepLapTracking([cheat], track, (k + 1) * 1000, 3);
    }
    assert.equal(cheat.lap, 1, `Shortcut sequence ${seq} must not advance lap`);
    assert.equal(cheat.lapTimes.length, 0);
  }
  const capCar = createCarState({ id: 'cap', s: 10 });
  stepLapTracking([capCar], track, 0, 3);
  capCar.s = L * 0.6;
  stepLapTracking([capCar], track, 100, 3);
  assert.ok(capCar.totalProgress < 0.25 * L);

  // 2.5 Finished vs unfinished ranking preservation + Free Practice Infinity + guards
  const winner = createCarState({ id: 'win', s: 10 });
  winner.finished = true;
  winner.finishTimeMs = 40000;
  winner.totalProgress = 3 * L;
  const secondFin = createCarState({ id: 'fin2', s: 20 });
  secondFin.finished = true;
  secondFin.finishTimeMs = 41000;
  secondFin.totalProgress = 3 * L;
  const trailing = createCarState({ id: 'trail', s: L - 10 });
  trailing.lap = 3;
  trailing.maxSector = 3;
  trailing.totalProgress = 2 * L + (L - 10);
  assert.deepEqual(rankRacers([trailing, secondFin, winner]).map((c) => c.id), ['win', 'fin2', 'trail']);

  // Free Practice totalLaps = Infinity
  const prac = createCarState({ id: 'prac', s: 10 });
  stepLapTracking([prac], track, 0, Infinity);
  for (let lap = 0; lap < 4; lap++) {
    for (const frac of [0.26, 0.51, 0.76, 0.01]) {
      tMs += 1000;
      prac.s = L * frac;
      stepLapTracking([prac], track, tMs, Infinity);
    }
  }
  assert.equal(prac.lap, 5);
  assert.equal(prac.finished, false);
  assert.equal(prac.lapTimes.length, 4);

  // Ghost wraparound interpolation across PI/-PI and s=L->0
  const gRec = createGhostRecorder({ sampleIntervalMs: 10 });
  const gc = createCarState({ id: 'gc', x: 0, y: 0, angle: Math.PI - 0.1, s: L - 20, speed: 300 });
  gRec.record(gc, 0);
  gc.x = 40;
  gc.y = 10;
  gc.angle = -Math.PI + 0.1;
  gc.s = 20;
  gc.speed = 320;
  gRec.record(gc, 100);
  const gMid = sampleGhostAtTime(gRec.getFrames(), 50, L);
  assert.ok(gMid !== null);
  assert.ok(Math.abs(gMid.x - 20) < 1e-6);
  assert.ok(Math.abs(Math.abs(gMid.angle) - Math.PI) < 1e-3);
  assert.ok(gMid.s < 1e-6 || Math.abs(gMid.s - L) < 1e-6);

  // Guard checks
  assert.deepEqual(stepLapTracking([], track, 0, 3), []);
  assert.equal(getSectorIndex(NaN, L), 0);
  const badLapCar = createCarState({ id: 'badlap', s: NaN });
  assert.doesNotThrow(() => stepLapTracking([badLapCar], track, -50, 'bad'));
  assert.equal(Number.isFinite(badLapCar.totalProgress), true);
});

test('Suite 3 — Full 6-Car 3-Lap Simulated Races on All 3 Tracks & Seeded Determinism', () => {
  function runRace(trackDef, seed) {
    const track = createTrackModel(trackDef);
    const rng = createRng(seed);
    const racers = CARS.map((carDef, i) => {
      const gridS = track.totalLength - 45 - i * 52;
      const gridD = i % 2 === 0 ? -24 : 24;
      const pt = track.sampleAtS(gridS, gridD);
      const car = createCarState({
        id: `ai_${i}`,
        name: carDef.name,
        isPlayer: false,
        carDefId: carDef.id,
        x: pt.x,
        y: pt.y,
        angle: pt.angle,
        s: gridS,
        d: gridD,
        gridIndex: i,
        weather: track.defaultWeather,
      });
      car.aiTier = i % AI_PERSONALITIES.length;
      return car;
    });

    const dt = 1 / 60;
    const maxTicks = 120 * 60;
    let rankings = racers;
    let elapsedMs = 0;

    for (let tick = 0; tick < maxTicks; tick++) {
      for (let i = 0; i < racers.length; i++) {
        const car = racers[i];
        const aiIn = computeAiInput(car, racers, null, track, rng, dt);
        stepCarPhysics(car, aiIn, track, track.defaultWeather, DEFAULT_UPGRADES, dt);
      }
      resolveCarCollisions(racers);
      elapsedMs = (tick + 1) * (dt * 1000);
      rankings = stepLapTracking(racers, track, elapsedMs, 3);
      if (racers.every((c) => c.finished)) break;
    }
    return { racers, rankings };
  }

  for (const trackDef of TRACKS) {
    const { racers, rankings } = runRace(trackDef, 2026);
    let totalBankedDrift = 0;
    for (const car of racers) {
      assertFiniteCarState(car);
      assert.equal(car.finished, true, `${car.id} (${car.carDefId}) failed to finish 3 laps <120s on ${trackDef.id} (lap=${car.lap}, maxSector=${car.maxSector}, s=${car.s.toFixed(1)})`);
      assert.equal(car.lapTimes.length, 3);
      assert.equal(car.bestLapMs, Math.min(...car.lapTimes));
      for (const lt of car.lapTimes) {
        assert.ok(lt > 5000 && lt < 45000, `Unexpected lap time ${lt} ms on ${trackDef.id}`);
      }
      totalBankedDrift += car.bankedDriftScore;
    }
    assert.ok(totalBankedDrift > 0, `Expected AI cars to bank drift points on ${trackDef.id}`);
    assert.deepEqual(rankings.map((c) => c.rank), [1, 2, 3, 4, 5, 6]);
    for (let i = 1; i < rankings.length; i++) {
      assert.ok(rankings[i - 1].finishTimeMs <= rankings[i].finishTimeMs);
    }
  }

  // Seeded determinism
  const runA = runRace(getTrackDef('night_city'), 2026);
  const runB = runRace(getTrackDef('night_city'), 2026);
  for (let i = 0; i < 6; i++) {
    assert.equal(runA.racers[i].finishTimeMs, runB.racers[i].finishTimeMs);
    assert.deepEqual(runA.racers[i].lapTimes, runB.racers[i].lapTimes);
    assert.equal(runA.racers[i].x, runB.racers[i].x);
    assert.equal(runA.racers[i].y, runB.racers[i].y);
  }
});

test('Suite 4 — AI Personalities, Avoidance, Overtake, Off-Track Recovery & 8-Item Triggers', () => {
  const track = createTrackModel(getTrackDef('night_city'));

  // 4.1 5 distinct personalities & aggressive vs rookie nitro divergence
  assert.equal(AI_PERSONALITIES.length, 5);
  assert.equal(Object.keys(AI_PERSONALITY_BY_ID).length, 5);
  const ptStraight = track.sampleAtS(100, 0);
  const aggCar = createCarState({ id: 'ai_agg', x: ptStraight.x, y: ptStraight.y, angle: ptStraight.angle, s: 100 });
  aggCar.aiProfile = 'aggressive';
  aggCar.nitro = 28;
  aggCar.speed = 320;
  const rookCar = createCarState({ id: 'ai_rook', x: ptStraight.x, y: ptStraight.y, angle: ptStraight.angle, s: 100 });
  rookCar.aiProfile = 'rookie';
  rookCar.nitro = 28;
  rookCar.speed = 320;
  assert.equal(getAiPersonality(aggCar).id, 'aggressive');
  const aggIn = computeAiInput(aggCar, [aggCar], null, track, null, 1 / 60);
  const rookIn = computeAiInput(rookCar, [rookCar], null, track, null, 1 / 60);
  assert.equal(aggIn.nitro, true);
  assert.equal(rookIn.nitro, false);

  // 4.2 Hazard avoidance & phantom bypass
  const selfHaz = createCarState({ id: 'self_h', x: ptStraight.x, y: ptStraight.y, angle: ptStraight.angle, s: 100, d: 0 });
  selfHaz.speed = 300;
  const hazPt = track.sampleAtS(155, 0);
  const hazards = [{ type: 'banana', x: hazPt.x, y: hazPt.y, s: 155, d: 0, radius: 22 }];
  const dodgeIn = computeAiInput(selfHaz, [selfHaz], hazards, track, null, 1 / 60);
  assert.ok(Math.abs(dodgeIn.steer) > 0.05, `Expected non-zero dodge steer, got ${dodgeIn.steer}`);

  selfHaz.phantomTimer = 2.0;
  const phantomIn = computeAiInput(selfHaz, [selfHaz], hazards, track, null, 1 / 60);
  assert.ok(Math.abs(phantomIn.steer) < Math.abs(dodgeIn.steer));

  // 4.2b rainOnly puddle avoidance consistency (night_city puddle avoided in 'rain', ignored in 'sunny')
  const nPud = nightTrackPuddle();
  function nightTrackPuddle() {
    return track.puddles[0];
  }
  const pudApproach = track.sampleAtS(nPud.s - 60, nPud.d);
  const pudDryCar = createCarState({ id: 'pud_dry', x: pudApproach.x, y: pudApproach.y, angle: pudApproach.angle, s: nPud.s - 60, d: nPud.d, weather: 'sunny' });
  const pudRainCar = createCarState({ id: 'pud_rain', x: pudApproach.x, y: pudApproach.y, angle: pudApproach.angle, s: nPud.s - 60, d: nPud.d, weather: 'rain' });
  pudDryCar.speed = 300;
  pudRainCar.speed = 300;
  const dryIn = computeAiInput(pudDryCar, [pudDryCar], null, track, null, 1 / 60);
  const rainIn = computeAiInput(pudRainCar, [pudRainCar], null, track, null, 1 / 60);
  assert.ok(Math.abs(rainIn.steer) > Math.abs(dryIn.steer) + 0.05, `AI should dodge rainOnly puddle in rain (${rainIn.steer}) vs dry (${dryIn.steer})`);

  // 4.3 Overtaking bias
  const overtakeSelf = createCarState({ id: 'ot_self', x: ptStraight.x, y: ptStraight.y, angle: ptStraight.angle, s: 100, d: 0 });
  overtakeSelf.speed = 400;
  const slowPt = track.sampleAtS(175, 0);
  const slowAhead = createCarState({ id: 'ot_slow', x: slowPt.x, y: slowPt.y, angle: slowPt.angle, s: 175, d: 0 });
  slowAhead.speed = 200;
  const otIn = computeAiInput(overtakeSelf, [overtakeSelf, slowAhead], null, track, null, 1 / 60);
  assert.ok(Math.abs(otIn.steer) > 0.05, `Expected overtake steer offset, got ${otIn.steer}`);

  // 4.4 Off-track recovery
  const offPt = track.sampleAtS(100, track.width * 0.5 + 45);
  const offCar = createCarState({
    id: 'off_rec',
    x: offPt.x,
    y: offPt.y,
    angle: offPt.angle,
    s: 100,
    d: track.width * 0.5 + 45,
  });
  offCar.speed = 220;
  offCar.nitro = 80;
  const offIn = computeAiInput(offCar, [offCar], null, track, null, 1 / 60);
  assert.equal(offIn.drift, false);
  assert.equal(offIn.nitro, false);
  assert.ok(offIn.steer < -0.1, `Expected steering inward (negative steer for +d), got ${offIn.steer}`);

  // 4.5 All 8 item tactical triggers + negative checks
  const aheadPt = track.sampleAtS(260, 0);
  const aheadRival = createCarState({ id: 'ahead_r', x: aheadPt.x, y: aheadPt.y, angle: aheadPt.angle, s: 260, d: 0 });
  const behindPt = track.sampleAtS(40, 0);
  const behindRival = createCarState({ id: 'behind_r', x: behindPt.x, y: behindPt.y, angle: behindPt.angle, s: 40, d: 0 });
  const nearPt = track.sampleAtS(140, 20);
  const nearRival = createCarState({ id: 'near_r', x: nearPt.x, y: nearPt.y, angle: nearPt.angle, s: 140, d: 20 });

  for (const itemId of ITEM_IDS) {
    const actor = createCarState({ id: `item_${itemId}`, x: ptStraight.x, y: ptStraight.y, angle: ptStraight.angle, s: 100, d: 0 });
    actor.speed = 320;
    actor.activeItem = itemId;
    const rivals =
      itemId === 'banana' || itemId === 'oil'
        ? [actor, behindRival]
        : itemId === 'emp' || itemId === 'shield' || itemId === 'phantom'
          ? [actor, nearRival]
          : [actor, aheadRival];
    const res = computeAiInput(actor, rivals, null, track, null, 1 / 60);
    assert.equal(res.useItem, true, `Expected useItem=true for ${itemId}`);
  }

  const soloEmp = createCarState({ id: 'solo_emp', x: ptStraight.x, y: ptStraight.y, angle: ptStraight.angle, s: 100 });
  soloEmp.activeItem = 'emp';
  soloEmp.speed = 300;
  assert.equal(computeAiInput(soloEmp, [soloEmp], null, track, null, 1 / 60).useItem, false);

  const soloBanana = createCarState({ id: 'solo_ban', x: ptStraight.x, y: ptStraight.y, angle: ptStraight.angle, s: 100 });
  soloBanana.activeItem = 'banana';
  soloBanana.speed = 300;
  assert.equal(computeAiInput(soloBanana, [soloBanana], null, track, null, 1 / 60).useItem, false);

  // 4.6 Hostile input guard
  const neutral = computeAiInput(null, null, null, track, null, NaN);
  assert.deepEqual(neutral, { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false, useItem: false });
  const nanCar = createCarState({ id: 'nan_ai' });
  nanCar.x = NaN;
  const nanOut = computeAiInput(nanCar, [nanCar], null, track, null, 1 / 60);
  assert.equal(Number.isFinite(nanOut.throttle) && Number.isFinite(nanOut.brake) && Number.isFinite(nanOut.steer), true);
});
