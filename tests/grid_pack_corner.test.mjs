import test from 'node:test';
import assert from 'node:assert/strict';
import { createRaceEngine } from '../game/src/sim/raceEngine.js';
import { computeAiInput } from '../game/src/sim/aiController.js';
import { createCarState, stepCarPhysics } from '../game/src/sim/physics.js';
import { getGridSlot } from '../game/src/sim/startGridLaunch.js';

const dt = 1 / 60;

test('grid lights, slots and timed throttle distinguish a perfect launch from over-revving', () => {
  for (const timed of [false, true]) {
    const race = createRaceEngine({ trackId: 'night_city' });
    for (const car of race.racers) {
      const { s, d } = getGridSlot(race.trackModel, car.gridIndex);
      assert.ok(s < race.trackModel.totalLength);
      assert.deepEqual([car.s, car.d], [s, d]);
    }
    const observed = new Set();
    for (let tick = 0; race.phase === 'countdown'; tick++) {
      observed.add(race.getHudSnapshot().launchLights);
      race.step(dt, { throttle: timed ? Number(tick >= 99) : 1 });
      assert.ok(tick < 160);
    }
    assert.deepEqual([...observed], [1, 2, 3, 4, 5]);
    assert.equal(race.getHudSnapshot().perfectLaunch, timed);
    assert.equal(race.playerCar.boostTimer > 0, timed);
    assert.equal(race.playerCar.speed > 100, timed);
  }
});

test('a racer pinned into the wall can rejoin even while its wheels spin', () => {
  const race = createRaceEngine({ trackId: 'rainy_mountain' });
  const track = race.trackModel, s = 4520, d = track.width / 2 + track.curbWidth;
  const start = track.sampleAtS(s, d);
  const stuck = createCarState({ ...start, s, d, angle: start.angle + Math.PI });
  stuck.speed = 260;
  stuck.spinTimer = 3;
  for (let tick = 0; tick < 210; tick++) {
    const input = computeAiInput(stuck, [stuck], [], track, null, dt);
    if (tick >= 72) stepCarPhysics(stuck, input, track, 'rain', {}, dt);
  }
  assert.ok(stuck.s > s + 250);
  assert.ok(Math.abs(stuck.d) < track.width / 2);
  assert.equal(stuck.spinTimer, 0);
});

test('a deliberate brake application before a hairpin arms a clean exit boost', () => {
  const track = createRaceEngine({ trackId: 'rainy_mountain', mode: 'practice' }).trackModel;
  const apex = track.points.reduce((best, p) => Math.abs(p.curvature) > Math.abs(best.curvature) ? p : best);
  for (const brake of [0, 0.6]) {
    const s = apex.s - 95;
    const approach = track.sampleAtS(s);
    const car = createCarState({ ...approach, s });
    car.speed = 300;
    car.vx = 300 * approach.tx;
    car.vy = 300 * approach.ty;
    stepCarPhysics(car, { throttle: 1, brake }, track, 'rain', {}, dt);
    assert.equal(car.cornerSetup > 0, brake > 0);
    const exit = track.sampleAtS(apex.s);
    Object.assign(car, { x: exit.x, y: exit.y, s: apex.s, angle: exit.angle, vx: exit.tx * 300, vy: exit.ty * 300 });
    stepCarPhysics(car, { throttle: 1 }, track, 'rain', {}, dt);
    assert.equal(car.cornerEntryBonus > 0, brake > 0);
    assert.equal(car.speed > 330, brake > 0);
  }
});

test('all six lap times are measured at the stripe in competitive three-lap races', () => {
  for (const trackId of ['night_city', 'desert_offroad', 'rainy_mountain']) {
    for (const seed of [1, 7, 16]) {
      const race = createRaceEngine({ trackId, seed });
      race.skipCountdown();
      for (let tick = 0; tick < 7200 && race.phase !== 'finished'; tick++) {
        const input = computeAiInput(race.playerCar, race.racers, race.powerups.hazards, race.trackModel, null, dt);
        race.step(dt, input);
      }
      assert.equal(race.phase, 'finished');
      assert.ok(race.racers.every(car => car.finished && car.lapTimes.length === 3));
      const { rankings } = race.getResultsSnapshot();
      for (const r of rankings) assert.ok(Math.abs(r.lapTimes.reduce((a, b) => a + b, 0) - r.finishTimeMs) < 0.001);
      assert.ok(rankings[5].finishTimeMs - rankings[0].finishTimeMs < 6500, trackId + ' / ' + seed);
    }
  }
});

test('a saved time-trial ghost spans only its fastest lap and ends on the stripe', () => {
  const ghost = [{ t: 0, x: 0, y: 0, s: 0 }, { t: 60000, x: 1, y: 0, s: 0 }];
  const race = createRaceEngine({ mode: 'time_trial', ghostFrames: ghost });
  race.skipCountdown();
  for (let tick = 0; tick < 7200 && race.phase !== 'finished'; tick++) {
    const input = computeAiInput(race.playerCar, race.racers, [], race.trackModel, null, dt);
    race.step(dt, input);
  }
  const result = race.getResultsSnapshot();
  const frames = result.ghostFrames;
  assert.equal(frames[0].t, 0);
  assert.equal(frames.at(-1).s, 0);
  assert.ok(Math.abs(frames.at(-1).t - result.playerBestLapMs) < 0.001);
  assert.ok(frames.every((f, i) => i === 0 || f.t > frames[i - 1].t));
  assert.deepEqual(Object.keys(frames[0]).sort(), Object.keys(frames.at(-1)).sort());
});
