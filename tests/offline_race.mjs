import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { writeFile } from 'node:fs/promises';
import { openChrome } from './offlineChrome.mjs';
import { drive } from './raceDriver.mjs';

const page=await openChrome();
try {
  await page.navigate();await page.waitFor("window.__game?.screen==='setup'");
  await page.evaluate("document.querySelector('[data-weather-id=dynamic]').click()");
  const button=await page.evaluate("(()=>{const r=document.querySelector('[data-action=start-race]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
  const mouse=(type,x,y,button='none',buttons=0)=>page.send('Input.dispatchMouseEvent',{type,x,y,button,buttons,clickCount:type==='mouseMoved'?0:1});
  const tap=async k=>{await page.key(k,true);await page.key(k,false);};
  await mouse('mousePressed',...button,'left',1);await mouse('mouseReleased',...button,'left',0);
  await page.waitFor("window.__game?.webgl===true");
  const modes=[];
  await tap('KeyT');assert.equal(await page.evaluate('__game.engine.getHudSnapshot().pitCompound'),'hard');
  await page.evaluate(`(async()=>{
    const {angleDiff,clamp}=await import('./src/core/math.js'),{getCarDef}=await import('./src/data/cars.js');
    const drive=${drive.toString()};
    window.lineInput=e=>{
      const car=e.playerCar,track=e.trackModel,pit=track.pitLane;
      const input=drive(e,'finish',200,2);
      const toFinish=track.totalLength-car.s;
      if(car.lap!==2 || car.pitStops || toFinish>850)return input;
      const lead=47+car.speed*.16;
      const lane=pit.d*clamp((lead-toFinish+675)/425,0,1);
      const target=track.sampleAtS(car.s+lead,lane);
      const error=angleDiff(car.angle,Math.atan2(target.y-car.y,target.x-car.x));
      const brake=Math.max(input.brake,clamp((car.speed-275)/70,0,1));
      return {...input,throttle:brake?0:1,brake,steer:clamp(error*3.4,-1,1),drift:false,nitro:false,useItem:false};
    };
    window.pitLog=[];window.weatherLog=[];
    window.usedControls={keys:false,mouse:false,mouseDrift:false};
    const originalStep=__game.engine.step;
    __game.engine.step=(dt,input)=>{
      if(input.throttle && Math.abs(input.steer)>.1) usedControls[__game.mouse?'mouse':'keys']=true;
      if(__game.mouse && input.drift)usedControls.mouseDrift=true;
      const e=__game.engine,p=e.playerCar,stops=p.pitStops,lifeBefore=Math.min(...p.tires),before=p.compound;
      originalStep(dt,input);
      if(e.phase==='racing' && weatherLog.at(-1)!==e.weather) weatherLog.push(e.weather);
      if(p.pitStops>stops) pitLog.push({before,after:p.compound,lifeBefore,lifeAfter:Math.min(...p.tires),
        lap:p.lap,weather:e.weather,callout:p.pitTimer>0,d:p.d,service:e.trackModel.pitLane.service,s:p.s});

    };
    window.frameTimes=[];
    window.pitHudCallout=false;
    const message=document.querySelector('[data-field=apex]');
    let previous;
    function count(t){
      if(previous && __game.engine?.phase==='racing')frameTimes.push(t-previous);
      if(message.textContent==='PIT CREW: FRESH TIRES!')window.pitHudCallout=true;
      previous=t;requestAnimationFrame(count);
    }
    requestAnimationFrame(count);
  })()`);
  const held=new Set();
  async function hold(code,down){if(held.has(code)===!!down)return;await page.key(code,!!down);if(down)held.add(code);else held.delete(code);}
  let mouseMode=false,buttons=0,iterations=0,debt=0,lastAct=0; const seen=new Set();
  const start=Date.now();
  while(Date.now()-start<180000) {
    const status=await page.evaluate(`(()=>{if(__game.screen==='results')return {done:true};const e=__game.engine;
      return {lap:e.playerCar.lap,s:e.playerCar.s,speed:e.playerCar.speed,phase:e.phase,input:lineInput(e),mouse:__game.mouse};})()`);
    if(status.done)break;
    if(!modes.length && status.phase==='racing' && status.speed>125){
      for(let i=0;i<4;i++){modes.push(await page.evaluate('__game.camera'));await tap('KeyC');}
      assert.deepEqual(modes,['3d-vista','3d-chase','3d-cockpit','2d-topdown']);
      assert.equal(await page.evaluate('__game.camera'),modes[0]);
    }
    if(process.env.APEX_TRACE && !seen.has(status.lap))console.info('Lap',status.lap);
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
  const state=await page.evaluate('({screen:__game.screen,results:__gameState.results,times:frameTimes,controls:usedControls,pits:pitLog,weather:weatherLog,pitHudCallout,viewport:[innerWidth,innerHeight]})');
  assert.equal(state.screen,'results');
  const r=state.results;
  assert.equal(r.rankings.length,6);assert.ok(r.rankings.every(c=>c.lapTimes.length===3));assert.ok(mouseMode);
  const spreadMs=r.rankings.at(-1).finishTimeMs-r.rankings[0].finishTimeMs;
  const times=state.times.sort((a,b)=>a-b),fps=q=>Math.round(10000/times[Math.floor(times.length*q)])/10;
  assert.deepEqual(state.controls,{keys:true,mouse:true,mouseDrift:true});
  const report={viewport:state.viewport,modes,pitHudCallout:state.pitHudCallout,pits:state.pits,weather:state.weather,controls:state.controls,laps:[...seen],iterations,frames:times.length,medianFps:fps(.5),p95FrameMs:times[Math.floor(times.length*.95)],
    elapsedMs:Date.now()-start,spreadMs,rank:r.playerRank,drivers:r.rankings.map(c=>({name:c.name,time:c.finishTimeMs})),errors:page.errors,external:page.external};
  const intervals=state.times;
  // A steady-state observation using the frame cadence for the full timed race.
  report.meanFps=Math.round(10000*intervals.length/intervals.reduce((a,b)=>a+b,0))/10;
  console.log(JSON.stringify(report,null,2));
  assert.deepEqual(state.viewport,[1280,720]);assert.equal(state.pitHudCallout,true);
  assert.deepEqual(state.weather,['sunny','rain','night']);
  const stop=state.pits.find(s=>s.lap===2);
  assert.ok(stop?.callout && stop.before==='soft' && stop.after==='wet' && stop.lifeBefore<100 && stop.lifeAfter===100,'rain pit crossing');
  assert.ok(spreadMs<6500,'finish spread '+spreadMs);assert.ok(report.medianFps>=58,'60Hz cadence: '+report.medianFps);
  assert.deepEqual(page.errors,[]);assert.deepEqual(page.external,[]);
  if(process.env.APEX_RACE_REPORT)await writeFile(process.env.APEX_RACE_REPORT,JSON.stringify(report,null,2));
} finally {await page.close();}
