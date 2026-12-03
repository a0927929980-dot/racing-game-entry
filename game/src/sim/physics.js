import { clamp, lerp, lerpAngle, wrapAngle } from '../core/math.js';
import { getCarDef } from '../data/cars.js';
import { getEffectiveCarStats } from '../data/upgrades.js';
import { isRecord } from '../core/records.js';
import { mountTires, pitOpen, stepTires, tireGrip } from './tireWearAndPitStop.js';
import { stepApex } from './namedCornersAndApex.js';
import { stepGears, stepRoadFeatures } from './slipstreamAndElevation.js';

export const CAR_RADIUS = 16;
export const NITRO_IGNITE_THRESHOLD = 15;
export const DRIFT_TIER_TIMES = Object.freeze([0.5, 1.2, 2.0]);

const driftReward = [0, 10, 20, 32];
const turboDuration = [0, 0.55, 0.95, 1.45];
const turboKick = [0, 45, 75, 110];
const turboSpeed = [1, 1.12, 1.20, 1.28];
const turboAccel = [1, 1.20, 1.32, 1.45];
const weathers = new Set(['sunny', 'rain', 'night']);
const finite = value => Number.isFinite(value) ? value : 0;
const axis = (value, min = 0) => clamp(typeof value === 'boolean' ? Number(value) : finite(value), min, 1);
const timers = 'shield phantom magnet spin slow miniTurbo boost wobble wallHit contact landing pad'.split(' ').map(key => key+'Timer')
  .concat('cornerEntryBonus','cornerSetup');
const zeros = fields => Object.fromEntries(fields.map(key => [key,0]));
const idle = zeros([...timers, ...'vx vy vz speed steerAngle visualSlipAngle driftDir driftTime driftTier driftScore bankedDriftScore nitro miniTurboTier contactSide maxSector lapStartTime totalProgress trackIdx draftCharge brake pitStops pitTimer apexCombo apexTimer shiftPop groundZ z'.split(' ')]);

function projectCar(car, track, barrier) {
  if (!track) return null;
  const center = track.sampleAtS(car.s);
  const near = Math.hypot(car.x - center.x, car.y - center.y) < barrier + 50;
  const p = track.project(car.x, car.y, near ? Math.floor(car.s / track.ds) : null, near);
  car.s = p.s;
  car.d = p.d;
  car.trackIdx = p.idx;
  return p;
}

function clearDrift(car) {
  car.drifting = false;
  car.driftDir = car.driftTime = car.driftTier = car.driftScore = 0;
}

export function createCarState(src = {}) {
  if (!isRecord(src)) src = {};
  const isPlayer = Boolean(src.isPlayer);
  const id = typeof src.id === 'string' && src.id ? src.id : isPlayer ? 'player' : 'racer';
  const car = {
    ...idle, id, name: typeof src.name === 'string' && src.name ? src.name : id, isPlayer,
    carDefId: getCarDef(src.carDefId).id, angle: wrapAngle(finite(src.angle)),
    x: finite(src.x), y: finite(src.y), s: finite(src.s), d: finite(src.d),
    gridIndex: Number.isInteger(src.gridIndex) ? Math.max(0, src.gridIndex) : 0,
    weather: weathers.has(src.weather) ? src.weather : 'sunny', surface: 'track', inPuddle: false,
    drifting: false, nitroActive: false, drafting: false, airborne: false, finished: false,
    activeItem: null, bestLapMs: null, finishTimeMs: null, lapTimes: [],
    slowMult: 1, lap: 1, rank: 1, paceAssist: 1, gear: 1, rpm: 950,
  };
  mountTires(car, src.compound);
  car.pitCompound = car.compound;
  return car;
}

