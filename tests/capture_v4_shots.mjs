import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome } from './offlineChrome.mjs';

const manifest = JSON.parse(await readFile(process.env.APEX_MANIFEST || new URL('../shots.json', import.meta.url)));
const output = process.env.APEX_SHOT_DIR || fileURLToPath(new URL('../screenshots/', import.meta.url));
const review = process.env.APEX_REVIEW_DIR;
await mkdir(output, { recursive: true });
if (review) await mkdir(review, { recursive: true });
const browser = await openChrome();

// Load the external test drivers into this tab. Only normal driving inputs enter the game.
async function driverModule(name) {
  let source = await readFile(new URL('./' + name + '.mjs', import.meta.url), 'utf8');
  source = source.replaceAll('../game/src/', browser.origin + '/src/');
  if (source.includes('./raceDriver.mjs')) source = source.replace('./raceDriver.mjs', await driverModule('raceDriver'));
  return 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
}

function drivePhoto(options, drivers) {
  const game = window.__game;
  return game.startRace(options).then(() => {
    const e = game.engine, p = e.playerCar, dt = 1 / 60;
    const normalStep = e.step.bind(e);
    const { scene, tick: target, seed, variant, lane } = options;
    let tick = 0;
    function step() {
      const input = scene === 'cover' ? drivers.heroDrive(e, tick, variant, options) :
        scene === 'combat' ? drivers.mountainDrive(e, tick, seed, lane) :
        drivers.computeAiInput(p, e.racers, e.powerups.hazards, e.trackModel, null, dt);
      normalStep(dt, input);
      tick++;
    }
    if (scene === 'finish') e.skipCountdown();
    while (target ? tick < target - 150 : !e.racers.some(c => c.totalProgress > e.trackModel.totalLength * 2.84)) {
      step();
      if (tick > 11000) throw Error('Race did not reach the photo approach');
    }
    e.drainAudioEvents();
    e.step = step;
    try {
      while (target ? tick <= target : game.screen !== 'results') {
        nextFrame();
        if (tick > 14000) throw Error('Race did not finish');
      }
    } finally {
      e.step = normalStep;
    }
    return { tick, camera:game.camera, track:e.trackModel.id, hud:e.getHudSnapshot(), result:e.getResultsSnapshot(),
      standings:game.cup?.standings, shield:p.shieldTimer, missiles:e.powerups.projectiles.length,
      emp:e.powerups.fxEvents.some(f=>f.type==='emp'), contact:Math.max(p.wallHitTimer,p.contactTimer),
      poses:e.racers.map(c=>({id:c.carDefId,s:c.s,d:c.d,rank:c.rank})), distanceToStripe:e.trackModel.totalLength-p.s };
  });
}

async function photo(options) {
  const result = await browser.evaluate('window.photograph(' + JSON.stringify(options) + ')');
  assert.equal(result.track, options.trackId);
  assert.equal(result.camera, '3d-vista');
  return result;
}

async function capture() {
  for (const quality of [86,84,82,80,78,75,72,66]) {
    const image = await browser.capture(quality);
    if (image.byteLength <= 196_875) return image;
  }
  throw Error('Frame exceeds the JPEG budget');
}

async function resize(width, height) {
  await browser.send('Emulation.setDeviceMetricsOverride', {width,height,screenWidth:width,screenHeight:height,deviceScaleFactor:1,mobile:false});
  await browser.waitFor('innerWidth===' + width);
}

try {
  await browser.send('Page.addScriptToEvaluateOnNewDocument', {source:`
    let nextId=0, clock=1000;
    const frames=new Map();
    window.requestAnimationFrame=fn=>{frames.set(++nextId,fn);return nextId};
    window.cancelAnimationFrame=id=>frames.delete(id);
    window.nextFrame=()=>{clock+=1000/60+.000001;const batch=[...frames.values()];frames.clear();for(const fn of batch)fn(clock)};
  `});
  await browser.navigate();
  await browser.waitFor("window.__game?.screen==='setup'");
  const imports = await Promise.all([driverModule('heroDriver'),driverModule('mountainDriver')]);
  await browser.evaluate(`(async()=>{
    const [{heroDrive},{mountainDrive},{computeAiInput}]=await Promise.all([
      import(${JSON.stringify(imports[0])}),import(${JSON.stringify(imports[1])}),import('./src/sim/aiController.js')]);
    window.photograph=options=>(${drivePhoto})(options,{heroDrive,mountainDrive,computeAiInput});nextFrame();
  })()`);
  for (const shot of [...manifest].sort((a,b)=>Number(a.scene==='garage')-Number(b.scene==='garage'))) {
    if (process.env.APEX_ONLY && process.env.APEX_ONLY !== shot.scene) continue;
    let state;
    if (shot.scene === 'garage') {
      await browser.navigate();
      await browser.waitFor("window.__game?.screen==='setup'");
      await browser.evaluate("document.querySelector('[data-mode-id=championship]').click()");
      await browser.evaluate("Promise.all(['showroom','circuits'].map(name=>{const image=new Image();image.src='./art/'+name+'.webp';return image.decode()})).then(()=>document.fonts.ready)");
    } else {
      if (shot.scene === 'finish') {
        const first = await photo({...shot,trackId:'night_city',weather:'night'});
        assert.equal(first.standings.length, 6);
      }
      state = await photo(shot);
    }
    const image = await capture();
    await writeFile(join(output, shot.name), image);
    if (review) {
      if (state) await writeFile(join(review, shot.scene+'.json'), JSON.stringify(state,null,2));
      await resize(768,480);
      await writeFile(join(review,shot.name), await browser.capture(90));
      await resize(1280,720);
    }
    console.log(shot.name, image.length, state ? JSON.stringify({camera:state.camera,lap:state.hud.lap,
      rank:state.hud.position,kmh:state.hud.speedKmh,gear:state.hud.gear,compound:state.hud.compound}) : 'garage');
  }
  assert.deepEqual(browser.errors, []);
  assert.deepEqual(browser.external, []);
} finally {
  await browser.close();
}
