import test from 'node:test';
import assert from 'node:assert/strict';
import { DISPLAY_SPEED_SCALE } from '../game/src/data/cars.js';
import { createRaceEngine } from '../game/src/sim/raceEngine.js';
import { computeAiInput } from '../game/src/sim/aiController.js';
import { createCarState, stepCarPhysics } from '../game/src/sim/physics.js';
import { createChampionshipCup, CUP_CIRCUITS } from '../game/src/sim/championshipCup.js';
import { createSectorTiming } from '../game/src/sim/sectorTiming.js';
import { stepDrafting, stepGears, stepRoadFeatures } from '../game/src/sim/slipstreamAndElevation.js';

const dt = 1 / 60;

test('aligned drafting spans the timing stripe, takes 0.65 seconds and adds 14% maximum speed', () => {
  const car = createCarState({ s: 970, d: 0 }), rival = createCarState({ s: 45, d: 5 });
  car.speed = rival.speed = 410;
  for (let i = 0; i < 38; i++) stepDrafting([car, rival], 1000, dt);
  assert.ok(car.draftCharge > 0.97 && car.draftCharge < 1);
  stepDrafting([car, rival], 1000, dt);
  assert.equal(car.draftCharge, 1);
  assert.equal(rival.draftCharge, 0);
  rival.d = 55;
  stepDrafting([car, rival], 1000, dt);
  assert.equal(car.drafting, false);
  assert.ok(car.draftCharge < 1 && car.draftCharge > 0.95);
  const speed = charge => {
    const c = createCarState();
    c.draftCharge = charge;
    for (let tick = 0; tick < 600; tick++) stepCarPhysics(c, { throttle: 1 }, null, 'sunny', {}, dt);
    return c.speed;
  };
  assert.ok(Math.abs(speed(1) / speed(0) - 1.14) < 0.00001);
});

test('each circuit has banked asphalt, accessible boost zones and a ballistic crest with a clean landing', () => {
  for (const trackId of CUP_CIRCUITS) {
    const track = createRaceEngine({ trackId, mode: 'practice' }).trackModel;
    assert.equal(track.boostPads.length, 4);
    assert.ok(Math.abs(track.groundZ(track.totalLength) - track.groundZ(0)) < 1e-5);
    assert.ok(track.points.some(p => Math.abs(track.groundZ(p.s, 50) - track.groundZ(p.s, -50)) > 3));
    const car = createCarState();
    for (const pad of track.boostPads) {
      const gate = pad.s - pad.length / 2;
      Object.assign(car, { s: gate + 1, d: pad.d, padTimer: 0, boostTimer: 0 });
      stepRoadFeatures(car, track, gate - 1, dt);
      assert.ok(car.padTimer > 0 && car.boostTimer > 0);
      Object.assign(car, { s: gate - 1, padTimer: 0 });
      stepRoadFeatures(car, track, gate + 1, dt);
      assert.equal(car.padTimer, 0, 'reverse crossing');
    }
    Object.assign(car, { speed: 440, d: 0, s: track.rampS + 1, boostTimer: 0 });
    stepRoadFeatures(car, track, track.rampS - 1, dt);
    let peak = 0, ticks = 0;
    while (car.airborne && ticks++ < 120) {
      peak = Math.max(peak, car.z - car.groundZ);
      const s = car.s;
      car.s += car.speed * dt;
      car.trackIdx = Math.floor(car.s / track.ds) % track.points.length;
      car.angle = track.sampleAtS(car.s).angle;
      stepRoadFeatures(car, track, s, dt);
    }
    assert.ok(peak > 10 && ticks < 120, trackId);
    assert.equal(car.z, car.groundZ);
    assert.ok(car.landingTimer > 0 && car.boostTimer > 0);
  }
});

test('gear ratios cover six speeds with hysteresis and backfire on shifts in either direction', () => {
  const car = createCarState();
  for (const [kmh, gear] of [[20,1], [70,2], [125,3], [170,4], [276,5], [300,6], [281,6], [245,5]]) {
    const previous = car.gear;
    car.speed = kmh / DISPLAY_SPEED_SCALE;
    stepGears(car, dt);
    assert.equal(car.gear, gear);
    assert.ok(car.rpm >= 950 && car.rpm <= 9000);
    if (previous !== gear) assert.ok(car.shiftPop > 0);
  }
  for (let i = 0; i < 12; i++) stepGears(car, dt);
  assert.equal(car.shiftPop, 0);
});

