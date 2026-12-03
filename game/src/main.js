import { createSoundEngine } from './audio/soundEngine.js';
import { createRng } from './core/rng.js';
import { loadProfile, saveProfile } from './core/storage.js';
import { getTrackDef } from './data/tracks.js';
import { purchaseUpgrade } from './data/upgrades.js';
import { createRenderer } from './render/renderer.js';
import { computeAiInput } from './sim/aiController.js';
import { createRaceEngine } from './sim/raceEngine.js';
import { createHud } from './ui/hud.js';
import { createResultsScreen } from './ui/resultsScreen.js';
import { createSetupScreen } from './ui/setupScreen.js';

const WEATHERS = ['sunny', 'rain', 'night'];

const canvas = document.getElementById('game');
const setupEl = document.getElementById('setup-screen');
const hudEl = document.getElementById('hud-screen');
const resultsEl = document.getElementById('results-screen');

let profile = loadProfile();
const sound = createSoundEngine(profile.muted);

let screen = 'setup';
let engine = null;
let renderer = null;
let ghostBank = {};
let rafId = 0;
let lastTs = 0;
let shotFrozen = false;
let resultsCommitted = false;

const keys = new Set();
let useItemEdge = false;

function persistProfile(next) {
  profile = saveProfile(next);
}

function setScreen(next) {
  screen = next;
  setupEl.classList.toggle('hidden', next !== 'setup');
  hudEl.classList.toggle('hidden', next !== 'race');
  resultsEl.classList.toggle('hidden', next !== 'results');
}

function readPlayerInput() {
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  const drift = keys.has('Space');
  const nitro = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const useItem = useItemEdge;
  useItemEdge = false;
  return {
    throttle: up ? 1 : 0,
    brake: down ? 1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    drift,
    nitro,
    useItem,
  };
}

function commitResults(res) {
  if (!res || resultsCommitted) return;
  resultsCommitted = true;
  sound.stopContinuous();
  const bestLaps = { ...profile.bestLaps };
  if (Number.isFinite(res.playerBestLapMs)) {
    const prev = bestLaps[res.trackId];
    if (!Number.isFinite(prev) || res.playerBestLapMs < prev) {
      bestLaps[res.trackId] = res.playerBestLapMs;
    }
  }
  if (res.mode === 'time_trial' && Array.isArray(res.ghostFrames) && res.ghostFrames.length > 1) {
    ghostBank[res.trackId] = res.ghostFrames;
  }
  persistProfile({
    ...profile,
    credits: profile.credits + (res.creditsEarned || 0),
    bestLaps,
    totalDriftScore: profile.totalDriftScore + (res.driftScore || 0),
    racesCompleted: profile.racesCompleted + 1,
  });
  resultsUi.render(res);
  setScreen('results');
}

function startRace(opts = {}) {
  const seed = Number.isFinite(opts.seed) ? opts.seed : (Date.now() & 0x7fffffff);
  const trackId = opts.trackId || profile.selectedTrackId;
  const carId = opts.carId || profile.selectedCarId;
  const mode = opts.mode || profile.selectedMode;
  const weather = opts.weather || profile.selectedWeather;

  resultsCommitted = false;
  shotFrozen = false;
  keys.clear();
  useItemEdge = false;

  engine = createRaceEngine({
    trackId,
    carId,
    mode,
    weather,
    upgrades: profile.upgrades,
    seed,
    totalLaps: 3,
    ghostFrames: ghostBank[trackId] || null,
    personalBestMs: profile.bestLaps?.[trackId] || null,
  });
  renderer = createRenderer(canvas, engine.trackModel);
  setScreen('race');
  hudUi.update(engine.getHudSnapshot(), profile.muted);
  renderer.render(engine, 1 / 60);
  sound.unlock();
}

function cycleWeather() {
  if (!engine) return;
  const idx = WEATHERS.indexOf(engine.weather);
  const next = WEATHERS[(idx + 1) % WEATHERS.length];
  engine.setWeather(next);
  persistProfile({ ...profile, selectedWeather: next });
  hudUi.update(engine.getHudSnapshot(), profile.muted);
}

const setupUi = createSetupScreen(setupEl, {
  onSelectTrack(trackId) {
    const def = getTrackDef(trackId);
    persistProfile({ ...profile, selectedTrackId: trackId, selectedWeather: def.defaultWeather });
    setupUi.render(profile);
  },
  onSelectCar(carId) {
    persistProfile({ ...profile, selectedCarId: carId });
    setupUi.render(profile);
  },
  onSelectMode(mode) {
    persistProfile({ ...profile, selectedMode: mode });
    setupUi.render(profile);
  },
  onSelectWeather(weather) {
    persistProfile({ ...profile, selectedWeather: weather });
    setupUi.render(profile);
  },
  onBuyUpgrade(trackId) {
    const res = purchaseUpgrade(profile, trackId);
    if (res.ok) {
      persistProfile(res.profile);
      setupUi.render(profile);
    }
  },
  onToggleMute() {
    const nextMuted = sound.setMuted(!profile.muted);
    persistProfile({ ...profile, muted: nextMuted });
    setupUi.render(profile);
  },
  onStartRace() {
    startRace();
  },
  onRefresh() {
    setupUi.render(profile);
  },
});

