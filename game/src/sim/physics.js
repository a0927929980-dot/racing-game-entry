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

function roadPosition(car, track, barrier) {
  if (!track) return null;
  const index = Math.floor(car.s / track.ds);
  const center = track.sampleAtS(car.s);
  const local = Math.hypot(car.x - center.x, car.y - center.y) < barrier + 50;
  return track.project(car.x, car.y, local ? index : null, local);
}

function sanitizeAxis(v, min, max) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' && Number.isFinite(v)) return clamp(v, min, max);
  return 0;
}

const timers = ['shieldTimer', 'phantomTimer', 'magnetTimer', 'spinTimer', 'slowTimer', 'miniTurboTimer',
  'boostTimer', 'wobbleTimer', 'wallHitTimer', 'contactTimer', 'cornerEntryBonus', 'cornerSetup'];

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
    x: finiteOr(src.x),
    y: finiteOr(src.y),
    vx: 0,
    vy: 0,
    angle: wrapAngle(finiteOr(src.angle)),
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
    s: finiteOr(src.s),
    d: finiteOr(src.d),
    gridIndex: Number.isInteger(src.gridIndex) && src.gridIndex >= 0 ? src.gridIndex : 0,
    miniTurboTimer: 0,
    miniTurboTier: 0,
    boostTimer: 0,
    slowMult: 1,
    wobbleTimer: 0,
    wallHitTimer: 0,
    contactTimer: 0, contactSide: 0,
    cornerSetup: 0, cornerEntryBonus: 0,
    paceAssist: 1,
    surface: 'track',
    inPuddle: false,
    visualSlipAngle: 0,
    weather,
  };
}

