import { createSoundEngine } from './audio/soundEngine.js';
import { raceReplays, replayInput, replayEvidence, matchesReplay } from './sim/replayDriver.js';
import { loadProfile, saveProfile } from './core/storage.js';
import { getTrackDef } from './data/tracks.js';
import { purchaseUpgrade } from './data/upgrades.js';
import { createRenderer } from './render/renderer.js';
import { createRaceEngine } from './sim/raceEngine.js';
import { createHud } from './ui/hud.js';
import { createResultsScreen } from './ui/resultsScreen.js';
import { createSetupScreen } from './ui/setupScreen.js';

const canvas = document.querySelector('#game');
const layers = Object.fromEntries(['setup','hud','results'].map(id => [id, document.getElementById(id + '-screen')]));
const keys = new Set(), ghostBank = {};
let profile = loadProfile(), screen = 'setup', engine, renderer;
let shotEvidence, lastTs = 0, shotFrozen = false, itemPressed = false;
const sound = createSoundEngine(profile.muted);

function setScreen(next) {
  screen = next;
  for (const [id, el] of Object.entries(layers)) el.classList.toggle('hidden', id !== (next === 'race' ? 'hud' : next));
}

function readPlayerInput() {
  const down = (...codes) => Number(codes.some(key => keys.has(key)));
  const useItem = itemPressed;
  itemPressed = false;
  return { throttle: down('KeyW','ArrowUp'), brake: down('KeyS','ArrowDown'),
    steer: down('KeyD','ArrowRight') - down('KeyA','ArrowLeft'), drift: keys.has('Space'),
    nitro: down('ShiftLeft','ShiftRight') > 0, useItem };
}

function save(patch) { profile = saveProfile({ ...profile, ...patch }); }
function refreshHud() { hudUi.update(engine.getHudSnapshot(), profile.muted); }

function commitResults(res) {
  if (!res || screen === 'results') return;
  sound.stopContinuous();
  if (!shotFrozen) {
    const bestLaps = { ...profile.bestLaps };
    if (res.playerBestLapMs > 0) bestLaps[res.trackId] = Math.min(bestLaps[res.trackId] ?? Infinity, res.playerBestLapMs);
    if (res.mode === 'time_trial' && res.ghostFrames?.length > 1) ghostBank[res.trackId] = res.ghostFrames;
    save({ credits: profile.credits + res.creditsEarned, bestLaps,
      totalDriftScore: profile.totalDriftScore + res.driftScore, racesCompleted: profile.racesCompleted + 1 });
  }
  resultsUi.render(res);
  setScreen('results');
}

function startRace(opts = {}) {
  const { trackId = profile.selectedTrackId, carId = profile.selectedCarId, mode = profile.selectedMode,
    weather = profile.selectedWeather, seed = Date.now() & 0x7fffffff, demo = false } = opts;
  shotFrozen = demo;
  itemPressed = false;
  keys.clear();
  engine = createRaceEngine({ trackId, carId, mode, weather, seed, totalLaps: 3,
    upgrades: demo ? {} : profile.upgrades, ghostFrames: ghostBank[trackId], personalBestMs: profile.bestLaps[trackId] });
  renderer = createRenderer(canvas, engine.trackModel);
  setScreen('race');
  refreshHud();
  renderer.advance(engine, 0);
  renderer.render(engine);
  if (!opts.demo) sound.unlock();
}

function cycleWeather() {
  const choices = ['sunny','rain','night'];
  const weather = choices[(choices.indexOf(engine.weather) + 1) % choices.length];
  engine.setWeather(weather);
  save({ selectedWeather: weather });
  refreshHud();
}

function togglePause(force) {
  engine.setPaused(force ?? (engine.phase !== 'paused'));
  sound.stopContinuous();
  refreshHud();
}

function toggleMute() {
  save({ muted: sound.setMuted(!profile.muted) });
  if (screen === 'setup') setupUi.render(profile);
  else refreshHud();
}

function garage() {
  sound.stopContinuous();
  engine = renderer = null;
  setScreen('setup');
  setupUi.render(profile);
}

function select(patch) { save(patch); setupUi.render(profile); }

const setupUi = createSetupScreen(layers.setup, {
  onSelectTrack: id => select({ selectedTrackId: id, selectedWeather: getTrackDef(id).defaultWeather }),
  onSelectCar: id => select({ selectedCarId: id }), onSelectMode: mode => select({ selectedMode: mode }),
  onSelectWeather: weather => select({ selectedWeather: weather }),
  onBuyUpgrade(id) {
    const purchase = purchaseUpgrade(profile, id);
    if (purchase.ok) select(purchase.profile);
  },
  onToggleMute: toggleMute, onStartRace: () => startRace(), onRefresh: () => setupUi.render(profile)
});
const hudUi = createHud(layers.hud, {
  onCycleWeather: cycleWeather, onToggleMute: toggleMute, onTogglePause: togglePause, onRestart: () => startRace(),
  onExit() {
    if (engine.mode === 'practice' && engine.playerCar.lapTimes.length) commitResults(engine.finishNow());
    else garage();
  }
});
const resultsUi = createResultsScreen(layers.results, { onPlayAgain: () => startRace(), onBackToSetup: garage });

