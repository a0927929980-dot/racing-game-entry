import { getCarDef } from '../data/cars.js';

export function drawCircuitPlan(ctx, track, x, y, w, h, racers = null) {
  const { minX, minY, maxX, maxY } = track.bounds;
  const scale = Math.min((w - 24) / (maxX - minX), (h - 19) / (maxY - minY));
  const ox = x + (w - (minX + maxX) * scale) / 2;
  const oy = y + (h - (minY + maxY) * scale) / 2;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  ctx.beginPath();
  for (const p of track.points) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = racers ? '#536d78' : track.palette.curbA;
  ctx.lineWidth = racers ? 5 / scale : 152;
  ctx.stroke();
  ctx.strokeStyle = racers ? '#e3eeed' : track.palette.road;
  ctx.lineWidth = racers ? 2 / scale : 85;
  ctx.stroke();
  ctx.restore();

  const start = track.points[0];
  const sx = ox + start.x * scale, sy = oy + start.y * scale;
  const tile = racers ? 2.2 : 3;
  ctx.fillStyle = '#101922';
  ctx.fillRect(sx - 1, sy - 5 * tile, tile * 4 + 2, tile * 3 + 2);
  ctx.fillRect(sx - 1, sy - 5 * tile, 2, 5 * tile);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) {
    ctx.fillStyle = (row + col) % 2 ? '#101922' : '#fffceb';
    ctx.fillRect(sx + col * tile, sy - 5 * tile + 1 + row * tile, tile, tile);
  }
  if (!racers) return;
  for (const car of racers.toSorted((a,b) => Number(a.isPlayer) - Number(b.isPlayer))) {
    ctx.beginPath();
    ctx.arc(ox + scale * car.x, oy + scale * car.y, car.isPlayer ? 4.2 : 3.1, 0, Math.PI * 2);
    ctx.fillStyle = getCarDef(car.carDefId).visual.primaryColor;
    ctx.fill();
    ctx.strokeStyle = car.isPlayer ? '#fffbe9' : '#14202a';
    ctx.lineWidth = car.isPlayer ? 1.7 : 0.8;
    ctx.stroke();
  }
}

export function drawMinimap(ctx, model, racers, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = '#101d27ec';
  ctx.strokeStyle = '#53636e';
  ctx.lineWidth = 1;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  drawCircuitPlan(ctx, model, x, y, w, h, racers);
  ctx.restore();
}
