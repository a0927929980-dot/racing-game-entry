import { angleDiff, clamp, dist, lerp, norm, sampleClosedSpline } from '../core/math.js';
import { circuitFeatures } from './slipstreamAndElevation.js';

export function createTrackModel(trackDef, lutCount = 400) {
  const dense = sampleClosedSpline(trackDef.controlPoints, 48);
  const totalLength = dense.at(-1).s + dist(dense.at(-1), dense[0]);
  const wrap = s => (s % totalLength + totalLength) % totalLength;
  const ds = totalLength / lutCount;

  const resampled = [];
  let denseIdx = 0;
  for (let i = 0; i < lutCount; i++) {
    const s = i * ds;
    while (dense[denseIdx + 1]?.s < s) denseIdx++;
    const a = dense[denseIdx];
    const b = dense[denseIdx + 1] ?? dense[0];
    const span = (dense[denseIdx + 1]?.s ?? totalLength) - a.s;
    const t = span > 1e-9 ? clamp((s - a.s) / span, 0, 1) : 0;
    resampled.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s });
  }

  const width = trackDef.width;
  const curbWidth = trackDef.curbWidth ?? 14;
  const halfOuter = width * 0.5 + curbWidth;

  const points = resampled.map((p, idx) => {
    const prev = resampled[(idx - 1 + lutCount) % lutCount];
    const next = resampled[(idx + 1) % lutCount];
    const { x: tx, y: ty } = norm({ x: next.x - prev.x, y: next.y - prev.y });
    return { ...p, idx, tx, ty, nx: -ty, ny: tx, angle: Math.atan2(ty, tx), width };
  });
  for (const point of points) {
    const prev = points[(point.idx - 1 + lutCount) % lutCount];
    const next = points[(point.idx + 1) % lutCount];
    point.curvature = angleDiff(prev.angle, next.angle) / (2 * ds);
  }
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const bounds = {
    minX: Math.min(...xs) - halfOuter, maxX: Math.max(...xs) + halfOuter,
    minY: Math.min(...ys) - halfOuter, maxY: Math.max(...ys) + halfOuter,
    worldWidth: 2600, worldHeight: 1900,
  };

  function sampleAtS(s, d = 0) {
    if (!Number.isFinite(s)) s = 0;
    if (!Number.isFinite(d)) d = 0;
    const fraction = wrap(s) / ds, index = Math.floor(fraction);
    const a = points[index % lutCount], b = points[(index + 1) % lutCount], t = fraction % 1;
    const tan = norm({ x: lerp(a.tx, b.tx, t), y: lerp(a.ty, b.ty, t) });
    return { x: lerp(a.x, b.x, t) - tan.y * d, y: lerp(a.y, b.y, t) + tan.x * d,
      tx: tan.x, ty: tan.y, nx: -tan.y, ny: tan.x, angle: Math.atan2(tan.y, tan.x),
      width, curvature: lerp(a.curvature, b.curvature, t) };
  }

  function scanSegments(x, y, startOffset, count) {
    let best = { distanceSq: Infinity };
    for (let k = 0; k < count; k++) {
      const seg = (((startOffset + k) % lutCount) + lutCount) % lutCount;
      const a = points[seg];
      const b = points[(seg + 1) % lutCount];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abLenSq = abx * abx + aby * aby;
      const t = abLenSq > 1e-12
        ? clamp(((x - a.x) * abx + (y - a.y) * aby) / abLenSq, 0, 1)
        : 0;
      const px = a.x + abx * t;
      const py = a.y + aby * t;
      const dx = x - px;
      const dy = y - py;
      const dSq = dx * dx + dy * dy;
      if (dSq < best.distanceSq) best = { seg, k, t, px, py, distanceSq: dSq };
    }
    return best;
  }

  function project(x, y, hintIdx = null, local = false) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { s: 0, d: 0, idx: 0, tangentAngle: points[0].angle, onTrack: false, onCurb: false, offTrack: true };
    }
    let hit;
    if (Number.isInteger(hintIdx) && hintIdx >= 0 && hintIdx < lutCount) {
      const radius = local ? 5 : 30;
      hit = scanSegments(x, y, hintIdx - radius, radius * 2 + 1);
      if (!local && (hit.distanceSq > halfOuter ** 2 || hit.k === 0 || hit.k === radius * 2)) hit = null;
    }
    hit ??= scanSegments(x, y, 0, lutCount);
    let s = wrap(points[hit.seg].s + hit.t * ds), center = sampleAtS(s);
    let d = (x - hit.px) * center.nx + (y - hit.py) * center.ny;
    let idx = hit.seg, tangentAngle = center.angle;
    const halfW = width * 0.5;
    if (Math.abs(d) <= halfW + curbWidth * 1.5) {
      let candidate = s, best = Infinity;
      for (let iter = 0; iter < 16; iter++) {
        const dx = x - center.x, dy = y - center.y;
        const residual = dx * center.tx + dy * center.ty;
        if (Math.abs(residual) > best) break;
        best = Math.abs(residual);
        s = candidate;
        d = dx * center.nx + dy * center.ny;
        idx = Math.floor(s / ds) % lutCount;
        tangentAngle = center.angle;
        if (best < 1e-4) break;
        const step = residual / Math.max(0.1, 1 - center.curvature * d);
        candidate = wrap(candidate + clamp(step, -ds, ds));
        center = sampleAtS(candidate);
      }
    }

    const absD = Math.abs(d);
    return { s, d, idx, tangentAngle, onTrack: absD <= halfW,
      onCurb: absD > halfW && absD <= halfOuter, offTrack: absD > halfOuter };
  }

  const itemZones = (trackDef.itemZoneFractions ?? []).map((frac) => ({
    s: frac * totalLength,
    offsets: [-width * 0.28, 0, width * 0.28],
  }));

  const puddles = (trackDef.puddleSpecs ?? []).map((p) => {
    const s = p.sFraction * totalLength;
    const d = p.dFraction * (width * 0.5);
    const pt = sampleAtS(s, d);
    return { s, d, radius: p.radius, rainOnly: Boolean(p.rainOnly), x: pt.x, y: pt.y };
  });
  return { ...trackDef, maxDifficulty: trackDef.maxDifficulty ?? 5, totalLength,
    ds, width, curbWidth, bounds, points, itemZones, puddles, project, sampleAtS, ...circuitFeatures(trackDef, totalLength, points) };
}
