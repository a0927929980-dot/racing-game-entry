import test from 'node:test';
import assert from 'node:assert/strict';

import { createRng } from '../game/src/core/rng.js';
import { ITEM_IDS } from '../game/src/data/items.js';
import { TRACKS, getTrackDef } from '../game/src/data/tracks.js';
import { DEFAULT_UPGRADES, purchaseUpgrade, createDefaultProfile } from '../game/src/data/upgrades.js';
import { computeAiInput } from '../game/src/sim/aiController.js';
import { createCarState } from '../game/src/sim/physics.js';
import { activateItem, createPowerupState, stepPowerups } from '../game/src/sim/powerupSystem.js';
import { createRaceEngine } from '../game/src/sim/raceEngine.js';
import { createTrackModel } from '../game/src/sim/trackModel.js';

test('Suite 1 — Item Boxes (3 per zone, mode respawn rules) & All 8 Powerups', () => {
  const track = createTrackModel(getTrackDef('night_city'));

  // Time Trial disables item boxes
  const ttPower = createPowerupState(track, 'time_trial');
  assert.equal(ttPower.disabled, true);
  assert.equal(ttPower.boxes.length, 0);

  // Race spawns 3 per itemZone with 4.5s respawn; Practice spawns with 2.0s respawn
  const racePower = createPowerupState(track, 'race');
  assert.equal(racePower.boxes.length, track.itemZones.length * 3);
  assert.equal(racePower.respawnSec, 4.5);

  const pracPower = createPowerupState(track, 'practice');
  assert.equal(pracPower.respawnSec, 2.0);

  const rng = createRng(101);
  const box0 = pracPower.boxes[0];
  const p = createCarState({ id: 'p', isPlayer: true, x: box0.x, y: box0.y, angle: 0, s: box0.s });
  const sim = { trackModel: track, racers: [p], powerups: pracPower };
  stepPowerups(sim, 1 / 60, rng);
  assert.equal(box0.active, false);
  assert.ok(ITEM_IDS.includes(p.activeItem), `Rolled valid item, got ${p.activeItem}`);

  // Practice respawns in 2.0s
  for (let i = 0; i < 125; i++) stepPowerups(sim, 1 / 60, rng);
  assert.equal(box0.active, true);

  // Test all 8 powerup activations & effects
  const pt0 = track.sampleAtS(200, 0);
  const ptAhead = track.sampleAtS(380, 0);
  const ptNear = track.sampleAtS(250, 0);
  const actor = createCarState({ id: 'actor', isPlayer: true, x: pt0.x, y: pt0.y, angle: pt0.angle, s: 200 });
  const ahead = createCarState({ id: 'ahead', x: ptAhead.x, y: ptAhead.y, angle: ptAhead.angle, s: 380 });
  const near = createCarState({ id: 'near', x: ptNear.x, y: ptNear.y, angle: ptNear.angle, s: 250 });
  const pState = createPowerupState(track, 'race');
  const fullSim = { trackModel: track, racers: [actor, near, ahead], powerups: pState };

  // 1. nitro
  actor.nitro = 10;
  actor.activeItem = 'nitro';
  assert.equal(activateItem(actor, fullSim, rng), true);
  assert.equal(actor.nitro, 45);
  assert.ok(actor.boostTimer > 2.0);

  // 2. shield
  actor.activeItem = 'shield';
  assert.equal(activateItem(actor, fullSim, rng), true);
  assert.ok(actor.shieldTimer >= 5.5);

  // 3. banana (blocked by shield, hits unshielded)
  actor.activeItem = 'banana';
  assert.equal(activateItem(actor, fullSim, rng), true);
  assert.equal(pState.hazards.length, 1);
  const banana = pState.hazards[0];
  near.x = banana.x;
  near.y = banana.y;
  near.shieldTimer = 4.0;
  stepPowerups(fullSim, 1 / 60, rng);
  assert.equal(near.shieldTimer, 0, 'Shield must block banana');
  assert.equal(near.spinTimer, 0);

  actor.activeItem = 'banana';
  activateItem(actor, fullSim, rng);
  const banana2 = pState.hazards[0];
  near.x = banana2.x;
  near.y = banana2.y;
  stepPowerups(fullSim, 1 / 60, rng);
  assert.ok(near.spinTimer > 0.5, 'Unshielded car spins out on banana');
  near.spinTimer = 0;
  near.slowTimer = 0;
  near.slowMult = 1;

  // 4. oil
  actor.activeItem = 'oil';
  activateItem(actor, fullSim, rng);
  const oil = pState.hazards[0];
  near.x = oil.x;
  near.y = oil.y;
  stepPowerups(fullSim, 1 / 60, rng);
  assert.ok(near.wobbleTimer > 0.5 && near.slowTimer > 0.5, 'Oil causes slip wobble and slow');
  near.wobbleTimer = 0;
  near.slowTimer = 0;
  near.slowMult = 1;

  // 5. emp (strips shield on shielded, slows unshielded)
  near.x = actor.x + 120;
  near.y = actor.y;
  near.shieldTimer = 3.0;
  ahead.x = actor.x + 160;
  ahead.y = actor.y;
  actor.activeItem = 'emp';
  activateItem(actor, fullSim, rng);
  assert.equal(near.shieldTimer, 0, 'EMP strips shield');
  assert.ok(ahead.slowTimer > 0.5, 'EMP slows unshielded rival within 260px');
  ahead.slowTimer = 0;
  ahead.slowMult = 1;

  // 6. missile (homing lock & stun)
  ahead.x = actor.x + Math.cos(actor.angle) * 70;
  ahead.y = actor.y + Math.sin(actor.angle) * 70;
  ahead.s = 270;
  actor.activeItem = 'missile';
  activateItem(actor, fullSim, rng);
  assert.equal(pState.projectiles.length, 1);
  for (let i = 0; i < 20; i++) stepPowerups(fullSim, 1 / 60, rng);
  assert.ok(ahead.slowTimer > 0.5 && ahead.spinTimer > 0.3, 'Missile locks & stuns rival ahead');

  // 7. magnet
  ahead.x = actor.x + 250;
  ahead.y = actor.y;
  ahead.s = 450;
  ahead.slowTimer = 0;
  ahead.spinTimer = 0;
  actor.activeItem = 'magnet';
  activateItem(actor, fullSim, rng);
  assert.ok(actor.magnetTimer > 3.0);
  stepPowerups(fullSim, 1 / 60, rng);
  assert.equal(pState.magnetArcs.length, 1);

  // 8. phantom (immune to hazards)
  actor.activeItem = 'phantom';
  activateItem(actor, fullSim, rng);
  assert.ok(actor.phantomTimer > 3.0);
  actor.activeItem = 'banana';
  activateItem(actor, fullSim, rng);
  const b3 = pState.hazards[0];
  actor.x = b3.x;
  actor.y = b3.y;
  b3.graceTimer = 0;
  actor.spinTimer = 0;
  stepPowerups(fullSim, 1 / 60, rng);
  assert.equal(actor.spinTimer, 0, 'Phantom phases through hazards');
});

