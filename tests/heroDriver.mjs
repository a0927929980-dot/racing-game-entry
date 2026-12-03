import { clamp } from '../game/src/core/math.js';
import { drive } from './raceDriver.mjs';

function cruise(input, car, limit) {
  const error = limit - car.speed;
  input.throttle = clamp((error * 60 + car.speed * 0.042) / (car.nitroActive ? 510 : 365), 0, 1);
  input.brake = clamp(-error * 60 / 560, 0, 1);
}

export function heroDrive(engine, tick, variant = 0, plan = {}) {
  const input = drive(engine, 'cover', tick, variant);
  if (engine.phase === 'countdown') return input;
  const player = engine.playerCar, track = engine.trackModel, length = track.totalLength;
  const rivals = engine.racers.filter(c => c !== player);
  const leader = rivals.reduce((a,b) => a.totalProgress > b.totalProgress ? a : b);
  const gap = leader.totalProgress - player.totalProgress;
  const toLine = length - player.s;
  if (player.lap === 2 && player.s < length / 3) {
    const benchmark = Math.min(...engine.racers.map(c => c.sectorBest[0] ?? Infinity));
    const remaining = (player.lapStartTime + benchmark - (plan.splitTarget ?? 240) - engine.getHudSnapshot().raceTimeMs) / 1000;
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
    const desiredGap = player.lap === 1 ? -125 - (variant % 8) * 29 : 150 + (variant % 9) * 13 + (plan.trafficGap ?? 0);
    const pace = leader.speed + clamp((gap - desiredGap) * 0.8, -130, 180);
    if (!input.brake && player.speed > pace && leader.speed > 170) cruise(input, player, Math.max(145,pace));
  } else {
    const aim = leader.d + (variant % 6 - 2.5) * 5;
    const target = track.sampleAtS(player.s + 75 + player.speed * .15, aim);
    const heading = Math.atan2(target.y - player.y, target.x - player.x) - player.angle;
    const steer = clamp(Math.atan2(Math.sin(heading),Math.cos(heading)) * 3.25, -1, 1);
    input.steer = player.drifting ? clamp((steer - .18 * player.driftDir) / .82,-1,1) : Math.abs(steer) < .23 ? -.26 : steer;
    input.nitro = toLine < 520 + variant % 5 * 35;
    if (player.speed > 645 && input.nitro) cruise(input, player, 278.05/.42);
  }
  const finalLapApproach = player.lap === 2 && toLine < 1100;
  const seekingPit = player.lap === 1 && player.totalProgress > length * .6 && toLine < 600;
  const turn = track.corners.find(t => [9,10,1].includes(t.index) && t.s-player.s >= -30 && t.s-player.s < 440);
  if (seekingPit || player.lap === 2 && turn) {
    const look = 45 + player.speed * .115;
    const offset = seekingPit ? track.pitLane.d : turn.d;
    const target = track.sampleAtS(player.s + look, offset);
    const heading = Math.atan2(target.y-player.y,target.x-player.x)-player.angle;
    let steer = clamp(Math.atan2(Math.sin(heading),Math.cos(heading))*3.5,-1,1);
    if (player.drifting) steer = clamp((steer-.18*player.driftDir)/.82,-1,1);
    input.steer = steer;
    if (seekingPit) { input.drift=false; input.nitro=false; }
    else if (turn.s-player.s > 90 && turn.s-player.s < 142) input.brake=Math.max(input.brake,.2);
  }
  if (player.lap===2 && !finalLapApproach) {
    const heatRun = player.s > length*.335 && player.s < length*(.48 + variant%7*.012 + (plan.heatOffset ?? 0));
    input.drift=heatRun;
    if (heatRun) {
      if (player.drifting) input.steer=clamp((input.steer-.18*player.driftDir)/.82,-1,1);
      else if (Math.abs(input.steer)<.2) input.steer=.24;
    }
  }
  return input;
}
