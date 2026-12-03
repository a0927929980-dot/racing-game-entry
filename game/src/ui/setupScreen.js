import { CARS } from '../data/cars.js';
import { TRACKS } from '../data/tracks.js';
import { getEffectiveCarStats, getUpgradeCost, MAX_UPGRADE_LEVEL, UPGRADE_TRACKS } from '../data/upgrades.js';
import { createTrackModel } from '../sim/trackModel.js';
import { drawCircuitPlan } from '../render/minimapRenderer.js';
import { detectCorners } from '../render/trackRenderer.js';
import { renderCarPreviewCanvas } from '../render/carSilhouettes.js';

const modes = { race: 'Race · 6 cars', time_trial: 'Time trial', practice: 'Practice' };
const weather = { sunny: 'Sun', rain: 'Rain', night: 'Night' };
const surfaces = ['Street asphalt', 'Loose dirt', 'Mountain pass'];
const classes = ['GT coupe', 'Open wheel', 'Wedge fastback', 'Trophy truck', 'Electric prototype', 'V8 muscle'];
const perks = ['Balanced grip', 'Highest top speed', '+25% drift charge', '55% terrain resistance', 'Instant torque', '+20% nitro range'];
const circuits = TRACKS.map(t => createTrackModel(t));

function drawTrackPreview(canvas, model) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const pal = model.palette;
  ctx.fillStyle = pal.terrain;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = pal.terrainAccent;
  ctx.lineWidth = 2;
  for (let y = -10; y < h + 60; y += 18) {
    ctx.beginPath();
    if (model.id === 'night_city') {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.moveTo(y * 2, 0);
      ctx.lineTo(y * 2 - 50, h);
    } else {
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.35, y - 70, w * 0.6, y + 35, w, y - 45);
    }
    ctx.stroke();
  }
  drawCircuitPlan(ctx, model, 0, 0, w, h);
}

function selectors(title, values, current, key) {
  return `<div class="selectors"><b>${title}</b>${Object.entries(values).map(([id, name]) =>
    `<button data-${key}-id="${id}" aria-pressed="${id === current}">${name}</button>`).join('')}</div>`;
}

export function createSetupScreen(root, handlers) {
  function render(profile) {
    const record = profile.bestLaps[profile.selectedTrackId];
    root.innerHTML = `<div class="setup-shell">
      <header class="garage-top"><h1><i class="apex-mark" aria-hidden="true"></i>APEX HORIZON</h1>
        <div><span>TRACK BEST <strong>${Number.isFinite(record) ? (record / 1000).toFixed(2) + 's' : '—'}</strong></span>
        <span data-testid="credits-display">CREDITS <strong>${profile.credits} CR</strong></span>
        <button data-action="toggle-mute">Sound ${profile.muted ? 'off' : 'on'}</button></div></header>
      <section class="track-menu"><h2>Circuit selection <small>赛道</small></h2><div class="garage-grid">
      ${TRACKS.map((t, i) => `<button class="track-card" data-track-id="${t.id}" aria-pressed="${t.id === profile.selectedTrackId}" style="--paint:${t.palette.accent}">
        <canvas width="320" height="170" data-track-art="${i}"></canvas><span class="track-spec"><small>${surfaces[i]}</small><strong>${t.nameEn}</strong><span>${t.name} · ${detectCorners(circuits[i]).length} turns</span></span></button>`).join('')}</div></section>
      <section class="car-menu"><h2>Starting lineup <small>车辆选择</small></h2><div class="garage-grid">
      ${CARS.map((car, i) => {
        const stats = getEffectiveCarStats(car.id, profile.upgrades).uiBars.total;
        return `<button class="car-card" data-car-id="${car.id}" aria-pressed="${car.id === profile.selectedCarId}" style="--paint:${car.visual.primaryColor}">
          <canvas width="480" height="320" data-car-art="${i}"></canvas><span class="car-spec"><small>${classes[i]}</small><strong>${car.name}</strong>
          <span class="perk">${perks[i]}</span><span class="stat-stack">${Object.entries(stats).map(([stat, value]) =>
            `<span class="garage-stat"><b>${{ speed: 'SPD', accel: 'ACC', handling: 'HND' }[stat]}</b><i><em style="width:${value * 100 / 12}%"></em></i><b>${value}</b></span>`).join('')}</span></span></button>`;
      }).join('')}</div></section>
      <section class="garage-tuning"><h2>Garage upgrades</h2>${UPGRADE_TRACKS.map(u => {
        const level = profile.upgrades[u.id];
        const cost = getUpgradeCost(u.id, level);
        return `<button data-upgrade-id="${u.id}" title="${u.descriptionCn}" ${cost === null || cost > profile.credits ? 'disabled' : ''}><span>${u.nameEn} <b>${level}/${MAX_UPGRADE_LEVEL}</b></span><small>${cost === null ? 'MAX' : '+ ' + cost + ' CR'}</small></button>`;
      }).join('')}</section>
      <footer class="garage-footer"><div class="garage-options">${selectors('Mode', modes, profile.selectedMode, 'mode')}${selectors('Weather', weather, profile.selectedWeather, 'weather')}</div>
        <button class="btn-start" data-action="start-race">START RACE <span>➜</span></button></footer>
      <aside class="drive-keys"><b>WASD / ↑↓←→</b> DRIVE <b>SPACE</b> DRIFT <b>SHIFT</b> NITRO <b>E</b> ITEM <b>V</b> WEATHER <b>P</b> PAUSE</aside></div>`;
    root.querySelectorAll('[data-car-art]').forEach(c => renderCarPreviewCanvas(c, CARS[c.dataset.carArt]));
    root.querySelectorAll('[data-track-art]').forEach(c => drawTrackPreview(c, circuits[c.dataset.trackArt]));
  }

  root.addEventListener('click', event => {
    const d = event.target.closest('button')?.dataset;
    if (!d) return;
    if (d.trackId) handlers.onSelectTrack(d.trackId);
    if (d.carId) handlers.onSelectCar(d.carId);
    if (d.modeId) handlers.onSelectMode(d.modeId);
    if (d.weatherId) handlers.onSelectWeather(d.weatherId);
    if (d.upgradeId) handlers.onBuyUpgrade(d.upgradeId);
    if (d.action === 'toggle-mute') handlers.onToggleMute();
    if (d.action === 'start-race') handlers.onStartRace();
  });
  return { render };
}
