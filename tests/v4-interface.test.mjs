import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorage } from '../game/src/core/storage.js';
import { cameras, compounds, cycle } from '../game/src/ui/raceOptions.js';
import { createSetupScreen } from '../game/src/ui/setupScreen.js';
import { createResultsScreen } from '../game/src/ui/resultsScreen.js';
import { createRaceEngine } from '../game/src/sim/raceEngine.js';

test('four camera modes cycle from elevated vista and wrap at tactical',()=>{
  let camera='3d-vista';
  const seen=[camera];
  for(let i=0;i<4;i++)seen.push(camera=cycle(cameras,camera));
  assert.deepEqual(seen,['3d-vista','3d-chase','3d-cockpit','2d-topdown','3d-vista']);
  assert.deepEqual(Object.keys(compounds),['soft','hard','wet']);
});

test('setup remembers dynamic fronts, compounds and circuit medals across profile reloads',()=>{
  const store=createStorage('ui_',null);
  const saved=store.saveProfile({...store.loadProfile(),selectedCompound:'wet',selectedWeather:'dynamic',bestLaps:{night_city:13500}});
  assert.deepEqual(store.loadProfile(),saved);
  const host={};createSetupScreen(host,{}).render(saved);
  assert.match(host.innerHTML,/data-weather-id="dynamic" aria-pressed="true"/);
  assert.match(host.innerHTML,/data-compound-id="wet" aria-pressed="true"/);
  assert.match(host.innerHTML,/◆ Gold/);
  for(const medal of ['Author','Gold','Silver','Bronze'])assert.equal((host.innerHTML.match(new RegExp('>'+medal+'<b>|◆ '+medal+'<b>','g'))||[]).length,3);
});

test('official results display measured lap and tire telemetry with the rival outcome',()=>{
  const engine=createRaceEngine({mode:'race',compound:'wet'}),result=engine.finishNow();
  const host={};createResultsScreen(host,{}).render({...result,telemetry:[{lap:1,ms:15441,compound:'wet',life:84,stops:1}],medal:'Gold',
    rival:{name:'NOVA',won:true,bonus:250}});
  for(const text of ['15.44s','wet 84% · 1 pit','Gold medal','NOVA','VICTORY +250 CR','<svg'])assert.ok(host.innerHTML.includes(text),text);
});