function drift(car, held, steer, forward, phys, dt) {
  if (!car.drifting) {
    if (held && Math.abs(steer) >= 0.20 && forward >= 160 && car.surface !== 'offroad') {
      clearDrift(car);
      car.drifting = true;
      car.driftDir = Math.sign(steer);
    }
  } else if (car.speed < 110 || forward < 60) {
    clearDrift(car);
  } else if (held) {
    car.driftTime += dt;
    car.driftTier = DRIFT_TIER_TIMES.filter(t => car.driftTime >= t).length;
    const pace = clamp(forward / phys.maxSpeed, 0, 1.3);
    car.driftScore += 180 * (0.6 + 0.4 * pace) * (1 + 0.35 * car.driftTier) * phys.driftBonus * dt;
  } else {
    const tier = car.driftTier;
    if (tier) {
      car.bankedDriftScore += Math.round(car.driftScore);
      car.nitro = clamp(car.nitro + driftReward[tier] * phys.driftBonus, 0, 100);
      car.miniTurboTier = tier;
      car.miniTurboTimer = turboDuration[tier];
    }
    clearDrift(car);
    return turboKick[tier];
  }
  return 0;
}

function barrierContact(car, track, barrier, dt) {
  const side = Math.sign(car.d);
  car.d = side * (barrier - 0.5);
  const p = track.sampleAtS(car.s, car.d);
  car.x = p.x;
  car.y = p.y;
  const nx = p.nx * side, ny = p.ny * side;
  const outward = car.vx * nx + car.vy * ny;
  if (outward > 0) {
    const tangent = (car.vx * p.tx + car.vy * p.ty) * 0.72;
    const rebound = -Math.min(outward * 0.25, 65);
    car.vx = p.tx * tangent + nx * rebound;
    car.vy = p.ty * tangent + ny * rebound;
    car.angle = lerpAngle(car.angle, p.angle, clamp(dt * 8, 0, 0.45));
    car.wallHitTimer = 0.25;
    car.contactSide = side;
    car.cornerSetup = car.cornerEntryBonus = 0;
  } else {
    const scrub = Math.exp(-2.5 * dt);
    car.vx *= scrub;
    car.vy *= scrub;
  }
  clearDrift(car);
  car.speed = Math.hypot(car.vx, car.vy);
}

