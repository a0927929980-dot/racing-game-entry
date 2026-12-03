import { getCarDef } from '../data/cars.js';
import { getTrackDef } from '../data/tracks.js';
import { formatMs, ordinal } from './raceTime.js';

export function createResultsScreen(root, handlers) {
  function render(result) {
    const track = getTrackDef(result.trackId);
    const leaderTime = result.rankings[0].finishTimeMs;
    const rows = result.rankings.map(r => {
      const car = getCarDef(r.carDefId);
      return `<tr class="${r.isPlayer ? 'your-time' : ''}"><td>${String(r.rank).padStart(2,'0')}</td>
        <td><i style="background:${car.visual.primaryColor}"></i><b>${r.name}</b><small>${car.name}</small></td>
        <td>${formatMs(r.finishTimeMs)}</td><td>${r.rank === 1 ? 'LEADER' : '+'+((r.finishTimeMs-leaderTime)/1000).toFixed(2)}</td></tr>`;
    }).join('');
    root.innerHTML = `<section class="photo-label"><span>FINISH CAMERA</span><strong>${track.nameEn}</strong></section>
      <section class="classification"><div class="plate-top"><span>APEX HORIZON</span><b>OFFICIAL RESULTS</b></div>
      <div class="finish-heading"><small>${track.nameEn.toUpperCase()} · ${result.mode.replace('_',' ').toUpperCase()}</small>
      <h2>${ordinal(result.playerRank)} PLACE</h2></div>
      <table><thead><tr><th>POS</th><th>DRIVER / CAR</th><th>FINISH</th><th>GAP</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="race-awards"><div>FASTEST LAP<b>${formatMs(result.fastestLapMs)}</b><small>${result.fastestLapRacer || ''}</small></div>
        <div>DRIFT SCORE<b>${result.driftScore}</b></div><div>CREDITS<b>+${result.creditsEarned}</b></div></div>
      <div class="result-buttons"><button data-res-act="again">Race again ↗</button><button data-res-act="setup">Garage</button></div></section>`;
  }
  root.onclick = e => {
    const act = e.target.closest('button')?.dataset.resAct;
    if (act === 'again') handlers.onPlayAgain();
    if (act === 'setup') handlers.onBackToSetup();
  };
  return { render };
}
