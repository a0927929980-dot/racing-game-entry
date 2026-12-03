import { angleDiff, clamp } from '../core/math.js';
import { getCarDef } from '../data/cars.js';

export const AI_PERSONALITIES = Object.freeze([
  Object.freeze({
    id: 'ace',
    nameCn: '王牌车手',
    nameEn: 'Apex Ace',
    throttleScale: 1.00,
    cornerSpeedMult: 1.00,
    lookaheadBase: 115,
    lookaheadSpeedFactor: 0.26,
    driftMinCurv: 0.0048,
    driftMinAngle: 0.22,
    nitroThreshold: 35,
    overtakeAggression: 1.00,
    hazardAvoidWeight: 1.00,
    apexCutBias: 0.35,
  }),
  Object.freeze({
    id: 'aggressive',
    nameCn: '激进先锋',
    nameEn: 'Aggressive Charger',
    throttleScale: 0.98,
    cornerSpeedMult: 0.96,
    lookaheadBase: 105,
    lookaheadSpeedFactor: 0.23,
    driftMinCurv: 0.0044,
    driftMinAngle: 0.20,
    nitroThreshold: 20,
    overtakeAggression: 1.15,
    hazardAvoidWeight: 0.80,
    apexCutBias: 0.20,
  }),
  Object.freeze({
    id: 'technical',
    nameCn: '弯道大师',
    nameEn: 'Corner Technician',
    throttleScale: 0.96,
    cornerSpeedMult: 1.02,
    lookaheadBase: 120,
    lookaheadSpeedFactor: 0.27,
    driftMinCurv: 0.0038,
    driftMinAngle: 0.18,
    nitroThreshold: 45,
    overtakeAggression: 0.85,
    hazardAvoidWeight: 1.05,
    apexCutBias: 0.40,
  }),
  Object.freeze({
    id: 'steady',
    nameCn: '稳健巡航',
    nameEn: 'Steady Cruiser',
    throttleScale: 0.93,
    cornerSpeedMult: 0.93,
    lookaheadBase: 115,
    lookaheadSpeedFactor: 0.24,
    driftMinCurv: 0.0055,
    driftMinAngle: 0.26,
    nitroThreshold: 55,
    overtakeAggression: 0.70,
    hazardAvoidWeight: 0.95,
    apexCutBias: 0.15,
  }),
  Object.freeze({
    id: 'rookie',
    nameCn: '新锐车手',
    nameEn: 'Rookie Challenger',
    throttleScale: 0.89,
    cornerSpeedMult: 0.88,
    lookaheadBase: 108,
    lookaheadSpeedFactor: 0.22,
    driftMinCurv: 0.0068,
    driftMinAngle: 0.32,
    nitroThreshold: 70,
    overtakeAggression: 0.50,
    hazardAvoidWeight: 0.75,
    apexCutBias: 0.05,
  }),
]);

export const AI_PERSONALITY_BY_ID = Object.freeze(
  Object.assign(
    Object.create(null),
    Object.fromEntries(AI_PERSONALITIES.map((profile) => [profile.id, profile])),
  ),
);

const NEUTRAL_INPUT = Object.freeze({
  throttle: 0,
  brake: 0,
  steer: 0,
  drift: false,
  nitro: false,
  useItem: false,
});

const CORNER_HORIZONS = [25, 65, 115, 175, 245, 325];
const aiMemory = new WeakMap();

function wrapForward(delta, totalLength) {
  return ((delta % totalLength) + totalLength) % totalLength;
}

function getCarMem(carState) {
  let mem = aiMemory.get(carState);
  if (!mem) {
    mem = {
      stuckTime: 0,
      recoverTimer: 0,
      recoverDir: 1,
      nitroLatched: false,
      itemHoldTime: 0,
    };
    aiMemory.set(carState, mem);
  }
  return mem;
}