export function stepCarPhysics(car, input, track, weather, upgrades, dt, prepared) {
  if (!isRecord(car)) return car;
  dt = clamp(finite(dt), 0, 0.05);
  car.weather = weathers.has(weather) ? weather : track?.defaultWeather || 'sunny';
  if (!dt) return car;
  const { physics: phys, effects } = prepared ?? getEffectiveCarStats(car.carDefId, upgrades);
  let throttle = axis(input?.throttle), brake = axis(input?.brake), steer = axis(input?.steer, -1);
  car.brake = brake;
  const wetness = car.wetness ?? Number(car.weather === 'rain');
  const rain = wetness > 0.45;
  for (const key of timers) car[key] = Math.max(0, finite(car[key]) - dt);
  if (!car.miniTurboTimer) car.miniTurboTier = 0;
  if (!car.slowTimer) car.slowMult = 1;
  if (car.magnetTimer) car.nitro = clamp(car.nitro + 6 * dt, 0, 100);

  const barrier = (track?.width || 150) / 2 + (track?.curbWidth || 14) + 6;
  const p = projectCar(car, track, barrier);
  const inPit = p && pitOpen(track.pitLane,p.s) && p.d >= track.width / 2;
  const base = inPit ? 'track' : p?.offTrack ? 'offroad' : p?.onCurb ? 'curb' : 'track';
  car.inPuddle = !car.airborne && !car.phantomTimer && Boolean(track?.puddles.some(p =>
    (!p.rainOnly || rain) && Math.hypot(car.x - p.x, car.y - p.y) < p.radius));
  car.surface = car.inPuddle ? 'puddle' : base;
  let grip = track?.surfaceGrip ?? 1, drag = 0.35, surfaceLimit = 1;
  if (base === 'curb') {
    grip *= 0.92;
    drag = 0.55;
    surfaceLimit = 0.96;
  } else if (base === 'offroad') {
    const resistance = phys.offroadResist, dirt = track.offroadDrag ?? 0.5;
    surfaceLimit = 1 - (0.36 + 0.14 * dirt) * (1 - resistance);
    drag += dirt * 2.2 * (1 - resistance);
    grip = lerp(track.offroadGrip ?? 0.55, grip, resistance * 0.6);
  }
  if (car.inPuddle) {
    grip *= 0.62 + 0.12 * effects.surfacePenaltyReduction;
    surfaceLimit *= 0.82;
    drag += 0.95;
  }
  car.nitroActive = !car.spinTimer && Boolean(input?.nitro) &&
    (car.nitroActive ? car.nitro > 0 : car.nitro >= NITRO_IGNITE_THRESHOLD);
  if (car.nitroActive) {
    car.nitro = Math.max(0, car.nitro - 28 / phys.nitroEfficiency * dt);
    if (!car.nitro) car.nitroActive = false;
  }
  const initialSpeed = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
  let kick = 0;
  if (car.spinTimer) {
    clearDrift(car);
    if (p) car.angle = lerpAngle(car.angle, p.tangentAngle, 1 - Math.exp(-5 * dt));
    throttle = brake = steer = 0;
  } else {
    kick = drift(car, input?.drift, steer, initialSpeed, phys, dt);
    if (car.drifting) steer = 0.18 * car.driftDir + 0.82 * steer;
    if (car.wobbleTimer) steer = clamp(steer + Math.sin(car.wobbleTimer * 18) * 0.35, -1.25, 1.25);
    const taper = lerp(1, 0.84, clamp(Math.abs(initialSpeed) / phys.maxSpeed, 0, 1));
    const yaw = steer * phys.handling * (car.drifting ? phys.driftFactor : 1) * clamp(Math.abs(initialSpeed) / 95, 0, 1);
    car.angle = wrapAngle(car.angle + yaw * taper * (initialSpeed >= -10 ? 1 : -1) * dt);
  }
  car.steerAngle = lerp(car.steerAngle, clamp(steer, -1.2, 1.2) * 0.55, clamp(dt * 14, 0, 1));
  const hx = Math.cos(car.angle), hy = Math.sin(car.angle);
  let forward = car.vx * hx + car.vy * hy;
  const lateral = -car.vx * hy + car.vy * hx;
  const wetGrip = (1 - 0.20 * wetness * (1 - effects.surfacePenaltyReduction) - 0.03 * (car.nightness ?? Number(car.weather === 'night'))) * tireGrip(car,car.inPuddle ? 1 : wetness);
  const lateralGrip = clamp(phys.lateralGrip * grip * wetGrip * (car.phantomTimer ? 1.25 : 1) * (car.wobbleTimer ? 0.72 : 1), 0.15, 0.99);
  const slide = lateral * Math.exp(-(car.drifting ? 5.2 : 14) * lateralGrip * dt);
  if (car.drifting && throttle) forward += 0.35 * (Math.abs(lateral) - Math.abs(slide));

  if (track && !car.spinTimer && car.speed > 160) {
    const here = Math.abs(track.points[car.trackIdx].curvature);
    const ahead = Math.abs(track.sampleAtS(car.s + 95).curvature);
    if (ahead > 0.004 && ahead > here && (brake > 0.1 || car.drifting)) car.cornerSetup = 1.25;
    if (car.cornerSetup && here > 0.003 && ahead < here * 0.73 && base === 'track') {
      car.cornerSetup = 0;
      car.cornerEntryBonus = 0.7;
      forward += 38;
    }
  }
  const tier = car.miniTurboTier;
  const status = (car.magnetTimer ? 1.28 : 1) * (car.phantomTimer ? 1.22 : 1) *
    (car.slowTimer ? clamp(car.slowMult, 0.25, 1) : 1) * (car.spinTimer ? 0.45 : 1);
  const limit = phys.maxSpeed * car.paceAssist * (1 + 0.14 * car.draftCharge) * (car.cornerEntryBonus ? 1.09 : 1) *
    surfaceLimit * (1 - 0.04 * wetness) * (car.nitroActive ? 1.30 : 1) * turboSpeed[tier] * (car.boostTimer ? 1.45 : 1) * status;
  if (kick) forward = Math.min(limit, forward + kick);
  const launch = car.carDefId === 'phantom_ev' && forward < phys.maxSpeed * 0.45 ? 1.18 : 1;
  const accel = phys.accel * (car.nitroActive ? 1.40 : 1) * turboAccel[tier] * (car.boostTimer ? 1.60 : 1) * launch * car.paceAssist;
  if (throttle && forward < limit) forward = Math.min(limit, forward + throttle * accel * dt);
  if (brake) forward = forward > 15 ? Math.max(0, forward - brake * phys.brakeDecel * (1 - 0.10 * wetness) * dt)
    : Math.max(-phys.maxSpeed * 0.35, forward - brake * phys.accel * 0.55 * dt);
  forward *= Math.exp(-drag * (throttle || brake ? 0.12 : 1.8) * dt);
  if (forward > limit) forward = lerp(forward, limit, clamp(dt * 6, 0, 1));

  car.vx = hx * forward - hy * slide;
  car.vy = hy * forward + hx * slide;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.visualSlipAngle = car.spinTimer ? -car.spinTimer * 9 : lerp(car.visualSlipAngle, car.drifting ? car.driftDir * 0.34 : 0, clamp(dt * 10, 0, 1));
  car.speed = Math.hypot(car.vx, car.vy);
  if (track) {
    projectCar(car, track, barrier);
    const wall = car.d > 0 && pitOpen(track.pitLane,car.s) ? track.pitLane.d + track.pitLane.width / 2 : barrier;
    if (Math.abs(car.d) > wall) barrierContact(car, track, wall, dt);
    if (track.corners?.length) stepApex(car,track,p.s,dt);
    if (track.groundZ) stepRoadFeatures(car, track, p.s, dt);
  }
  stepTires(car,track,p?.s,dt);
  stepGears(car, dt);
  return car;
}

