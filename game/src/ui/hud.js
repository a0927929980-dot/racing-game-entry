import { getItemDef } from '../data/items.js';
import { getTrackDef } from '../data/tracks.js';
import { drawCircuitPlan } from '../render/minimapRenderer.js';
import { formatMs, ordinal } from './raceTime.js';

const modeNames = {race:'Circuit',practice:'Practice',time_trial:'Time trial',championship:'Grand Prix'};
const cameras = {'3d-chase':'Chase','3d-heli':'Heli','2d-topdown':'Tactical'};
const signed = ms => (ms>0 ? '+' : '')+(ms/1000).toFixed(2)+'s';
const glyphs = {flame:'♨',shield:'⬡',banana:'◒',missile:'➤',oil:'◉',bolt:'ϟ',magnet:'∪',ghost:'◇'};
export function createHud(root, handlers) {
  root.innerHTML = `<section class="timing glass"><header data-field="circuit"></header>
    <div class="race-status"><strong data-field="rank"></strong><b data-field="lap"></b></div>
    ${[['RACE','race'],['LAP','clock'],['BEST','best']].map(([label,id])=>`<div class="clock-row"><span>${label}</span><b data-field="${id}"></b></div>`).join('')}<div class="sectors">${[1,2,3].map(i=>`<b>S${i}<span data-field="s${i}"></span></b>`).join('')}</div><small data-field="ghost"></small></section>
    <div class="mirror" data-field="mirror" aria-label="Rear-view mirror"><small>REAR VIEW</small></div>
    <nav class="race-buttons">${['camera','mouse','weather','mute','pause'].map(id=>`<button data-act="${id}" data-testid="hud-${id}-btn"></button>`).join('')}</nav>
    <section class="map-stack"><canvas width="150" height="86" data-field="map"></canvas><div class="loadout glass"><i data-field="icon"></i><div><small>POWER-UP <kbd>E</kbd></small><b data-field="item"></b><small data-field="buff"></small></div></div></section>
    <section class="telemetry"><div class="state-line" data-field="draft"></div><div class="state-line" data-field="drive"></div>
    <div class="cluster glass"><div class="gear"><div class="rpm-arc" data-field="arc"></div><small>GEAR</small><b data-field="gear"></b><small data-field="revs"></small></div>
    <div class="speedo"><b data-field="speed"></b><small>KM/H</small></div><div class="nitro"><i data-field="charge"></i></div>
    <div class="meter-label"><span>NITRO <kbd>⇧</kbd></span><b data-field="percent"></b></div></div></section>
    <section class="start-panel glass" hidden data-field="start"><div class="start-lights">${'<i></i>'.repeat(5)}</div><b data-field="signal"></b>
    <div class="rev-strip"><i data-field="rev"></i></div><small>Hold W in green at launch</small></section>
    <div class="pause-overlay hidden" data-field="pause"><section class="pause-card glass"><h2>Race paused</h2>
    <p>WASD / arrows drive · Space drift · Shift nitro · E item<br>C camera · V weather · M mouse steering · LMB gas / RMB drift</p>
    <button data-act="resume">Resume · P</button><button data-act="restart">Restart race</button><button data-act="exit">Return to garage</button></section></div>`;
  const indexed = key => Object.fromEntries([...root.querySelectorAll('[data-'+key+']')].map(el=>[el.dataset[key],el]));
  const f=indexed('field'), b=indexed('act'), lamps=root.querySelectorAll('.start-lights i');
  const map=f.map.getContext('2d');
  const actions = {camera:handlers.onCycleCamera,mouse:handlers.onToggleMouse,weather:handlers.onCycleWeather,mute:handlers.onToggleMute,
    pause:handlers.onTogglePause,resume:()=>handlers.onTogglePause(false),restart:handlers.onRestart,exit:handlers.onExit};
  root.onclick = e => actions[e.target.closest('button')?.dataset.act]?.();
  function put(el,text) { if (el.textContent!==text) el.textContent=text; }
  return {update(h,muted,camera='3d-chase',mouse=false,model) {
    put(f.circuit,getTrackDef(h.trackId).nameEn+' / '+modeNames[h.mode]);
    put(f.rank,ordinal(h.position)+' / '+h.totalRacers); put(f.lap,(h.totalLaps===h.lap?'FINAL LAP ':'LAP ')+h.lap+(h.totalLaps?'/'+h.totalLaps:''));
    put(f.race,formatMs(h.raceTimeMs)); put(f.clock,formatMs(h.lapTimeMs)); put(f.best,formatMs(h.bestLapMs));
    h.sectors.forEach((s,i)=>{const el=f['s'+(i+1)];el.parentElement.className=s?.color||'';put(el,s?.deltaMs!=null?signed(s.deltaMs):'—');});
    put(f.ghost,h.splitDeltaMs==null?'':'ECHO '+signed(h.splitDeltaMs));
    put(b.camera,'C · '+cameras[camera]);put(b.mouse,'M · '+(mouse?'Mouse':'Keys'));put(b.weather,'V · '+h.weather);put(b.mute,muted?'Sound off':'Sound on');put(b.pause,'Ⅱ Pause');
    f.mirror.hidden=camera!=='3d-chase'||h.playerFinished;
    if(model) {map.clearRect(0,0,150,86);drawCircuitPlan(map,model,0,0,150,86,h.racersMinimap);}
    const item=getItemDef(h.activeItem);put(f.item,item?.nameEn||'Empty slot');put(f.icon,glyphs[item?.icon]||'◇');f.icon.style.color=item?.color||'#8b9b9d';
    put(f.buff,(h.empPulse?'EMP SHOCKWAVE · ':'')+Object.entries(h.activeBuffs).filter(([,sec])=>sec>0).map(([name,sec])=>name.toUpperCase()+' '+sec.toFixed(1)+'s').join(' · '));
    put(f.draft,h.draftCharge>.05?'DRAFT SLINGSHOT  '+Math.round(h.draftCharge*100)+'%':'');
    put(f.drive,h.landingTimer>0?'CLEAN LANDING +BOOST':h.airborne?'AIRBORNE':h.driftTier?'DRIFT '+['','I','II','III'][h.driftTier]+'  +'+h.driftScore:h.padTimer>0?'BOOST PAD':h.nitroActive?'NITRO ACTIVE':'');
    put(f.gear,String(h.gear));put(f.revs,Math.round(h.rpm/100)*100+' RPM');put(f.speed,String(h.speedKmh));f.arc.style.setProperty('--rev',Math.min(1,h.rpm/9000)*270+'deg');
    f.charge.style.width=h.nitro+'%';put(f.percent,h.nitro+'%');
    const staging=h.phase==='countdown';f.start.hidden=!staging && !h.countdownLabel && !h.perfectLaunch;f.start.classList.toggle('green',!staging);
    lamps.forEach((el,i)=>el.classList.toggle('lit',!staging || i<h.launchLights));f.rev.style.left=h.launchRpm*100+'%';
    put(f.signal,staging?'LAUNCH CONTROL':h.perfectLaunch?'PERFECT LAUNCH +BOOST':'GREEN · GO');f.pause.classList.toggle('hidden',h.phase!=='paused');
  }};
}
