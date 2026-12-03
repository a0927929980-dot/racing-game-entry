import { getCarDef } from '../data/cars.js';

const heatColors = ['#111921', '#191e29', '#ffad42', '#37edff'];

function localPoint(car, x, y) {
  const angle = car.angle + (car.visualSlipAngle || 0);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return { x: car.x + x * cos - y * sin, y: car.y + x * sin + y * cos };
}

export function createTireTrails() {
  const tracks = new Map();
  let time = 0;

  function advance(racers, dt) {
    time += dt;
    for (const car of racers) {
      let trail = tracks.get(car.id);
      if (!trail) tracks.set(car.id, trail = []);
      while (trail.length && trail[0].time < time - 3.2) trail.shift();
      if (!car.drifting && car.wallHitTimer <= 0) continue;
      const last = trail.at(-1);
      if (last && time - last.time < 0.027) continue;
      trail.push({ left: localPoint(car, -16, -10), right: localPoint(car, -16, 10),
        time, tier: car.driftTier, salt: car.gridIndex, smoke: car.drifting });
    }
  }

  function draw(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const trail of tracks.values()) {
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1], b = trail[i], age = time - b.time;
        if (b.time - a.time > 0.09) continue;
        for (const side of ['left', 'right']) {
          const from = a[side], to = b[side];
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);
          ctx.lineWidth = 4.4;
          ctx.globalAlpha = Math.min(0.62, 3.2 - age);
          ctx.strokeStyle = '#101219';
          ctx.stroke();
          if (b.tier >= 2 && age < 0.6) {
            ctx.globalAlpha = (1 - age / 0.6) * 0.90;
            ctx.lineWidth = 2.2;
            ctx.strokeStyle = heatColors[b.tier];
            ctx.stroke();
          }
          if (b.smoke && age < 0.75 && i % 2 === 0) {
            const fade = 1 - age / 0.75;
            const radius = 7 + age * 34;
            const sway = Math.sin(b.time * 19 + b.salt) * (4 + age * 7);
            const cx = to.x + sway, cy = to.y - age * 24;
            const cloud = ctx.createRadialGradient(cx, cy, radius * 0.22, cx, cy, radius);
            cloud.addColorStop(0, '#ece9d9'); cloud.addColorStop(0.48, '#c3c9c49a');
            cloud.addColorStop(1, '#bac0cc00');
            ctx.globalAlpha = (b.tier ? 0.78 : 0.31) * fade;
            ctx.fillStyle = cloud;
            ctx.fillRect(cx - radius, cy - radius, 2 * radius, 2 * radius);
          }
        }
      }
    }
    ctx.restore();
  }
  return { advance, draw };
}

function sparkFan(ctx, x, y, side, time, metal, tier) {
  for (let i = 0; i < 11; i++) {
    const phase = (time * (2.1 + i * 0.13) + i * 0.618) % 1;
    const reach = (metal ? 52 : 24 + tier * 8) * phase;
    const spread = side * reach * (0.08 + (i * 7 % 11) * 0.056);
    const tail = (metal ? 8 : 3) + phase * (8 + i % 5);
    ctx.strokeStyle = ['#fffadc', '#ffde83', metal ? '#ff6824' : heatColors[Math.max(2, tier)]][i % 3];
    ctx.lineWidth = 0.8 + (1 - phase) * 1.4;
    ctx.beginPath();
    ctx.moveTo(x - reach, y + spread);
    ctx.lineTo(x - reach - tail, y + spread * 1.15);
    ctx.stroke();
  }
}

export function drawWheelAndExhaustFx(ctx, car, t) {
  const stats = getCarDef(car.carDefId);
  const burning = car.nitroActive || car.boostTimer > 0 || car.miniTurboTimer > 0;
  const boost = (!car.finished || car.speed > 100) && (burning || car.speed > stats.physics.maxSpeed * 0.78);
  const contact = car.wallHitTimer > 0 || car.contactTimer > 0;
  if (!boost && !contact && !car.drifting) return;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle + (car.visualSlipAngle || 0));
  if (boost) {
    const length = (burning ? 38 : 12) + 5 * Math.sin(t * 53 + car.gridIndex);
    const tail = -stats.visual.dimensions.length / 2 + 3;
    for (const y of [-6, 6]) {
      const jet = ctx.createLinearGradient(tail, 0, tail - length, 0);
      jet.addColorStop(0, '#ffffff'); jet.addColorStop(0.26, '#a2ffff');
      jet.addColorStop(0.65, '#13cafb'); jet.addColorStop(1, '#218ef800');
      ctx.fillStyle = jet;
      ctx.beginPath(); ctx.moveTo(tail, y - 2.8); ctx.lineTo(tail - 9, y - 4.5);
      ctx.lineTo(tail - length, y); ctx.lineTo(tail - 9, y + 4.5); ctx.lineTo(tail, y + 2.8); ctx.fill();
      for (const offset of burning ? [8, 19] : [6]) {
        ctx.fillStyle = '#e1ffff';
        ctx.beginPath(); ctx.moveTo(tail - offset + 5, y); ctx.lineTo(tail - offset, y - 1.8);
        ctx.lineTo(tail - offset - 5, y); ctx.lineTo(tail - offset, y + 1.8); ctx.fill();
      }
    }
  }
  if (car.drifting && car.driftTier > 0) {
    for (const side of [-1, 1]) sparkFan(ctx, -16, side * 10, side, t, false, car.driftTier);
    ctx.strokeStyle = '#e7f5ff55';
    ctx.lineWidth = 2.3;
    ctx.beginPath(); ctx.arc(-9, 0, 19, 2.28, 4.0); ctx.stroke();
    ctx.strokeStyle = car.driftTier === 3 ? '#4fffe9' : '#ffb847';
    ctx.beginPath(); ctx.arc(-9, 0, 19, 2.28, 2.28 + 0.57 * car.driftTier); ctx.stroke();
  }
  if (contact) {
    const side = car.contactSide || Math.sign(car.d) || 1;
    sparkFan(ctx, 6, side * 14, side, t, true, 3);
    ctx.fillStyle = '#ffdd8d';
    ctx.beginPath(); ctx.arc(5, side * 14, 2.7, 0, 2 * Math.PI); ctx.fill();
  }
  ctx.restore();
}

export function drawVelocityStreaks(ctx, car, width, height, time) {
  const fraction = car.speed / getCarDef(car.carDefId).physics.maxSpeed;
  if (fraction < 0.78 && !car.nitroActive && !car.boostTimer) return;
  ctx.save();
  for (let i = 0; i < 38; i++) {
    const a = i * 2.39996;
    const pulse = (time * 1.8 + i * 0.371) % 1;
    const radius = 0.84 + pulse * 0.24;
    const x = width * (0.5 + 0.52 * Math.cos(a) * radius);
    const y = height * (0.5 + 0.54 * Math.sin(a) * radius);
    ctx.globalAlpha = Math.sin(Math.PI * pulse) * (car.nitroActive ? 0.43 : 0.16);
    ctx.strokeStyle = i % 3 ? '#b7eaff' : '#ffffff';
    ctx.lineWidth = 1 + i % 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * 78, y + Math.sin(a) * 48); ctx.stroke();
  }
  ctx.restore();
}
