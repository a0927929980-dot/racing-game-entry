import { angleDiff, clamp, lerpAngle } from '../core/math.js';
import { getCarDef } from '../data/cars.js';

function driver(id, nameEn, nameCn, pace, corner, lookahead, nitroThreshold) {
  return Object.freeze({ id, nameEn, nameCn, pace, corner, lookahead, nitroThreshold });
}

export const AI_PERSONALITIES = Object.freeze([
  driver('ace', 'Apex Ace', '王牌车手', 1.015, 1.00, 108, 35),
  driver('aggressive', 'Aggressive Charger', '激进先锋', 1.025, 0.96, 94, 20),
  driver('technical', 'Corner Technician', '弯道大师', 0.995, 1.04, 104, 45),
  driver('steady', 'Steady Cruiser', '稳健巡航', 0.985, 0.98, 100, 55),
  driver('rookie', 'Rookie Challenger', '新锐车手', 0.975, 0.96, 112, 70),
]);
export const AI_PERSONALITY_BY_ID = Object.freeze(Object.assign(Object.create(null),
  Object.fromEntries(AI_PERSONALITIES.map(p => [p.id, p]))));

export function getAiPersonality(car) {
  const index = car?.aiTier ?? car?.aiIndex ?? Number(car?.id?.match(/(\d+)$/)?.[1] ?? car?.gridIndex ?? 0);
  return AI_PERSONALITY_BY_ID[car?.aiProfile] || AI_PERSONALITIES[(5 + index % 5) % 5] || AI_PERSONALITIES[0];
}

const memory = new WeakMap();
const neutral = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false, useItem: false };
const horizons = [0, 35, 85, 155, 240, 320];

function forwardGap(from, to, length) {
  return ((to - from) % length + length) % length;
}

function recoverStalledCar(car, track, mem, dt) {
  mem.interval += dt;
  if (mem.interval >= 1.2) {
    const delta = angleDiff(mem.lastS * Math.PI * 2 / track.totalLength,
      car.s * Math.PI * 2 / track.totalLength) * track.totalLength / (Math.PI * 2);
    if (delta < 25) mem.recovery = 0.62;
    mem.interval = 0;
    mem.lastS = car.s;
  }
  if (mem.recovery <= 0) return false;
  mem.recovery -= dt;
  car.spinTimer = 0;
  const line = track.sampleAtS(car.s, car.d * Math.exp(-4 * dt));
  car.x = line.x;
  car.y = line.y;
  car.angle = lerpAngle(car.angle, line.angle, 1 - Math.exp(-9 * dt));
  const exitSpeed = Math.max(95, car.speed);
  car.vx = line.tx * exitSpeed;
  car.vy = line.ty * exitSpeed;
  return true;
}

function shouldDeploy(item, ahead, behind, close, hazard, bend) {
  switch (item) {
    case 'shield': return close < 450 || hazard < 180;
    case 'emp': return close < 245;
    case 'banana':
    case 'oil': return behind < 265 || bend > 0.0065;
    case 'missile': return ahead > 18 && ahead < 800;
    case 'magnet': return ahead > 35 && ahead < 700;
    case 'phantom': return close < 170 || hazard < 180 || bend < 0.003;
    case 'nitro': return bend < 0.0045;
    default: return false;
  }
}