test('Suite 2 — RaceEngine Modes (Race, Time Trial, Practice), Weather, Upgrades & 3-Lap Completion', () => {
  // 2.1 Race mode: 6 racers, player at P5, full 3 laps simulated on all 3 tracks
  for (const t of TRACKS) {
    const engine = createRaceEngine({
      trackId: t.id,
      carId: 'apex_gt',
      mode: 'race',
      weather: t.defaultWeather,
      upgrades: DEFAULT_UPGRADES,
      seed: 2026,
      totalLaps: 3,
    });
    assert.equal(engine.racers.length, 6);
    assert.equal(engine.playerCar.gridIndex, 4);
    assert.equal(engine.phase, 'countdown');

    // Countdown transitions to racing after 2.4s
    for (let i = 0; i < 150; i++) engine.step(1 / 60, {});
    assert.equal(engine.phase, 'racing');

    // Weather toggle live
    const toggled = engine.setWeather('rain');
    assert.equal(toggled, 'rain');
    assert.equal(engine.playerCar.weather, 'rain');
    assert.equal(engine.getHudSnapshot().weather, 'rain');

    // Simulate full 3-lap race with AI driving player car
    const aiRng = createRng(99);
    for (let tick = 0; tick < 8000; tick++) {
      const pIn = computeAiInput(engine.playerCar, engine.racers, engine.powerups.hazards, engine.trackModel, aiRng, 1 / 60);
      engine.step(1 / 60, pIn);
      if (engine.phase === 'finished') break;
    }

    assert.equal(engine.phase, 'finished', `Race failed to finish 3 laps on ${t.id}`);
    const res = engine.getResultsSnapshot();
    assert.ok(res !== null);
    assert.equal(res.rankings.length, 6);
    assert.ok(Number.isFinite(res.fastestLapMs) && res.fastestLapMs > 5000);
    assert.ok(res.fastestLapRacer.length > 0);
    assert.ok(res.creditsEarned >= 100);
  }

  // 2.2 Time Trial mode: solo + par ghost + split delta
  const tt = createRaceEngine({ trackId: 'night_city', carId: 'vortex_x', mode: 'time_trial', seed: 7, totalLaps: 3 });
  assert.equal(tt.racers.length, 1);
  assert.equal(tt.powerups.boxes.length, 0);
  tt.skipCountdown();
  for (let i = 0; i < 60; i++) {
    tt.step(1 / 60, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false });
  }
  assert.ok(tt.ghostSample !== null, 'Time Trial must provide live ghost sample');
  const ttHud = tt.getHudSnapshot();
  assert.ok(Number.isFinite(ttHud.splitDeltaMs), 'Time Trial HUD must expose splitDeltaMs');

  // 2.3 Practice mode: open laps & finishNow()
  const prac = createRaceEngine({ trackId: 'desert_offroad', carId: 'dune_ranger', mode: 'practice', seed: 3 });
  assert.equal(prac.powerups.respawnSec, 2.0);
  prac.skipCountdown();
  prac.step(1 / 60, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false });
  const pracRes = prac.finishNow();
  assert.equal(prac.phase, 'finished');
  assert.equal(pracRes.rankings.length, 1);

  // 2.4 Upgrade purchase affects RaceEngine physics
  let prof = createDefaultProfile();
  const buy = purchaseUpgrade(prof, 'engine');
  assert.equal(buy.ok, true);
  const stockEng = createRaceEngine({ trackId: 'night_city', carId: 'apex_gt', mode: 'practice', upgrades: DEFAULT_UPGRADES, seed: 1 });
  const upEng = createRaceEngine({ trackId: 'night_city', carId: 'apex_gt', mode: 'practice', upgrades: buy.profile.upgrades, seed: 1 });
  stockEng.skipCountdown();
  upEng.skipCountdown();
  for (let i = 0; i < 240; i++) {
    stockEng.step(1 / 60, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false });
    upEng.step(1 / 60, { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false });
  }
  assert.ok(upEng.playerCar.speed > stockEng.playerCar.speed, 'Upgraded engine must produce higher speed');

  // 2.5 Seeded determinism across two RaceEngine runs
  function runShort(seed) {
    const e = createRaceEngine({ trackId: 'rainy_mountain', carId: 'drift_86', mode: 'race', seed });
    e.skipCountdown();
    const r = createRng(seed);
    for (let i = 0; i < 300; i++) {
      const pIn = computeAiInput(e.playerCar, e.racers, e.powerups.hazards, e.trackModel, r, 1 / 60);
      e.step(1 / 60, pIn);
    }
    return e.getHudSnapshot();
  }
  assert.deepEqual(runShort(555), runShort(555));
});
