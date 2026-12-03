import { clamp, lerp, lerpAngle, wrapAngle } from '../core/math.js';
import { getCarDef } from '../data/cars.js';
import { getEffectiveCarStats } from '../data/upgrades.js';

export const CAR_RADIUS = 16;
export const NITRO_IGNITE_THRESHOLD = 15;
export const DRIFT_TIER_TIMES = Object.freeze([0.5, 1.2, 2.0]);

const DRIFT_NITRO_AWARD = Object.freeze([10, 20, 32]);
const MINI_TURBO_DURATION = Object.freeze([0.55, 0.95, 1.45]);
const MINI_TURBO_KICK = Object.freeze([45, 75, 110]);
const MINI_TURBO_SPEED_MULT = Object.freeze([1.0, 1.12, 1.20, 1.28]);
const MINI_TURBO_ACCEL_MULT = Object.freeze([1.0, 1.20, 1.32, 1.45]);
const VALID_WEATHERS = new Set(['sunny', 'rain', 'night']);
const MAX_COLLISION_VEL = 1e6;

function finiteOr(v, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function normalizeS(s, totalLength) {
  let ws = ((s % totalLength) + totalLength) % totalLength;
  if (ws === 0) ws = 0;
  return ws;
}

function circularDs(s1, s2, totalLength) {
  const diff = Math.abs(normalizeS(s1 - s2, totalLength));
  return Math.min(diff, totalLength - diff);
}

function projectLocalAroundS(trackModel, x, y, centerS, halfWindow) {
  const totalLength = trackModel?.totalLength;
  if (!Number.isFinite(totalLength) || totalLength <= 0 || typeof trackModel.sampleAtS !== 'function') {
    return null;
  }
  const span = Math.min(halfWindow, totalLength * 0.4);
  const steps = Math.max(16, Math.ceil((span * 2) / 10));
  const stepS = (span * 2) / steps;

  let bestS = normalizeS(centerS, totalLength);
  let bestDistSq = Infinity;
  for (let i = 0; i <= steps; i++) {
    const sCand = normalizeS(centerS - span + i * stepS, totalLength);
    const pt = trackModel.sampleAtS(sCand, 0);
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const dx = x - pt.x;
    const dy = y - pt.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestS = sCand;
    }
  }

  let s = bestS;
  let sCand = bestS;
  let d = 0;
  let tangentAngle = 0;
  let bestAbsDotT = Infinity;
  const maxStep = Number.isFinite(trackModel.ds) && trackModel.ds > 0 ? trackModel.ds : 25;
  for (let iter = 0; iter < 16; iter++) {
    const c = trackModel.sampleAtS(sCand, 0);
    if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.y)) break;
    const dx = x - c.x;
    const dy = y - c.y;
    const dCand = dx * c.nx + dy * c.ny;
    const dotT = dx * c.tx + dy * c.ty;
    const absDotT = Math.abs(dotT);
    if (absDotT > bestAbsDotT) break;
    bestAbsDotT = absDotT;
    s = sCand;
    d = dCand;
    tangentAngle = Number.isFinite(c.angle) ? c.angle : tangentAngle;
    if (absDotT < 1e-4) break;
    const denom = Math.max(0.1, 1 - (Number.isFinite(c.curvature) ? c.curvature : 0) * dCand);
    const step = clamp(dotT / denom, -maxStep, maxStep);
    sCand = normalizeS(sCand + step, totalLength);
  }

  const width = Number.isFinite(trackModel.width) && trackModel.width > 0 ? trackModel.width : 150;
  const curbWidth = Number.isFinite(trackModel.curbWidth) && trackModel.curbWidth >= 0 ? trackModel.curbWidth : 14;
  const halfW = width * 0.5;
  const absD = Math.abs(d);
  const lutCount = Array.isArray(trackModel.points) ? trackModel.points.length : 0;
  const ds = Number.isFinite(trackModel.ds) && trackModel.ds > 0 ? trackModel.ds : 0;
  const idx = lutCount > 0 && ds > 0 ? Math.floor(s / ds) % lutCount : 0;

  return {
    s,
    d,
    idx,
    tangentAngle,
    onTrack: absD <= halfW,
    onCurb: absD > halfW && absD <= halfW + curbWidth,
    offTrack: absD > halfW + curbWidth,
  };
}