export function computeAiInput(car, racers, hazards, track, rng, dt) {
  if (!car || !Number.isFinite(car.x) || !Number.isFinite(car.y) || !track?.totalLength) return { ...neutral };
  if (car.finished) {
    const forward = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
    return { ...neutral, brake: forward > 25 ? 0.45 : 0 };
  }
  let mem = memory.get(car);
  if (!mem) {
    mem = { lastS: car.s, interval: 0, recovery: 0, nitro: false };
    memory.set(car, mem);
  }
  const seconds = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 1 / 60;
  if (recoverStalledCar(car, track, mem, seconds)) return { ...neutral, throttle: 1 };
  if (car.spinTimer > 0) return { ...neutral };

  const profile = getAiPersonality(car);
  const phys = getCarDef(car.carDefId).physics;
  const margin = track.width * 0.5 - 18;
  const offTrack = Math.abs(car.d) > margin + 22;
  let targetD = clamp(track.sampleAtS(car.s + 70).curvature * 1200, -12, 12);
  let ahead = Infinity;
  let behind = Infinity;
  let close = Infinity;
  for (const rival of racers || []) {
    if (!rival || rival.id === car.id || rival.finished || rival.phantomTimer > 0) continue;
    const gap = forwardGap(car.s, rival.s, track.totalLength);
    ahead = Math.min(ahead, gap);
    behind = Math.min(behind, track.totalLength - gap);
    close = Math.min(close, Math.hypot(rival.x - car.x, rival.y - car.y));
    if (gap > 3 && gap < 160 && Math.abs(targetD - rival.d) < 38) {
      const side = rival.d >= 0 ? -1 : 1;
      targetD += side * 41 * (1 - gap / 200);
    }
  }

  let hazard = Infinity;
  function avoid(obstacle) {
    const gap = forwardGap(car.s, obstacle.s, track.totalLength);
    if (gap < 5 || gap > 210) return;
    hazard = Math.min(hazard, gap);
    if (Math.abs(targetD - obstacle.d) > obstacle.radius + 24) return;
    const side = obstacle.d >= 0 ? -1 : 1;
    targetD += (obstacle.d + side * (obstacle.radius + 30) - targetD) * (1 - gap / 250);
  }
  if (!car.phantomTimer) {
    for (const hazard of hazards || []) avoid(hazard);
    for (const puddle of track.puddles || []) if (!puddle.rainOnly || car.weather === 'rain') avoid(puddle);
  }

  const pace = car.paceAssist || 1;
  const baseMax = (phys.maxSpeed * 0.33 + 490 * 0.67) * profile.pace * pace;
  const turnRate = phys.handling * profile.corner * (car.weather === 'rain' ? 0.83 : 0.91);
  let targetSpeed = baseMax;
  let bend = 0;
  for (const distance of horizons) {
    const curvature = Math.abs(track.sampleAtS(car.s + distance).curvature);
    if (distance <= 155) bend = Math.max(bend, curvature);
    if (curvature < 0.001) continue;
    const apexSpeed = turnRate / curvature;
    targetSpeed = Math.min(targetSpeed, Math.sqrt(apexSpeed * apexSpeed + phys.brakeDecel * 1.3 * distance));
  }

  const look = (profile.lookahead + car.speed * 0.18) * (offTrack || bend > 0.007 ? 0.72 : 1);
  const target = track.sampleAtS(car.s + look, offTrack ? 0 : clamp(targetD, -margin, margin));
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  const error = angleDiff(car.angle, desired);
  const steer = clamp(error * 2.55, -1, 1);
  if (offTrack) targetSpeed = Math.min(targetSpeed, 280);
  if (Math.abs(error) > 1.5) targetSpeed = 100;
  const extra = car.speed - targetSpeed;
  const brake = extra > 8 ? clamp(extra / 66, 0.12, 1) : 0;
  const drift = !offTrack && car.speed > 215 && Math.abs(error) < 1.5 &&
    (car.drifting ? Math.abs(steer) > 0.19 && Math.sign(steer) === car.driftDir : Math.abs(steer) > 0.42);
  if (car.nitro >= profile.nitroThreshold) mem.nitro = true;
  if (car.nitro < 2) mem.nitro = false;
  return {
    throttle: brake ? 0 : 1, brake, steer, drift,
    nitro: mem.nitro && !brake && !drift && !offTrack && bend < 0.0042,
    useItem: shouldDeploy(car.activeItem, ahead, behind, close, hazard, bend),
  };
}