window.addEventListener('keydown', e => {
  if (screen !== 'race') return;
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (!e.repeat) {
    sound.unlock();
    if (e.code === 'KeyE') itemPressed = true;
    if (e.code === 'KeyV') cycleWeather();
    if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  }
  keys.add(e.code);
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); itemPressed = false; });

function tickFrame(ts) {
  const dt = Math.min((ts - (lastTs || ts)) / 1000, 0.05);
  lastTs = ts;
  if (!shotFrozen && screen === 'race') {
    engine.step(dt, readPlayerInput());
    renderer.advance(engine, dt);
    renderer.render(engine);
    const hud = engine.getHudSnapshot();
    hudUi.update(hud, profile.muted);
    sound.handleEvents(engine.drainAudioEvents());
    sound.updateContinuous(hud);
    if (engine.phase === 'finished') commitResults(engine.getResultsSnapshot());
  }
  requestAnimationFrame(tickFrame);
}

function runShotMode(shot, seed) {
  if (!Object.hasOwn(raceReplays, shot)) {
    setupUi.render(profile);
    setScreen('setup');
  } else {
    const [trackId,carId,defaultSeed] = raceReplays[shot];
    startRace({ trackId, carId, mode:'race', weather:getTrackDef(trackId).defaultWeather,
      seed:Number.isFinite(seed) ? seed : defaultSeed, demo:true });
    for (let tick = 0; tick < 8500; tick++) {
      engine.step(1/60, replayInput(engine,shot,tick));
      renderer.advance(engine,1/60);
      if (engine.phase === 'finished') {
        if (shot !== 'finish') throw new Error('Replay ended before ' + shot);
        commitResults(engine.getResultsSnapshot());
        break;
      }
      if (shot === 'finish' || engine.phase !== 'racing') continue;
      if (shot === 'cover' && engine.playerCar.lap !== 2) continue;
      const frame = replayEvidence(engine);
      if (matchesReplay(shot,frame)) {
        shotEvidence = frame;
        renderer.render(engine);
        hudUi.update(engine.getHudSnapshot(),profile.muted);
        break;
      }
    }
    if (!shotEvidence && screen !== 'results') throw new Error('Replay frame missing');
  }
  window.__shotReady = true;
}

Object.defineProperty(window, '__gameState', {
  get() {
    return Object.freeze({
      screen,
      mode: engine ? engine.mode : profile.selectedMode,
      trackId: engine ? engine.trackModel.id : profile.selectedTrackId,
      carId: engine ? engine.playerCar.carDefId : profile.selectedCarId,
      weather: engine ? engine.weather : profile.selectedWeather,
      credits: profile.credits,
      upgrades: { ...profile.upgrades },
      hud: engine ? engine.getHudSnapshot() : null,
      results: engine ? engine.getResultsSnapshot() : null,
      replayFrame: shotEvidence,
      pose: engine && { x:engine.playerCar.x, y:engine.playerCar.y, angle:engine.playerCar.angle,
        s:engine.playerCar.s, d:engine.playerCar.d, speed:engine.playerCar.speed, finished:engine.playerCar.finished },
      ready: Boolean(window.__shotReady),
    });
  },
});

window.__advanceDemoFrames = (n = 1, autoDrive = false) => {
  if (!engine || !renderer) return null;
  const count = Math.max(1, Math.floor(n));
  for (let i = 0; i < count; i++) {
    engine.step(1/60, autoDrive ? replayInput(engine,'finish',i) : readPlayerInput());
    renderer.advance(engine,1/60);
    if (engine.phase === 'finished') {
      commitResults(engine.getResultsSnapshot());
      break;
    }
  }
  renderer.render(engine);
  if (screen === 'race') hudUi.update(engine.getHudSnapshot(), profile.muted);
  return window.__gameState;
};

function fitStage() {
  document.documentElement.style.setProperty('--stage-scale', Math.min(innerWidth / 1280, innerHeight / 720));
}
window.addEventListener('resize',fitStage);
fitStage();
const params = new URLSearchParams(location.search);
runShotMode(params.get('shot'), Number.parseInt(params.get('seed'),10));
requestAnimationFrame(tickFrame);
