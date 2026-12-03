import { openWebGL, createChaseRenderer } from './render/threeChaseRenderer.js';
import { preloadCars } from './render/carMeshes3d.js';
import { preloadTrackWorld } from './render/trackWorld3d.js';
import { createRaceEngine } from './sim/raceEngine.js';
import { createChampionshipCup } from './sim/championshipCup.js';
import { createRenderer } from './render/renderer.js';
import { createInputController } from './ui/inputController.js';
import { createSoundEngine } from './audio/soundEngine.js';
import { loadProfile, saveProfile } from './core/storage.js';
import { getTrackDef } from './data/tracks.js';
import { purchaseUpgrade } from './data/upgrades.js';
import { cameras, compounds, weatherNames, cycle } from './ui/raceOptions.js';
import { createHud } from './ui/hud.js';
import { createResultsScreen } from './ui/resultsScreen.js';
import { createSetupScreen } from './ui/setupScreen.js';

const byId=id=>document.getElementById(id);
const canvas=byId('game'),stage=canvas.parentElement;
const tactical=canvas.cloneNode(false); tactical.id='tactical'; tactical.hidden=true; canvas.after(tactical);
const layers=Object.fromEntries(['setup','hud','results'].map(k=>[k,byId(k+'-screen')]));
const ghosts={};
let active,profile=loadProfile(), screen='setup', engine, cup, gl, chase, topdown, mode='3d-vista';
let previous=0, accumulated=0, loading=false;
const sound=createSoundEngine(profile.muted);
function show(next) {
  screen=next;
  for(const [k,el] of Object.entries(layers)) el.classList.toggle('hidden',k!==(next==='race'?'hud':next));
}
function save(patch){profile=saveProfile({...profile,...patch});}
function refresh(snapshot=engine.getHudSnapshot()){hud.update(snapshot,profile.muted,mode,input.mouse,engine.trackModel);}
function selectCamera(next) {
  mode=chase?next:'2d-topdown';
  tactical.hidden=mode!=='2d-topdown';canvas.hidden=!tactical.hidden;
  if(!tactical.hidden) topdown??=createRenderer(tactical,engine.trackModel);
  active=tactical.hidden?chase:topdown;
  active.render(engine,mode);refresh();
}
function cycleCamera(){selectCamera(cycle(cameras,mode));}
function toggleMouse(){input.toggleMouse();refresh();}
function weather(){
  const selection=cycle(weatherNames,engine.weatherMode);
  engine.setWeather(selection);save({selectedWeather:selection});refresh();
}
function pitTires(){engine.setPitCompound(cycle(compounds,engine.getHudSnapshot().pitCompound));refresh();}
function pause(){engine.setPaused(engine.phase!=='paused');sound.stopContinuous();refresh();}
function toggleMute(){
  save({muted:sound.setMuted(!profile.muted)});
  if(screen==='setup') setup.render(profile,cup);else refresh();
}
const input=createInputController(stage,()=>screen==='race',{KeyC:cycleCamera,KeyM:toggleMouse,KeyV:weather,KeyT:pitTires,KeyP:pause,Escape:pause});
function dispose(){chase?.dispose();chase=null;topdown=null;}
function garage(refit=false) {
  if(!refit) cup=null;
  sound.stopContinuous();dispose();engine=null;input.clear();show('setup');setup.render(profile,cup);
}
function choose(patch){save(patch);setup.render(profile,cup);}
async function startRace(options={}) {
  if(loading)return;
  const raceMode=options.mode??profile.selectedMode;
  if(raceMode==='championship' && (!cup || cup.complete)) cup=createChampionshipCup();
  if(raceMode!=='championship') cup=null;
  const trackId=cup?.trackId??options.trackId??profile.selectedTrackId;
  loading=true;
  const start=stage.querySelector('[data-action="start-race"]');
  if(start){start.disabled=true;start.textContent='Loading circuit…';}
  gl??=openWebGL(canvas);
  try {
    if(gl) await Promise.all([preloadCars(),preloadTrackWorld(trackId)]);
  }catch{gl=null;}
  loading=false;
  dispose();input.clear();accumulated=0;previous=0;
  engine=createRaceEngine({seed:Date.now()&0x7fffffff,weather:profile.selectedWeather,compound:profile.selectedCompound??'soft',
    carId:profile.selectedCarId,...options,round:cup?.round??1,mode:raceMode,trackId,totalLaps:3,upgrades:profile.upgrades,
    ghostFrames:ghosts[trackId],personalBestMs:profile.bestLaps[trackId]});
  chase=gl?createChaseRenderer(gl,engine):null;
  show('race');chase?.advance(engine,0);selectCamera(mode);
}
function circuitWeather(id){return id && profile.selectedWeather!=='dynamic'?{selectedWeather:getTrackDef(id).defaultWeather}:{};}
function commitResults(r) {
  if(!r || screen!=='race') return;
  const completedRound=cup?.round;
  cup?.record(r);
  sound.stopContinuous();
  const bestLaps={...profile.bestLaps};
  if(r.playerBestLapMs>0) bestLaps[r.trackId]=Math.min(bestLaps[r.trackId]??Infinity,r.playerBestLapMs);
  if(r.mode==='time_trial' && r.ghostFrames?.length>1) ghosts[r.trackId]=r.ghostFrames;
  save({...circuitWeather(cup?.trackId),bestLaps,credits:profile.credits+r.creditsEarned,racesCompleted:profile.racesCompleted+1,totalDriftScore:profile.totalDriftScore+r.driftScore});
  results.render(r,cup?{...cup,completedRound}:null);show('results');
}
const setup=createSetupScreen(layers.setup,{
  trackId:id=>choose({selectedTrackId:id,...circuitWeather(id)}),carId:selectedCarId=>choose({selectedCarId}),
  modeId:selectedMode=>choose({selectedMode,...circuitWeather(selectedMode==='championship'?'night_city':null)}),
  weatherId:selectedWeather=>choose({selectedWeather}),compoundId:selectedCompound=>choose({selectedCompound}),
  upgradeId(id){const r=purchaseUpgrade(profile,id);if(r.ok)choose(r.profile);},
  leave:garage,mute:toggleMute,'start-race':startRace
});
const hud=createHud(layers.hud,{
  camera:cycleCamera,mouse:toggleMouse,weather,tires:pitTires,mute:toggleMute,pause,resume:pause,
  restart:()=>startRace({trackId:engine.trackModel.id,mode:engine.mode}),
  exit(){if(engine.mode==='practice' && engine.playerCar.lapTimes.length)commitResults(engine.finishNow());else garage();}
});
const results=createResultsScreen(layers.results,{again:startRace,next:startRace,setup:garage,refit:()=>garage(true)});
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();chase=null;gl=null;if(engine)selectCamera('2d-topdown');
});
function frame(ts) {
  const dt=Math.min((ts-(previous||ts))/1000,.1);previous=ts;
  if(screen==='race' && !loading) {
    accumulated+=dt;
    while(accumulated>=1/60){
      engine.step(1/60,input.read(1/60));
      active.advance(engine,1/60);
      accumulated-=1/60;
    }
    active.render(engine,mode);
    const snapshot=engine.getHudSnapshot();
    refresh(snapshot);
    sound.handleEvents(engine.drainAudioEvents());sound.updateContinuous(snapshot);
    if(engine.phase==='finished')commitResults(engine.getResultsSnapshot());
  }
  requestAnimationFrame(frame);
}
stage.addEventListener('pointerdown',()=>sound.unlock(),{once:true});
window.addEventListener('keydown',()=>sound.unlock(),{once:true});
const fit=()=>document.documentElement.style.setProperty('--stage-scale',Math.min(innerWidth/1280,innerHeight/720));
window.addEventListener('resize',fit);fit();
Object.defineProperty(window,'__game',{value:{get engine(){return engine;},get camera(){return mode;},get screen(){return screen;},
  get mouse(){return input.mouse;},get cup(){return cup;},get webgl(){return !!chase;},startRace}});
Object.defineProperty(window,'__gameState',{get:()=>({screen,mode:engine?.mode??profile.selectedMode,
  trackId:engine?.trackModel.id??profile.selectedTrackId,carId:engine?.playerCar.carDefId??profile.selectedCarId,
  weather:engine?.weather??profile.selectedWeather,upgrades:{...profile.upgrades},credits:profile.credits,
  hud:engine?.getHudSnapshot()??null,results:engine?.getResultsSnapshot()??null})});
garage();requestAnimationFrame(frame);
