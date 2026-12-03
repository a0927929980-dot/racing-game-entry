import { angleDiff, clamp, wrapAngle } from '../core/math.js';
import { getItemDef, rollItemForRank } from '../data/items.js';
import { CAR_RADIUS } from './physics.js';

const PICKUP_RADIUS = 28;
const DROP_GRACE_SEC = 0.45;

function normalizeS(s, totalLength) {
  return ((s % totalLength) + totalLength) % totalLength;
}

function wrapForward(delta, totalLength) {
  return ((delta % totalLength) + totalLength) % totalLength;
}

export function createPowerupState(trackModel, mode = 'race') {
  const disabled = mode === 'time_trial';
  const respawnSec = mode === 'practice' ? 2.0 : mode === 'race' ? 4.5 : Infinity;
  const boxes = [];

  if (!disabled && trackModel && Array.isArray(trackModel.itemZones)) {
    let nextBoxId = 1;
    for (let z = 0; z < trackModel.itemZones.length; z++) {
      const zone = trackModel.itemZones[z];
      const offsets = Array.isArray(zone.offsets) ? zone.offsets : [0];
      for (let k = 0; k < offsets.length; k++) {
        const d = offsets[k];
        const pt = trackModel.sampleAtS(zone.s, d);
        boxes.push({
          id: nextBoxId++,
          s: zone.s,
          d,
          x: pt.x,
          y: pt.y,
          active: true,
          respawnTimer: 0,
        });
      }
    }
  }

  return {
    mode,
    disabled,
    respawnSec,
    nextEntityId: 1,
    boxes,
    hazards: [],
    projectiles: [],
    fxEvents: [],
    audioEvents: [],
    magnetArcs: [],
  };
}

function pushFx(state, fx) {
  state.fxEvents.push(fx);
}

function pushAudio(state, type, detail = null) {
  state.audioEvents.push({ type, detail });
}

function findNearestAheadRival(actor, racers, trackModel, maxRange) {
  if (!Array.isArray(racers)) return null;
  const totalLength = trackModel?.totalLength || 0;
  let best = null;
  let bestScore = Infinity;

  for (let i = 0; i < racers.length; i++) {
    const r = racers[i];
    if (!r || r === actor || r.id === actor.id || r.finished) continue;
    if (Number.isFinite(r.phantomTimer) && r.phantomTimer > 0) continue;
    const distEuclid = Math.hypot(r.x - actor.x, r.y - actor.y);
    if (distEuclid > maxRange) continue;

    if (totalLength > 0 && Number.isFinite(actor.s) && Number.isFinite(r.s)) {
      const ds = wrapForward(r.s - actor.s, totalLength);
      if (ds > 0 && ds < totalLength * 0.65 && ds < bestScore) {
        bestScore = ds;
        best = r;
      }
    } else if (distEuclid < bestScore) {
      bestScore = distEuclid;
      best = r;
    }
  }
  return best;
}

