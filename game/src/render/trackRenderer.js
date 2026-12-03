import { createRng } from '../core/rng.js';

function traceClosedOffsetPath(ctx, points, offset) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const x = p.x + p.nx * offset;
    const y = p.y + p.ny * offset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawScenery(ctx, trackModel) {
  const pal = trackModel.palette;
  const pts = trackModel.points;
  const minClear = trackModel.width * 0.5 + trackModel.curbWidth + 55;
  const rng = createRng(trackModel.id);

  ctx.fillStyle = pal.terrain;
  ctx.fillRect(0, 0, 2600, 1900);

  // Subtle terrain texture grid / contours
  ctx.strokeStyle = pal.terrainAccent;
  ctx.lineWidth = 1.5;
  if (pal.scenery === 'city') {
    for (let x = 0; x < 2600; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 1900);
      ctx.stroke();
    }
    for (let y = 0; y < 1900; y += 80) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(2600, y);
      ctx.stroke();
    }
  } else {
    for (let i = 0; i < 24; i++) {
      ctx.beginPath();
      ctx.ellipse(rng.range(120, 2480), rng.range(120, 1780), rng.range(90, 260), rng.range(50, 150), rng.range(0, 3.14), 0, Math.PI * 2);
      ctx.fillStyle = pal.terrainAccent;
      ctx.globalAlpha = 0.25;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Place thematic off-track props safely away from asphalt
  for (let i = 0; i < 95; i++) {
    const x = rng.range(70, 2530);
    const y = rng.range(70, 1830);
    let near = false;
    for (let k = 0; k < pts.length; k += 4) {
      const dx = x - pts[k].x;
      const dy = y - pts[k].y;
      if (dx * dx + dy * dy < minClear * minClear) {
        near = true;
        break;
      }
    }
    if (near) continue;

    if (pal.scenery === 'city') {
      const w = rng.range(48, 125);
      const h = rng.range(48, 125);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(x - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = rng.chance(0.5) ? pal.accent : pal.secondary;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - w / 2 + 2, y - h / 2 + 2, w - 4, h - 4);
      ctx.globalAlpha = 1;
    } else if (pal.scenery === 'desert') {
      if (rng.chance(0.45)) {
        // Mesa rock
        ctx.fillStyle = '#A14624';
        ctx.beginPath();
        ctx.ellipse(x, y, rng.range(26, 56), rng.range(18, 38), rng.range(0, 3), 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Cactus
        ctx.fillStyle = '#15803D';
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(x - 10, y - 3, 20, 5);
      }
    } else {
      // Mountain pine cluster / cliff rocks
      ctx.fillStyle = '#064E3B';
      const r = rng.range(14, 28);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#10B981';
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(x - 3, y - 3, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

export function createTrackRenderer(trackModel) {
  const staticCanvas = document.createElement('canvas');
  staticCanvas.width = 2600;
  staticCanvas.height = 1900;
  const sctx = staticCanvas.getContext('2d');

  const skidCanvas = document.createElement('canvas');
  skidCanvas.width = 2600;
  skidCanvas.height = 1900;
  const kctx = skidCanvas.getContext('2d');

  const pal = trackModel.palette;
  const pts = trackModel.points;
  const halfW = trackModel.width * 0.5;
  const outerHalf = halfW + trackModel.curbWidth;

  drawScenery(sctx, trackModel);

  // Outer barrier shadow/rim
  traceClosedOffsetPath(sctx, pts, 0);
  sctx.lineJoin = 'round';
  sctx.lineCap = 'round';
  sctx.strokeStyle = '#020617';
  sctx.lineWidth = (outerHalf + 8) * 2;
  sctx.stroke();

  // Alternating curb blocks
  sctx.lineCap = 'butt';
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sctx.strokeStyle = Math.floor(i / 2) % 2 === 0 ? pal.curbA : pal.curbB;
    sctx.lineWidth = outerHalf * 2;
    sctx.beginPath();
    sctx.moveTo(a.x, a.y);
    sctx.lineTo(b.x, b.y);
    sctx.stroke();
  }

  // Main road surface
  traceClosedOffsetPath(sctx, pts, 0);
  sctx.strokeStyle = pal.road;
  sctx.lineWidth = trackModel.width;
  sctx.stroke();

  // Road edges
  sctx.strokeStyle = pal.roadEdge;
  sctx.lineWidth = 3;
  traceClosedOffsetPath(sctx, pts, -halfW + 3);
  sctx.stroke();
  traceClosedOffsetPath(sctx, pts, halfW - 3);
  sctx.stroke();

  // Dashed centerline
  sctx.save();
  sctx.setLineDash([22, 22]);
  sctx.strokeStyle = pal.centerline;
  sctx.lineWidth = 3;
  traceClosedOffsetPath(sctx, pts, 0);
  sctx.stroke();
  sctx.restore();

  // Roadside lamps / pylons
  for (let i = 0; i < pts.length; i += 14) {
    const p = pts[i];
    const side = (i / 14) % 2 === 0 ? 1 : -1;
    const lx = p.x + p.nx * (outerHalf + 18) * side;
    const ly = p.y + p.ny * (outerHalf + 18) * side;
    sctx.fillStyle = pal.scenery === 'mountain' ? '#F59E0B' : pal.accent;
    sctx.beginPath();
    sctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
    sctx.fill();
  }

  // Checkered start/finish line + gantry at s = 0
  const sf = trackModel.sampleAtS(0, 0);
  sctx.save();
  sctx.translate(sf.x, sf.y);
  sctx.rotate(sf.angle);
  const rows = 2;
  const cols = 10;
  const cellW = 10;
  const cellH = trackModel.width / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      sctx.fillStyle = (r + c) % 2 === 0 ? '#F8FAFC' : '#0F172A';
      sctx.fillRect(-cellW + r * cellW, -halfW + c * cellH, cellW, cellH);
    }
  }
  // Overhead start gantry bar
  sctx.fillStyle = pal.accent;
  sctx.fillRect(-4, -halfW - 10, 8, 12);
  sctx.fillRect(-4, halfW - 2, 8, 12);
  sctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  sctx.fillRect(-6, -halfW, 12, trackModel.width);
  sctx.strokeStyle = pal.accent;
  sctx.lineWidth = 2;
  sctx.strokeRect(-6, -halfW, 12, trackModel.width);
  sctx.restore();

  function addSkidmark(car) {
    if (!car || (!car.drifting && car.wallHitTimer <= 0)) return;
    const cos = Math.cos(car.angle + car.visualSlipAngle);
    const sin = Math.sin(car.angle + car.visualSlipAngle);
    const rx = -sin;
    const ry = cos;
    const bx = car.x - cos * 14;
    const by = car.y - sin * 14;
    kctx.fillStyle = car.driftTier >= 2 ? 'rgba(15, 23, 42, 0.48)' : 'rgba(15, 23, 42, 0.32)';
    kctx.beginPath();
    kctx.arc(bx + rx * 8, by + ry * 8, 2.8, 0, Math.PI * 2);
    kctx.arc(bx - rx * 8, by - ry * 8, 2.8, 0, Math.PI * 2);
    kctx.fill();
  }

  function drawPuddles(ctx, weather) {
    const puddles = trackModel.puddles || [];
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      if (p.rainOnly && weather !== 'rain') continue;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.radius, p.radius * 0.78, 0.3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
      ctx.stroke();
      ctx.restore();
    }
  }

  function draw(ctx, weather) {
    ctx.drawImage(staticCanvas, 0, 0);
    ctx.drawImage(skidCanvas, 0, 0);
    drawPuddles(ctx, weather);
  }

  return { draw, addSkidmark };
}
