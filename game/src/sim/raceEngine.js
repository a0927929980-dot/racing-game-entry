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
import { computeAiInput } from './aiController.js';
import { createGhostRecorder, sampleGhostAtTime, stepLapTracking } from './lapTracker.js';
import { createCarState, resolveCarCollisions, stepCarPhysics } from './physics.js';
import { activateItem, createPowerupState, stepPowerups } from './powerupSystem.js';
import { createStartLights, getGridSlot, releaseGrid, stepStartLights } from './startGridLaunch.js';
import { createTrackModel } from './trackModel.js';

const VALID_MODES = new Set(['time_trial', 'race', 'practice']);
const VALID_WEATHERS = new Set(['sunny', 'rain', 'night']);
const AI_NAMES = ['NOVA', 'BLITZ', 'APEX', 'DRIFT', 'TITAN'];

function buildParGhostFrames(trackModel, carDefId, weather, seed) {
  const ghostCar = createCarState({ id: 'par_ghost', carDefId, ...trackModel.sampleAtS(12), s: 12, weather });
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
  return recorder.getFrames();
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
  const grid = mode === 'race' ? 4 : 0;
  const opponents = CARS.filter(c => c.id !== playerCarDef.id);
  for (let index = 0; index < (mode === 'race' ? 6 : 1); index++) {
    const isPlayer = index === grid;
    const opponent = index < grid ? index : index - 1;
    const { s, d } = getGridSlot(trackModel, index);
    const offset = mode === 'race' ? d : 0;
    const position = trackModel.sampleAtS(s, offset);
    const car = createCarState({
      id: isPlayer ? 'player' : 'ai_' + opponent,
      name: isPlayer ? 'YOU' : AI_NAMES[opponent],
      carDefId: isPlayer ? playerCarDef.id : opponents[opponent].id,
      isPlayer, ...position, s, d: offset, gridIndex: index, weather,
    });
    car.aiTier = isPlayer ? 0 : opponent;
    car.nitro = 40;
    racers.push(car);
  }
  const playerCar = racers[grid];
  const powerups = createPowerupState(trackModel, mode);
  const ghostRecorder = mode === 'time_trial' ? createGhostRecorder({ sampleIntervalMs: 60 }) : null;
  let ghostFrames = null;
  if (ghostRecorder) {
    ghostFrames = options.ghostFrames?.length > 1 ? options.ghostFrames :
      buildParGhostFrames(trackModel, playerCarDef.id, weather, seed);
  }
  let ghostStart = 0;
  let phase = 'countdown';
  const start = createStartLights();
  let elapsedMs = 0;
  let completed = 0;
  let ghostSample = null;
  let resultsCache = null;
  const personalBestBefore = options.personalBestMs > 0 ? options.personalBestMs : Infinity;

  let rankings = stepLapTracking(racers, trackModel, 0, totalLaps, ghostRecorder);

  const simState = { trackModel, racers, powerups };

  function setWeather(nextWeather) {
    if (!VALID_WEATHERS.has(nextWeather)) return weather;
    weather = nextWeather;
    for (const car of racers) car.weather = weather;
    return weather;
  }

  function setPaused(paused) {
    if (phase === 'finished') return;
    if (paused && phase === 'racing') phase = 'paused';
    else if (!paused && phase === 'paused') phase = 'racing';
  }

  function computeResults() {
    if (resultsCache) return resultsCache;
    const fastest = rankings.filter(r => Number.isFinite(r.bestLapMs)).sort((a, b) => a.bestLapMs - b.bestLapMs)[0];
    const isNewBestLap = Number.isFinite(playerCar.bestLapMs) && playerCar.bestLapMs < personalBestBefore;
    let creditsEarned = Math.round(playerCar.bankedDriftScore * DRIFT_SCORE_TO_CREDITS_RATE);
    if (mode === 'race') {
      creditsEarned += RACE_REWARD_CREDITS[playerCar.rank - 1] ?? 100;
      if (fastest === playerCar || isNewBestLap) {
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
      rankings: rankings.map(({ id, name, carDefId, isPlayer, rank, finishTimeMs, bestLapMs, lapTimes, bankedDriftScore }) =>
        ({ id, name, carDefId, isPlayer, rank, finishTimeMs, bestLapMs, lapTimes: lapTimes.slice(), bankedDriftScore })),
      fastestLapMs: fastest?.bestLapMs ?? null,
      fastestLapRacer: fastest?.name ?? null,
      playerRank: playerCar.rank,
      playerBestLapMs: playerCar.bestLapMs,
      driftScore: playerCar.bankedDriftScore,
      creditsEarned,
      isNewBestLap,
      ghostFrames,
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
      const previousLights = start.lights;
      if (stepStartLights(start, playerInput, safeDt)) {
        releaseGrid(start, playerCar, playerInput);
        phase = 'racing';
        powerups.audioEvents.push({ type: 'countdown', detail: { n: 0, go: true } });
      } else if (start.lights !== previousLights) {
        powerups.audioEvents.push({ type: 'countdown', detail: { n: start.lights, go: false } });
      }
      return;
    }

    elapsedMs += safeDt * 1000;

    const packMiddle = rankings[Math.floor(racers.length / 2)].totalProgress;
    for (const car of racers) {
      if (car.finished) {
        const coast = Math.exp(-safeDt * 3.5);
        car.x += car.vx * safeDt;
        car.y += car.vy * safeDt;
        car.vx *= coast;
        car.vy *= coast;
        car.speed *= coast;
        car.nitroActive = car.drifting = false;
        car.boostTimer = car.contactTimer = car.wallHitTimer = 0;
        continue;
      }
      if (!car.isPlayer) {
        const distanceBack = packMiddle - car.totalProgress;
        car.paceAssist = clamp(1 + distanceBack / 3300, 0.96, 1.12);
      }
      const input = car.isPlayer ? playerInput : computeAiInput(car, racers, powerups.hazards, trackModel, rng, safeDt);
      if (input?.useItem && car.activeItem) activateItem(car, simState, rng);
      stepCarPhysics(car, input, trackModel, weather, car.isPlayer ? playerUpgrades : DEFAULT_UPGRADES, safeDt);
    }

    resolveCarCollisions(racers);
    rankings = stepLapTracking(racers, trackModel, elapsedMs, totalLaps, ghostRecorder);
    stepPowerups(simState, safeDt, rng);

    if (playerCar.lapTimes.length > completed) {
      completed = playerCar.lapTimes.length;
      if (!playerCar.finished) powerups.audioEvents.push({ type: 'lap', detail: { lap: playerCar.lap } });
      if (ghostRecorder) {
        const lapMs = playerCar.lapTimes.at(-1);
        if (lapMs < ghostFrames.at(-1).t) {
          ghostFrames = ghostRecorder.getFrames().filter(frame => frame.t < playerCar.lapStartTime)
            .map(frame => ({ ...frame, t: frame.t - ghostStart }));
          const { x, y } = trackModel.sampleAtS(0, playerCar.d);
          ghostFrames.push({ x, y, t: lapMs, s: 0, lap: completed, angle: playerCar.angle, speed: playerCar.speed });
        }
        ghostStart = playerCar.lapStartTime;
        ghostRecorder.reset();
        ghostRecorder.record(playerCar, ghostStart);
      }
    }
    if (ghostFrames) ghostSample = sampleGhostAtTime(ghostFrames, elapsedMs - ghostStart, trackModel.totalLength);

    if (racers.every(car => car.finished)) {
      phase = 'finished';
      powerups.audioEvents.push({ type: 'finish', detail: { rank: playerCar.rank } });
      computeResults();
    }
  }

  function drainAudioEvents() {
    return powerups.audioEvents.splice(0);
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

    const countdownBucket = phase === 'countdown' ? Math.max(1, start.lights) : 0;
    return {
      phase,
      mode,
      weather,
      trackId: trackDef.id,
      countdown: countdownBucket,
      launchLights: countdownBucket,
      launchRpm: start.rpm,
      launchSweet: start.sweet,
      perfectLaunch: start.perfect && elapsedMs < 1250,
      playerFinished: playerCar.finished,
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
      activeBuffs: Object.fromEntries(['shield', 'phantom', 'magnet', 'slow', 'spin', 'miniTurbo', 'boost']
        .map(key => [key, +playerCar[key + 'Timer'].toFixed(1)])),
      racersMinimap: rankings.map(({ id, x, y, isPlayer, rank, carDefId }) =>
        ({ id, x, y, isPlayer, rank, color: getCarDef(carDefId).visual.primaryColor })),
    };
  }

  function skipCountdown() {
    if (phase === 'countdown') {
      start.elapsed = 2.4;
      phase = 'racing';
    }
  }

  return {
    mode,
    trackModel,
    racers,
    playerCar,
    powerups,
    get weather() { return weather; },
    get phase() { return phase; },
    get ghostSample() { return ghostSample; },
    setWeather,
    setPaused,
    skipCountdown,
    finishNow,
    step,
    drainAudioEvents,
    getHudSnapshot,
    getResultsSnapshot: () => resultsCache,
  };
}