function sanitizeAxis(v, min, max) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' && Number.isFinite(v)) return clamp(v, min, max);
  return 0;
}

function sanitizeWeather(weather, trackModel) {
  if (typeof weather === 'string' && VALID_WEATHERS.has(weather)) {
    return weather;
  }
  const trackDefault = trackModel && typeof trackModel === 'object' ? trackModel.defaultWeather : null;
  if (typeof trackDefault === 'string' && VALID_WEATHERS.has(trackDefault)) {
    return trackDefault;
  }
  return 'sunny';
}

function sanitizeCarNumerics(car) {
  car.x = finiteOr(car.x, 0);
  car.y = finiteOr(car.y, 0);
  car.vx = finiteOr(car.vx, 0);
  car.vy = finiteOr(car.vy, 0);
  car.angle = wrapAngle(finiteOr(car.angle, 0));
  car.speed = finiteOr(car.speed, 0);
  car.steerAngle = clamp(finiteOr(car.steerAngle, 0), -1, 1);

  car.drifting = Boolean(car.drifting);
  car.driftDir = car.driftDir === 1 || car.driftDir === -1 ? car.driftDir : 0;
  car.driftTime = Math.max(0, finiteOr(car.driftTime, 0));
  car.driftTier = Number.isInteger(car.driftTier) ? clamp(car.driftTier, 0, 3) : 0;
  car.driftScore = Math.max(0, finiteOr(car.driftScore, 0));
  car.bankedDriftScore = Math.max(0, finiteOr(car.bankedDriftScore, 0));

  car.nitro = clamp(finiteOr(car.nitro, 0), 0, 100);
  car.nitroActive = Boolean(car.nitroActive);

  car.shieldTimer = Math.max(0, finiteOr(car.shieldTimer, 0));
  car.phantomTimer = Math.max(0, finiteOr(car.phantomTimer, 0));
  car.magnetTimer = Math.max(0, finiteOr(car.magnetTimer, 0));
  car.spinTimer = Math.max(0, finiteOr(car.spinTimer, 0));
  car.slowTimer = Math.max(0, finiteOr(car.slowTimer, 0));
  car.miniTurboTimer = Math.max(0, finiteOr(car.miniTurboTimer, 0));
  car.miniTurboTier = Number.isInteger(car.miniTurboTier) ? clamp(car.miniTurboTier, 0, 3) : 0;
  car.boostTimer = Math.max(0, finiteOr(car.boostTimer, 0));
  car.slowMult = clamp(finiteOr(car.slowMult, 1), 0.25, 1);
  car.wobbleTimer = Math.max(0, finiteOr(car.wobbleTimer, 0));
  car.wallHitTimer = Math.max(0, finiteOr(car.wallHitTimer, 0));
  car.visualSlipAngle = finiteOr(car.visualSlipAngle, 0);

  car.trackIdx = Number.isInteger(car.trackIdx) && car.trackIdx >= 0 ? car.trackIdx : 0;
  car.s = finiteOr(car.s, 0);
  car.d = finiteOr(car.d, 0);
}

function clearUnbankedDrift(car) {
  car.drifting = false;
  car.driftDir = 0;
  car.driftTime = 0;
  car.driftTier = 0;
  car.driftScore = 0;
}

export function createCarState(options = {}) {
  const src = options !== null && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const isPlayer = Boolean(src.isPlayer);
  const id = typeof src.id === 'string' && src.id.length > 0 ? src.id : (isPlayer ? 'player' : 'racer');
  const name = typeof src.name === 'string' && src.name.length > 0 ? src.name : id;
  const carDef = getCarDef(src.carDefId);
  const weather = typeof src.weather === 'string' && VALID_WEATHERS.has(src.weather) ? src.weather : 'sunny';

  return {
    id,
    name,
    isPlayer,
    carDefId: carDef.id,
    x: finiteOr(src.x, 0),
    y: finiteOr(src.y, 0),
    vx: 0,
    vy: 0,
    angle: wrapAngle(finiteOr(src.angle, 0)),
    speed: 0,
    steerAngle: 0,
    drifting: false,
    driftDir: 0,
    driftTime: 0,
    driftTier: 0,
    driftScore: 0,
    bankedDriftScore: 0,
    nitro: 0,
    nitroActive: false,
    shieldTimer: 0,
    phantomTimer: 0,
    magnetTimer: 0,
    spinTimer: 0,
    slowTimer: 0,
    activeItem: null,
    lap: 1,
    maxSector: 0,
    lapStartTime: 0,
    lapTimes: [],
    bestLapMs: null,
    finished: false,
    finishTimeMs: null,
    totalProgress: 0,
    rank: 1,
    trackIdx: 0,
    s: finiteOr(src.s, 0),
    d: finiteOr(src.d, 0),
    gridIndex: Number.isInteger(src.gridIndex) && src.gridIndex >= 0 ? src.gridIndex : 0,
    miniTurboTimer: 0,
    miniTurboTier: 0,
    boostTimer: 0,
    slowMult: 1,
    wobbleTimer: 0,
    wallHitTimer: 0,
    surface: 'track',
    inPuddle: false,
    visualSlipAngle: 0,
    weather,
  };
}

