import { getCarDef } from '../data/cars.js';
import { getTrackDef } from '../data/tracks.js';

function formatMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const cs = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function ordinal(n) {
  if (n === 1) return '1ST PLACE';
  if (n === 2) return '2ND PLACE';
  if (n === 3) return '3RD PLACE';
  return `${n}TH PLACE`;
}

export function createResultsScreen(rootEl, handlers) {
  function render(results) {
    if (!results) return;
    const track = getTrackDef(results.trackId);
    const rows = results.rankings.map((r) => {
      const car = getCarDef(r.carDefId);
      return `<tr class="${r.isPlayer ? 'player-row' : ''}">
        <td>#${r.rank}</td>
        <td>${r.name}${r.isPlayer ? ' (YOU)' : ''}</td>
        <td><span class="dot" style="background:${car.visual.primaryColor}"></span>${car.name}</td>
        <td>${formatMs(r.finishTimeMs)}</td>
        <td>${formatMs(r.bestLapMs)}</td>
      </tr>`;
    }).join('');

    rootEl.innerHTML = `
      <div class="results-overlay">
        <div class="results-card">
          <div class="res-head">
            <div>
              <div class="res-sub">${track.name} · ${results.mode.toUpperCase()}</div>
              <h2>${ordinal(results.playerRank)}</h2>
            </div>
            <div class="res-highlights">
              <div class="hl-box">
                <span>最快圈速 Fastest Lap</span>
                <b>${formatMs(results.fastestLapMs)} <small>${results.fastestLapRacer || ''}</small></b>
              </div>
              <div class="hl-box">
                <span>漂移总分 Drift</span>
                <b>${results.driftScore}</b>
              </div>
              <div class="hl-box cr">
                <span>奖励 Credits</span>
                <b>+${results.creditsEarned} CR</b>
              </div>
            </div>
          </div>

          <table class="rank-table">
            <thead>
              <tr><th>名次</th><th>车手</th><th>赛车</th><th>完赛时间</th><th>最快单圈</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>

          <div class="res-actions">
            <button class="btn-start" data-res-act="again">再来一局 Play Again</button>
            <button class="btn" data-res-act="setup">返回主界面 Back to Setup</button>
          </div>
        </div>
      </div>
    `;
  }

  rootEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-res-act]');
    if (!btn) return;
    if (btn.dataset.resAct === 'again') handlers.onPlayAgain();
    else if (btn.dataset.resAct === 'setup') handlers.onBackToSetup();
  });

  return { render };
}
