import { CARS } from '../data/cars.js';
import { TRACKS } from '../data/tracks.js';
import { getEffectiveCarStats, getUpgradeCost, MAX_UPGRADE_LEVEL, UPGRADE_TRACKS } from '../data/upgrades.js';
import { createTrackModel } from '../sim/trackModel.js';

const MODES = [
  { id: 'time_trial', cn: '计时赛', en: 'Time Trial' },
  { id: 'race', cn: '竞速赛 (5 AI)', en: 'Race (5 AI)' },
  { id: 'practice', cn: '自由练习', en: 'Free Practice' },
];

const WEATHERS = [
  { id: 'sunny', cn: '晴天', en: 'Sunny' },
  { id: 'rain', cn: '雨天', en: 'Rain' },
  { id: 'night', cn: '夜晚', en: 'Night' },
];

function drawMiniTrack(canvas, trackDef) {
  const ctx = canvas.getContext('2d');
  const m = createTrackModel(trackDef, 120);
  const w = canvas.width;
  const h = canvas.height;
  const b = m.bounds;
  const pad = 10;
  const scale = Math.min((w - pad * 2) / Math.max(1, b.maxX - b.minX), (h - pad * 2) / Math.max(1, b.maxY - b.minY));
  const ox = (w - (b.maxX - b.minX) * scale) * 0.5 - b.minX * scale;
  const oy = (h - (b.maxY - b.minY) * scale) * 0.5 - b.minY * scale;

  ctx.fillStyle = trackDef.palette.terrain;
  ctx.fillRect(0, 0, w, h);
  ctx.beginPath();
  for (let i = 0; i < m.points.length; i++) {
    const px = ox + m.points[i].x * scale;
    const py = oy + m.points[i].y * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = trackDef.palette.curbA;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = trackDef.palette.road;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = trackDef.palette.accent;
  ctx.fillRect(ox + m.points[0].x * scale - 2, oy + m.points[0].y * scale - 2, 5, 5);
}

function drawMiniCar(canvas, car) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const v = car.visual;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  // Top-down car facing right
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-14, -10, 7, 3);
  ctx.fillRect(7, -10, 7, 3);
  ctx.fillRect(-14, 7, 7, 3);
  ctx.fillRect(7, 7, 7, 3);
  ctx.fillStyle = v.primaryColor;
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (v.silhouette === 'hypercar' || v.silhouette === 'wedge') {
    ctx.moveTo(19, 0);
    ctx.lineTo(6, -8);
    ctx.lineTo(-17, -8);
    ctx.lineTo(-17, 8);
    ctx.lineTo(6, 8);
    ctx.closePath();
  } else {
    ctx.roundRect(-17, -8, 35, 16, v.silhouette === 'muscle' ? 2 : 5);
  }
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = v.secondaryColor;
  ctx.fillRect(-12, -2, 22, 4);
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-4, -5, 11, 10);
  ctx.restore();
}

function statBarHtml(label, baseVal, bonusVal) {
  const basePct = Math.min(100, (baseVal / 12) * 100);
  const bonusPct = Math.min(100 - basePct, (bonusVal / 12) * 100);
  const plusTxt = bonusVal > 0 ? `<span class="stat-plus">+${bonusVal.toFixed(1)}</span>` : '';
  return `<div class="stat-row">
    <span class="stat-lbl">${label}</span>
    <div class="stat-track">
      <div class="stat-fill" style="width:${basePct.toFixed(1)}%"></div>
      <div class="stat-bonus" style="left:${basePct.toFixed(1)}%;width:${bonusPct.toFixed(1)}%"></div>
    </div>
    <span class="stat-num">${baseVal}${plusTxt}</span>
  </div>`;
}