test('sub-frame sectors sum to the lap time and distinguish outright best, personal improvement and slower splits', () => {
  const a = { totalProgress: 0 }, b = { totalProgress: 0 };
  const update = createSectorTiming([a, b], 300);
  a.totalProgress = 80; b.totalProgress = 110;
  update(1100);
  assert.equal(b.sector.color, 'purple');
  a.totalProgress = 110; b.totalProgress = 125;
  update(1700);
  assert.equal(a.sector.color, 'amber');
  assert.equal(a.sector.deltaMs, 500);
  a.totalProgress = 205; b.totalProgress = 193;
  update(2200);
  a.totalProgress = 305; a.lapStartTime = 3000; b.totalProgress = 250;
  update(3050);
  assert.equal(a.sectorLaps.length, 1);
  assert.ok(Math.abs(a.sectorLaps[0].reduce((x, y) => x + y, 0) - 3000) < 0.001);
  a.totalProgress = 400;
  update(4250);
  assert.equal(a.sector.color, 'green');
  assert.equal(a.sector.deltaMs, -250);
  a.totalProgress = 399;
  update(4260);
  a.totalProgress = 403;
  update(4300);
  assert.equal(a.sector.timeMs, 1250, 'oscillating around a gate cannot record it twice');
});

test('a three-circuit cup awards 25/18/15/12/10/8 + fastest lap, handles retries and crowns the champion', () => {
  const cup = createChampionshipCup();
  assert.equal(cup.complete, false);
  const aborted = createRaceEngine({ mode: 'championship', trackId: cup.trackId });
  cup.record(aborted.finishNow());
  assert.equal(cup.round, 1);
  assert.equal(cup.standings.length, 0);
  for (let i = 0; i < 3; i++) {
    assert.equal(cup.trackId, CUP_CIRCUITS[i]);
    assert.equal(cup.round, i + 1);
    const race = createRaceEngine({ mode: 'championship', trackId: cup.trackId, seed: 7 });
    assert.equal(race.racers.length, 6);
    race.skipCountdown();
    for (let f = 0; f < 7200 && race.phase !== 'finished'; f++) {
      race.step(dt, computeAiInput(race.playerCar, race.racers, race.powerups.hazards, race.trackModel, null, dt));
    }
    const result = race.getResultsSnapshot();
    assert.equal(result.mode, 'championship');
    assert.equal(result.sectorLaps.length, 3);
    result.sectorLaps.forEach((lap, index) => {
      const lapTime = result.rankings.find(row => row.isPlayer).lapTimes[index];
      assert.ok(Math.abs(lap.reduce((sum, t) => sum + t, 0) - lapTime) < 0.001);
    });
    const rows = cup.record(result);
    assert.equal(rows.reduce((n, r) => n + r.points, 0), 90 * (i + 1));
    for (const row of rows) {
      const rank = result.rankings.find(r => r.id === row.id).rank;
      assert.equal(row.lastPoints, [25,18,15,12,10,8][rank - 1] + (row.id === result.fastestLapId ? 2 : 0));
    }
    assert.equal(cup.record(result), rows);
  }
  assert.equal(cup.trackId, null);
  assert.equal(cup.complete, true);
  assert.equal(cup.trophy, ['GOLD CUP','SILVER CUP','BRONZE CUP'][cup.standings.findIndex(r => r.isPlayer)] ?? null);
});

test('Time Trial replaces its initial pace ghost with a real best lap including airborne height', () => {
  const race = createRaceEngine({ mode: 'time_trial', trackId: 'night_city' });
  race.skipCountdown();
  let airborneReplay = false;
  for (let tick = 0; tick < 7200 && race.phase !== 'finished'; tick++) {
    race.step(dt, computeAiInput(race.playerCar, race.racers, [], race.trackModel, null, dt));
    if (race.playerCar.lap > 1 && race.ghostSample?.air > 3) airborneReplay = true;
  }
  assert.ok(airborneReplay);
  const { ghostFrames, playerBestLapMs } = race.getResultsSnapshot();
  assert.ok(Math.abs(ghostFrames.at(-1).t - playerBestLapMs) < 0.001);
  assert.ok(ghostFrames.every(frame => Number.isFinite(frame.air)));
});
