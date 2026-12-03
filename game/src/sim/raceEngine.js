import { clamp } from '../core/math.js';
import { createRng } from '../core/rng.js';
import { CARS, DISPLAY_SPEED_SCALE, getCarDef } from '../data/cars.js';
import { getTrackDef } from '../data/tracks.js';
import { BEST_LAP_BONUS_CREDITS, getEffectiveCarStats, DRIFT_SCORE_TO_CREDITS_RATE, RACE_REWARD_CREDITS } from '../data/upgrades.js';
import { computeAiInput } from './aiController.js';
import { createGhostRecorder, sampleGhostAtTime, stepLapTracking } from './lapTracker.js';
import { createCarState, resolveCarCollisions, stepCarPhysics } from './physics.js';
import { activateItem, createPowerupState, stepPowerups } from './powerupSystem.js';
import { createStartLights, getGridSlot, releaseGrid, stepStartLights } from './startGridLaunch.js';
import { createTrackModel } from './trackModel.js';
import { stepDrafting, stepGears } from './slipstreamAndElevation.js';
import { stepApex } from './namedCornersAndApex.js';
import { COMPOUNDS } from './tireWearAndPitStop.js';
import { weatherFront, stepFront, duel } from './weatherForecastAndRival.js';
import { earnedMedal, recordLap } from './medalsAndTelemetry.js';
import { createSectorTiming } from './sectorTiming.js';

const VALID_MODES = new Set(['time_trial', 'race', 'practice', 'championship']);
const VALID_WEATHERS = new Set(['sunny', 'rain', 'night', 'dynamic']);
const AI_NAMES = ['NOVA', 'BLITZ', 'APEX', 'DRIFT', 'TITAN'];

const hudFields = 'lap bestLapMs nitroActive activeItem driftTier gear rpm airborne draftCharge drafting sector landingTimer padTimer compound tires tireTemp pitCompound pitTimer corner apexCombo apexTimer'.split(' ');
const rowFields = 'id name carDefId isPlayer rank finishTimeMs bestLapMs bankedDriftScore compound'.split(' ');
const pick = (car, keys) => Object.fromEntries(keys.map(key => [key, car[key]]));

function buildParGhostFrames(track, carDefId, weather) {
  const car = createCarState({ carDefId, ...track.sampleAtS(12), s: 12, weather });
  car.aiTier = 1;
  const racers = [car], tune = getEffectiveCarStats(carDefId);
  const recorder = createGhostRecorder({ sampleIntervalMs: 60, maxFrames: 2400 });
  const dt = 1 / 60;
  stepLapTracking(racers, track, 0, 1, recorder);
  for (let tick = 1; tick <= 3600 && !car.finished; tick++) {
    const input = computeAiInput(car, racers, null, track, null, dt);
    stepCarPhysics(car, input, track, weather, null, dt, tune);
    stepLapTracking(racers, track, tick * (dt * 1000), 1, recorder);
  }
  return recorder.getFrames();
}

