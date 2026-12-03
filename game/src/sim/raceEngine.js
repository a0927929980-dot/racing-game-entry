import { clamp } from '../core/math.js';
import { createRng } from '../core/rng.js';
import { CARS, DISPLAY_SPEED_SCALE, getCarDef } from '../data/cars.js';
import { getTrackDef } from '../data/tracks.js';
import {
  BEST_LAP_BONUS_CREDITS,
  DEFAULT_UPGRADES,
  DRIFT_SCORE_TO_CREDITS_RATE,
  RACE_REWARD_CREDITS,
} from '../data/upgrades.js';
import { AI_PERSONALITIES, computeAiInput } from './aiController.js';
import { createGhostRecorder, sampleGhostAtTime, stepLapTracking } from './lapTracker.js';
import { createCarState, resolveCarCollisions, stepCarPhysics } from './physics.js';
import { activateItem, createPowerupState, stepPowerups } from './powerupSystem.js';
import { createTrackModel } from './trackModel.js';

const VALID_MODES = new Set(['time_trial', 'race', 'practice']);
const VALID_WEATHERS = new Set(['sunny', 'rain', 'night']);
const AI_NAMES = ['NOVA', 'BLITZ', 'APEX', 'DRIFT', 'TITAN'];

function buildParGhostFrames(trackModel, carDefId, weather, seed) {
  const pt = trackModel.sampleAtS(12, 0);
  const ghostCar = createCarState({
    id: 'par_ghost',
    name: 'PAR GHOST',
    carDefId,
    x: pt.x,
    y: pt.y,
    angle: pt.angle,
    s: 12,
    d: 0,
    weather,
  });
  ghostCar.aiTier = 1;
  const recorder = createGhostRecorder({ sampleIntervalMs: 60, maxFrames: 2400 });
  const rng = createRng(seed ^ 0x9e3779b9);
  const dt = 1 / 60;
  let elapsedMs = 0;

  stepLapTracking([ghostCar], trackModel, 0, 1, recorder);
  for (let tick = 0; tick < 3600; tick++) {
    const aiIn = computeAiInput(ghostCar, [ghostCar], null, trackModel, rng, dt);
    stepCarPhysics(ghostCar, aiIn, trackModel, weather, DEFAULT_UPGRADES, dt);
    elapsedMs = (tick + 1) * (dt * 1000);
    stepLapTracking([ghostCar], trackModel, elapsedMs, 1, recorder);
    if (ghostCar.finished) break;
  }
  return {
    frames: recorder.getFrames(),
    lapMs: ghostCar.bestLapMs || elapsedMs,
  };
}

