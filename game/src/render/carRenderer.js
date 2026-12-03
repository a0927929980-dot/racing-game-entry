import { getCarDef } from '../data/cars.js';

const SPARK_COLORS = ['#60A5FA', '#38BDF8', '#FB923C', '#E879F9'];

export function drawCar(ctx, car, opts = {}) {
  const def = getCarDef(car.carDefId);
  const vis = def.visual;
  const L = vis.dimensions.length;
  const W = vis.dimensions.width;
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const isGhost = Boolean(opts.isGhost);
  const isPhantom = !isGhost && car.phantomTimer > 0;
  const weather = opts.weather || 'sunny';

  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle + (car.visualSlipAngle || 0));

  if (isGhost) {
    ctx.globalAlpha = 0.42;
  } else if (isPhantom) {
    ctx.globalAlpha = 0.52;
  }

  // Directional drop shadow (stronger in sunny)
  if (!isGhost) {
    ctx.fillStyle = weather === 'sunny' ? 'rgba(2, 6, 23, 0.45)' : 'rgba(2, 6, 23, 0.32)';
    ctx.beginPath();
    ctx.roundRect(-halfL + 3, -halfW + 4, L, W, 6);
    ctx.fill();
  }

  // Twin nitro jet flames
  if (!isGhost && (car.nitroActive || car.boostTimer > 0 || car.miniTurboTimer > 0)) {
    const flicker = 12 + Math.sin(opts.timeSec * 45 + (car.gridIndex || 0)) * 6;
    const isBoost = car.boostTimer > 0 || car.nitroActive;
    const flameLen = isBoost ? 24 + flicker : 15 + flicker * 0.5;
    const offsets = vis.exhaustCount === 1 ? [0] : [-5, 5];
    for (let i = 0; i < offsets.length; i++) {
      const ey = offsets[i];
      ctx.fillStyle = isBoost ? '#00E5FF' : '#F97316';
      ctx.beginPath();
      ctx.moveTo(-halfL, ey - 3.5);
      ctx.lineTo(-halfL - flameLen, ey);
      ctx.lineTo(-halfL, ey + 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-halfL, ey - 1.5);
      ctx.lineTo(-halfL - flameLen * 0.5, ey);
      ctx.lineTo(-halfL, ey + 1.5);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 4 Wheels (front pair visibly steers)
  const wheelW = 8;
  const wheelH = 4;
  const steer = car.steerAngle || 0;
  const wheels = [
    { x: halfL * 0.56, y: -halfW - 1, a: steer },
    { x: halfL * 0.56, y: halfW + 1, a: steer },
    { x: -halfL * 0.56, y: -halfW - 1, a: 0 },
    { x: -halfL * 0.56, y: halfW + 1, a: 0 },
  ];
  ctx.fillStyle = '#0F172A';
  for (let i = 0; i < wheels.length; i++) {
    const w = wheels[i];
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(w.a);
    ctx.fillRect(-wheelW * 0.5, -wheelH * 0.5, wheelW, wheelH);
    ctx.restore();
  }

  // Main body silhouette
  ctx.fillStyle = isGhost ? '#38BDF8' : vis.primaryColor;
  ctx.strokeStyle = isGhost ? '#E0F2FE' : '#0F172A';
  ctx.lineWidth = 1.6;

  ctx.beginPath();
  if (vis.silhouette === 'hypercar' || vis.silhouette === 'wedge') {
    ctx.moveTo(halfL + 2, 0);
    ctx.lineTo(halfL * 0.35, -halfW + 1);
    ctx.lineTo(-halfL, -halfW);
    ctx.lineTo(-halfL + 3, 0);
    ctx.lineTo(-halfL, halfW);
    ctx.lineTo(halfL * 0.35, halfW - 1);
    ctx.closePath();
  } else if (vis.silhouette === 'buggy') {
    ctx.roundRect(-halfL, -halfW + 2, L - 2, W - 4, 4);
  } else if (vis.silhouette === 'muscle') {
    ctx.roundRect(-halfL, -halfW, L, W, 3);
  } else {
    ctx.roundRect(-halfL, -halfW, L, W, 6);
  }
  ctx.fill();
  ctx.stroke();

  // Stripes / racing livery
  ctx.fillStyle = isGhost ? '#BAE6FD' : vis.secondaryColor;
  if (vis.stripes === 'center_twin' || vis.stripes === 'twin_muscle') {
    ctx.fillRect(-halfL + 3, -3.5, L - 8, 2.2);
    ctx.fillRect(-halfL + 3, 1.3, L - 8, 2.2);
  } else if (vis.stripes === 'center_single') {
    ctx.fillRect(-halfL + 4, -2, L - 10, 4);
  } else if (vis.stripes === 'side_slash') {
    ctx.fillRect(-halfL + 6, -halfW + 1.5, L * 0.55, 2.2);
    ctx.fillRect(-halfL + 6, halfW - 3.7, L * 0.55, 2.2);
  } else if (vis.stripes === 'tech_circuit') {
    ctx.fillRect(2, -4, 10, 1.8);
    ctx.fillRect(2, 2.2, 10, 1.8);
  } else {
    ctx.fillRect(4, -4, 8, 8);
  }

  // Windshield & cabin
  ctx.fillStyle = isGhost ? 'rgba(255,255,255,0.45)' : '#0F172A';
  ctx.beginPath();
  ctx.roundRect(-halfL * 0.34, -halfW * 0.62, L * 0.44, W * 0.62, 3);
  ctx.fill();

  // Spoiler / rollcage
  if (vis.spoiler !== 'none') {
    ctx.fillStyle = vis.spoiler === 'rollcage' ? '#CBD5E1' : '#020617';
    ctx.fillRect(-halfL - 1, -halfW + 1, 4.5, W - 2);
  }

  // Headlights & brake lights
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(halfL - 3, -halfW + 2.5, 2.5, 4);
  ctx.fillRect(halfL - 3, halfW - 6.5, 2.5, 4);
  ctx.fillStyle = car.speed < 80 || car.slowTimer > 0 ? '#FF1E42' : '#991B1B';
  ctx.fillRect(-halfL, -halfW + 2.5, 2.2, 4);
  ctx.fillRect(-halfL, halfW - 6.5, 2.2, 4);

  // Drift sparks behind rear tires
  if (!isGhost && car.drifting && car.driftTier > 0) {
    const sparkColor = SPARK_COLORS[car.driftTier] || SPARK_COLORS[1];
    ctx.fillStyle = sparkColor;
    for (let s = 0; s < 4; s++) {
      const jx = -halfL - 4 - ((s * 7 + Math.floor(opts.timeSec * 60)) % 14);
      const jy = (car.driftDir || 1) * (halfW - 2) + Math.sin(opts.timeSec * 30 + s) * 4;
      ctx.beginPath();
      ctx.arc(jx, jy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  // Overhead rank/name tag & player indicator
  if (!isGhost) {
    ctx.save();
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const label = car.isPlayer ? `P${car.rank || 1} YOU` : `P${car.rank || ''} ${car.name}`;
    ctx.fillStyle = car.isPlayer ? '#00E5FF' : 'rgba(248, 250, 252, 0.82)';
    ctx.fillText(label, car.x, car.y - 24);
    ctx.restore();
  }
}