export function createRaceEngine(options = {}) {
  const mode = VALID_MODES.has(options.mode) ? options.mode : 'race';
  const track = createTrackModel(getTrackDef(options.trackId)), length = track.totalLength;
  const playerId = getCarDef(options.carId).id;
  const rng = createRng(Number.isFinite(options.seed) ? options.seed : 1);
  let front = weatherFront(VALID_WEATHERS.has(options.weather) ? options.weather : track.defaultWeather);
  const requested = options.totalLaps;
  const totalLaps = mode==='practice' ? Infinity : Number.isFinite(requested) && requested>=1 ? Math.floor(requested) : 3;
  const racers = [];
  const multiplayer = mode === 'race' || mode === 'championship';
  const grid = multiplayer ? 4 : 0;
  const opponents = CARS.filter(c => c.id !== playerId);
  for (let index = 0; index < (multiplayer ? 6 : 1); index++) {
    const isPlayer = index === grid;
    const opponent = index < grid ? index : index - 1;
    const { s, d } = getGridSlot(track, index);
    const offset = multiplayer ? d : 0;
    const car = createCarState({
      id: isPlayer ? 'player' : 'ai_' + opponent,
      name: isPlayer ? 'YOU' : AI_NAMES[opponent],
      carDefId: isPlayer ? playerId : opponents[opponent].id,
      isPlayer, ...track.sampleAtS(s,offset), s, d: offset, gridIndex: index, weather:front.weather,
      compound: isPlayer ? options.compound : front.weather === 'rain' ? 'wet' : 'hard',
    });
    car.z = car.groundZ = track.groundZ(s, offset);
    car.aiTier = isPlayer ? 0 : opponent;
    car.tune = getEffectiveCarStats(car.carDefId, isPlayer ? options.upgrades : undefined);
    car.nitro = 40;
    stepApex(car,track,s,0);
    racers.push(car);
  }
  const player = racers[grid];
  const round = Number.isInteger(options.round) ? Math.max(1,options.round) : 1;
  const rival = racers.find(car => !car.isPlayer && car.aiTier === (round-1)%5);
  const telemetry = [];
  const powerups = createPowerupState(track, mode);
  const ghostRecorder = mode === 'time_trial' ? createGhostRecorder({ sampleIntervalMs: 60 }) : null;
  let ghostFrames = null;
  if (ghostRecorder) {
    ghostFrames = options.ghostFrames?.length > 1 ? options.ghostFrames :
      buildParGhostFrames(track, playerId, front.weather);
  }
  let bestGhostMs = options.ghostFrames?.at(-1)?.t ?? Infinity;
  const start = createStartLights();
  let phase='countdown', elapsedMs=0, result=null, ghostStart=0, ghostSample=null;

  let rankings = stepLapTracking(racers, track, 0, totalLaps, ghostRecorder);

  const updateSectors = createSectorTiming(racers, length);
  const simState = { trackModel: track, racers, powerups };
  const audio = (type,detail) => powerups.audioEvents.push({type,detail});

  function setWeather(nextWeather) {
    if (VALID_WEATHERS.has(nextWeather)) {
      front=weatherFront(nextWeather,player.lap);
      for (const car of racers) car.weather=front.weather;
    }
    return front.weather;
  }

  function setPaused(paused) {
    if (phase==='racing' || phase==='paused') phase=paused ? 'paused' : 'racing';
  }

  function computeResults() {
    if (result) return result;
    phase = 'finished';
    audio('finish', { rank: player.rank });
    const fastest = rankings.filter(r => Number.isFinite(r.bestLapMs)).sort((a, b) => a.bestLapMs - b.bestLapMs)[0];
    const isNewBestLap = Number.isFinite(player.bestLapMs) && player.bestLapMs < (options.personalBestMs > 0 ? options.personalBestMs : Infinity);
    const resultDuel = duel(player,rival,true);
    let creditsEarned = Math.round(player.bankedDriftScore*DRIFT_SCORE_TO_CREDITS_RATE) + (resultDuel?.bonus || 0);
    if (multiplayer) creditsEarned += RACE_REWARD_CREDITS[player.rank-1] ?? 100;
    else creditsEarned += mode==='practice' ? player.lapTimes.length*50 : 150;
    if (mode!=='practice' && (isNewBestLap || multiplayer && fastest===player)) creditsEarned += BEST_LAP_BONUS_CREDITS;
    result = {
      rival: resultDuel, telemetry, medal: earnedMedal(track.id,player.bestLapMs),
      finished:true, mode, trackId:track.id, weather:front.weather,
      rankings: rankings.map(car => ({ ...pick(car, rowFields), lapTimes: car.lapTimes.slice() })),
      sectorBest: player.sectorBest.slice(), sectorLaps: player.sectorLaps.map(lap => lap.slice()),
      fastestLapId: fastest?.id ?? null, fastestLapMs: fastest?.bestLapMs ?? null, fastestLapRacer: fastest?.name ?? null,
      playerRank: player.rank,
      playerBestLapMs: player.bestLapMs,
      driftScore: player.bankedDriftScore,
      creditsEarned, isNewBestLap, ghostFrames,
    };
    return result;
  }

  function finishNow() {
    if (phase === 'finished') return computeResults();
    player.finished = true;
    player.finishTimeMs = elapsedMs;
    return computeResults();
  }

  function step(dt, playerInput = {}) {
    dt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    if (dt === 0 || phase === 'paused' || phase === 'finished') return;

    if (phase === 'countdown') {
      const previousLights = start.lights;
      if (stepStartLights(start, playerInput, dt)) {
        releaseGrid(start, player, playerInput);
        phase = 'racing';
        audio('countdown', { n: 0, go: true });
      } else if (start.lights !== previousLights) {
        audio('countdown', { n: start.lights, go: false });
      }
      return;
    }

    elapsedMs += dt * 1000;

    if (front.mode === 'dynamic') stepFront(front, player.lap, Math.max(0,player.totalProgress)%length/length, dt);
    stepDrafting(racers, length, dt);
    const packMiddle = rankings[Math.floor(racers.length / 2)].totalProgress;
    for (const car of racers) {
      if (car.finished) {
        const coast = Math.exp(-dt * 3.5);
        car.x += car.vx * dt;
        car.y += car.vy * dt;
        car.vx *= coast;
        car.vy *= coast;
        car.speed *= coast;
        stepGears(car, dt);
        car.nitroActive = car.drifting = false;
        car.boostTimer = car.contactTimer = car.wallHitTimer = 0;
        continue;
      }
      if (!car.isPlayer) {
        car.paceAssist = clamp(1+(packMiddle-car.totalProgress)/3300,0.96,1.12);
      }
      car.wetness = front.wetness; car.nightness = front.nightness;
      car.weather = front.weather;
      const input = car.isPlayer ? playerInput : computeAiInput(car, racers, powerups.hazards, track, rng, dt);
      if (input?.useItem) activateItem(car, simState);
      stepCarPhysics(car, input, track, front.weather, null, dt, car.tune);
    }

    resolveCarCollisions(racers);
    rankings = stepLapTracking(racers, track, elapsedMs, totalLaps, ghostRecorder);
    updateSectors(elapsedMs);
    stepPowerups(simState, dt, rng);

    if (player.lapTimes.length > telemetry.length) {
      const completed = player.lapTimes.length;
      telemetry.push(recordLap(player));
      if (!player.finished) audio('lap', { lap: player.lap });
      if (ghostRecorder) {
        const lapMs = player.lapTimes.at(-1);
        const { x, y } = track.sampleAtS(0, player.d);
        const stripe = { x, y, s: 0, d: player.d, air: 0, angle: player.angle, speed: player.speed };
        if (lapMs < bestGhostMs) {
          bestGhostMs = lapMs;
          ghostFrames = ghostRecorder.getFrames().filter(frame => frame.t < player.lapStartTime)
            .map(frame => ({ ...frame, t: frame.t - ghostStart }));
          ghostFrames.push({ ...stripe, t: lapMs, lap: completed });
        }
        ghostStart = player.lapStartTime;
        ghostRecorder.reset();
        ghostRecorder.record({ ...stripe, lap: player.lap }, ghostStart);
      }
    }
    if (ghostFrames) {
      ghostSample = sampleGhostAtTime(ghostFrames, elapsedMs - ghostStart, length);
      if (ghostSample) ghostSample.z = track.groundZ(ghostSample.s, ghostSample.d) + ghostSample.air;
    }

    if (racers.every(car => car.finished)) computeResults();
  }

  function getHudSnapshot() {
    const lapTimeMs = Math.max(0, elapsedMs - player.lapStartTime);
    const difference = ghostSample ? player.s - ghostSample.s : 0;
    const wrapped = Math.abs(difference) <= length/2 ? difference : difference - Math.sign(difference)*length;
    const splitDeltaMs = ghostSample ? Math.round(-wrapped / Math.max(240,player.speed || 350)*1000) : null;
    const lights = phase === 'countdown' ? Math.max(1,start.lights) : 0;
    return {
      ...pick(player, hudFields), phase, mode, weather:front.weather, trackId: track.id,
      rival: duel(player,rival), forecast:front.forecast,
      countdown: lights, launchLights: lights, launchRpm: start.rpm, launchSweet: start.sweet,
      countdownLabel: phase === 'countdown' ? String(lights) : elapsedMs < 700 && phase === 'racing' ? 'GO!' : '',
      perfectLaunch: start.perfect && elapsedMs < 1250, playerFinished: player.finished,
      position: player.rank || 1, totalRacers: racers.length, totalLaps: Number.isFinite(totalLaps) ? totalLaps : null,
      raceTimeMs: elapsedMs, lapTimeMs, splitDeltaMs, sectors: player.sectors.slice(), nitro: Math.round(player.nitro),
      driftScore: Math.round(player.driftScore), bankedDriftScore: Math.round(player.bankedDriftScore),
      speedKmh: Math.round(player.speed * DISPLAY_SPEED_SCALE),
      empPulse: powerups.fxEvents.some(f=>f.type==='emp' && Math.hypot(player.x-f.x,player.y-f.y)<f.radius),
      activeBuffs: Object.fromEntries(['shield', 'phantom', 'magnet', 'slow', 'spin', 'miniTurbo', 'boost']
        .map(key => [key, +player[key + 'Timer'].toFixed(1)])),
      racersMinimap: rankings.map(({ id, x, y, isPlayer, rank, carDefId }) =>
        ({ id, x, y, isPlayer, rank, color: getCarDef(carDefId).visual.primaryColor })),
    };
  }

  return {
    ...simState, mode, playerCar:player,
    get weather() { return front.weather; },
    get weatherMode() { return front.mode; },
    get wetness() { return front.wetness; },
    get nightness() { return front.nightness; },
    setPitCompound(id) { if (COMPOUNDS.includes(id)) player.pitCompound = id; return player.pitCompound; },
    get phase() { return phase; },
    get ghostSample() { return ghostSample; },
    setWeather, setPaused, finishNow, step, getHudSnapshot,
    skipCountdown() { if (phase === 'countdown') phase = 'racing'; },
    drainAudioEvents: () => powerups.audioEvents.splice(0), getResultsSnapshot: () => result,
  };
}
