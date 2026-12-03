import { getCarDef } from '../data/cars.js';
import { getTrackDef } from '../data/tracks.js';
import { formatMs, ordinal } from './raceTime.js';

function strategy({telemetry,medal}) {
  const laps=telemetry.slice(-6);
  if(!laps.length)return '';
  const times=laps.map(l=>l.ms),fast=Math.min(...times),range=Math.max(100,Math.max(...times)-fast);
  const xs=laps.map((l,i)=>(i+.5)*300/laps.length);
  const points=laps.map((l,i)=>xs[i]+','+(3+12*(l.ms-fast)/range)).join(' ');
  return `<section class="strategy"><h3>Lap pace · Tire strategy <small>${medal?medal+' medal':''}</small></h3>
    <svg viewBox="0 0 300 18" preserveAspectRatio="none" aria-label="Lap time trend"><polyline points="${points}"/></svg>
    <div>${laps.map(l=>`<span class="${l.compound}"><b>L${l.lap} · ${(l.ms/1000).toFixed(2)}s</b><small>${l.compound} ${l.life}% · ${l.stops} pit</small></span>`).join('')}</div></section>`;
}
export function createResultsScreen(root, handlers) {
  root.onclick=e=>handlers[e.target.closest('button')?.dataset.resAct]?.();
  function render(result,cup) {
    const track=getTrackDef(result.trackId), leader=result.rankings[0].finishTimeMs;
    const best=(result.sectorBest||[]).map((ms,i)=>({ms,i})).filter(s=>Number.isFinite(s.ms)&&s.ms>0).sort((a,b)=>a.ms-b.ms)[0];
    const rows=result.rankings.map(r=>{
      const car=getCarDef(r.carDefId), gap=(r.finishTimeMs-leader)/1000;
      return `<tr class="${r.isPlayer?'your-time':''}"><td>${String(r.rank).padStart(2,'0')}</td><td><i style="background:${car.visual.primaryColor}"></i><b>${r.name}</b><small>${car.name}</small></td><td class="tire-badge ${r.compound}">${r.compound}</td><td>${formatMs(r.finishTimeMs)}</td><td>${r.rank===1?'—':'+'+gap.toFixed(2)}</td></tr>`;
    }).join('');
    const standings=cup?.standings||[];
    const cupBoard=cup ? `<section class="cup-board"><h3>${cup.complete?'Final championship standings':'Championship standings'} <small>PTS</small></h3><ol>${standings.map(r=>
      `<li class="${r.isPlayer?'your-time':''}"><small>${r.rank}</small><b>${r.name}</b><i>+${r.lastPoints}</i><strong>${r.points}</strong></li>`).join('')}</ol></section>`:'';
    const trophy=cup?.complete && cup.trophy;
    root.innerHTML=`<div class="photo-label glass"><small>FINISH CAMERA</small><strong>${track.nameEn}</strong></div>
      <section class="classification glass"><div class="plate-top"><b>APEX HORIZON</b><span>Official results</span></div>
      <header><small>${track.nameEn} · ${cup?'GRAND PRIX '+cup.completedRound+'/3':result.mode.replace('_',' ')}</small><h2 class="${trophy?'trophy':''}">${trophy||ordinal(result.playerRank)+' PLACE'}</h2>${trophy?`<small>Championship podium · ${ordinal(result.playerRank)} this race</small>`:''}</header>
      ${result.rival?`<aside class="duel">◎ TARGET RIVAL · ${result.rival.name}<b>${result.rival.won?'VICTORY +250 CR':'DEFEAT'}</b></aside>`:''}
      <table><thead><tr><th>POS</th><th>DRIVER / CAR</th><th>TIRE</th><th>FINISH</th><th>GAP</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="race-awards"><div>FASTEST LAP<b>${formatMs(result.fastestLapMs)}</b><small>${result.fastestLapRacer||'—'}</small></div><div>SECTOR BEST<b>${best?formatMs(best.ms):'—'}</b><small>${best?'S'+(best.i+1):''}</small></div><div>DRIFT SCORE<b>${result.driftScore}</b><small>+${result.creditsEarned} CR</small></div></div>
      ${strategy(result)}${cupBoard}<footer>${cup && !cup.complete?'<button data-res-act="next">Next round →</button><button data-res-act="refit">Garage refit</button>':'<button data-res-act="again">Race again →</button><button data-res-act="setup">Garage</button>'}</footer></section>`;
  }
  return {render};
}
