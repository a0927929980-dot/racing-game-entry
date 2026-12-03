import { getItemDef } from '../data/items.js';
import { getTrackDef } from '../data/tracks.js';
import { drawCircuitPlan } from '../render/minimapRenderer.js';
import { formatMs, ordinal } from './raceTime.js';
import { cameras, weatherNames } from './raceOptions.js';

const formats={race:'Circuit',practice:'Practice',time_trial:'Time trial',championship:'Grand Prix'};
const signed=ms=>(ms>0?'+':'')+(ms/1000).toFixed(2)+'s';
const glyphs={flame:'♨',shield:'⬡',banana:'◒',missile:'➤',oil:'◉',bolt:'ϟ',magnet:'∪',ghost:'◇'};
const wheels=['FL','FR','RL','RR'];
const field=(name,tag='b')=>`<${tag} data-field="${name}"></${tag}>`;

export function createHud(root, handlers) {
  root.innerHTML=`<section class="timing glass">${field('circuit','header')}
    <div class="race-status">${field('rank','strong')}${field('lap')}</div>
    ${[['Race','race'],['Lap','clock'],['Best','best']].map(([label,id])=>`<div class="clock-row"><span>${label}</span>${field(id)}</div>`).join('')}
    <div class="sectors">${[1,2,3].map(i=>`<b>S${i}${field('s'+i,'span')}</b>`).join('')}</div>${field('rival','small')}${field('ghost','small')}</section>
    <div class="mirror" data-field="mirror" aria-label="Rear-view mirror"><small>Rear view</small></div>
    <nav class="race-buttons">${['camera','mouse','weather','mute','pause'].map(id=>`<button data-act="${id}" data-testid="hud-${id}-btn"></button>`).join('')}</nav>
    <aside class="corner glass">${field('forecast','small')}${field('corner')}${field('apex','em')}</aside>
    <section class="map-stack"><canvas width="150" height="86" data-field="map"></canvas><button class="rubber glass" data-act="tires" title="Select tires for the next pit stop">
    ${field('compound')}${field('temp','small')}<div>${wheels.map(id=>`<span>${id} ${field(id)}</span>`).join('')}</div>${field('pit','small')}</button>
    <div class="loadout glass">${field('icon','i')}<div><small>Power-up <kbd>E</kbd></small>${field('item')}${field('buff','small')}</div></div></section>
    <section class="telemetry"><div class="state-line" data-field="draft"></div><div class="state-line" data-field="drive"></div>
    <div class="cluster glass"><div class="gear"><div class="rpm-arc" data-field="arc"></div><small>Gear</small>${field('gear')}${field('revs','small')}</div>
    <div class="speedo">${field('speed')}<small>km/h</small></div><div class="nitro">${field('charge','i')}</div>
    <div class="meter-label"><span>Nitro <kbd>⇧</kbd></span>${field('percent')}</div></div></section>
    <section class="start-panel glass" hidden data-field="start"><div class="start-lights">${'<i></i>'.repeat(5)}</div>${field('signal')}
    <div class="rev-strip">${field('rev','i')}</div><small>Hold W in green at launch</small></section>
    <div class="pause-overlay hidden" data-field="pause"><section class="pause-card glass"><h2>Race paused</h2>
    <p>WASD / arrows drive · Space drift · Shift nitro · E item<br>C camera · T pit tires · V weather · M mouse steering · LMB gas / RMB drift</p>
    <button data-act="resume">Resume · P</button><button data-act="restart">Restart race</button><button data-act="exit">Return to garage</button></section></div>`;
  const index=key=>Object.fromEntries([...root.querySelectorAll('[data-'+key+']')].map(el=>[el.dataset[key],el]));
  const f=index('field'),b=index('act'),lamps=root.querySelectorAll('.start-lights i'),map=f.map.getContext('2d');
  root.onclick=e=>handlers[e.target.closest('button')?.dataset.act]?.();
  function put(el,value){const text=String(value);if(el.textContent!==text)el.textContent=text;}
  return {update(h,muted,camera='3d-vista',mouse=false,model) {
    put(f.circuit,getTrackDef(h.trackId).nameEn+' / '+formats[h.mode]);
    put(f.rank,ordinal(h.position)+' / '+h.totalRacers);put(f.lap,(h.totalLaps===h.lap?'Final lap ':'Lap ')+h.lap+(h.totalLaps?'/'+h.totalLaps:''));
    put(f.race,formatMs(h.raceTimeMs));put(f.clock,formatMs(h.lapTimeMs));put(f.best,formatMs(h.bestLapMs));
    h.sectors.forEach((s,i)=>{const el=f['s'+(i+1)];el.parentElement.className=s?.color||'';put(el,s?.deltaMs!=null?signed(s.deltaMs):'—');});
    put(f.ghost,h.splitDeltaMs==null?'':'ECHO '+signed(h.splitDeltaMs));
    put(f.rival,h.rival?'◎ RIVAL: '+h.rival.name+'  '+signed(h.rival.gapMs):'');
    put(f.forecast,h.forecast.length>1?h.forecast.map((w,i)=>'L'+(i+1)+' '+weatherNames[w]).join(' → '):'');
    put(f.corner,h.corner||'Starting grid');put(f.apex,h.pitTimer>0?'PIT CREW: FRESH TIRES!':h.apexTimer>0?'PERFECT APEX ×'+h.apexCombo+' · +EXIT BOOST':'');
    wheels.forEach((w,i)=>put(f[w],Math.round(h.tires[i])+'%'));
    put(f.compound,h.compound+' '+Math.round(h.tires.reduce((sum,v)=>sum+v,0)/4)+'%');put(f.temp,Math.round(h.tireTemp)+'°C');
    b.tires.className='rubber glass '+h.compound;put(f.pit,'T · Pit → '+h.pitCompound);
    put(b.camera,'C · '+cameras[camera]);put(b.mouse,'M · '+(mouse?'Mouse':'Keys'));put(b.weather,'V · '+weatherNames[h.weather]);put(b.mute,muted?'Sound off':'Sound on');put(b.pause,'Ⅱ Pause');
    f.mirror.hidden=camera==='2d-topdown'||h.playerFinished;
    if(model){map.clearRect(0,0,150,86);drawCircuitPlan(map,model,0,0,150,86,h.racersMinimap);}
    const item=getItemDef(h.activeItem);put(f.item,item?.nameEn||'Empty slot');put(f.icon,glyphs[item?.icon]||'◇');f.icon.style.color=item?.color||'#8b9b9d';
    put(f.buff,(h.empPulse?'EMP SHOCKWAVE · ':'')+Object.entries(h.activeBuffs).filter(([,s])=>s>0).map(([name,s])=>name+' '+s.toFixed(1)+'s').join(' · '));
    put(f.draft,h.draftCharge>.05?'DRAFT SLINGSHOT  '+Math.round(h.draftCharge*100)+'%':'');
    put(f.drive,h.landingTimer>0?'CLEAN LANDING +BOOST':h.airborne?'AIRBORNE':h.driftTier?'DRIFT '+['','I','II','III'][h.driftTier]+'  +'+h.driftScore:h.padTimer>0?'BOOST PAD':h.nitroActive?'NITRO ACTIVE':'');
    put(f.gear,h.gear);put(f.revs,Math.round(h.rpm/100)*100+' RPM');put(f.speed,h.speedKmh);f.arc.style.setProperty('--rev',Math.min(1,h.rpm/9000)*270+'deg');
    f.charge.style.width=h.nitro+'%';put(f.percent,h.nitro+'%');
    const staging=h.phase==='countdown';f.start.hidden=!staging&&!h.countdownLabel&&!h.perfectLaunch;f.start.classList.toggle('green',!staging);
    lamps.forEach((el,i)=>el.classList.toggle('lit',!staging||i<h.launchLights));f.rev.style.left=h.launchRpm*100+'%';
    put(f.signal,staging?'LAUNCH CONTROL':h.perfectLaunch?'PERFECT LAUNCH +BOOST':'GREEN · GO');f.pause.classList.toggle('hidden',h.phase!=='paused');
  }};
}
