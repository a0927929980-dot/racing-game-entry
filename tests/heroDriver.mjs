import { clamp } from '../game/src/core/math.js';
import { drive } from './raceDriver.mjs';

function cruise(input, car, limit) {
  const error = limit - car.speed;
  input.throttle = clamp((error * 60 + car.speed * 0.042) / (car.nitroActive ? 510 : 365), 0, 1);
  input.brake = clamp(-error * 60 / 560, 0, 1);
}

export function heroDrive(engine, tick, variant = 0) {
  const input = drive(engine, 'cover', tick, variant);
  if (engine.phase === 'countdown') return input;
  const player = engine.playerCar, track = engine.trackModel, length = track.totalLength;
  const rivals = engine.racers.filter(c => c !== player);
  const leader = rivals.reduce((a,b) => a.totalProgress > b.totalProgress ? a : b);
  const gap = leader.totalProgress - player.totalProgress;
  const toLine = length - player.s;
  if (player.lap === 2 && player.s < length / 3) {
    const benchmark = Math.min(...engine.racers.map(c => c.sectorBest[0] ?? Infinity));
    const remaining = (player.lapStartTime + benchmark - 210 - engine.getHudSnapshot().raceTimeMs) / 1000;
    if (remaining > 0 && Number.isFinite(remaining)) {
      const distance = length / 3 - player.s;
      const reserve = Math.min(0.46, remaining * 0.24) * clamp((distance - 85) / 430, 0, 1);
      const speed = distance / (remaining - reserve);
      const curvature = track.sampleAtS(player.s).curvature;
      const along = Math.max(0.65, Math.cos(player.angle - track.sampleAtS(player.s).angle));
      const limit = speed * (1 - curvature * player.d) / along;
      if (!input.brake || remaining < 0.75) cruise(input, player, limit);
      input.nitro = limit > 497 && !input.brake && player.nitro > 20;
    }
  } else if (player.lap === 1 || toLine >= 1150) {
    const desiredGap = player.lap === 1 ? -125 - (variant % 8) * 29 : 150 + (variant % 9) * 13;
    const pace = leader.speed + clamp((gap - desiredGap) * 0.8, -130, 180);
    if (!input.brake && player.speed > pace && leader.speed > 170) cruise(input, player, Math.max(145,pace));
  } else {
    const aim = leader.d + (variant % 6 - 2.5) * 5;
    const target = track.sampleAtS(player.s + 75 + player.speed * .15, aim);
    const heading = Math.atan2(target.y - player.y, target.x - player.x) - player.angle;
    const steer = clamp(Math.atan2(Math.sin(heading),Math.cos(heading)) * 3.25, -1, 1);
    input.steer = player.drifting ? clamp((steer - .18 * player.driftDir) / .82,-1,1) : Math.abs(steer) < .23 ? -.26 : steer;
    input.nitro = toLine < 520 + variant % 5 * 35;
    if (player.speed > 645 && input.nitro) cruise(input, player, 276.1/.42);
  }
  return input;
}
