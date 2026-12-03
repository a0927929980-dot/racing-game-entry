import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { writeFile } from 'node:fs/promises';
import { openChrome } from './offlineChrome.mjs';
import { drive } from './raceDriver.mjs';

const page=await openChrome();
try {
  await page.navigate();await page.waitFor("window.__game?.screen==='setup'");
  const button=await page.evaluate("(()=>{const r=document.querySelector('[data-action=start-race]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
  const mouse=(type,x,y,button='none',buttons=0)=>page.send('Input.dispatchMouseEvent',{type,x,y,button,buttons,clickCount:type==='mouseMoved'?0:1});
  const tap=async k=>{await page.key(k,true);await page.key(k,false);};
  await mouse('mousePressed',...button,'left',1);await mouse('mouseReleased',...button,'left',0);
  await page.waitFor("window.__game?.webgl===true");
  const modes=[];
  await page.evaluate(`(async()=>{
    const {angleDiff,clamp}=await import('./src/core/math.js'),{getCarDef}=await import('./src/data/cars.js');
    window.lineInput=${drive.toString()};
    window.usedControls={keys:false,mouse:false,mouseDrift:false};
    const originalStep=__game.engine.step;
    __game.engine.step=(dt,input)=>{
      if(input.throttle && Math.abs(input.steer)>.1) usedControls[__game.mouse?'mouse':'keys']=true;
      if(__game.mouse && input.drift)usedControls.mouseDrift=true;
      originalStep(dt,input);
    };
    window.frameTimes=[];let previous;function count(t){if(previous && __game.engine?.phase==='racing')frameTimes.push(t-previous);previous=t;requestAnimationFrame(count);}requestAnimationFrame(count);
  })()`);
  const held=new Set();
  async function hold(code,down){if(held.has(code)===!!down)return;await page.key(code,!!down);if(down)held.add(code);else held.delete(code);}
  let mouseMode=false,buttons=0,iterations=0,debt=0,lastAct=0; const seen=new Set();
  const start=Date.now();
  while(Date.now()-start<180000) {
    const status=await page.evaluate(`(()=>{if(__game.screen==='results')return {done:true};const e=__game.engine;
      return {lap:e.playerCar.lap,s:e.playerCar.s,speed:e.playerCar.speed,phase:e.phase,input:lineInput(e,'finish',200,2),mouse:__game.mouse};})()`);
    if(status.done)break;
    if(!modes.length && status.phase==='racing' && status.speed>125){
      for(let i=0;i<3;i++){modes.push(await page.evaluate('__game.camera'));await tap('KeyC');}
      assert.deepEqual(modes,['3d-chase','3d-heli','2d-topdown']);
    }
    seen.add(status.lap);
    if(status.lap===2 && !mouseMode) {
      await tap('KeyM');mouseMode=true;assert.equal(await page.evaluate('__game.mouse'),true);
      await hold('KeyW',false);await hold('KeyA',false);await hold('KeyD',false);
    }
    const i=status.input;
    if(mouseMode) {
      const x=Math.round(640+(i.steer||0)*410),y=400;
      const wanted=(i.throttle?1:0)|(i.drift?2:0);
      await mouse('mouseMoved',x,y,'none',buttons);
      for(const [bit,button] of [[1,'left'],[2,'right']])if((wanted&bit)!==(buttons&bit)){
        buttons^=bit;await mouse(wanted&bit?'mousePressed':'mouseReleased',x,y,button,buttons);
      }
    }else{
      debt+=Math.abs(i.steer||0);
      const turn=debt>=.5;if(turn)debt-=1;
      await hold('KeyW',i.throttle);await hold('KeyA',turn && i.steer<0);await hold('KeyD',turn && i.steer>0);
    }
    await hold('KeyS',(i.brake||0)>.12);await hold('Space',!mouseMode&&i.drift);await hold('ShiftLeft',i.nitro);
    if(i.useItem && iterations-lastAct>8){await tap('KeyE');lastAct=iterations;}
    iterations++;await sleep(21);
  }
  const state=await page.evaluate('({screen:__game.screen,results:__gameState.results,times:frameTimes,controls:usedControls})');
  assert.equal(state.screen,'results');
  const r=state.results;
  assert.equal(r.rankings.length,6);assert.ok(r.rankings.every(c=>c.lapTimes.length===3));assert.ok(mouseMode);
  const spreadMs=r.rankings.at(-1).finishTimeMs-r.rankings[0].finishTimeMs;
  const times=state.times.sort((a,b)=>a-b),fps=q=>Math.round(10000/times[Math.floor(times.length*q)])/10;
  assert.deepEqual(state.controls,{keys:true,mouse:true,mouseDrift:true});
  const report={modes,controls:state.controls,laps:[...seen],iterations,frames:times.length,medianFps:fps(.5),p95FrameMs:times[Math.floor(times.length*.95)],
    elapsedMs:Date.now()-start,spreadMs,rank:r.playerRank,drivers:r.rankings.map(c=>({name:c.name,time:c.finishTimeMs})),errors:page.errors,external:page.external};
  const intervals=state.times;
  // A steady-state observation using the frame cadence for the full timed race.
  report.meanFps=Math.round(10000*intervals.length/intervals.reduce((a,b)=>a+b,0))/10;
  console.log(JSON.stringify(report,null,2));
  if(process.env.APEX_RACE_REPORT)await writeFile(process.env.APEX_RACE_REPORT,JSON.stringify(report,null,2));
  assert.ok(spreadMs<8000,'finish spread '+spreadMs);assert.ok(report.medianFps>=58,'60Hz cadence: '+report.medianFps);
  assert.deepEqual(page.errors,[]);assert.deepEqual(page.external,[]);
} finally {await page.close();}
