import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { openChrome } from './offlineChrome.mjs';
import { drive } from './raceDriver.mjs';

const drivers=await Promise.all(['heroDriver','mountainDriver'].map(async name=>(await readFile(new URL('./'+name+'.mjs',import.meta.url),'utf8')).replace(/^import .*$/gm,'').replaceAll('export function','function')));
const manifest=JSON.parse(await readFile(new URL('../shots.json',import.meta.url)));
const out=process.env.APEX_SHOT_DIR || fileURLToPath(new URL('../screenshots/',import.meta.url));
await mkdir(out,{recursive:true});
const page=await openChrome();
try {
  await page.send('Page.addScriptToEvaluateOnNewDocument',{source:`
    const queue=new Map();let sequence=0,clock=1000;
    window.requestAnimationFrame=callback=>{queue.set(++sequence,callback);return sequence};
    window.cancelAnimationFrame=id=>queue.delete(id);
    window.nextFrame=()=>{clock+=1000/60+.000001;const jobs=[...queue.values()];queue.clear();for(const fn of jobs)fn(clock);};
  `});
  await page.navigate();await page.waitFor("window.__game?.screen==='setup'");
  await page.evaluate(`(async()=>{
    const {angleDiff,clamp}=await import('./src/core/math.js'),{getCarDef}=await import('./src/data/cars.js');
    const {computeAiInput}=await import('./src/sim/aiController.js');
    const drive=${drive.toString()};
    ${drivers.join('\n')}
    window.runRacePhoto=async function(options) {
      await __game.startRace(options);
      const e=__game.engine,p=e.playerCar,dt=1/60;
      const {tick:target,scene,seed}=options;
      const step=e.step.bind(e);
      let tick=0;
      if(scene==='finish')e.skipCountdown();
      function driveOne() {
        const input=scene==='finish'?computeAiInput(p,e.racers,e.powerups.hazards,e.trackModel,null,dt):scene==='cover'?heroDrive(e,tick,options.variant):mountainDrive(e,tick,seed,options.lane);
        step(dt,input);tick++;
      }
      if(target) {
        while(tick<target-150)driveOne();
      }else{
        const length=e.trackModel.totalLength;
        while(!e.racers.some(c=>c.totalProgress>length*2.87) && tick<9000)driveOne();
      }
      e.drainAudioEvents();
      e.step=driveOne;
      while((target?tick<target+1:__game.screen!=='results') && tick<11000)nextFrame();
      e.step=step;
      return {tick,hud:e.getHudSnapshot(),results:e.getResultsSnapshot(),cup:__game.cup?.standings,
        poses:e.racers.map(c=>({id:c.carDefId,s:c.s,d:c.d,rank:c.rank,touch:c.contactTimer>0||c.wallHitTimer>0})),
        shield:p.shieldTimer,missiles:e.powerups.projectiles.length,emp:e.powerups.fxEvents.some(f=>f.type==='emp')};
    };
  })()`);
  await page.evaluate('nextFrame()');
  for(const shot of [...manifest].sort((a,b)=>Number(a.scene==='garage')-Number(b.scene==='garage'))){
    if(process.env.APEX_ONLY && process.env.APEX_ONLY!==shot.scene)continue;
    let evidence;
    if(shot.scene==='garage'){
      await page.navigate();await page.waitFor("window.__game?.screen==='setup'");
      await page.evaluate("document.querySelector('[data-mode-id=championship]').click()");
      await page.evaluate("(async()=>{await Promise.all(['showroom','circuits'].map(name=>{const img=new Image();img.src='./art/'+name+'.webp';return img.decode()}));await document.fonts.ready;})()");
    } else {
      if(shot.scene==='finish') {
        const first=await page.evaluate('runRacePhoto('+JSON.stringify({...shot,trackId:'night_city',weather:'night'})+')');
        assert.ok(first.results?.finished && first.cup?.length===6);
      }
      evidence=await page.evaluate('runRacePhoto('+JSON.stringify(shot)+')');
      assert.equal(evidence.hud.trackId,shot.trackId);
    }
    if(process.env.APEX_DUMP)await writeFile(join(out,shot.scene+'.json'),JSON.stringify(evidence||{},null,2));
    let image;
    for(const quality of [94,90,86,82,78]){
      image=await page.capture(quality);if(image.length<=250*1024)break;
    }
    assert.ok(image.length<=250*1024);await writeFile(join(out,shot.name),image);
    console.log(shot.name,image.length,evidence?JSON.stringify({rank:evidence.hud.position,lap:evidence.hud.lap,kmh:evidence.hud.speedKmh,
      gear:evidence.hud.gear,drift:evidence.hud.driftTier,draft:evidence.hud.draftCharge,shield:evidence.shield,missiles:evidence.missiles,split:evidence.hud.sectors[0]}):'garage');
  }
  assert.deepEqual(page.errors,[]);assert.deepEqual(page.external,[]);
}finally{await page.close();}