export function activateItem(carState, simState, rng) {
  if (!carState || !simState || typeof carState.activeItem !== 'string') return false;
  const def = getItemDef(carState.activeItem);
  if (!def) {
    carState.activeItem = null;
    return false;
  }

  const pState = simState.powerups;
  const trackModel = simState.trackModel;
  const racers = simState.racers;
  const p = def.params;
  carState.activeItem = null;
  pushAudio(pState, 'item_use', { itemId: def.id, isPlayer: carState.isPlayer });

  switch (def.id) {
    case 'nitro': {
      carState.boostTimer = Math.max(carState.boostTimer || 0, p.durationSec);
      carState.nitro = clamp((carState.nitro || 0) + p.nitroRefill, 0, 100);
      carState.nitroActive = true;
      pushFx(pState, {
        type: 'boost',
        x: carState.x,
        y: carState.y,
        color: def.color,
        radius: 34,
        timer: 0.4,
        maxTimer: 0.4,
      });
      return true;
    }

    case 'shield': {
      carState.shieldTimer = Math.max(carState.shieldTimer || 0, p.durationSec);
      pushFx(pState, {
        type: 'shield',
        x: carState.x,
        y: carState.y,
        color: def.color,
        radius: 32,
        timer: 0.35,
        maxTimer: 0.35,
      });
      return true;
    }

    case 'banana':
    case 'oil': {
      const hx = carState.x - Math.cos(carState.angle) * p.spawnOffsetBack;
      const hy = carState.y - Math.sin(carState.angle) * p.spawnOffsetBack;
      const proj = trackModel ? trackModel.project(hx, hy, carState.trackIdx) : null;
      pState.hazards.push({
        id: pState.nextEntityId++,
        type: def.id,
        ownerId: carState.id,
        graceTimer: DROP_GRACE_SEC,
        x: hx,
        y: hy,
        s: proj ? proj.s : carState.s,
        d: proj ? proj.d : carState.d,
        radius: p.hazardRadius,
        life: p.hazardLifetimeSec,
        spinDurationSec: p.spinDurationSec || 0,
        slowDurationSec: p.slowDurationSec || 0,
        slowMult: p.slowMult,
      });
      return true;
    }

    case 'missile': {
      const target = findNearestAheadRival(carState, racers, trackModel, p.lockRange);
      const sx = carState.x + Math.cos(carState.angle) * 28;
      const sy = carState.y + Math.sin(carState.angle) * 28;
      pState.projectiles.push({
        id: pState.nextEntityId++,
        type: 'missile',
        ownerId: carState.id,
        targetId: target ? target.id : null,
        x: sx,
        y: sy,
        angle: carState.angle,
        speed: p.projectileSpeed,
        life: p.maxLifetimeSec,
        hitRadius: p.hitRadius,
        turnRate: p.turnRate,
        stunDurationSec: p.stunDurationSec,
        slowMult: p.slowMult,
      });
      return true;
    }

    case 'emp': {
      const rSq = p.shockRadius * p.shockRadius;
      for (let i = 0; i < racers.length; i++) {
        const r = racers[i];
        if (!r || r === carState || r.id === carState.id || r.finished) continue;
        if (r.phantomTimer > 0) continue;
        const dx = r.x - carState.x;
        const dy = r.y - carState.y;
        if (dx * dx + dy * dy <= rSq) {
          if (r.shieldTimer > 0) {
            r.shieldTimer = 0;
            pushFx(pState, {
              type: 'shield_block',
              x: r.x,
              y: r.y,
              color: '#22D3EE',
              radius: 36,
              timer: 0.4,
              maxTimer: 0.4,
            });
          } else {
            r.slowTimer = Math.max(r.slowTimer || 0, p.slowDurationSec);
            r.slowMult = Math.min(r.slowMult || 1, p.slowMult);
          }
        }
      }
      pushFx(pState, {
        type: 'emp',
        x: carState.x,
        y: carState.y,
        color: def.color,
        radius: p.shockRadius,
        timer: 0.5,
        maxTimer: 0.5,
      });
      return true;
    }

    case 'magnet': {
      carState.magnetTimer = Math.max(carState.magnetTimer || 0, p.durationSec);
      pushFx(pState, {
        type: 'magnet',
        x: carState.x,
        y: carState.y,
        color: def.color,
        radius: 40,
        timer: 0.4,
        maxTimer: 0.4,
      });
      return true;
    }

    case 'phantom': {
      carState.phantomTimer = Math.max(carState.phantomTimer || 0, p.durationSec);
      pushFx(pState, {
        type: 'phantom',
        x: carState.x,
        y: carState.y,
        color: def.color,
        radius: 38,
        timer: 0.45,
        maxTimer: 0.45,
      });
      return true;
    }

    default:
      return false;
  }
}