export function createRaceEngine(options = {}) {
  const mode = VALID_MODES.has(options.mode) ? options.mode : 'race';
  const trackDef = getTrackDef(options.trackId);
  const trackModel = createTrackModel(trackDef);
  const playerCarDef = getCarDef(options.carId);
  const seed = Number.isFinite(options.seed) ? options.seed : 1;
  const rng = createRng(seed);

  let weather = VALID_WEATHERS.has(options.weather) ? options.weather : trackDef.defaultWeather;
  const playerUpgrades = options.upgrades || DEFAULT_UPGRADES;
  const totalLaps = mode === 'practice' ? Infinity : (Number.isFinite(options.totalLaps) && options.totalLaps > 0 ? Math.floor(options.totalLaps) : 3);

  const racers = [];
  const playerGridIndex = mode === 'race' ? 4 : 0;
  const otherCars = CARS.filter((c) => c.id !== playerCarDef.id);

  function spawnRacer({ id, name, isPlayer, carDefId, gridIndex, aiTier = 0 }) {
    const gridS = trackModel.totalLength - 48 - gridIndex * 54;
    const gridD = mode === 'race' ? (gridIndex % 2 === 0 ? -24 : 24) : 0;
    const pt = trackModel.sampleAtS(gridS, gridD);
    const car = createCarState({
      id,
      name,
      isPlayer,
      carDefId,
      x: pt.x,
      y: pt.y,
      angle: pt.angle,
      s: gridS,
      d: gridD,
      gridIndex,
      weather,
    });
    car.aiTier = aiTier;
    return car;
  }

  let playerCar = null;
  if (mode === 'race') {
    let aiIdx = 0;
    for (let g = 0; g < 6; g++) {
      if (g === playerGridIndex) {
        playerCar = spawnRacer({
          id: 'player',
          name: 'YOU',
          isPlayer: true,
          carDefId: playerCarDef.id,
          gridIndex: g,
        });
        racers.push(playerCar);
      } else {
        const aiDef = otherCars[aiIdx % otherCars.length];
        racers.push(spawnRacer({
          id: `ai_${aiIdx}`,
          name: AI_NAMES[aiIdx] || aiDef.name,
          isPlayer: false,
          carDefId: aiDef.id,
          gridIndex: g,
          aiTier: aiIdx % AI_PERSONALITIES.length,
        }));
        aiIdx++;
      }
    }
  } else {
    playerCar = spawnRacer({
      id: 'player',
      name: 'YOU',
      isPlayer: true,
      carDefId: playerCarDef.id,
      gridIndex: 0,
    });
    racers.push(playerCar);
  }

  const powerups = createPowerupState(trackModel, mode);
  const ghostRecorder = mode === 'time_trial' ? createGhostRecorder({ sampleIntervalMs: 60 }) : null;
  let activeGhost = null;
  let bestLapGhostFrames = Array.isArray(options.ghostFrames) && options.ghostFrames.length > 1 ? options.ghostFrames : null;
  let parGhostLapMs = null;

  if (mode === 'time_trial') {
    if (!bestLapGhostFrames) {
      const par = buildParGhostFrames(trackModel, playerCarDef.id, weather, seed);
      bestLapGhostFrames = par.frames;
      parGhostLapMs = par.lapMs;
    } else {
      parGhostLapMs = bestLapGhostFrames[bestLapGhostFrames.length - 1]?.t ?? null;
    }
  }

  let phase = 'countdown';
  let countdownTimer = 2.4;
  let lastCountdownBeep = 4;
  let elapsedMs = 0;
  let prevPlayerLap = 1;
  let ghostSample = null;
  let resultsCache = null;
  const personalBestBefore = Number.isFinite(options.personalBestMs) && options.personalBestMs > 0 ? options.personalBestMs : null;

  stepLapTracking(racers, trackModel, 0, totalLaps, ghostRecorder);
  let rankings = racers.slice();

  const simState = { trackModel, racers, powerups };

  function setWeather(nextWeather) {
    if (!VALID_WEATHERS.has(nextWeather)) return weather;
    weather = nextWeather;
    for (let i = 0; i < racers.length; i++) {
      racers[i].weather = weather;
    }
    return weather;
  }

  function setPaused(paused) {
    if (phase === 'finished') return;
    if (paused && phase === 'racing') phase = 'paused';
    else if (!paused && phase === 'paused') phase = 'racing';
  }

  function computeResults() {
    if (resultsCache) return resultsCache;
    const totalTrackDist = Number.isFinite(totalLaps) ? totalLaps * trackModel.totalLength : playerCar.totalProgress;

    for (let i = 0; i < racers.length; i++) {
      const c = racers[i];
      if (!c.finished && Number.isFinite(totalLaps)) {
        const rem = Math.max(0, totalTrackDist - c.totalProgress);
        const estSpeed = Math.max(260, c.speed || getCarDef(c.carDefId).physics.maxSpeed * 0.78);
        c.finishTimeMs = elapsedMs + (rem / estSpeed) * 1000;
        if (!Number.isFinite(c.bestLapMs)) {
          c.bestLapMs = Math.max(12000, c.finishTimeMs / Math.max(1, totalLaps));
        }
      }
    }

    const finalRankings = stepLapTracking(racers, trackModel, elapsedMs, totalLaps);
    let fastestLapMs = Infinity;
    let fastestLapRacer = null;
    for (let i = 0; i < finalRankings.length; i++) {
      const r = finalRankings[i];
      if (Number.isFinite(r.bestLapMs) && r.bestLapMs < fastestLapMs) {
        fastestLapMs = r.bestLapMs;
        fastestLapRacer = r.name;
      }
    }
    if (!Number.isFinite(fastestLapMs)) fastestLapMs = null;

    const pRank = playerCar.rank || 1;
    const isNewBestLap = Number.isFinite(playerCar.bestLapMs) && (!personalBestBefore || playerCar.bestLapMs < personalBestBefore);
    const driftCredits = Math.round((playerCar.bankedDriftScore || 0) * DRIFT_SCORE_TO_CREDITS_RATE);
    let creditsEarned = driftCredits;

    if (mode === 'race') {
      creditsEarned += RACE_REWARD_CREDITS[pRank - 1] ?? 100;
      if (fastestLapRacer === playerCar.name || isNewBestLap) {
        creditsEarned += BEST_LAP_BONUS_CREDITS;
      }
    } else if (mode === 'time_trial') {
      creditsEarned += 150 + (isNewBestLap ? BEST_LAP_BONUS_CREDITS : 0);
    } else {
      creditsEarned += playerCar.lapTimes.length * 50;
    }

    resultsCache = {
      finished: true,
      mode,
      trackId: trackDef.id,
      weather,
      rankings: finalRankings.map((r) => ({
        id: r.id,
        name: r.name,
        carDefId: r.carDefId,
        isPlayer: r.isPlayer,
        rank: r.rank,
        finishTimeMs: r.finishTimeMs,
        bestLapMs: r.bestLapMs,
        lapTimes: r.lapTimes.slice(),
        bankedDriftScore: r.bankedDriftScore,
      })),
      fastestLapMs,
      fastestLapRacer,
      playerRank: pRank,
      playerBestLapMs: playerCar.bestLapMs,
      driftScore: playerCar.bankedDriftScore,
      creditsEarned,
      isNewBestLap,
      ghostFrames: mode === 'time_trial' && activeGhost ? activeGhost : bestLapGhostFrames,
    };
    return resultsCache;
  }

  function finishNow() {
    if (phase === 'finished') return computeResults();
    playerCar.finished = true;
    playerCar.finishTimeMs = elapsedMs;
    phase = 'finished';
    powerups.audioEvents.push({ type: 'finish', detail: { rank: playerCar.rank } });
    return computeResults();
  }

  function step(dt, playerInput = {}) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    if (safeDt === 0 || phase === 'paused' || phase === 'finished') return;

    if (phase === 'countdown') {
      countdownTimer -= safeDt;
      const bucket = Math.ceil(countdownTimer / 0.8);
      if (bucket < lastCountdownBeep && bucket >= 1 && bucket <= 3) {
        lastCountdownBeep = bucket;
        powerups.audioEvents.push({ type: 'countdown', detail: { n: bucket, go: false } });
      }
      if (countdownTimer <= 0) {
        countdownTimer = 0;
        phase = 'racing';
        powerups.audioEvents.push({ type: 'countdown', detail: { n: 0, go: true } });
      }
      return;
    }

    elapsedMs += safeDt * 1000;

    for (let i = 0; i < racers.length; i++) {
      const car = racers[i];
      if (car.isPlayer) {
        if (playerInput && playerInput.useItem && car.activeItem && !car.finished) {
          activateItem(car, simState, rng);
        }
        const inputToUse = car.finished
          ? { throttle: 0, brake: 0.4, steer: 0, drift: false, nitro: false }
          : (playerInput || {});
        stepCarPhysics(car, inputToUse, trackModel, weather, playerUpgrades, safeDt);
      } else {
        const aiIn = computeAiInput(car, racers, powerups.hazards, trackModel, rng, safeDt);
        if (aiIn.useItem && car.activeItem && !car.finished) {
          activateItem(car, simState, rng);
        }
        stepCarPhysics(car, aiIn, trackModel, weather, DEFAULT_UPGRADES, safeDt);
      }
    }

    resolveCarCollisions(racers);
    rankings = stepLapTracking(racers, trackModel, elapsedMs, totalLaps, ghostRecorder);
    stepPowerups(simState, safeDt, rng);

    if (playerCar.lap > prevPlayerLap) {
      prevPlayerLap = playerCar.lap;
      powerups.audioEvents.push({ type: 'lap', detail: { lap: playerCar.lap } });
      if (mode === 'time_trial' && ghostRecorder) {
        const frames = ghostRecorder.getFrames();
        if (frames.length > 5 && (!parGhostLapMs || playerCar.lapTimes[playerCar.lapTimes.length - 1] < parGhostLapMs)) {
          parGhostLapMs = playerCar.lapTimes[playerCar.lapTimes.length - 1];
          activeGhost = frames;
        }
      }
    }

    if (mode === 'time_trial' && bestLapGhostFrames) {
      const lapElapsed = Math.max(0, elapsedMs - playerCar.lapStartTime);
      ghostSample = sampleGhostAtTime(bestLapGhostFrames, lapElapsed, trackModel.totalLength);
    }

    if (playerCar.finished) {
      phase = 'finished';
      powerups.audioEvents.push({ type: 'finish', detail: { rank: playerCar.rank } });
      computeResults();
    }
  }

  function drainAudioEvents() {
    if (powerups.audioEvents.length === 0) return [];
    const copy = powerups.audioEvents.slice();
    powerups.audioEvents.length = 0;
    return copy;
  }

  function getHudSnapshot() {
    const lapTimeMs = Math.max(0, elapsedMs - playerCar.lapStartTime);
    let splitDeltaMs = null;
    if (mode === 'time_trial' && ghostSample && Number.isFinite(ghostSample.s)) {
      const speedRef = Math.max(240, playerCar.speed || 350);
      const sDiff = playerCar.s - ghostSample.s;
      const halfL = trackModel.totalLength * 0.5;
      const wrappedDiff = sDiff > halfL ? sDiff - trackModel.totalLength : sDiff < -halfL ? sDiff + trackModel.totalLength : sDiff;
      splitDeltaMs = Math.round((-wrappedDiff / speedRef) * 1000);
    }

    const countdownBucket = phase === 'countdown' ? clamp(Math.ceil(countdownTimer / 0.8), 1, 3) : 0;
    return {
      phase,
      mode,
      weather,
      trackId: trackDef.id,
      countdown: countdownBucket,
      countdownLabel: phase === 'countdown' ? String(countdownBucket) : (elapsedMs < 700 && phase === 'racing' ? 'GO!' : ''),
      lap: playerCar.lap,
      totalLaps: Number.isFinite(totalLaps) ? totalLaps : null,
      position: playerCar.rank || 1,
      totalRacers: racers.length,
      raceTimeMs: elapsedMs,
      lapTimeMs,
      bestLapMs: playerCar.bestLapMs,
      splitDeltaMs,
      nitro: Math.round(playerCar.nitro),
      nitroActive: playerCar.nitroActive,
      activeItem: playerCar.activeItem,
      driftScore: Math.round(playerCar.driftScore),
      bankedDriftScore: Math.round(playerCar.bankedDriftScore),
      driftTier: playerCar.driftTier,
      speedKmh: Math.round(playerCar.speed * DISPLAY_SPEED_SCALE),
      activeBuffs: {
        shield: +(playerCar.shieldTimer || 0).toFixed(1),
        phantom: +(playerCar.phantomTimer || 0).toFixed(1),
        magnet: +(playerCar.magnetTimer || 0).toFixed(1),
        slow: +(playerCar.slowTimer || 0).toFixed(1),
        spin: +(playerCar.spinTimer || 0).toFixed(1),
        miniTurbo: +(playerCar.miniTurboTimer || 0).toFixed(1),
        boost: +(playerCar.boostTimer || 0).toFixed(1),
      },
      racersMinimap: rankings.map((r) => ({
        id: r.id,
        x: r.x,
        y: r.y,
        isPlayer: r.isPlayer,
        rank: r.rank,
        color: getCarDef(r.carDefId).visual.primaryColor,
      })),
    };
  }

  function getResultsSnapshot() {
    return resultsCache;
  }

  function skipCountdown() {
    if (phase === 'countdown') {
      countdownTimer = 0;
      phase = 'racing';
    }
  }

  return {
    mode,
    trackModel,
    racers,
    playerCar,
    powerups,
    get weather() {
      return weather;
    },
    get phase() {
      return phase;
    },
    get ghostSample() {
      return ghostSample;
    },
    setWeather,
    setPaused,
    skipCountdown,
    finishNow,
    step,
    drainAudioEvents,
    getHudSnapshot,
    getResultsSnapshot,
  };
}
