import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRaceEngine } from '../game/src/sim/raceEngine.js';
import { createChampionshipCup } from '../game/src/sim/championshipCup.js';
import { computeAiInput } from '../game/src/sim/aiController.js';
import { heroDrive } from './heroDriver.mjs';
import { mountainDrive } from './mountainDriver.mjs';
import { createSetupScreen } from '../game/src/ui/setupScreen.js';
import { createResultsScreen } from '../game/src/ui/resultsScreen.js';
import { createDefaultProfile } from '../game/src/data/upgrades.js';
import { TRACKS } from '../game/src/data/tracks.js';
import { CARS } from '../game/src/data/cars.js';

const path=n=>new URL('../'+n,import.meta.url);
const shots=JSON.parse(readFileSync(path('shots.json')));
function driveTo(shot,driver) {
  const e=createRaceEngine(shot);
  for(let i=0;i<=shot.tick;i++)e.step(1/60,driver(e,i,shot.variant??shot.seed,shot.scene==='cover'?shot:shot.lane));
  return e;
}

test('four full-size JPEGs are packaged in judge order, with all capture logic outside game',()=>{
  assert.deepEqual(shots.map(s=>s.name),readdirSync(path('screenshots')).sort());
  assert.deepEqual(shots.map(s=>s.scene),['cover','combat','garage','finish']);
  assert.equal(existsSync(path('game/src/sim/replayDriver.js')),false);
  assert.doesNotMatch(readFileSync(path('game/src/main.js'),'utf8'),/raceReplays|matchesReplay|shotFrozen|captureScreenshot/);
  for(const {name} of shots){
    const b=readFileSync(path('screenshots/'+name));
    assert.ok(b.length<=200_000);
    assert.equal(b.readUInt16BE(0),0xffd8);
    let pos=2;
    while(![0xffc0,0xffc2].includes(b.readUInt16BE(pos)))pos+=2+b.readUInt16BE(pos+2);
    assert.deepEqual([b.readUInt16BE(pos+7),b.readUInt16BE(pos+5)],[1280,720]);
    assert.equal(b.readUInt16BE(b.length-2),0xffd9);
  }
});

test('Night City cover telemetry comes from live lap timing, line driving, drafting and charged drift',()=>{
  const e=driveTo(shots[0],heroDrive),h=e.getHudSnapshot(),p=e.playerCar,t=e.trackModel;
  assert.deepEqual([h.lap,h.position,h.totalRacers,h.speedKmh,h.gear],[2,2,6,278,5]);
  assert.ok(h.driftTier>0 && h.nitroActive && h.draftCharge>.05 && h.activeItem);
  assert.equal(h.sectors[0].color,'purple');assert.equal((h.sectors[0].deltaMs/1000).toFixed(2),'-0.24');
  assert.ok(t.totalLength-p.s>50 && t.totalLength-p.s<200);
  assert.deepEqual([h.compound,Math.round(h.tires.reduce((a,b)=>a+b)/4),h.corner,h.apexCombo,h.rival.name],
    ['soft',86,'T1 · CYBER OVERPASS',3,'NOVA']);
  assert.ok(h.apexTimer>0 && p.pitStops>0);
  const traffic=e.racers.filter(c=>c!==p && Math.abs(p.totalProgress-c.totalProgress)<220);
  for(const id of ['vortex_x','phantom_ev','dune_ranger'])assert.ok(traffic.some(c=>c.carDefId===id));
  assert.ok(traffic.some(c=>c.totalProgress<p.totalProgress-18));
});

test('the mountain frame contains a live shield, missile, EMP and guardrail scrape during the rainy forecast stage',()=>{
  const e=driveTo(shots[1],mountainDrive),p=e.playerCar,gap=e.trackModel.rampS-p.s;
  assert.equal(e.weather,'rain');
  assert.deepEqual(e.getHudSnapshot().forecast,['sunny','rain','night']);
  assert.ok(p.lap===2 && p.compound==='wet' && p.shieldTimer>0 && p.wallHitTimer>0);
  assert.ok(gap>0 && gap<330);
  assert.ok(e.powerups.fxEvents.some(f=>f.type==='emp'));assert.ok(e.powerups.projectiles.some(m=>m.type==='missile'));
});

test('garage shows three circuits, six chassis, four formats, all handling stats, refit and controls',()=>{
  const host={addEventListener(){},querySelectorAll:()=>[]};
  createSetupScreen(host,{}).render(createDefaultProfile());
  for(const car of CARS)assert.ok(host.innerHTML.includes('data-car-id="'+car.id+'"'));
  for(const track of TRACKS)assert.ok(host.innerHTML.includes('data-track-id="'+track.id+'"'));
  for(const name of ['race','time_trial','practice','championship'])assert.ok(host.innerHTML.includes('data-mode-id="'+name+'"'));
  for(const term of ['SPD','ACC','HND','Garage upgrades','mouse steering','camera'])assert.ok(host.innerHTML.includes(term));
});

test('photo finish uses two scored cup races, measured at the stripe on all three laps',()=>{
  const cup=createChampionshipCup();let r;
  for(let round=0;round<2;round++){
    const e=createRaceEngine({...shots[3],trackId:cup.trackId,round:round+1,weather:round?'sunny':'night'});e.skipCountdown();
    for(let i=0;i<6500 && e.phase!=='finished';i++)e.step(1/60,computeAiInput(e.playerCar,e.racers,e.powerups.hazards,e.trackModel,null,1/60));
    r=e.getResultsSnapshot();assert.ok(r?.finished);cup.record(r);
  }
  assert.equal(cup.round,3);assert.equal(r.playerRank,1);
  assert.ok(r.rankings[4].finishTimeMs-r.rankings[0].finishTimeMs<1200);
  assert.ok(r.rankings[5].finishTimeMs-r.rankings[0].finishTimeMs<3500);
  assert.ok(r.rival.won && r.rival.bonus===250);
  assert.equal(r.telemetry.length,3);
  assert.ok(r.rankings.every(c=>c.lapTimes.length===3));
  assert.ok(r.sectorBest.every(x=>x>0));assert.ok(r.fastestLapMs>0);
  const host={};createResultsScreen(host,{}).render(r,{...cup,completedRound:2});
  for(const text of ['1ST PLACE','Official results','FASTEST LAP','SECTOR BEST','DRIFT SCORE','Championship standings'])assert.ok(host.innerHTML.includes(text));
});
