import test from 'node:test';
import assert from 'node:assert/strict';
import { createRaceEngine } from '../game/src/sim/raceEngine.js';
import { computeAiInput } from '../game/src/sim/aiController.js';
import { createCarState, stepCarPhysics } from '../game/src/sim/physics.js';
import { COMPOUNDS, stepTires, tireGrip } from '../game/src/sim/tireWearAndPitStop.js';
import { duel } from '../game/src/sim/weatherForecastAndRival.js';
import { earnedMedal, medalTargets } from '../game/src/sim/medalsAndTelemetry.js';
import { RACE_REWARD_CREDITS, BEST_LAP_BONUS_CREDITS, DRIFT_SCORE_TO_CREDITS_RATE } from '../game/src/data/upgrades.js';
import { TRACKS } from '../game/src/data/tracks.js';

const dt = 1 / 60;
function place(car, track, s, d, speed) {
  const road = track.sampleAtS(s,d);
  Object.assign(car,{...road,s,d,speed,vx:road.tx*speed,vy:road.ty*speed});
}

test('tire compounds have distinct grip, wear, temperature and individual wheel loading', () => {
  const wear = {};
  for (const compound of COMPOUNDS) {
    const car = createCarState({compound});
    if (compound==='soft') assert.equal(tireGrip(car,0),1.09);
    if (compound==='wet') assert.equal(tireGrip(car,1),1.18);
    Object.assign(car,{speed:440,drifting:true,brake:.7,steerAngle:.5,surface:'offroad'});
    for (let i=0;i<200;i++) stepTires(car,null,0,dt);
    wear[compound]=100-Math.min(...car.tires);
    assert.ok(car.tireTemp>90);
    assert.equal(new Set(car.tires).size,4);
    assert.ok(car.tires.every(life=>life>0 && life<100));
  }
  assert.ok(wear.soft>wear.wet && wear.wet>wear.hard);
});

test('forward pit-box passage services the chosen compound, repairs a penalty, and fits wets in rain', () => {
  for (const weather of ['sunny','rain']) {
    const e = createRaceEngine({mode:'practice',weather,compound:'soft'});
    const p=e.playerCar,t=e.trackModel,box=t.pitLane;
    assert.equal(e.setPitCompound('hard'),'hard');
    e.skipCountdown();
    p.tires.fill(12);p.slowTimer=1;p.slowMult=.5;
    place(p,t,box.service-1,0,230);e.step(dt,{throttle:1});
    assert.equal(p.pitStops,0,'through traffic stays on its starting tires');
    place(p,t,box.service-1,box.d,230);e.step(dt,{throttle:1});
    assert.equal(p.compound,weather==='rain'?'wet':'hard');
    assert.equal(p.pitStops,1);assert.equal(p.slowTimer,0);
    assert.ok(p.tires.every(x=>x===100) && e.getHudSnapshot().pitTimer>0);
    place(p,t,box.service-1,box.d,230);e.step(dt,{throttle:1});
    assert.equal(p.pitStops,1,'reversing around service cannot farm stops');
  }
});

test('thirty named inner apexes reward early braking and precise consecutive hits', () => {
  const names=[];
  for(const def of TRACKS){
    const t=createRaceEngine({trackId:def.id}).trackModel;
    assert.equal(t.corners.length,10);
    for (const corner of t.corners) {
      assert.equal(Math.sign(corner.d),Math.sign(t.sampleAtS(corner.s).curvature));
      names.push(corner.name);
    }
    const car=createCarState();
    function corner(index,brake,lateralError=0) {
      const apex=t.corners[index];
      place(car,t,apex.s-120,apex.d,300);
      stepCarPhysics(car,{brake},t,'sunny',null,dt);
      place(car,t,apex.s-1,apex.d+lateralError,300);
      stepCarPhysics(car,{throttle:1},t,'sunny',null,dt);
    }
    corner(0,0);assert.equal(car.apexCombo,0);
    corner(1,.5);corner(2,.5);assert.equal(car.apexCombo,2);
    assert.ok(car.apexTimer>0 && car.boostTimer>0);
    corner(3,.5,-Math.sign(t.corners[3].d)*22);assert.equal(car.apexCombo,0);
  }
  assert.equal(new Set(names).size,30);
});

test('dynamic championship race measures weather transitions, rival reward, lap strategy and AI stops', () => {
  const e=createRaceEngine({mode:'championship',trackId:'desert_offroad',weather:'dynamic',compound:'soft',seed:1});
  const player=e.playerCar,weather=new Set(),rivals=new Set();
  let interpolated=false, aiFittedWet=false;
  e.skipCountdown();
  for(let i=0;i<7200 && e.phase!=='finished';i++){
    e.step(dt,computeAiInput(player,e.racers,e.powerups.hazards,e.trackModel,null,dt));
    weather.add(e.weather);
    interpolated ||= e.wetness>.2 && e.wetness<.8;
    aiFittedWet ||= e.racers.some(c=>!c.isPlayer && c.pitStops>0 && c.compound==='wet');
    rivals.add(e.getHudSnapshot().rival.name);
  }
  assert.deepEqual([...weather],['sunny','rain','night']);
  assert.ok(interpolated && aiFittedWet);
  assert.deepEqual([...rivals],['NOVA']);
  const r=e.getResultsSnapshot(),standing=r.rankings.find(row=>row.isPlayer);
  const target=r.rankings.find(row=>row.name===r.rival.name);
  assert.equal(r.rival.gapMs,standing.finishTimeMs-target.finishTimeMs);
  assert.equal(r.rival.bonus,r.playerRank<target.rank?250:0);
  const base = RACE_REWARD_CREDITS[standing.rank-1] + Math.round(r.driftScore*DRIFT_SCORE_TO_CREDITS_RATE);
  assert.equal(r.creditsEarned,base + BEST_LAP_BONUS_CREDITS + r.rival.bonus);
  assert.deepEqual(r.telemetry.map(lap=>lap.ms),standing.lapTimes);
  assert.ok(r.telemetry.every(lap=>COMPOUNDS.includes(lap.compound) && lap.life<=100));
  assert.ok(r.rankings.at(-1).finishTimeMs-r.rankings[0].finishTimeMs<6500);
  assert.equal(createRaceEngine({round:2}).getHudSnapshot().rival.name,'BLITZ');
  assert.equal(createRaceEngine({mode:'practice'}).getHudSnapshot().rival,null);
  assert.equal(duel({rank:2,finishTimeMs:100},{rank:1,finishTimeMs:80},true).bonus,0);
});

test('twelve circuit medals have distinct thresholds and persist naturally from lap records', () => {
  for(const {id} of TRACKS){
    const targets=medalTargets(id);
    assert.deepEqual(Object.keys(targets),['Author','Gold','Silver','Bronze']);
    for(const [name,time] of Object.entries(targets)) assert.equal(earnedMedal(id,time),name);
    assert.equal(earnedMedal(id,targets.Bronze+1),null);
    assert.equal(earnedMedal(id,null),null);
  }
});