export function stepCarPhysics(car, input, trackModel, weather, upgrades, dt) {
  if (car === null || typeof car !== 'object' || Array.isArray(car)) {
    return car;
  }

  const safeDt = clamp(finiteOr(dt), 0, 0.05);
  const activeWeather = VALID_WEATHERS.has(weather) ? weather : trackModel?.defaultWeather || 'sunny';
  car.weather = activeWeather;
  if (safeDt === 0) {
    return car;
  }

  const inObj = input !== null && typeof input === 'object' ? input : {};
  const throttle = sanitizeAxis(inObj.throttle, 0, 1);
  const brake = sanitizeAxis(inObj.brake, 0, 1);
  const steer = sanitizeAxis(inObj.steer, -1, 1);
  const driftBtn = Boolean(inObj.drift);
  const nitroBtn = Boolean(inObj.nitro);

  const eff = getEffectiveCarStats(car.carDefId, upgrades);
  const phys = eff.physics;
  const surfRed = eff.effects.surfacePenaltyReduction;

  for (const timer of timers) car[timer] = Math.max(0, finiteOr(car[timer]) - safeDt);

  if (car.miniTurboTimer === 0) {
    car.miniTurboTier = 0;
  }
  if (car.slowTimer === 0) {
    car.slowMult = 1;
  }
  if (car.magnetTimer > 0) {
    car.nitro = clamp(car.nitro + 6 * safeDt, 0, 100);
  }

  const hasTrack = Boolean(trackModel?.project);
  const barrierAbsD = (trackModel?.width || 150) * 0.5 + (trackModel?.curbWidth || 14) + 6;
  const proj = roadPosition(car, trackModel, barrierAbsD);
  if (proj) {
    car.s = proj.s;
    car.d = proj.d;
    car.trackIdx = proj.idx;
  }

  const inPuddle = !car.phantomTimer && trackModel?.puddles.some(p =>
    (!p.rainOnly || activeWeather === 'rain') && Math.hypot(car.x - p.x, car.y - p.y) < p.radius);
  car.inPuddle = Boolean(inPuddle);

  const baseSurface = proj?.offTrack ? 'offroad' : proj?.onCurb ? 'curb' : 'track';
  car.surface = inPuddle ? 'puddle' : baseSurface;

  const weatherGripMult =
    activeWeather === 'rain' ? 1 - 0.20 * (1 - surfRed) : activeWeather === 'night' ? 0.97 : 1.0;
  const weatherSpeedMult = activeWeather === 'rain' ? 0.96 : 1.0;
  const weatherBrakeMult = activeWeather === 'rain' ? 0.90 : 1.0;

  const trackGrip = trackModel?.surfaceGrip ?? 1;
  let surfaceGrip = trackGrip;
  let surfaceMaxSpeedMult = 1.0;
  let surfaceDrag = 0.35;

  if (baseSurface === 'curb') {
    surfaceGrip = trackGrip * 0.92;
    surfaceMaxSpeedMult = 0.96;
    surfaceDrag = 0.55;
  } else if (baseSurface === 'offroad') {
    const r = phys.offroadResist;
    const oDrag = trackModel?.offroadDrag ?? 0.5;
    const oGrip = trackModel?.offroadGrip ?? 0.55;
    surfaceMaxSpeedMult = 1 - (0.36 + 0.14 * oDrag) * (1 - r);
    surfaceDrag = 0.35 + oDrag * 2.2 * (1 - r);
    surfaceGrip = lerp(oGrip, trackGrip, r * 0.6);
  }

  if (inPuddle) {
    surfaceGrip *= 0.62 + 0.12 * surfRed;
    surfaceMaxSpeedMult *= 0.82;
    surfaceDrag += 0.95;
  }

  car.nitroActive = !car.spinTimer && nitroBtn &&
    (car.nitroActive ? car.nitro > 0 : car.nitro >= NITRO_IGNITE_THRESHOLD);

  if (car.nitroActive) {
    car.nitro = Math.max(0, car.nitro - (28 / phys.nitroEfficiency) * safeDt);
    if (car.nitro === 0) {
      car.nitroActive = false;
    }
  }

  let hx = Math.cos(car.angle);
  let hy = Math.sin(car.angle);
  const vForwardPre = car.vx * hx + car.vy * hy;

  let effThrottle = throttle;
  let effBrake = brake;
  let effSteer = steer;
  let mtKickTier = 0;

  if (car.spinTimer > 0) {
    clearUnbankedDrift(car);
    if (proj) car.angle = lerpAngle(car.angle, proj.tangentAngle, 1 - Math.exp(-5 * safeDt));
    effThrottle = 0;
    effBrake = 0;
    effSteer = 0;
  } else {
    if (!car.drifting) {
      if (driftBtn && Math.abs(steer) >= 0.20 && vForwardPre >= 160 && car.surface !== 'offroad') {
        car.drifting = true;
        car.driftDir = steer > 0 ? 1 : -1;
        car.driftTime = 0;
        car.driftTier = 0;
        car.driftScore = 0;
      }
    } else if (car.speed < 110 || vForwardPre < 60) {
      clearUnbankedDrift(car);
    } else if (driftBtn) {
      car.driftTime += safeDt;
      car.driftTier = DRIFT_TIER_TIMES.filter(threshold => car.driftTime >= threshold).length;
      const speedNorm = clamp(vForwardPre / phys.maxSpeed, 0, 1.3);
      car.driftScore +=
        180 * (0.6 + 0.4 * speedNorm) * (1 + 0.35 * car.driftTier) * phys.driftBonus * safeDt;
    } else {
      if (car.driftTier >= 1) {
        const tierIdx = car.driftTier - 1;
        car.bankedDriftScore += Math.round(car.driftScore);
        car.nitro = clamp(
          car.nitro + (DRIFT_NITRO_AWARD[tierIdx] ?? 10) * phys.driftBonus,
          0,
          100,
        );
        car.miniTurboTier = car.driftTier;
        car.miniTurboTimer = MINI_TURBO_DURATION[tierIdx] ?? 0.55;
        mtKickTier = car.driftTier;
      }
      clearUnbankedDrift(car);
    }

    if (car.drifting) {
      effSteer = 0.18 * car.driftDir + 0.82 * steer;
    }
    if (car.wobbleTimer > 0) {
      effSteer = clamp(effSteer + Math.sin(car.wobbleTimer * 18) * 0.35, -1.25, 1.25);
    }
  }

  car.steerAngle = lerp(car.steerAngle, clamp(effSteer, -1.2, 1.2) * 0.55, clamp(safeDt * 14, 0, 1));

  if (car.spinTimer <= 0) {
    const speedFactor = clamp(Math.abs(vForwardPre) / 95, 0, 1);
    const reverseSign = vForwardPre >= -10 ? 1 : -1;
    const highSpeedTaper = lerp(1.0, 0.84, clamp(Math.abs(vForwardPre) / phys.maxSpeed, 0, 1));
    const yawRate =
      effSteer *
      phys.handling *
      (car.drifting ? phys.driftFactor : 1.0) *
      speedFactor *
      highSpeedTaper *
      reverseSign;
    car.angle = wrapAngle(car.angle + yawRate * safeDt);
  }

  hx = Math.cos(car.angle);
  hy = Math.sin(car.angle);
  const rx = -hy;
  const ry = hx;

  let vFwd = car.vx * hx + car.vy * hy;
  let vLat = car.vx * rx + car.vy * ry;

  const effLatGrip = clamp(
    phys.lateralGrip *
      surfaceGrip *
      weatherGripMult *
      (car.phantomTimer > 0 ? 1.25 : 1.0) *
      (car.wobbleTimer > 0 ? 0.72 : 1.0),
    0.15,
    0.99,
  );
  const kLat = (car.drifting ? 5.2 : 14.0) * effLatGrip;
  const vLatNext = vLat * Math.exp(-kLat * safeDt);
  if (car.drifting && effThrottle > 0) {
    vFwd += 0.35 * (Math.abs(vLat) - Math.abs(vLatNext));
  }
  vLat = vLatNext;

  if (hasTrack && !car.spinTimer && car.speed > 160) {
    const here = Math.abs(trackModel.points[car.trackIdx].curvature);
    const upcoming = Math.abs(trackModel.sampleAtS(car.s + 95).curvature);
    if (upcoming > 0.004 && upcoming > here && (brake > 0.1 || car.drifting)) {
      car.cornerSetup = 1.25;
    }
    if (car.cornerSetup > 0 && here > 0.003 && upcoming < here * 0.73 && baseSurface === 'track') {
      car.cornerSetup = 0;
      car.cornerEntryBonus = 0.7;
      vFwd += 38;
    }
  }

  const nitroSpeedMult = car.nitroActive ? 1.30 : 1.0;
  const nitroAccelMult = car.nitroActive ? 1.40 : 1.0;
  const mtSpeedMult = car.miniTurboTimer > 0 ? (MINI_TURBO_SPEED_MULT[car.miniTurboTier] ?? 1.12) : 1.0;
  const mtAccelMult = car.miniTurboTimer > 0 ? (MINI_TURBO_ACCEL_MULT[car.miniTurboTier] ?? 1.20) : 1.0;
  const itemSpeedMult = car.boostTimer > 0 ? 1.45 : 1.0;
  const itemAccelMult = car.boostTimer > 0 ? 1.60 : 1.0;
  const statusSpeedMult =
    (car.magnetTimer > 0 ? 1.28 : 1.0) *
    (car.phantomTimer > 0 ? 1.22 : 1.0) *
    (car.slowTimer > 0 ? clamp(car.slowMult, 0.25, 1.0) : 1.0) *
    (car.spinTimer > 0 ? 0.45 : 1.0);

  const maxSpd =
    phys.maxSpeed * car.paceAssist * (car.cornerEntryBonus > 0 ? 1.09 : 1) *
    surfaceMaxSpeedMult *
    weatherSpeedMult *
    nitroSpeedMult *
    mtSpeedMult *
    itemSpeedMult *
    statusSpeedMult;

  if (mtKickTier > 0) {
    vFwd = Math.min(maxSpd, vFwd + (MINI_TURBO_KICK[mtKickTier - 1] ?? 45));
  }

  const launchBonus = car.carDefId === 'phantom_ev' && vFwd < phys.maxSpeed * 0.45 ? 1.18 : 1.0;
  const effAccel = phys.accel * nitroAccelMult * mtAccelMult * itemAccelMult * launchBonus * car.paceAssist;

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

  car.vx = hx * vFwd + rx * vLat;
  car.vy = hy * vFwd + ry * vLat;
  car.x += car.vx * safeDt;
  car.y += car.vy * safeDt;
  car.visualSlipAngle = car.spinTimer > 0 ? -car.spinTimer * 9.0 : lerp(
    car.visualSlipAngle,
    car.drifting ? car.driftDir * 0.34 : 0,
    clamp(safeDt * 10, 0, 1),
  );
  car.speed = Math.hypot(car.vx, car.vy);

  if (hasTrack) {
    const postProj = roadPosition(car, trackModel, barrierAbsD);
    car.s = postProj.s;
    car.d = postProj.d;
    car.trackIdx = postProj.idx;

    if (Math.abs(car.d) > barrierAbsD) {
      const side = car.d >= 0 ? 1 : -1;
      const clampedD = side * (barrierAbsD - 0.5);
      const bp = trackModel.sampleAtS(car.s, clampedD);
      car.x = bp.x;
      car.y = bp.y;
      car.d = clampedD;

      const outNx = bp.nx * side;
      const outNy = bp.ny * side;
      const vOut = car.vx * outNx + car.vy * outNy;
      const vTan = car.vx * bp.tx + car.vy * bp.ty;

      if (vOut > 0) {
        const scrubTan = vTan * 0.72;
        const reboundOut = -Math.min(vOut * 0.25, 65);
        car.vx = bp.tx * scrubTan + outNx * reboundOut;
        car.vy = bp.ty * scrubTan + outNy * reboundOut;
        car.angle = lerpAngle(car.angle, bp.angle, clamp(safeDt * 8.0, 0, 0.45));
        car.wallHitTimer = 0.25;
        car.contactSide = side;
        car.cornerSetup = 0;
        car.cornerEntryBonus = 0;
      } else {
        const scrapeDecay = Math.exp(-2.5 * safeDt);
        car.vx *= scrapeDecay;
        car.vy *= scrapeDecay;
      }

      clearUnbankedDrift(car);
      car.speed = Math.hypot(car.vx, car.vy);
    }
  }

  return car;
}

