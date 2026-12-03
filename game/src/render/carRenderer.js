import { getCarDef } from '../data/cars.js';
import { drawCarSilhouette } from './carSilhouettes.js';

const sprites = new Map();

function carSprite(def, braking) {
  const key = def.id + Number(braking);
  if (sprites.has(key)) return sprites.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 216;
  canvas.height = 136;
  const ctx = canvas.getContext('2d');
  ctx.translate(108, 68);
  ctx.scale(2, 2);
  drawCarSilhouette(ctx, def, { braking });
  sprites.set(key, canvas);
  return canvas;
}

export function drawCar(ctx, car, opts = {}) {
  const def = getCarDef(car.carDefId);
  const scale = def.visual.dimensions.length / 86;
  const sprite = carSprite(def, car.slowTimer > 0 || car.braking);
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle + (car.visualSlipAngle || 0));
  ctx.scale(scale, scale);
  if (opts.isGhost || car.phantomTimer > 0) ctx.globalAlpha = 0.49;
  ctx.fillStyle = '#07122177';
  ctx.beginPath();
  ctx.ellipse(1, 4, 45, 20, 0, 0, 2 * Math.PI);
  ctx.fill();
  ctx.drawImage(sprite, -54, -34, 108, 68);
  ctx.restore();
  if (!car.isPlayer || opts.isGhost) return;
  const offsets = [[0,-30], [0,35], [32,-12], [-32,-12]];
  const rivals = (opts.racers || []).filter(r => r !== car);
  const space = ([dx,dy]) => Math.min(...rivals.map(r => Math.hypot(car.x + dx - r.x, car.y + dy - r.y)));
  const [dx,dy] = offsets.find(offset => space(offset) > 31) || offsets.toSorted((a,b) => space(b) - space(a))[0];
  ctx.save();
  ctx.font = '800 10px system-ui';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#101b24';
  ctx.fillStyle = '#adfff1';
  ctx.strokeText('YOU', car.x + dx, car.y + dy);
  ctx.fillText('YOU', car.x + dx, car.y + dy);
  ctx.restore();
}