export function createSetupScreen(rootEl, handlers) {
  let garageOpen = false;

  function render(profile) {
    const selTrack = profile.selectedTrackId;
    const selCar = profile.selectedCarId;
    const selMode = profile.selectedMode;
    const selWeather = profile.selectedWeather;

    const bestMs = profile.bestLaps?.[selTrack];
    const bestTxt = Number.isFinite(bestMs) ? `${(bestMs / 1000).toFixed(2)}s` : '--';

    rootEl.innerHTML = `
      <div class="setup-shell">
        <header class="setup-top">
          <div class="brand">
            <span class="brand-badge">2D ARCADE GP</span>
            <h1>APEX HORIZON</h1>
          </div>
          <div class="top-actions">
            <div class="pill cr-pill" data-testid="credits-display">CR <b>${profile.credits}</b></div>
            <div class="pill">最佳单圈 <b>${bestTxt}</b></div>
            <button class="btn btn-garage" data-action="open-garage">车辆调校 Garage</button>
            <button class="btn btn-icon" data-action="toggle-mute">${profile.muted ? '🔇 静音' : '🔊 音效'}</button>
          </div>
        </header>

        <section class="tracks-row">
          ${TRACKS.map((t) => {
            const active = t.id === selTrack ? 'active' : '';
            const stars = '★'.repeat(t.difficulty) + '☆'.repeat(5 - t.difficulty);
            return `<div class="card track-card ${active}" data-track-id="${t.id}">
              <canvas class="mini-track" width="116" height="68" data-mini-track="${t.id}"></canvas>
              <div class="track-meta">
                <div class="track-title">${t.name} <small>${t.nameEn}</small></div>
                <div class="track-stars" style="color:${t.palette.accent}">${stars}</div>
                <div class="swatches">
                  <span style="background:${t.palette.road}"></span>
                  <span style="background:${t.palette.curbA}"></span>
                  <span style="background:${t.palette.curbB}"></span>
                  <span class="wx-tag">${t.defaultWeather.toUpperCase()}</span>
                </div>
              </div>
            </div>`;
          }).join('')}
        </section>

        <section class="cars-grid">
          ${CARS.map((c) => {
            const active = c.id === selCar ? 'active' : '';
            const eff = getEffectiveCarStats(c.id, profile.upgrades);
            return `<div class="card car-card ${active}" data-car-id="${c.id}">
              <div class="car-head">
                <canvas class="mini-car" width="52" height="28" data-mini-car="${c.id}"></canvas>
                <div>
                  <div class="car-name">${c.name} <small>${c.nameCn}</small></div>
                  <div class="car-trait" style="color:${c.visual.primaryColor}">${c.trait.labelCn}</div>
                </div>
              </div>
              <div class="car-stats">
                ${statBarHtml('极速 SPD', eff.uiBars.base.speed, eff.uiBars.bonus.speed)}
                ${statBarHtml('加速 ACC', eff.uiBars.base.accel, eff.uiBars.bonus.accel)}
                ${statBarHtml('操控 HND', eff.uiBars.base.handling, eff.uiBars.bonus.handling)}
              </div>
            </div>`;
          }).join('')}
        </section>

        <footer class="setup-bottom">
          <div class="seg-group">
            <span class="seg-lbl">模式 MODE</span>
            ${MODES.map((m) => `<button class="seg-btn ${m.id === selMode ? 'active' : ''}" data-mode-id="${m.id}">${m.cn}</button>`).join('')}
          </div>
          <div class="seg-group">
            <span class="seg-lbl">天气 WEATHER</span>
            ${WEATHERS.map((w) => `<button class="seg-btn ${w.id === selWeather ? 'active' : ''}" data-weather-id="${w.id}">${w.cn}</button>`).join('')}
          </div>
          <button class="btn-start" data-action="start-race">开始比赛 START RACE ▶</button>
        </footer>

        ${garageOpen ? renderGarageModal(profile) : ''}
      </div>
    `;

    rootEl.querySelectorAll('canvas[data-mini-track]').forEach((cv) => {
      const def = TRACKS.find((t) => t.id === cv.dataset.miniTrack);
      if (def) drawMiniTrack(cv, def);
    });
    rootEl.querySelectorAll('canvas[data-mini-car]').forEach((cv) => {
      const def = CARS.find((c) => c.id === cv.dataset.miniCar);
      if (def) drawMiniCar(cv, def);
    });
  }

  function renderGarageModal(profile) {
    return `<div class="modal-backdrop" data-action="close-garage">
      <div class="modal-box" data-stop-prop="1">
        <div class="modal-head">
          <h2>车辆调校 GARAGE</h2>
          <div class="pill cr-pill">CR <b>${profile.credits}</b></div>
          <button class="btn" data-action="close-garage">关闭 ✕</button>
        </div>
        <div class="upgrade-list">
          ${UPGRADE_TRACKS.map((u) => {
            const lv = profile.upgrades?.[u.id] || 0;
            const cost = getUpgradeCost(u.id, lv);
            const canBuy = cost !== null && profile.credits >= cost;
            const segs = Array.from({ length: MAX_UPGRADE_LEVEL }, (_, i) => `<span class="lv-seg ${i < lv ? 'on' : ''}"></span>`).join('');
            return `<div class="up-row">
              <div class="up-info">
                <strong>${u.nameCn} ${u.nameEn}</strong>
                <small>${u.descriptionCn}</small>
                <div class="lv-segs">${segs} <span>Lv ${lv}/${MAX_UPGRADE_LEVEL}</span></div>
              </div>
              <button class="btn btn-upgrade" data-upgrade-id="${u.id}" ${canBuy ? '' : 'disabled'}>
                ${cost === null ? 'MAX' : `升级 ${cost} CR`}
              </button>
            </div>`;
          }).join('')}
        </div>
      </div>
    </div>`;
  }

  rootEl.addEventListener('click', (e) => {
    const t = e.target.closest('[data-track-id],[data-car-id],[data-mode-id],[data-weather-id],[data-upgrade-id],[data-action]');
    if (!t) return;
    if (t.dataset.trackId) handlers.onSelectTrack(t.dataset.trackId);
    else if (t.dataset.carId) handlers.onSelectCar(t.dataset.carId);
    else if (t.dataset.modeId) handlers.onSelectMode(t.dataset.modeId);
    else if (t.dataset.weatherId) handlers.onSelectWeather(t.dataset.weatherId);
    else if (t.dataset.upgradeId) handlers.onBuyUpgrade(t.dataset.upgradeId);
    else if (t.dataset.action === 'open-garage') { garageOpen = true; handlers.onRefresh(); }
    else if (t.dataset.action === 'close-garage') {
      if (e.target === t || t.tagName === 'BUTTON') { garageOpen = false; handlers.onRefresh(); }
    } else if (t.dataset.action === 'toggle-mute') handlers.onToggleMute();
    else if (t.dataset.action === 'start-race') handlers.onStartRace();
  });

  return {
    render,
    setGarageOpen(v) { garageOpen = Boolean(v); },
  };
}