export function resolveCarCollisions(racers) {
  if (!Array.isArray(racers) || racers.length < 2) return;

  const active = racers.filter(c => Number.isFinite(c?.x) && Number.isFinite(c.y) && !c.finished && !c.phantomTimer);
  const limit = v => clamp(finiteOr(v), -MAX_COLLISION_VEL, MAX_COLLISION_VEL);
  for (const car of active) {
    car.vx = limit(car.vx);
    car.vy = limit(car.vy);
    car.speed = Math.hypot(car.vx, car.vy);
  }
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

        if (pass === 0) {
          a.contactSide = Math.sign(Math.cos(a.angle) * ny - Math.sin(a.angle) * nx) || 1;
          b.contactSide = Math.sign(Math.sin(b.angle) * nx - Math.cos(b.angle) * ny) || -1;
          a.contactTimer = b.contactTimer = 0.22;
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

        const relVn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (relVn < 0) {
          const impulse = -(1 + restitution) * relVn / invSum;
          a.vx = limit(a.vx - impulse * invMassA * nx);
          a.vy = limit(a.vy - impulse * invMassA * ny);
          b.vx = limit(b.vx + impulse * invMassB * nx);
          b.vy = limit(b.vy + impulse * invMassB * ny);
          a.speed = Math.hypot(a.vx, a.vy);
          b.speed = Math.hypot(b.vx, b.vy);
        }
      }
    }

    if (!anyOverlap) break;
  }
}