export function stepCarPhysics(carState, input, trackModel, weather, upgrades, dt) {
  if (carState === null || typeof carState !== 'object' || Array.isArray(carState)) {
    return carState;
  }

  sanitizeCarNumerics(carState);
  const safeDt = typeof dt === 'number' && Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0;
  const activeWeather = sanitizeWeather(weather, trackModel);
  carState.weather = activeWeather;

  if (safeDt === 0) {
    return carState;
  }

  const inObj = input !== null && typeof input === 'object' ? input : {};
  const throttle = sanitizeAxis(inObj.throttle, 0, 1);
  const brake = sanitizeAxis(inObj.brake, 0, 1);
  const steer = sanitizeAxis(inObj.steer, -1, 1);
  const driftBtn = Boolean(inObj.drift);
  const nitroBtn = Boolean(inObj.nitro);

  const eff = getEffectiveCarStats(carState.carDefId, upgrades);
  const phys = eff.physics;
  const surfRed = eff.effects.surfacePenaltyReduction;

  // Decrement active timers.
  carState.shieldTimer = Math.max(0, carState.shieldTimer - safeDt);
  carState.phantomTimer = Math.max(0, carState.phantomTimer - safeDt);
  carState.magnetTimer = Math.max(0, carState.magnetTimer - safeDt);
  carState.spinTimer = Math.max(0, carState.spinTimer - safeDt);
  carState.slowTimer = Math.max(0, carState.slowTimer - safeDt);
  carState.miniTurboTimer = Math.max(0, carState.miniTurboTimer - safeDt);
  carState.boostTimer = Math.max(0, carState.boostTimer - safeDt);
  carState.wobbleTimer = Math.max(0, carState.wobbleTimer - safeDt);
  carState.wallHitTimer = Math.max(0, carState.wallHitTimer - safeDt);

  if (carState.miniTurboTimer === 0) {
    carState.miniTurboTier = 0;
  }
  if (carState.slowTimer === 0) {
    carState.slowMult = 1;
  }
  if (carState.magnetTimer > 0) {
    carState.nitro = clamp(carState.nitro + 6 * safeDt, 0, 100);
  }

  // Pre-step track surface & puddle detection.
  const hasTrack = trackModel !== null && typeof trackModel === 'object' && typeof trackModel.project === 'function';
  const trackWidth = hasTrack && Number.isFinite(trackModel.width) && trackModel.width > 0 ? trackModel.width : 150;
  const curbWidth = hasTrack && Number.isFinite(trackModel.curbWidth) && trackModel.curbWidth >= 0 ? trackModel.curbWidth : 14;
  const barrierAbsD = trackWidth * 0.5 + curbWidth + 6;
  const trackTotalLen = hasTrack && Number.isFinite(trackModel.totalLength) && trackModel.totalLength > 0 ? trackModel.totalLength : 0;

  let proj = null;
  if (hasTrack) {
    const prevS = carState.s;
    proj = trackModel.project(carState.x, carState.y, carState.trackIdx);
    if (
      proj &&
      Number.isFinite(proj.s) &&
      trackTotalLen > 0 &&
      typeof trackModel.sampleAtS === 'function' &&
      circularDs(proj.s, prevS, trackTotalLen) > 200
    ) {
      const prevPt = trackModel.sampleAtS(prevS, 0);
      if (prevPt && Number.isFinite(prevPt.x) && Number.isFinite(prevPt.y)) {
        const distToPrevS = Math.hypot(carState.x - prevPt.x, carState.y - prevPt.y);
        if (distToPrevS <= barrierAbsD + 40) {
          const localPre = projectLocalAroundS(trackModel, carState.x, carState.y, prevS, 200);
          if (localPre && Number.isFinite(localPre.s) && Number.isFinite(localPre.d)) {
            proj = localPre;
          }
        }
      }
    }
    if (proj && Number.isFinite(proj.s) && Number.isFinite(proj.d)) {
      carState.s = proj.s;
      carState.d = proj.d;
      if (Number.isInteger(proj.idx) && proj.idx >= 0) {
        carState.trackIdx = proj.idx;
      }
    }
  }

  let inPuddle = false;
  if (hasTrack && carState.phantomTimer <= 0 && Array.isArray(trackModel.puddles)) {
    for (let i = 0; i < trackModel.puddles.length; i++) {
      const p = trackModel.puddles[i];
      if (!p || (p.rainOnly && activeWeather !== 'rain')) continue;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.radius)) continue;
      const dx = carState.x - p.x;
      const dy = carState.y - p.y;
      if (dx * dx + dy * dy <= p.radius * p.radius) {
        inPuddle = true;
        break;
      }
    }
  }
  carState.inPuddle = inPuddle;

  const baseSurface = proj?.offTrack ? 'offroad' : proj?.onCurb ? 'curb' : 'track';
  carState.surface = inPuddle ? 'puddle' : baseSurface;

  const weatherGripMult =
    activeWeather === 'rain' ? 1 - 0.20 * (1 - surfRed) : activeWeather === 'night' ? 0.97 : 1.0;
  const weatherSpeedMult = activeWeather === 'rain' ? 0.96 : 1.0;
  const weatherBrakeMult = activeWeather === 'rain' ? 0.90 : 1.0;

  const trackGrip = hasTrack && Number.isFinite(trackModel.surfaceGrip) ? trackModel.surfaceGrip : 1.0;
  let surfaceGrip = trackGrip;
  let surfaceMaxSpeedMult = 1.0;
  let surfaceDrag = 0.35;

  if (baseSurface === 'curb') {
    surfaceGrip = trackGrip * 0.92;
    surfaceMaxSpeedMult = 0.96;
    surfaceDrag = 0.55;
  } else if (baseSurface === 'offroad') {
    const r = phys.offroadResist;
    const oDrag = hasTrack && Number.isFinite(trackModel.offroadDrag) ? trackModel.offroadDrag : 0.5;
    const oGrip = hasTrack && Number.isFinite(trackModel.offroadGrip) ? trackModel.offroadGrip : 0.55;
    surfaceMaxSpeedMult = 1 - (0.36 + 0.14 * oDrag) * (1 - r);
    surfaceDrag = 0.35 + oDrag * 2.2 * (1 - r);
    surfaceGrip = lerp(oGrip, trackGrip, r * 0.6);
  }

  if (inPuddle) {
    surfaceGrip *= 0.62 + 0.12 * surfRed;
    surfaceMaxSpeedMult *= 0.82;
    surfaceDrag += 0.95;
  }

  // Nitro state machine.
  if (carState.spinTimer > 0) {
    carState.nitroActive = false;
  } else if (carState.nitroActive) {
    carState.nitroActive = nitroBtn && carState.nitro > 0;
  } else if (nitroBtn && carState.nitro >= NITRO_IGNITE_THRESHOLD) {
    carState.nitroActive = true;
  }

  if (carState.nitroActive) {
    carState.nitro = Math.max(0, carState.nitro - (28 / phys.nitroEfficiency) * safeDt);
    if (carState.nitro === 0) {
      carState.nitroActive = false;
    }
  }

  // Heading decomposition before steering.
  let hx = Math.cos(carState.angle);
  let hy = Math.sin(carState.angle);
  const vForwardPre = carState.vx * hx + carState.vy * hy;

  // Spin override vs 3-tier drift state machine.
  let effThrottle = throttle;
  let effBrake = brake;
  let effSteer = steer;
  let mtKickTier = 0;

  if (carState.spinTimer > 0) {
    clearUnbankedDrift(carState);
    carState.angle = wrapAngle(carState.angle + 10.0 * safeDt);
    effThrottle = 0;
    effBrake = 0;
    effSteer = 0;
  } else {
    if (!carState.drifting) {
      if (driftBtn && Math.abs(steer) >= 0.20 && vForwardPre >= 160 && carState.surface !== 'offroad') {
        carState.drifting = true;
        carState.driftDir = steer > 0 ? 1 : -1;
        carState.driftTime = 0;
        carState.driftTier = 0;
        carState.driftScore = 0;
      }
    } else if (carState.speed < 110 || vForwardPre < 60) {
      clearUnbankedDrift(carState);
    } else if (driftBtn) {
      carState.driftTime += safeDt;
      if (carState.driftTime >= DRIFT_TIER_TIMES[2]) {
        carState.driftTier = 3;
      } else if (carState.driftTime >= DRIFT_TIER_TIMES[1]) {
        carState.driftTier = 2;
      } else if (carState.driftTime >= DRIFT_TIER_TIMES[0]) {
        carState.driftTier = 1;
      } else {
        carState.driftTier = 0;
      }
      const speedNorm = clamp(vForwardPre / phys.maxSpeed, 0, 1.3);
      carState.driftScore +=
        180 * (0.6 + 0.4 * speedNorm) * (1 + 0.35 * carState.driftTier) * phys.driftBonus * safeDt;
    } else {
      // Clean drift exit: bank points, refill nitro, and trigger mini-turbo if tier >= 1.
      if (carState.driftTier >= 1) {
        const tierIdx = carState.driftTier - 1;
        carState.bankedDriftScore += Math.round(carState.driftScore);
        carState.nitro = clamp(
          carState.nitro + (DRIFT_NITRO_AWARD[tierIdx] ?? 10) * phys.driftBonus,
          0,
          100,
        );
        carState.miniTurboTier = carState.driftTier;
        carState.miniTurboTimer = MINI_TURBO_DURATION[tierIdx] ?? 0.55;
        mtKickTier = carState.driftTier;
      }
      clearUnbankedDrift(carState);
    }

    if (carState.drifting) {
      effSteer = carState.driftDir * (0.58 + 0.32 * (steer * carState.driftDir));
    }
    if (carState.wobbleTimer > 0) {
      effSteer = clamp(effSteer + Math.sin(carState.wobbleTimer * 18) * 0.35, -1.25, 1.25);
    }
  }

  carState.steerAngle = lerp(carState.steerAngle, clamp(effSteer, -1.2, 1.2) * 0.55, clamp(safeDt * 14, 0, 1));

  if (carState.spinTimer <= 0) {
    const speedFactor = clamp(Math.abs(vForwardPre) / 95, 0, 1);
    const reverseSign = vForwardPre >= -10 ? 1 : -1;
    const highSpeedTaper = lerp(1.0, 0.84, clamp(Math.abs(vForwardPre) / phys.maxSpeed, 0, 1));
    const yawRate =
      effSteer *
      phys.handling *
      (carState.drifting ? phys.driftFactor : 1.0) *
      speedFactor *
      highSpeedTaper *
      reverseSign;
    carState.angle = wrapAngle(carState.angle + yawRate * safeDt);
  }

  hx = Math.cos(carState.angle);
  hy = Math.sin(carState.angle);
  const rx = -hy;
  const ry = hx;

  let vFwd = carState.vx * hx + carState.vy * hy;
  let vLat = carState.vx * rx + carState.vy * ry;

  // Lateral grip & drift slip decay.
  const effLatGrip = clamp(
    phys.lateralGrip *
      surfaceGrip *
      weatherGripMult *
      (carState.phantomTimer > 0 ? 1.25 : 1.0) *
      (carState.wobbleTimer > 0 ? 0.72 : 1.0),
    0.15,
    0.99,
  );
  const kLat = (carState.drifting ? 5.2 : 14.0) * effLatGrip;
  const vLatNext = vLat * Math.exp(-kLat * safeDt);
  if (carState.drifting && effThrottle > 0) {
    vFwd += 0.35 * (Math.abs(vLat) - Math.abs(vLatNext));
  }
  vLat = vLatNext;

  // Boost & status multipliers.
  const nitroSpeedMult = carState.nitroActive ? 1.30 : 1.0;
  const nitroAccelMult = carState.nitroActive ? 1.40 : 1.0;
  const mtSpeedMult = carState.miniTurboTimer > 0 ? (MINI_TURBO_SPEED_MULT[carState.miniTurboTier] ?? 1.12) : 1.0;
  const mtAccelMult = carState.miniTurboTimer > 0 ? (MINI_TURBO_ACCEL_MULT[carState.miniTurboTier] ?? 1.20) : 1.0;
  const itemSpeedMult = carState.boostTimer > 0 ? 1.45 : 1.0;
  const itemAccelMult = carState.boostTimer > 0 ? 1.60 : 1.0;
  const statusSpeedMult =
    (carState.magnetTimer > 0 ? 1.28 : 1.0) *
    (carState.phantomTimer > 0 ? 1.22 : 1.0) *
    (carState.slowTimer > 0 ? clamp(carState.slowMult, 0.25, 1.0) : 1.0) *
    (carState.spinTimer > 0 ? 0.45 : 1.0);

  const maxSpd =
    phys.maxSpeed *
    surfaceMaxSpeedMult *
    weatherSpeedMult *
    nitroSpeedMult *
    mtSpeedMult *
    itemSpeedMult *
    statusSpeedMult;

  if (mtKickTier > 0) {
    vFwd = Math.min(maxSpd, vFwd + (MINI_TURBO_KICK[mtKickTier - 1] ?? 45));
  }

  const launchBonus = carState.carDefId === 'phantom_ev' && vFwd < phys.maxSpeed * 0.45 ? 1.18 : 1.0;
  const effAccel = phys.accel * nitroAccelMult * mtAccelMult * itemAccelMult * launchBonus;

  if (effThrottle > 0 && vFwd < maxSpd) {
    vFwd = Math.min(maxSpd, vFwd + effThrottle * effAccel * safeDt);
  }
  if (effBrake > 0) {
    if (vFwd > 15) {
      vFwd = Math.max(0, vFwd - effBrake * phys.brakeDecel * weatherBrakeMult * safeDt);
    } else {
      vFwd = Math.max(-phys.maxSpeed * 0.35, vFwd - effBrake * phys.accel * 0.55 * safeDt);
    }
  }

  if (effThrottle === 0 && effBrake === 0) {
    vFwd *= Math.exp(-surfaceDrag * 1.8 * safeDt);
  } else {
    vFwd *= Math.exp(-surfaceDrag * 0.12 * safeDt);
  }

  if (vFwd > maxSpd) {
    vFwd = lerp(vFwd, maxSpd, clamp(safeDt * 6.0, 0, 1));
  }

  carState.vx = hx * vFwd + rx * vLat;
  carState.vy = hy * vFwd + ry * vLat;
  carState.x += carState.vx * safeDt;
  carState.y += carState.vy * safeDt;
  carState.visualSlipAngle = lerp(
    carState.visualSlipAngle,
    carState.drifting ? carState.driftDir * 0.34 : 0,
    clamp(safeDt * 10, 0, 1),
  );
  carState.speed = Math.hypot(carState.vx, carState.vy);

  // Post-step track projection & outer barrier constraint.
  if (hasTrack && typeof trackModel.sampleAtS === 'function') {
    const preStepS = carState.s;
    let postProj = trackModel.project(carState.x, carState.y, carState.trackIdx);
    if (postProj && Number.isFinite(postProj.s) && Number.isFinite(postProj.d)) {
      if (trackTotalLen > 0) {
        const maxStepDs = Math.max(150, (Math.hypot(carState.vx, carState.vy) + 250) * safeDt * 2.5);
        if (circularDs(postProj.s, preStepS, trackTotalLen) > maxStepDs) {
          const localPost = projectLocalAroundS(
            trackModel,
            carState.x,
            carState.y,
            preStepS,
            Math.max(200, maxStepDs * 1.5),
          );
          if (localPost && Number.isFinite(localPost.s) && Number.isFinite(localPost.d)) {
            postProj = localPost;
          }
        }
      }

      carState.s = postProj.s;
      carState.d = postProj.d;
      if (Number.isInteger(postProj.idx) && postProj.idx >= 0) {
        carState.trackIdx = postProj.idx;
      }

      if (Math.abs(carState.d) > barrierAbsD) {
        const side = carState.d >= 0 ? 1 : -1;
        const clampedD = side * (barrierAbsD - 0.5);
        const bp = trackModel.sampleAtS(carState.s, clampedD);
        carState.x = bp.x;
        carState.y = bp.y;
        carState.d = clampedD;

        const outNx = bp.nx * side;
        const outNy = bp.ny * side;
        const vOut = carState.vx * outNx + carState.vy * outNy;
        const vTan = carState.vx * bp.tx + carState.vy * bp.ty;

        if (vOut > 0) {
          const scrubTan = vTan * 0.72;
          const reboundOut = -Math.min(vOut * 0.25, 65);
          carState.vx = bp.tx * scrubTan + outNx * reboundOut;
          carState.vy = bp.ty * scrubTan + outNy * reboundOut;
          carState.angle = lerpAngle(carState.angle, bp.angle, clamp(safeDt * 8.0, 0, 0.45));
          carState.wallHitTimer = 0.25;
        } else {
          const scrapeDecay = Math.exp(-2.5 * safeDt);
          carState.vx *= scrapeDecay;
          carState.vy *= scrapeDecay;
        }

        clearUnbankedDrift(carState);
        carState.speed = Math.hypot(carState.vx, carState.vy);
      }
    }
  }

  return carState;
}

