import { angleDiff, clamp } from '../core/math.js';
import { getCarDef } from '../data/cars.js';

export const raceReplays = {
  cover: ['night_city', 'apex_gt', 153],
  combat: ['rainy_mountain', 'dune_ranger', 17],
  finish: ['desert_offroad', 'vortex_x', 20],
};

export function readRacingLine(engine, lane = 0) {
  const p = engine.playerCar, track = engine.trackModel, stats = getCarDef(p.carDefId).physics;
  let limit = stats.maxSpeed * 1.2;
  for (const ahead of [0, 50, 120, 220, 325]) {
    const bend = Math.abs(track.sampleAtS(p.s + ahead).curvature);
    if (bend < 0.001) continue;
    const safe = stats.handling * (engine.weather === 'rain' ? 0.79 : 0.92) / bend;
    limit = Math.min(limit, Math.hypot(safe, Math.sqrt(stats.brakeDecel * 1.45 * ahead)));
  }
  const target = track.sampleAtS(p.s + 55 + p.speed * 0.20, lane);
  const error = angleDiff(p.angle, Math.atan2(target.y - p.y, target.x - p.x));
  const steer = clamp(error * 3.25, -1, 1);
  const brake = clamp((p.speed - limit - 8) / 65, 0, 1);
  return { throttle: brake ? 0 : 1, brake, steer, drift: Math.abs(steer) > 0.35,
    nitro: false, useItem: false };
}

export function replayInput(engine, shot, tick) {
  if (engine.phase === 'countdown') return { throttle: tick > 95 ? 1 : 0 };
  const p = engine.playerCar, track = engine.trackModel;
  const toLine = track.totalLength - p.s;
  const input = readRacingLine(engine, Math.sin(p.s / 420) * 12 - 8);
  const approach = toLine < 850 || p.s < 245;
  if (shot === 'cover' && approach && (p.lap === 2 || (p.lap === 1 && toLine < 850))) {
    input.drift = true;
    if (!p.drifting && Math.abs(input.steer) < 0.23) input.steer = -0.25;
    if (p.drifting) input.steer = clamp((input.steer - 0.18 * p.driftDir) / 0.82, -1, 1);
    input.nitro = toLine < 250 || p.s < 245;
    input.throttle = 1;
    input.brake = 0;
  } else if (shot === 'finish') {
    input.useItem = true;
    input.nitro = !input.brake && Math.abs(input.steer) < 0.25;
  } else if (shot === 'combat') {
    const traffic = engine.racers.some(r => r !== p && Math.hypot(r.x-p.x,r.y-p.y) < 195);
    input.useItem = traffic && Math.abs(track.sampleAtS(p.s + 85).curvature) > 0.0028;
  }
  return input;
}

export function replayEvidence(engine) {
  const p = engine.playerCar, t = engine.trackModel, powers = engine.powerups;
  const distance = point => Math.hypot(point.x-p.x,point.y-p.y);
  const nearby = engine.racers.filter(r => r !== p && distance(r) < 360);
  const active = arr => arr.some(o => distance(o) < 320);
  const combat = active(powers.projectiles) || active(powers.hazards.filter(h => h.type === 'oil')) ||
    active(powers.fxEvents.filter(f => f.type === 'emp')) || [p,...nearby].some(r => r.shieldTimer > 0);
  return { nearbyCars: nearby.length, lineDistance: distance(t.points[0]), lap: p.lap, rank: p.rank,
    afterLine: p.s < 260, tier: p.driftTier, drifting: p.drifting, nitroActive: p.nitroActive, held: p.activeItem,
    speed: Math.round(p.speed * 0.42), combat,
    missile: powers.projectiles.some(q => distance(q) < 240), shield: p.shieldTimer > 0,
    touching: p.wallHitTimer > 0 || p.contactTimer > 0,
    itemVisible: combat || active(powers.boxes.filter(b => b.active)),
    scraping: [p,...nearby].some(r => r.wallHitTimer > 0 || r.contactTimer > 0),
    bend: Math.max(...[0,55,120,185].map(d => Math.abs(t.sampleAtS(p.s+d).curvature))) };
}

export function matchesReplay(shot, frame) {
  if (shot === 'cover') return frame.lap === 2 && frame.rank <= 2 && frame.nearbyCars >= 3 &&
    frame.lineDistance < 260 && frame.drifting && frame.tier >= 2 && frame.nitroActive && frame.held &&
    frame.afterLine && frame.itemVisible && frame.speed === 268;
  return shot === 'combat' && frame.nearbyCars >= 1 && frame.bend > 0.004 && frame.combat && frame.touching && frame.missile && frame.shield;
}
