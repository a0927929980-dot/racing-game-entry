import { angleDiff, clamp, wrapAngle } from '../core/math.js';
import { getItemDef, rollItemForRank } from '../data/items.js';
import { CAR_RADIUS } from './physics.js';

export function createPowerupState(track, mode = 'race') {
  const disabled = mode === 'time_trial';
  const boxes = [];
  if (!disabled) {
    for (const zone of track?.itemZones || []) {
      for (const d of zone.offsets || [0]) {
        const { x, y } = track.sampleAtS(zone.s, d);
        boxes.push({ id: boxes.length + 1, s: zone.s, d, x, y, active: true, respawnTimer: 0 });
      }
    }
  }
  return {
    mode, disabled, boxes, nextEntityId: 1, respawnSec: mode === 'practice' ? 2 : 4.5,
    hazards: [], projectiles: [], fxEvents: [], audioEvents: [], magnetArcs: [],
  };
}

function effect(state, type, at, color, radius, duration = 0.4) {
  state.fxEvents.push({ type, x: at.x, y: at.y, color, radius, timer: duration, maxTimer: duration });
}

function audio(state, type, car, itemId) {
  state.audioEvents.push({ type, detail: { isPlayer: car.isPlayer, itemId } });
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function nearestAhead(actor, sim, radius) {
  let target = null;
  const length = sim.trackModel.totalLength;
  let bestGap = length * 0.5;
  for (const car of sim.racers) {
    if (car === actor || car.finished || car.phantomTimer > 0 || distance(actor, car) > radius) continue;
    const gap = (car.s - actor.s + length) % length;
    if (gap > 0 && gap < bestGap) {
      target = car;
      bestGap = gap;
    }
  }
  return target;
}

function hitOpponent(state, car, itemId) {
  if (car.shieldTimer > 0) {
    car.shieldTimer = 0;
    effect(state, 'shield_block', car, '#22D3EE', 38);
    audio(state, 'shield_block', car);
    return;
  }
  const { color, params } = getItemDef(itemId);
  const duration = params.stunDurationSec || params.spinDurationSec || params.slowDurationSec;
  car.slowTimer = Math.max(car.slowTimer, duration);
  car.slowMult = Math.min(car.slowMult, params.slowMult);
  if (itemId === 'oil') car.wobbleTimer = Math.max(car.wobbleTimer, duration);
  if (itemId === 'banana' || itemId === 'missile') {
    car.spinTimer = Math.max(car.spinTimer, itemId === 'missile' ? duration * 0.65 : duration);
  }
  effect(state, 'hit', car, color, 40);
  audio(state, 'hit', car);
}

export function activateItem(car, sim) {
  if (!car?.activeItem || !sim?.powerups) return false;
  const def = getItemDef(car.activeItem);
  car.activeItem = null;
  if (!def) return false;
  const { id, params, color } = def;
  const state = sim.powerups;
  audio(state, 'item_use', car, id);
  if (id === 'banana' || id === 'oil' || id === 'missile') {
    const missile = id === 'missile';
    const offset = missile ? 28 : -params.spawnOffsetBack;
    const x = car.x + Math.cos(car.angle) * offset;
    const y = car.y + Math.sin(car.angle) * offset;
    const entity = { type: id, id: state.nextEntityId++, ownerId: car.id, x, y };
    if (missile) {
      state.projectiles.push({ ...entity, angle: car.angle, targetId: nearestAhead(car, sim, params.lockRange)?.id,
        life: params.maxLifetimeSec, speed: params.projectileSpeed, turnRate: params.turnRate, hitRadius: params.hitRadius });
    } else {
      const { s, d } = sim.trackModel.project(x, y, car.trackIdx);
      state.hazards.push({ ...entity, s, d, radius: params.hazardRadius, life: params.hazardLifetimeSec, graceTimer: 0.45 });
    }
  } else if (id === 'emp') {
    for (const rival of sim.racers) {
      if (rival !== car && !rival.finished && !rival.phantomTimer && distance(car, rival) <= params.shockRadius) {
        hitOpponent(state, rival, id);
      }
    }
    effect(state, id, car, color, params.shockRadius, 0.5);
  } else {
    const timer = (id === 'nitro' ? 'boost' : id) + 'Timer';
    car[timer] = Math.max(car[timer], params.durationSec);
    if (id === 'nitro') {
      car.nitro = Math.min(100, car.nitro + params.nitroRefill);
      car.nitroActive = true;
    }
    effect(state, id === 'nitro' ? 'boost' : id, car, color, 38);
  }
  return true;
}

function guideMissile(missile, sim, dt) {
  const target = sim.racers.find(car => car.id === missile.targetId && !car.finished && !car.phantomTimer);
  const track = sim.trackModel;
  const aim = target || track.sampleAtS(track.project(missile.x, missile.y).s + 90);
  const desired = Math.atan2(aim.y - missile.y, aim.x - missile.x);
  const turn = missile.turnRate * (target ? 1 : 0.65) * dt;
  missile.angle = wrapAngle(missile.angle + clamp(angleDiff(missile.angle, desired), -turn, turn));
  missile.x += Math.cos(missile.angle) * missile.speed * dt;
  missile.y += Math.sin(missile.angle) * missile.speed * dt;
}

export function stepPowerups(sim, dt, rng) {
  if (!sim?.powerups || !Number.isFinite(dt) || dt <= 0) return;
  dt = Math.min(dt, 0.05);
  const state = sim.powerups;
  for (const box of state.boxes) {
    if (!box.active) {
      box.respawnTimer -= dt;
      if (box.respawnTimer <= 0) box.active = true;
      continue;
    }
    const car = sim.racers.find(c => !c.finished && !c.activeItem && distance(c, box) <= 28);
    if (!car) continue;
    const item = rollItemForRank(car.rank, sim.racers.length, rng?.next);
    car.activeItem = item.id;
    box.active = false;
    box.respawnTimer = state.respawnSec;
    effect(state, 'pickup', box, item.color, 26, 0.35);
    audio(state, 'item_pickup', car, item.id);
  }
  state.magnetArcs.length = 0;
  for (const car of sim.racers) {
    if (car.finished || !car.magnetTimer) continue;
    const { pullRange, pullStrength } = getItemDef('magnet').params;
    const rival = nearestAhead(car, sim, pullRange);
    if (!rival) continue;
    const gap = distance(rival, car);
    if (gap < 10) continue;
    const accel = 180 * pullStrength * dt / gap;
    car.vx += (rival.x - car.x) * accel;
    car.vy += (rival.y - car.y) * accel;
    state.magnetArcs.push({ x1: car.x, y1: car.y, x2: rival.x, y2: rival.y });
  }

  for (const entities of [state.hazards, state.projectiles]) {
    for (let i = entities.length - 1; i >= 0; i--) {
      const entity = entities[i];
      const missile = entity.type === 'missile';
      entity.life -= dt;
      if (entity.life > 0) {
        if (missile) guideMissile(entity, sim, dt);
        else entity.graceTimer = Math.max(0, entity.graceTimer - dt);
        const radius = CAR_RADIUS + (missile ? entity.hitRadius : entity.radius);
        const victim = sim.racers.find(car => !car.finished && !car.phantomTimer &&
          !(car.id === entity.ownerId && (missile || entity.graceTimer > 0)) && distance(car, entity) <= radius);
        if (!victim) continue;
        hitOpponent(state, victim, entity.type);
      }
      entities.splice(i, 1);
    }
  }
  for (let i = state.fxEvents.length - 1; i >= 0; i--) {
    state.fxEvents[i].timer -= dt;
    if (state.fxEvents[i].timer <= 0) state.fxEvents.splice(i, 1);
  }
}