export function resolveCarCollisions(racers) {
  if (!Array.isArray(racers) || racers.length < 2) return;

  const active = [];
  for (let i = 0; i < racers.length; i++) {
    const c = racers[i];
    if (c === null || typeof c !== 'object') continue;
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
    if (Number.isFinite(c.phantomTimer) && c.phantomTimer > 0) continue;
    c.vx = clamp(finiteOr(c.vx, 0), -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
    c.vy = clamp(finiteOr(c.vy, 0), -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
    c.speed = Math.hypot(c.vx, c.vy);
    active.push(c);
  }
  if (active.length < 2) return;

  const minDist = CAR_RADIUS * 2;
  const minDistSq = minDist * minDist;
  const restitution = 0.45;
  const maxPasses = 64;

  for (let pass = 0; pass < maxPasses; pass++) {
    let anyOverlap = false;

    for (let i = 0; i < active.length - 1; i++) {
      const a = active[i];
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        if (!Number.isFinite(distSq) || distSq >= minDistSq) continue;

        anyOverlap = true;
        let nx;
        let ny;
        let dist;
        if (distSq < 1e-8) {
          const fallbackAngle = (Number.isFinite(a.angle) ? a.angle : 0) + (i * 2.3999632 + j * 1.0471975);
          nx = Math.cos(fallbackAngle);
          ny = Math.sin(fallbackAngle);
          dist = 0;
        } else {
          dist = Math.sqrt(distSq);
          nx = dx / dist;
          ny = dy / dist;
        }

        const overlap = minDist - dist;
        const massA = getCarDef(a.carDefId).physics.mass;
        const massB = getCarDef(b.carDefId).physics.mass;
        const invMassA = 1 / massA;
        const invMassB = 1 / massB;
        const invSum = invMassA + invMassB;

        a.x -= nx * overlap * (invMassA / invSum);
        a.y -= ny * overlap * (invMassA / invSum);
        b.x += nx * overlap * (invMassB / invSum);
        b.y += ny * overlap * (invMassB / invSum);

        const avx = clamp(finiteOr(a.vx, 0), -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
        const avy = clamp(finiteOr(a.vy, 0), -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
        const bvx = clamp(finiteOr(b.vx, 0), -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
        const bvy = clamp(finiteOr(b.vy, 0), -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
        const relVn = (bvx - avx) * nx + (bvy - avy) * ny;

        if (Number.isFinite(relVn) && relVn < 0) {
          const impulse = (-(1 + restitution) * relVn) / invSum;
          if (Number.isFinite(impulse)) {
            a.vx = clamp(avx - impulse * invMassA * nx, -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
            a.vy = clamp(avy - impulse * invMassA * ny, -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
            b.vx = clamp(bvx + impulse * invMassB * nx, -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
            b.vy = clamp(bvy + impulse * invMassB * ny, -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
            a.speed = Math.hypot(a.vx, a.vy);
            b.speed = Math.hypot(b.vx, b.vy);
          }
        }
      }
    }

    if (!anyOverlap) break;
  }
}