const hudUi = createHud(hudEl, {
  onCycleWeather: cycleWeather,
  onToggleMute() {
    const nextMuted = sound.setMuted(!profile.muted);
    persistProfile({ ...profile, muted: nextMuted });
    if (engine) hudUi.update(engine.getHudSnapshot(), profile.muted);
  },
  onTogglePause(force) {
    if (!engine) return;
    const nextPause = typeof force === 'boolean' ? force : engine.phase !== 'paused';
    engine.setPaused(nextPause);
    if (nextPause) sound.stopContinuous();
    hudUi.update(engine.getHudSnapshot(), profile.muted);
  },
  onRestart() {
    startRace();
  },
  onExit() {
    if (engine && engine.mode === 'practice' && engine.playerCar.lapTimes.length > 0) {
      commitResults(engine.finishNow());
      return;
    }
    sound.stopContinuous();
    engine = null;
    renderer = null;
    setupUi.render(profile);
    setScreen('setup');
  },
});

const resultsUi = createResultsScreen(resultsEl, {
  onPlayAgain() {
    startRace();
  },
  onBackToSetup() {
    engine = null;
    renderer = null;
    setupUi.render(profile);
    setScreen('setup');
  },
});

window.addEventListener('keydown', (e) => {
  sound.unlock();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (!e.repeat) {
    if (e.code === 'KeyE') useItemEdge = true;
    if (e.code === 'KeyV' && screen === 'race') cycleWeather();
    if ((e.code === 'KeyP' || e.code === 'Escape') && screen === 'race' && engine) {
      engine.setPaused(engine.phase !== 'paused');
      hudUi.update(engine.getHudSnapshot(), profile.muted);
    }
  }
  keys.add(e.code);
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('blur', () => {
  keys.clear();
});

function tickFrame(ts) {
  if (!lastTs) lastTs = ts;
  const dt = Math.min((ts - lastTs) / 1000, 0.05);
  lastTs = ts;

  if (!shotFrozen && screen === 'race' && engine && renderer) {
    engine.step(dt, readPlayerInput());
    const hud = engine.getHudSnapshot();
    const events = engine.drainAudioEvents();
    sound.handleEvents(events);
    sound.updateContinuous(hud);
    renderer.render(engine, dt);
    hudUi.update(hud, profile.muted);
    if (engine.phase === 'finished') {
      commitResults(engine.getResultsSnapshot());
    }
  }
  rafId = requestAnimationFrame(tickFrame);
}

function runShotMode(shot, seed) {
  if (shot === 'start') {
    setupUi.render(profile);
    setScreen('setup');
    window.__shotReady = true;
    return;
  }

  startRace({ trackId: 'night_city', carId: 'apex_gt', mode: 'race', weather: 'night', seed });
  engine.skipCountdown();
  const aiRng = createRng(seed + 77);
  const dt = 1 / 60;

  if (shot === 'play') {
    shotFrozen = true;
    for (let tick = 0; tick < 1200; tick++) {
      const pIn = computeAiInput(engine.playerCar, engine.racers, engine.powerups.hazards, engine.trackModel, aiRng, dt);
      const p = engine.playerCar;
      if (tick >= 80 && p.activeItem) pIn.useItem = false;
      pIn.nitro = tick >= 140 && p.drifting && p.driftTier >= 1 && p.nitro >= 25;
      engine.step(dt, pIn);
      renderer.render(engine, dt);
      if (tick >= 160) {
        const nearby = engine.racers.filter((r) => !r.isPlayer && Math.hypot(r.x - p.x, r.y - p.y) < 480).length;
        if (nearby >= 2 && p.drifting && p.driftTier >= 1 && p.nitroActive && p.activeItem) {
          break;
        }
        if (tick >= 650 && nearby >= 1 && p.drifting && p.activeItem) {
          break;
        }
      }
    }
    hudUi.update(engine.getHudSnapshot(), profile.muted);
    window.__shotReady = true;
  } else if (shot === 'end') {
    shotFrozen = true;
    for (let tick = 0; tick < 7500; tick++) {
      const pIn = computeAiInput(engine.playerCar, engine.racers, engine.powerups.hazards, engine.trackModel, aiRng, dt);
      engine.step(dt, pIn);
      if (engine.phase === 'finished') break;
    }
    renderer.render(engine, dt);
    commitResults(engine.getResultsSnapshot());
    window.__shotReady = true;
  }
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
      ready: Boolean(window.__shotReady),
    });
  },
});

window.__advanceDemoFrames = (n = 1, autoDrive = false) => {
  if (!engine || !renderer) return null;
  const count = Math.max(1, Math.floor(n));
  const aiRng = createRng(123);
  for (let i = 0; i < count; i++) {
    const pIn = autoDrive
      ? computeAiInput(engine.playerCar, engine.racers, engine.powerups.hazards, engine.trackModel, aiRng, 1 / 60)
      : readPlayerInput();
    engine.step(1 / 60, pIn);
    if (engine.phase === 'finished') {
      commitResults(engine.getResultsSnapshot());
      break;
    }
  }
  renderer.render(engine, 1 / 60);
  if (screen === 'race') hudUi.update(engine.getHudSnapshot(), profile.muted);
  return window.__gameState;
};

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') || '1', 10);
const safeSeed = Number.isFinite(seedParam) ? seedParam : 1;

if (shotParam === 'start' || shotParam === 'play' || shotParam === 'end') {
  runShotMode(shotParam, safeSeed);
} else {
  setupUi.render(profile);
  setScreen('setup');
  window.__shotReady = true;
}

rafId = requestAnimationFrame(tickFrame);
void rafId;
