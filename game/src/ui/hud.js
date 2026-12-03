import { getItemDef } from '../data/items.js';

function formatMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const cs = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

const WX_LABELS = { sunny: '☀ 晴天', rain: '🌧 雨天', night: '🌙 夜晚' };

export function createHud(rootEl, handlers) {
  rootEl.innerHTML = `
    <div class="hud-layer">
      <div class="hud-tl">
        <div class="hud-rank" data-hud="rank">1st <small>/ 6</small></div>
        <div class="hud-lap" data-hud="lap">LAP 1/3</div>
        <div class="hud-times">
          <div>RACE <b data-hud="raceTime">00:00.00</b></div>
          <div>LAP <b data-hud="lapTime">00:00.00</b></div>
          <div>BEST <b data-hud="bestTime">--:--.--</b></div>
          <div class="hud-split" data-hud="split"></div>
        </div>
      </div>

      <div class="hud-tr">
        <button class="hud-btn" data-hud-act="weather" data-hud="weatherBtn">🌙 夜晚 [V]</button>
        <button class="hud-btn" data-hud-act="mute" data-hud="muteBtn">🔊</button>
        <button class="hud-btn" data-hud-act="pause">⏸ [P]</button>
        <button class="hud-btn danger" data-hud-act="exit">退出</button>
      </div>

      <div class="hud-center" data-hud="center"></div>

      <div class="hud-bl">
        <div class="item-slot" data-hud="itemSlot">
          <div class="item-key">[E]</div>
          <div class="item-name" data-hud="itemName">空 EMPTY</div>
        </div>
        <div class="buff-row" data-hud="buffs"></div>
      </div>

      <div class="hud-bc">
        <div class="drift-banner" data-hud="drift"></div>
      </div>

      <div class="hud-br">
        <div class="speedo"><b data-hud="speed">0</b> <span>KM/H</span></div>
        <div class="nitro-wrap">
          <div class="nitro-label">NITRO [SHIFT] <b data-hud="nitroPct">0%</b></div>
          <div class="nitro-bar"><div class="nitro-fill" data-hud="nitroFill"></div></div>
        </div>
        <div class="controls-hint">WASD/方向键 驾驶 · Space 漂移 · Shift 氮气 · E 道具 · V 天气</div>
      </div>

      <div class="pause-overlay hidden" data-hud="pauseBox">
        <div class="pause-card">
          <h2>比赛暂停 PAUSED</h2>
          <button class="btn-start" data-hud-act="resume">继续比赛 Resume</button>
          <button class="btn" data-hud-act="restart">重新开始 Restart</button>
          <button class="btn" data-hud-act="exit">返回主界面 Setup</button>
        </div>
      </div>
    </div>
  `;

  const q = (k) => rootEl.querySelector(`[data-hud="${k}"]`);
  const els = {
    rank: q('rank'),
    lap: q('lap'),
    raceTime: q('raceTime'),
    lapTime: q('lapTime'),
    bestTime: q('bestTime'),
    split: q('split'),
    weatherBtn: q('weatherBtn'),
    muteBtn: q('muteBtn'),
    center: q('center'),
    itemSlot: q('itemSlot'),
    itemName: q('itemName'),
    buffs: q('buffs'),
    drift: q('drift'),
    speed: q('speed'),
    nitroPct: q('nitroPct'),
    nitroFill: q('nitroFill'),
    pauseBox: q('pauseBox'),
  };

  rootEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hud-act]');
    if (!btn) return;
    const act = btn.dataset.hudAct;
    if (act === 'weather') handlers.onCycleWeather();
    else if (act === 'mute') handlers.onToggleMute();
    else if (act === 'pause') handlers.onTogglePause();
    else if (act === 'resume') handlers.onTogglePause(false);
    else if (act === 'restart') handlers.onRestart();
    else if (act === 'exit') handlers.onExit();
  });

  function update(hud, muted) {
    if (!hud) return;
    els.rank.innerHTML = `${ordinal(hud.position)} <small>/ ${hud.totalRacers}</small>`;
    els.lap.textContent = hud.totalLaps ? `LAP ${hud.lap}/${hud.totalLaps}` : `LAP ${hud.lap} · FREE`;
    els.raceTime.textContent = formatMs(hud.raceTimeMs);
    els.lapTime.textContent = formatMs(hud.lapTimeMs);
    els.bestTime.textContent = formatMs(hud.bestLapMs);

    if (hud.mode === 'time_trial' && Number.isFinite(hud.splitDeltaMs)) {
      const sign = hud.splitDeltaMs <= 0 ? '-' : '+';
      els.split.textContent = `GHOST ${sign}${Math.abs(hud.splitDeltaMs / 1000).toFixed(2)}s`;
      els.split.className = `hud-split ${hud.splitDeltaMs <= 0 ? 'ahead' : 'behind'}`;
    } else {
      els.split.textContent = '';
    }

    els.weatherBtn.textContent = `${WX_LABELS[hud.weather] || hud.weather} [V]`;
    els.muteBtn.textContent = muted ? '🔇' : '🔊';
    els.center.textContent = hud.countdownLabel || '';
    els.center.style.display = hud.countdownLabel ? 'block' : 'none';

    const itemDef = hud.activeItem ? getItemDef(hud.activeItem) : null;
    if (itemDef) {
      els.itemSlot.style.borderColor = itemDef.color;
      els.itemName.textContent = `${itemDef.nameCn} ${itemDef.nameEn}`;
      els.itemName.style.color = itemDef.color;
    } else {
      els.itemSlot.style.borderColor = 'rgba(148, 163, 184, 0.3)';
      els.itemName.textContent = '空 EMPTY';
      els.itemName.style.color = '#94A3B8';
    }

    const activeBuffs = [];
    if (hud.activeBuffs.shield > 0) activeBuffs.push(`护盾 ${hud.activeBuffs.shield}s`);
    if (hud.activeBuffs.phantom > 0) activeBuffs.push(`幽灵 ${hud.activeBuffs.phantom}s`);
    if (hud.activeBuffs.magnet > 0) activeBuffs.push(`磁铁 ${hud.activeBuffs.magnet}s`);
    if (hud.activeBuffs.boost > 0) activeBuffs.push(`涡轮 ${hud.activeBuffs.boost}s`);
    if (hud.activeBuffs.miniTurbo > 0) activeBuffs.push(`小喷 ${hud.activeBuffs.miniTurbo}s`);
    if (hud.activeBuffs.slow > 0) activeBuffs.push(`减速 ${hud.activeBuffs.slow}s`);
    els.buffs.innerHTML = activeBuffs.map((b) => `<span class="buff-pill">${b}</span>`).join('');

    if (hud.driftScore > 0) {
      els.drift.textContent = `DRIFT +${hud.driftScore} · TIER ${hud.driftTier}`;
      els.drift.className = `drift-banner on tier-${hud.driftTier}`;
    } else if (hud.bankedDriftScore > 0) {
      els.drift.textContent = `DRIFT BANKED: ${hud.bankedDriftScore}`;
      els.drift.className = 'drift-banner';
    } else {
      els.drift.textContent = '';
      els.drift.className = 'drift-banner';
    }

    els.speed.textContent = String(hud.speedKmh);
    els.nitroPct.textContent = `${hud.nitro}%`;
    els.nitroFill.style.width = `${hud.nitro}%`;
    els.nitroFill.className = `nitro-fill ${hud.nitroActive ? 'burning' : ''}`;
    els.pauseBox.classList.toggle('hidden', hud.phase !== 'paused');
  }

  return { update };
}
