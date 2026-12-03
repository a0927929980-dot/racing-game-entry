export function drawMinimap(ctx, trackModel, racers, boxX, boxY, boxW, boxH) {
  if (!trackModel) return;
  const pts = trackModel.points;
  const b = trackModel.bounds;
  const pad = 14;
  const spanX = Math.max(1, b.maxX - b.minX);
  const spanY = Math.max(1, b.maxY - b.minY);
  const scale = Math.min((boxW - pad * 2) / spanX, (boxH - pad * 2) / spanY);
  const ox = boxX + (boxW - spanX * scale) * 0.5 - b.minX * scale;
  const oy = boxY + (boxH - spanY * scale) * 0.5 - b.minY * scale;

  ctx.save();
  ctx.fillStyle = 'rgba(9, 13, 24, 0.78)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 10);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    const px = ox + pts[i].x * scale;
    const py = oy + pts[i].y * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Start line tick
  const sf = pts[0];
  ctx.fillStyle = trackModel.palette.accent;
  ctx.fillRect(ox + sf.x * scale - 3, oy + sf.y * scale - 3, 6, 6);

  // Racers
  for (let i = 0; i < racers.length; i++) {
    const r = racers[i];
    const rx = ox + r.x * scale;
    const ry = oy + r.y * scale;
    ctx.beginPath();
    ctx.arc(rx, ry, r.isPlayer ? 4.8 : 3.2, 0, Math.PI * 2);
    ctx.fillStyle = r.isPlayer ? '#00E5FF' : '#F97316';
    ctx.fill();
    if (r.isPlayer) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
}
