import { getItemDef } from '../data/items.js';
import { getTrackDef } from '../data/tracks.js';
import { formatMs, ordinal } from './raceTime.js';

export function createHud(root, handlers) {
  root.innerHTML = `
    <section class="timing instrument">
      <div class="hud-kicker" data-field="circuit"></div>
      <div class="race-status"><strong data-field="rank"></strong><span data-field="lap"></span></div>
      <div class="clock-row"><span>RACE</span><b data-field="race"></b></div>
      <div class="clock-row"><span>LAP</span><b data-field="clock"></b></div>
      <div class="clock-row"><span>BEST</span><b data-field="best"></b></div>
      <small data-field="split"></small>
    </section>
    <nav class="race-buttons"><button data-act="weather" aria-label="Cycle weather"></button>
      <button data-act="mute" aria-label="Toggle sound"></button><button data-act="pause">Ⅱ PAUSE</button></nav>
    <section class="loadout instrument"><div class="hud-kicker">ITEM <kbd>E</kbd></div>
      <b data-field="item"></b><small data-field="buff"></small></section>
    <section class="telemetry instrument"><div class="hud-kicker" data-field="drive"></div>
      <div class="speedo"><strong data-field="speed"></strong> KM/H</div>
      <div class="nitro-meter"><i data-field="charge"></i></div>
      <div class="meter-label"><span data-field="nitroMode">NITRO · SHIFT</span><b data-field="percent"></b></div></section>
    <section class="start-panel instrument hidden" data-field="start">
      <div class="start-lights">${'<i></i>'.repeat(5)}</div><b data-field="signal"></b>
      <div class="rev-strip"><i data-field="rpm"></i></div><small>W / ↑ &nbsp; HOLD REVS IN GREEN AT GO</small></section>
    <div class="pause-overlay hidden" data-field="pause"><section class="pause-card instrument">
      <div class="hud-kicker">RACE CONTROL</div><h2>Paused</h2>
      <p>WASD / arrows drive · Space drift<br>Shift nitro · E use item · V weather</p>
      <button data-act="resume">Resume · P</button><button data-act="restart">Restart</button><button data-act="exit">Return to garage</button></section></div>`;
  const fields = Object.fromEntries([...root.querySelectorAll('[data-field]')].map(el => [el.dataset.field, el]));
  const buttons = Object.fromEntries([...root.querySelectorAll('[data-act]')].map(el => [el.dataset.act, el]));
  const lamps = root.querySelectorAll('.start-lights i');
  const actions = { pause: handlers.onTogglePause, resume: () => handlers.onTogglePause(false),
    mute: handlers.onToggleMute, weather: handlers.onCycleWeather, restart: handlers.onRestart, exit: handlers.onExit };
  root.onclick = event => actions[event.target.closest('button')?.dataset.act]?.();
  function put(el, value) { if (el.textContent !== value) el.textContent = value; }

  function update(hud, muted) {
    const t = getTrackDef(hud.trackId);
    put(fields.circuit, t.nameEn.toUpperCase() + '  /  ' + ({race:'CIRCUIT', practice:'PRACTICE', time_trial:'TIME TRIAL'}[hud.mode]));
    put(fields.rank, ordinal(hud.position) + ' / ' + hud.totalRacers);
    put(fields.lap, 'LAP ' + hud.lap + (hud.totalLaps ? '/' + hud.totalLaps : ''));
    put(fields.race, formatMs(hud.raceTimeMs)); put(fields.clock, formatMs(hud.lapTimeMs)); put(fields.best, formatMs(hud.bestLapMs));
    put(fields.split, hud.splitDeltaMs == null ? '' : 'GHOST ' + (hud.splitDeltaMs > 0 ? '+' : '') + (hud.splitDeltaMs / 1000).toFixed(2));
    put(buttons.weather, hud.weather.toUpperCase() + ' · V'); put(buttons.mute, muted ? 'SOUND OFF' : 'SOUND ON');
    const item = hud.activeItem && getItemDef(hud.activeItem);
    put(fields.item, item ? item.nameEn : 'Empty slot');
    fields.item.style.color = item ? item.color : '#b4c7cd';
    put(fields.buff, Object.entries(hud.activeBuffs).filter(([,sec])=>sec>0).map(([name,sec])=>name.toUpperCase()+' '+sec.toFixed(1)+'s').join(' · '));
    put(fields.drive, hud.playerFinished ? 'FINISH CAMERA' : hud.driftScore ? 'DRIFT ' + ['ENTRY','I','II','III'][hud.driftTier] + '   +' + hud.driftScore : hud.nitroActive ? 'NITRO ACTIVE' : 'GROUND SPEED');
    put(fields.speed, String(hud.speedKmh));
    put(fields.nitroMode, hud.nitroActive ? 'NITRO ACTIVE' : 'NITRO · SHIFT');
    put(fields.percent, hud.nitro + '%'); fields.charge.style.width = hud.nitro + '%';
    const staging = hud.phase === 'countdown';
    fields.start.classList.toggle('hidden', !staging && !hud.countdownLabel && !hud.perfectLaunch);
    fields.start.classList.toggle('green', !staging);
    lamps.forEach((el,i) => el.classList.toggle('lit', !staging || i < hud.launchLights));
    fields.rpm.style.left = (hud.launchRpm * 100) + '%';
    put(fields.signal, staging ? 'LAUNCH CONTROL' : hud.perfectLaunch ? 'PERFECT LAUNCH +BOOST!' : 'GREEN · GO!');
    fields.pause.classList.toggle('hidden', hud.phase !== 'paused');
  }
  return { update };
}
