import { CARS } from '../data/cars.js';
import { TRACKS } from '../data/tracks.js';
import { getEffectiveCarStats, getUpgradeCost, UPGRADE_TRACKS } from '../data/upgrades.js';

const modes = { race:'Single Race', championship:'Grand Prix Cup', time_trial:'Time Trial', practice:'Practice' };
const weather = { sunny:'Sun', rain:'Rain', night:'Night' };
const surfaces = ['Street asphalt','Canyon dirt','Alpine pass'];
const classes = ['GT3 coupe','Formula','JDM fastback','Trophy truck','Le Mans prototype','V8 muscle'];
const perks = ['Balanced grip','Top speed','Drift charge +25%','Terrain resist +55%','Instant torque','Nitro range +20%'];
const statLabels = { speed:'SPD', accel:'ACC', handling:'HND' };

function choices(title, values, current, key, locked) {
  return `<div class="choices"><h2>${title}</h2><div>${Object.entries(values).map(([id,name]) =>
    `<button data-${key}-id="${id}" aria-pressed="${id===current}" ${locked ? 'disabled' : ''}>${name}</button>`).join('')}</div></div>`;
}

export function createSetupScreen(root, handlers) {
  function render(profile, cup) {
    const inCup = Boolean(cup && !cup.complete);
    const mode = inCup ? 'championship' : profile.selectedMode;
    const trackId = inCup ? cup.trackId : mode==='championship' ? TRACKS[0].id : profile.selectedTrackId;
    const record = profile.bestLaps[trackId];
    root.innerHTML = `<main class="setup-shell"><header class="garage-top"><h1><i class="apex-mark"></i>APEX HORIZON</h1>
      <div><span>TRACK BEST <b>${record ? (record/1000).toFixed(2)+'s' : '—'}</b></span><span data-testid="credits-display">CREDITS <b>${profile.credits} CR</b></span>
      ${inCup?'<button data-action="leave">Leave cup</button>':''}<button data-action="mute">Sound ${profile.muted ? 'off' : 'on'}</button></div></header>
      <section class="grid-room"><section><h2>Circuit selection</h2><div class="track-grid">${TRACKS.map((t,i) =>
      `<button data-track-id="${t.id}" aria-pressed="${t.id===trackId}" ${mode==='championship' ? 'disabled' : ''} style="--paint:${t.palette.accent}">
      <i style="background-position-x:${50*i}%"></i><small>${surfaces[i]}</small><strong>${t.nameEn}</strong></button>`).join('')}</div></section>
      <section><h2>Vehicle showroom</h2><div class="car-grid">${CARS.map((car,i) => {
      const stats = getEffectiveCarStats(car.id,profile.upgrades).uiBars.total;
      return `<button data-car-id="${car.id}" aria-pressed="${car.id===profile.selectedCarId}" ${inCup?'disabled':''} style="--paint:${car.visual.primaryColor}">
      <div class="car-art"><i style="background-position-x:${i*20}%"></i><small>${classes[i]}</small></div>
      <div class="car-spec"><strong>${car.name}</strong><small>${perks[i]}</small><div class="stat-row">${Object.entries(stats).map(([k,v]) =>
      `<span>${statLabels[k]} <b>${v}</b><i><em style="width:${v/12*100}%"></em></i></span>`).join('')}</div></div></button>`;
      }).join('')}</div></section></section>
      <section class="tuning"><h2>Garage upgrades</h2>${UPGRADE_TRACKS.map(u => {
      const level = profile.upgrades[u.id], cost = getUpgradeCost(u.id,level);
      return `<button data-upgrade-id="${u.id}" title="${u.descriptionCn}" ${cost===null || cost>profile.credits?'disabled':''}>${u.nameEn} <b>${level}/5</b><small>${cost===null?'MAX':cost+' CR ↑'}</small></button>`;
      }).join('')}</section>
      <footer class="garage-footer">${choices('Race format',modes,mode,'mode',inCup)}${choices('Weather',weather,profile.selectedWeather,'weather')}
      <button class="btn-start" data-action="start-race">${mode==='championship'?`Grand Prix · ${inCup?'Round '+cup.round:'3 circuits'}`:'Start race'} <span>→</span></button></footer>
      <aside class="keys"><b>WASD / ↑↓←→</b> drive <b>Space</b> drift <b>Shift</b> nitro <b>E</b> item <b>C</b> camera <b>V</b> weather <b>P</b> pause <b>M</b> mouse steering · LMB gas / RMB drift</aside></main>`;
  }
  root.addEventListener('click', event => {
    const d = event.target.closest('button')?.dataset;
    if (!d) return;
    for (const key of ['Track','Car','Mode','Weather']) {
      const value=d[key.toLowerCase()+'Id'];
      if(value) handlers['onSelect'+key](value);
    }
    if (d.upgradeId) handlers.onBuyUpgrade(d.upgradeId);
    if (d.action==='leave') handlers.onLeaveCup();
    if (d.action==='mute') handlers.onToggleMute();
    if (d.action==='start-race') handlers.onStartRace();
  });
  return {render};
}