export function resolveCarCollisions(racers) {
  if (!Array.isArray(racers) || racers.length < 2) return;

  const active = racers.filter(c => Number.isFinite(c?.x) && Number.isFinite(c.y) && !c.finished && !c.phantomTimer);
  const limit = v => clamp(finite(v), -1e6, 1e6);
  for (const car of active) {
    car.vx = limit(car.vx);
    car.vy = limit(car.vy);
    car.speed = Math.hypot(car.vx, car.vy);
  }
  const diameter = CAR_RADIUS * 2;
  function separate(a,b,i,j,first) {
    if (Math.abs((a.z - a.groundZ) - (b.z - b.groundZ)) > 13) return false;
    const dx = b.x - a.x, dy = b.y - a.y, square = dx*dx + dy*dy;
    if (!Number.isFinite(square) || square >= diameter*diameter) return false;
    const distance = square < 1e-8 ? 0 : Math.sqrt(square);
    const fallback = finite(a.angle) + (i*2.3999632 + j*1.0471975);
    const nx = distance ? dx/distance : Math.cos(fallback), ny = distance ? dy/distance : Math.sin(fallback);
    if (first) {
      a.contactSide = Math.sign(Math.cos(a.angle)*ny - Math.sin(a.angle)*nx) || 1;
      b.contactSide = Math.sign(Math.sin(b.angle)*nx - Math.cos(b.angle)*ny) || -1;
      a.contactTimer = b.contactTimer = 0.22;
    }
    const invA = 1/getCarDef(a.carDefId).physics.mass, invB = 1/getCarDef(b.carDefId).physics.mass;
    const total = invA + invB, depth = diameter - distance;
    const approach = (b.vx-a.vx)*nx + (b.vy-a.vy)*ny;
    const impulse = -1.45 * approach / total;
    function displace(car, inverse) {
      car.x += nx * depth * (inverse/total);
      car.y += ny * depth * (inverse/total);
      if (approach >= 0) return;
      car.vx = limit(car.vx + impulse*nx*inverse);
      car.vy = limit(car.vy + impulse*ny*inverse);
      car.speed = Math.hypot(car.vx,car.vy);
    }
    displace(a,-invA);
    displace(b,invB);
    return true;
  }
  for (let pass=0; pass<64; pass++) {
    let moved=false;
    for (let i=0;i<active.length-1;i++) for (let j=i+1;j<active.length;j++)
      if (separate(active[i],active[j],i,j,pass===0)) moved=true;
    if (!moved) break;
  }
}