export function stepPowerups(simState, dt, rng) {
  if (!simState || !simState.powerups) return;
  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
  if (safeDt === 0) return;

  const pState = simState.powerups;
  const racers = simState.racers || [];
  const trackModel = simState.trackModel;
  const totalRacers = pState.mode === 'practice' ? 1 : racers.length;
  const randFn = rng && typeof rng.next === 'function' ? rng.next : Math.random;

  pState.magnetArcs.length = 0;

  // 1. Item boxes respawn & pickup
  if (!pState.disabled) {
    const pickupRadSq = PICKUP_RADIUS * PICKUP_RADIUS;
    for (let i = 0; i < pState.boxes.length; i++) {
      const box = pState.boxes[i];
      if (!box.active) {
        box.respawnTimer -= safeDt;
        if (box.respawnTimer <= 0) {
          box.active = true;
          box.respawnTimer = 0;
        }
        continue;
      }

      for (let j = 0; j < racers.length; j++) {
        const car = racers[j];
        if (!car || car.finished || car.activeItem) continue;
        const dx = car.x - box.x;
        const dy = car.y - box.y;
        if (dx * dx + dy * dy <= pickupRadSq) {
          const rolled = rollItemForRank(car.rank || 1, totalRacers, randFn);
          car.activeItem = rolled ? rolled.id : 'nitro';
          box.active = false;
          box.respawnTimer = pState.respawnSec;
          pushFx(pState, {
            type: 'pickup',
            x: box.x,
            y: box.y,
            color: rolled ? rolled.color : '#00E5FF',
            radius: 26,
            timer: 0.35,
            maxTimer: 0.35,
          });
          pushAudio(pState, 'item_pickup', { itemId: car.activeItem, isPlayer: car.isPlayer });
          break;
        }
      }
    }
  }

  // 2. Magnet pull toward nearest ahead rival
  const magDef = getItemDef('magnet');
  const pullRange = magDef ? magDef.params.pullRange : 720;
  const pullStrength = magDef ? magDef.params.pullStrength : 1.15;
  for (let i = 0; i < racers.length; i++) {
    const car = racers[i];
    if (!car || car.finished || !(car.magnetTimer > 0)) continue;
    const target = findNearestAheadRival(car, racers, trackModel, pullRange);
    if (target) {
      const dx = target.x - car.x;
      const dy = target.y - car.y;
      const d = Math.hypot(dx, dy);
      if (d > 10) {
        const accel = 180 * pullStrength * safeDt;
        car.vx += (dx / d) * accel;
        car.vy += (dy / d) * accel;
        car.speed = Math.hypot(car.vx, car.vy);
        pState.magnetArcs.push({
          x1: car.x,
          y1: car.y,
          x2: target.x,
          y2: target.y,
        });
      }
    }
  }

  // 3. Hazards update & hit detection
  for (let i = pState.hazards.length - 1; i >= 0; i--) {
    const h = pState.hazards[i];
    h.life -= safeDt;
    if (h.graceTimer > 0) h.graceTimer = Math.max(0, h.graceTimer - safeDt);
    if (h.life <= 0) {
      pState.hazards.splice(i, 1);
      continue;
    }

    const hitRad = h.radius + CAR_RADIUS;
    const hitRadSq = hitRad * hitRad;
    let consumed = false;

    for (let j = 0; j < racers.length; j++) {
      const car = racers[j];
      if (!car || car.finished || car.phantomTimer > 0) continue;
      if (car.id === h.ownerId && h.graceTimer > 0) continue;
      const dx = car.x - h.x;
      const dy = car.y - h.y;
      if (dx * dx + dy * dy <= hitRadSq) {
        if (car.shieldTimer > 0) {
          car.shieldTimer = 0;
          pushFx(pState, {
            type: 'shield_block',
            x: car.x,
            y: car.y,
            color: '#22D3EE',
            radius: 34,
            timer: 0.4,
            maxTimer: 0.4,
          });
          pushAudio(pState, 'shield_block', { isPlayer: car.isPlayer });
        } else if (h.type === 'banana') {
          car.spinTimer = Math.max(car.spinTimer || 0, h.spinDurationSec);
          car.slowTimer = Math.max(car.slowTimer || 0, h.spinDurationSec);
          car.slowMult = Math.min(car.slowMult || 1, h.slowMult);
          pushFx(pState, {
            type: 'hit',
            x: car.x,
            y: car.y,
            color: '#FACC15',
            radius: 34,
            timer: 0.4,
            maxTimer: 0.4,
          });
          pushAudio(pState, 'hit', { isPlayer: car.isPlayer });
        } else if (h.type === 'oil') {
          car.slowTimer = Math.max(car.slowTimer || 0, h.slowDurationSec);
          car.slowMult = Math.min(car.slowMult || 1, h.slowMult);
          car.wobbleTimer = Math.max(car.wobbleTimer || 0, h.slowDurationSec);
          pushFx(pState, {
            type: 'hit',
            x: car.x,
            y: car.y,
            color: '#A855F7',
            radius: 32,
            timer: 0.4,
            maxTimer: 0.4,
          });
          pushAudio(pState, 'hit', { isPlayer: car.isPlayer });
        }
        consumed = true;
        break;
      }
    }

    if (consumed) {
      pState.hazards.splice(i, 1);
    }
  }

  // 4. Projectiles (homing missiles)
  for (let i = pState.projectiles.length - 1; i >= 0; i--) {
    const m = pState.projectiles[i];
    m.life -= safeDt;
    if (m.life <= 0) {
      pState.projectiles.splice(i, 1);
      continue;
    }

    let target = null;
    if (m.targetId) {
      for (let j = 0; j < racers.length; j++) {
        if (racers[j].id === m.targetId) {
          target = racers[j];
          break;
        }
      }
      if (!target || target.finished || target.phantomTimer > 0) {
        m.targetId = null;
        target = null;
      }
    }

    if (target) {
      const desired = Math.atan2(target.y - m.y, target.x - m.x);
      const err = angleDiff(m.angle, desired);
      const maxTurn = m.turnRate * safeDt;
      m.angle = wrapAngle(m.angle + clamp(err, -maxTurn, maxTurn));
    } else if (trackModel) {
      const proj = trackModel.project(m.x, m.y);
      const ahead = trackModel.sampleAtS(normalizeS(proj.s + 90, trackModel.totalLength), 0);
      const desired = Math.atan2(ahead.y - m.y, ahead.x - m.x);
      const err = angleDiff(m.angle, desired);
      const maxTurn = (m.turnRate * 0.65) * safeDt;
      m.angle = wrapAngle(m.angle + clamp(err, -maxTurn, maxTurn));
    }

    m.x += Math.cos(m.angle) * m.speed * safeDt;
    m.y += Math.sin(m.angle) * m.speed * safeDt;

    const hitRad = m.hitRadius + CAR_RADIUS;
    const hitRadSq = hitRad * hitRad;
    let exploded = false;

    for (let j = 0; j < racers.length; j++) {
      const car = racers[j];
      if (!car || car.id === m.ownerId || car.finished || car.phantomTimer > 0) continue;
      const dx = car.x - m.x;
      const dy = car.y - m.y;
      if (dx * dx + dy * dy <= hitRadSq) {
        if (car.shieldTimer > 0) {
          car.shieldTimer = 0;
          pushFx(pState, {
            type: 'shield_block',
            x: car.x,
            y: car.y,
            color: '#22D3EE',
            radius: 38,
            timer: 0.45,
            maxTimer: 0.45,
          });
          pushAudio(pState, 'shield_block', { isPlayer: car.isPlayer });
        } else {
          car.spinTimer = Math.max(car.spinTimer || 0, m.stunDurationSec * 0.65);
          car.slowTimer = Math.max(car.slowTimer || 0, m.stunDurationSec);
          car.slowMult = Math.min(car.slowMult || 1, m.slowMult);
          pushFx(pState, {
            type: 'hit',
            x: car.x,
            y: car.y,
            color: '#EF4444',
            radius: 44,
            timer: 0.5,
            maxTimer: 0.5,
          });
          pushAudio(pState, 'hit', { isPlayer: car.isPlayer });
        }
        exploded = true;
        break;
      }
    }

    if (exploded) {
      pState.projectiles.splice(i, 1);
    }
  }

  // 5. Transient FX timers
  for (let i = pState.fxEvents.length - 1; i >= 0; i--) {
    pState.fxEvents[i].timer -= safeDt;
    if (pState.fxEvents[i].timer <= 0) {
      pState.fxEvents.splice(i, 1);
    }
  }
}