export function getAiPersonality(carState) {
  if (!carState || typeof carState !== 'object') {
    return AI_PERSONALITIES[0];
  }
  if (typeof carState.aiProfile === 'string' && Object.hasOwn(AI_PERSONALITY_BY_ID, carState.aiProfile)) {
    return AI_PERSONALITY_BY_ID[carState.aiProfile];
  }
  if (Number.isInteger(carState.aiTier)) {
    const idx = ((carState.aiTier % AI_PERSONALITIES.length) + AI_PERSONALITIES.length) % AI_PERSONALITIES.length;
    return AI_PERSONALITIES[idx];
  }
  if (Number.isInteger(carState.aiIndex)) {
    const idx = ((carState.aiIndex % AI_PERSONALITIES.length) + AI_PERSONALITIES.length) % AI_PERSONALITIES.length;
    return AI_PERSONALITIES[idx];
  }
  if (typeof carState.id === 'string') {
    const m = carState.id.match(/(\d+)$/);
    if (m) {
      const idx = Number.parseInt(m[1], 10) % AI_PERSONALITIES.length;
      return AI_PERSONALITIES[idx];
    }
  }
  if (Number.isInteger(carState.gridIndex) && carState.gridIndex >= 0) {
    return AI_PERSONALITIES[carState.gridIndex % AI_PERSONALITIES.length];
  }
  if (typeof carState.id === 'string' && carState.id.length > 0) {
    let hash = 0;
    for (let i = 0; i < carState.id.length; i++) {
      hash = (hash * 31 + carState.id.charCodeAt(i)) | 0;
    }
    return AI_PERSONALITIES[Math.abs(hash) % AI_PERSONALITIES.length];
  }
  return AI_PERSONALITIES[0];
}

function evaluateUseItem(carState, racers, hazards, trackModel, selfS, err, speed, baseMax, curvNow, maxCurvAhead180, offTrack, mem, rand) {
  const itemId = carState.activeItem;
  if (typeof itemId !== 'string' || itemId.length === 0) {
    mem.itemHoldTime = 0;
    return false;
  }

  const totalLength = trackModel.totalLength;
  const selfX = carState.x;
  const selfY = carState.y;
  const racerList = Array.isArray(racers) ? racers : [];
  const hazardList = Array.isArray(hazards) ? hazards : [];

  let nearestRivalDist = Infinity;
  let nearestNonPhantomDist = Infinity;
  let hasAheadNonPhantom = false;
  let aheadNonPhantomMinDs = Infinity;
  let hasBehindRival = false;
  let behindRivalMinDs = Infinity;

  for (let i = 0; i < racerList.length; i++) {
    const r = racerList[i];
    if (!r || typeof r !== 'object' || r === carState || r.id === carState.id) continue;
    if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) continue;
    if (r.finished) continue;

    const eDist = Math.hypot(r.x - selfX, r.y - selfY);
    if (eDist < nearestRivalDist) nearestRivalDist = eDist;

    const rPhantom = Number.isFinite(r.phantomTimer) && r.phantomTimer > 0;
    if (!rPhantom && eDist < nearestNonPhantomDist) {
      nearestNonPhantomDist = eDist;
    }

    let rS = r.s;
    if (!Number.isFinite(rS)) {
      rS = trackModel.project(r.x, r.y, Number.isInteger(r.trackIdx) ? r.trackIdx : null).s;
    }
    const dsAhead = wrapForward(rS - selfS, totalLength);
    const dsBehind = wrapForward(selfS - rS, totalLength);

    if (!rPhantom && dsAhead > 0 && dsAhead < aheadNonPhantomMinDs) {
      aheadNonPhantomMinDs = dsAhead;
      hasAheadNonPhantom = true;
    }
    if (dsBehind > 0 && dsBehind < behindRivalMinDs) {
      behindRivalMinDs = dsBehind;
      hasBehindRival = true;
    }
  }

  let nearestHazardAheadDist = Infinity;
  for (let i = 0; i < hazardList.length; i++) {
    const h = hazardList[i];
    if (!h || typeof h !== 'object' || !Number.isFinite(h.x) || !Number.isFinite(h.y)) continue;
    const hS = Number.isFinite(h.s) ? h.s : trackModel.project(h.x, h.y).s;
    const dsAhead = wrapForward(hS - selfS, totalLength);
    if (dsAhead > 5 && dsAhead < 180) {
      const d = Math.hypot(h.x - selfX, h.y - selfY);
      if (d < nearestHazardAheadDist) nearestHazardAheadDist = d;
    }
  }

  switch (itemId) {
    case 'nitro':
      return (!offTrack && maxCurvAhead180 < 0.0045 && Math.abs(err) < 0.25 && speed > 90) ||
        (mem.itemHoldTime > 5.0 && !offTrack);
    case 'shield':
      return (
        (!Number.isFinite(carState.shieldTimer) || carState.shieldTimer <= 0) &&
        (nearestRivalDist <= 450 || nearestHazardAheadDist <= 200 || mem.itemHoldTime > 3.5)
      );
    case 'banana':
      return (hasBehindRival && behindRivalMinDs >= 30 && behindRivalMinDs <= 260) ||
        curvNow > 0.005 ||
        (mem.itemHoldTime > 8.0 && !offTrack && rand() < 0.25);
    case 'missile':
      return (
        hasAheadNonPhantom &&
        aheadNonPhantomMinDs > 20 &&
        aheadNonPhantomMinDs < 800 &&
        Math.abs(err) < 0.45 &&
        maxCurvAhead180 < 0.006
      );
    case 'oil':
      return (hasBehindRival && behindRivalMinDs >= 30 && behindRivalMinDs <= 280) ||
        curvNow > 0.004 ||
        (mem.itemHoldTime > 8.0 && !offTrack && rand() < 0.25);
    case 'emp':
      return nearestNonPhantomDist <= 245;
    case 'magnet':
      return (
        hasAheadNonPhantom &&
        aheadNonPhantomMinDs > 50 &&
        aheadNonPhantomMinDs < 700 &&
        maxCurvAhead180 < 0.0055
      );
    case 'phantom':
      return (
        nearestRivalDist <= 150 ||
        nearestHazardAheadDist <= 160 ||
        (!offTrack && maxCurvAhead180 < 0.0038 && speed > baseMax * 0.55) ||
        (mem.itemHoldTime > 6.5 && !offTrack)
      );
    default:
      return false;
  }
}

