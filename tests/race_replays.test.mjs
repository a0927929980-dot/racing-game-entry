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
  for(let i=0;i<=shot.tick;i++)e.step(1/60,driver(e,i,shot.variant??shot.seed,shot.lane));
  return e;
}

test('four full-size JPEGs are packaged in judge order, with all capture logic outside game',()=>{
  assert.deepEqual(shots.map(s=>s.name),readdirSync(path('screenshots')).sort());
  assert.deepEqual(shots.map(s=>s.scene),['cover','combat','garage','finish']);
  assert.equal(existsSync(path('game/src/sim/replayDriver.js')),false);
  assert.doesNotMatch(readFileSync(path('game/src/main.js'),'utf8'),/raceReplays|matchesReplay|shotFrozen|captureScreenshot/);
  for(const {name} of shots){
    const b=readFileSync(path('screenshots/'+name));
    assert.ok(b.length<=250*1024);
    assert.equal(b.readUInt16BE(0),0xffd8);
    let pos=2;
    while(![0xffc0,0xffc2].includes(b.readUInt16BE(pos)))pos+=2+b.readUInt16BE(pos+2);
    assert.deepEqual([b.readUInt16BE(pos+7),b.readUInt16BE(pos+5)],[1280,720]);
    assert.equal(b.readUInt16BE(b.length-2),0xffd9);
  }
});

test('Night City cover telemetry comes from live lap timing, line driving, drafting and charged drift',()=>{
  const e=driveTo(shots[0],heroDrive),h=e.getHudSnapshot(),p=e.playerCar,t=e.trackModel;
  assert.deepEqual([h.lap,h.position,h.totalRacers,h.speedKmh,h.gear],[2,2,6,276,5]);
  assert.ok(h.driftTier>=2 && h.nitroActive && h.drafting && h.draftCharge>.9 && h.activeItem);
  assert.equal(h.sectors[0].color,'purple');assert.equal((h.sectors[0].deltaMs/1000).toFixed(2),'-0.21');
  assert.ok(t.totalLength-p.s>100 && t.totalLength-p.s<280);
  const traffic=e.racers.filter(c=>c!==p && Math.abs(p.s-c.s)<160);
  for(const id of ['vortex_x','phantom_ev','dune_ranger'])assert.ok(traffic.some(c=>c.carDefId===id));
  assert.ok(traffic.some(c=>c.s<p.s-28));
});

test('the mountain frame contains a live shield, EMP, boost pad and road contact before the bridge',()=>{
  const e=driveTo(shots[1],mountainDrive),p=e.playerCar,gap=e.trackModel.rampS-p.s;
  assert.equal(e.weather,'rain');
  assert.ok(p.shieldTimer>0 && (p.contactTimer>0||p.wallHitTimer>0));
  assert.ok(gap>0 && gap<330);
  assert.ok(e.powerups.fxEvents.some(f=>f.type==='emp'));assert.ok(p.padTimer>0);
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
    const e=createRaceEngine({...shots[3],trackId:cup.trackId,weather:round?'sunny':'night'});e.skipCountdown();
    for(let i=0;i<6500 && e.phase!=='finished';i++)e.step(1/60,computeAiInput(e.playerCar,e.racers,e.powerups.hazards,e.trackModel,null,1/60));
    r=e.getResultsSnapshot();assert.ok(r?.finished);cup.record(r);
  }
  assert.equal(cup.round,3);assert.equal(r.playerRank,1);
  assert.ok(r.rankings.at(-1).finishTimeMs-r.rankings[0].finishTimeMs<4500);
  assert.ok(r.rankings.every(c=>c.lapTimes.length===3));
  assert.ok(r.sectorBest.every(x=>x>0));assert.ok(r.fastestLapMs>0);
  const host={};createResultsScreen(host,{}).render(r,{...cup,completedRound:2});
  for(const text of ['1ST PLACE','Official results','FASTEST LAP','SECTOR BEST','DRIFT SCORE','Championship standings'])assert.ok(host.innerHTML.includes(text));
});