export function computeAiInput(carState, racers, hazards, trackModel, rng, dt) {
  if (
    !carState ||
    typeof carState !== 'object' ||
    !Number.isFinite(carState.x) ||
    !Number.isFinite(carState.y) ||
    !trackModel ||
    typeof trackModel.sampleAtS !== 'function' ||
    typeof trackModel.project !== 'function' ||
    !Number.isFinite(trackModel.totalLength) ||
    trackModel.totalLength <= 0
  ) {
    return { ...NEUTRAL_INPUT };
  }

  const safeDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 1 / 60;
  const rand =
    rng && typeof rng.next === 'function'
      ? () => {
          try {
            const v = rng.next();
            return typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0.5;
          } catch {
            return 0.5;
          }
        }
      : () => 0.5;

  if (carState.finished) {
    const hasVx = Number.isFinite(carState.vx);
    const hasVy = Number.isFinite(carState.vy);
    const safeAngle = Number.isFinite(carState.angle) ? carState.angle : 0;
    const vFwd =
      hasVx && hasVy
        ? carState.vx * Math.cos(safeAngle) + carState.vy * Math.sin(safeAngle)
        : Number.isFinite(carState.speed)
          ? carState.speed
          : 0;
    return {
      throttle: 0,
      brake: vFwd > 20 ? 0.45 : 0,
      steer: 0,
      drift: false,
      nitro: false,
      useItem: false,
    };
  }
  if (Number.isFinite(carState.spinTimer) && carState.spinTimer > 0) {
    return { throttle: 0.25, brake: 0, steer: 0, drift: false, nitro: false, useItem: false };
  }

  const mem = getCarMem(carState);
  const profile = getAiPersonality(carState);
  const totalLength = trackModel.totalLength;
  const carDef = getCarDef(carState.carDefId);

  let selfS = carState.s;
  let selfD = carState.d;
  if (!Number.isFinite(selfS) || !Number.isFinite(selfD)) {
    const hintIdx = Number.isInteger(carState.trackIdx) ? carState.trackIdx : null;
    const proj = trackModel.project(carState.x, carState.y, hintIdx);
    selfS = Number.isFinite(proj?.s) ? proj.s : 0;
    selfD = Number.isFinite(proj?.d) ? proj.d : 0;
  }

  const vx = Number.isFinite(carState.vx) ? carState.vx : 0;
  const vy = Number.isFinite(carState.vy) ? carState.vy : 0;
  const speed = Number.isFinite(carState.speed) ? carState.speed : Math.hypot(vx, vy);
  const safeAngle = Number.isFinite(carState.angle) ? carState.angle : trackModel.sampleAtS(selfS, 0).angle;

  const halfW = (Number.isFinite(trackModel.width) && trackModel.width > 0 ? trackModel.width : 140) * 0.5;
  const maxSafeD = Math.max(20, halfW - 18);
  const offTrack = Math.abs(selfD) > halfW + 4;

  // 1. Target lateral offset: apex bias + overtaking + hazard/puddle avoidance.
  const curvMid = trackModel.sampleAtS(selfS + 75, 0).curvature;
  let targetD = Math.sign(curvMid) * clamp(Math.abs(curvMid) / 0.01, 0, 1) * maxSafeD * 0.55 * profile.apexCutBias;

  if (Array.isArray(racers)) {
    for (let i = 0; i < racers.length; i++) {
      const r = racers[i];
      if (!r || typeof r !== 'object' || r === carState || r.id === carState.id) continue;
      if (r.finished || (Number.isFinite(r.phantomTimer) && r.phantomTimer > 0)) continue;
      if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) continue;

      let rS = r.s;
      let rD = r.d;
      if (!Number.isFinite(rS) || !Number.isFinite(rD)) {
        const rp = trackModel.project(r.x, r.y, Number.isInteger(r.trackIdx) ? r.trackIdx : null);
        rS = rp.s;
        rD = rp.d;
      }
      const dsAhead = wrapForward(rS - selfS, totalLength);
      if (dsAhead > 5 && dsAhead < 195) {
        const rSpeed = Number.isFinite(r.speed) ? r.speed : 0;
        if (Math.abs(rD - targetD) < 38 && (rSpeed < speed + 45 || dsAhead < 95)) {
          const rightSpace = maxSafeD - rD;
          const leftSpace = rD + maxSafeD;
          const clearSign = rightSpace > leftSpace ? 1 : rightSpace < leftSpace ? -1 : rD >= 0 ? -1 : 1;
          const push = (44 - Math.abs(rD - targetD)) * profile.overtakeAggression * (1 - dsAhead / 210);
          targetD += clearSign * push;
        }
      }
    }
  }

  const activeWeather =
    typeof carState.weather === 'string' ? carState.weather : (trackModel.defaultWeather ?? 'sunny');
  const isPhantom = Number.isFinite(carState.phantomTimer) && carState.phantomTimer > 0;

  if (!isPhantom) {
    const avoidItems = [];
    if (Array.isArray(hazards)) {
      for (let i = 0; i < hazards.length; i++) {
        const h = hazards[i];
        if (!h || typeof h !== 'object') continue;
        if (!Number.isFinite(h.x) || !Number.isFinite(h.y)) continue;
        avoidItems.push(h);
      }
    }
    if (Array.isArray(trackModel.puddles)) {
      for (let i = 0; i < trackModel.puddles.length; i++) {
        const p = trackModel.puddles[i];
        if (!p || (p.rainOnly && activeWeather !== 'rain')) continue;
        avoidItems.push(p);
      }
    }

    for (let i = 0; i < avoidItems.length; i++) {
      const h = avoidItems[i];
      let hS = h.s;
      let hD = h.d;
      if (!Number.isFinite(hS) || !Number.isFinite(hD)) {
        const hp = trackModel.project(h.x, h.y);
        hS = hp.s;
        hD = hp.d;
      }
      const dsAhead = wrapForward(hS - selfS, totalLength);
      if (dsAhead > 4 && dsAhead < 220) {
        const hRad = Number.isFinite(h.radius) && h.radius > 0 ? h.radius : 24;
        if (Math.abs(hD - targetD) < hRad + 24) {
          const leftD = hD - (hRad + 28);
          const rightD = hD + (hRad + 28);
          const leftOk = leftD >= -maxSafeD;
          const rightOk = rightD <= maxSafeD;
          let goalD;
          if (leftOk && rightOk) {
            goalD = Math.abs(leftD - targetD) <= Math.abs(rightD - targetD) ? leftD : rightD;
          } else if (leftOk) {
            goalD = leftD;
          } else if (rightOk) {
            goalD = rightD;
          } else {
            goalD = hD >= 0 ? -maxSafeD : maxSafeD;
          }
          const weight = clamp(profile.hazardAvoidWeight * (1 - dsAhead / 240), 0, 1);
          targetD += (goalD - targetD) * weight;
        }
      }
    }
  }

  if (offTrack) {
    targetD = 0;
  } else if (Math.abs(selfD) > halfW - 6) {
    targetD = clamp(targetD, -halfW * 0.4, halfW * 0.4);
  }
  targetD = clamp(targetD, -maxSafeD, maxSafeD);

  // 2. Multi-horizon curvature scan & lookahead steering.
  let maxCurvNearby = 0;
  let maxCurvAhead180 = 0;
  for (let i = 0; i < CORNER_HORIZONS.length; i++) {
    const hDist = CORNER_HORIZONS[i];
    const k = Math.abs(trackModel.sampleAtS(selfS + hDist, 0).curvature);
    if (k > maxCurvNearby) maxCurvNearby = k;
    if (hDist <= 180 && k > maxCurvAhead180) maxCurvAhead180 = k;
  }

  let lookahead = clamp(profile.lookaheadBase + speed * profile.lookaheadSpeedFactor, 75, 250);
  if (offTrack) {
    lookahead *= 0.72;
  } else if (maxCurvNearby > 0.0075) {
    lookahead *= 0.78;
  }

  const targetPt = trackModel.sampleAtS(selfS + lookahead, targetD);
  const desiredAngle = Math.atan2(targetPt.y - carState.y, targetPt.x - carState.x);
  const err = angleDiff(safeAngle, desiredAngle);
  let steer = clamp(err * 2.15, -1, 1);

  // Stuck / wall-pin recovery via WeakMap.
  if (speed < 25) {
    mem.stuckTime += safeDt;
  } else {
    mem.stuckTime = Math.max(0, mem.stuckTime - safeDt * 2);
  }
  if (mem.stuckTime > 0.65 && mem.recoverTimer <= 0) {
    mem.recoverTimer = 0.45;
    mem.recoverDir = selfD >= 0 ? 1 : -1;
    mem.stuckTime = 0;
  }
  if (mem.recoverTimer > 0) {
    mem.recoverTimer -= safeDt;
    return {
      throttle: 0,
      brake: 0.85,
      steer: mem.recoverDir,
      drift: false,
      nitro: false,
      useItem: false,
    };
  }

  // 3. Curvature-aware multi-horizon speed control.
  const baseMax = carDef.physics.maxSpeed * profile.throttleScale;
  const omegaMax = carDef.physics.handling * (0.85 + 0.15 * carDef.physics.lateralGrip);
  const gripMargin = clamp(trackModel.surfaceGrip ?? 0.95, 0.7, 1.0) * (activeWeather === 'rain' ? 0.90 : 1.0);
  const bEff = carDef.physics.brakeDecel * 0.85;

  let targetSpeed = baseMax;
  for (let i = 0; i < CORNER_HORIZONS.length; i++) {
    const hDist = CORNER_HORIZONS[i];
    const k = Math.abs(trackModel.sampleAtS(selfS + hDist, 0).curvature);
    const vCorner = k > 1e-4 ? (omegaMax / k) * profile.cornerSpeedMult * gripMargin : baseMax;
    const vAllowed = Math.sqrt(vCorner * vCorner + 2 * bEff * hDist);
    if (vAllowed < targetSpeed) targetSpeed = vAllowed;
  }
  if (offTrack) {
    targetSpeed = Math.min(targetSpeed, baseMax * 0.70);
  }

  let throttle = 0;
  let brake = 0;
  if (Math.abs(err) > 1.60) {
    throttle = speed > 60 ? 0 : 0.6;
    brake = speed > 60 ? 0.8 : 0;
    steer = Math.sign(err) || 1;
  } else {
    const diff = speed - targetSpeed;
    if (diff > 22) {
      throttle = 0;
      brake = clamp((diff - 22) / 130, 0.15, 1);
    } else if (diff > 0) {
      throttle = clamp(1 - diff / 28, 0.2, 0.95);
      brake = 0;
    } else {
      throttle = profile.throttleScale;
      brake = 0;
    }
    if (speed < 40 && throttle < 0.4 && brake === 0) {
      throttle = 0.4;
    }
  }

  // 4. Drift, Nitro & Tactical Item decisions.
  const curvNow = Math.abs(trackModel.sampleAtS(selfS + 30, 0).curvature);
  let drift = false;
  if (
    !offTrack &&
    Math.abs(err) <= 1.60 &&
    speed > carDef.physics.maxSpeed * 0.48 &&
    Math.abs(steer) > 0.35 &&
    (curvNow > profile.driftMinCurv || Math.abs(err) > profile.driftMinAngle)
  ) {
    drift = true;
  }
  if (carState.drifting && carState.driftTier >= 2 && curvNow < 0.0032 && Math.abs(err) < 0.18) {
    drift = false;
  }

  const nitro = Number.isFinite(carState.nitro) ? carState.nitro : 0;
  if (nitro >= profile.nitroThreshold) {
    mem.nitroLatched = true;
  }
  if (nitro < 2 || offTrack || maxCurvAhead180 > 0.0042) {
    mem.nitroLatched = false;
  }
  const useNitro =
    mem.nitroLatched &&
    !drift &&
    !offTrack &&
    brake === 0 &&
    Math.abs(err) < 0.22 &&
    maxCurvAhead180 < 0.0042;

  if (typeof carState.activeItem === 'string' && carState.activeItem.length > 0) {
    mem.itemHoldTime += safeDt;
  } else {
    mem.itemHoldTime = 0;
  }

  const useItem = evaluateUseItem(
    carState,
    racers,
    hazards,
    trackModel,
    selfS,
    err,
    speed,
    baseMax,
    curvNow,
    maxCurvAhead180,
    offTrack,
    mem,
    rand,
  );

  return {
    throttle,
    brake,
    steer,
    drift,
    nitro: useNitro,
    useItem,
  };
}
