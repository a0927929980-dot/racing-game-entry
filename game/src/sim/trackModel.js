import { angleDiff, clamp, dist, lerp, norm, sampleClosedSpline } from '../core/math.js';

export function createTrackModel(trackDef, lutCount = 400) {
  const dense = sampleClosedSpline(trackDef.controlPoints, 48);
  const denseCount = dense.length;
  const closeSegLen = dist(dense[denseCount - 1], dense[0]);
  const totalLength = dense[denseCount - 1].s + closeSegLen;
  const ds = totalLength / lutCount;

  const resampled = [];
  let denseIdx = 0;
  for (let i = 0; i < lutCount; i++) {
    const s = i * ds;
    while (dense[denseIdx + 1]?.s < s) denseIdx++;
    const a = dense[denseIdx];
    const b = dense[(denseIdx + 1) % denseCount];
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
    const ws = ((s % totalLength) + totalLength) % totalLength;
    const fIdx = ws / ds;
    const i0 = Math.floor(fIdx) % lutCount;
    const i1 = (i0 + 1) % lutCount;
    const t = fIdx - Math.floor(fIdx);
    const p0 = points[i0];
    const p1 = points[i1];

    const cx = lerp(p0.x, p1.x, t);
    const cy = lerp(p0.y, p1.y, t);
    const tan = norm({ x: lerp(p0.tx, p1.tx, t), y: lerp(p0.ty, p1.ty, t) });
    const nx = -tan.y;
    const ny = tan.x;
    return {
      x: cx + nx * d, y: cy + ny * d, tx: tan.x, ty: tan.y, nx, ny,
      angle: Math.atan2(tan.y, tan.x), width, curvature: lerp(p0.curvature, p1.curvature, t),
    };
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
      return {
        s: 0,
        d: 0,
        idx: 0,
        tangentAngle: points[0].angle,
        onTrack: false,
        onCurb: false,
        offTrack: true,
      };
    }

    const fallbackThreshSq = halfOuter * halfOuter;
    let res;
    if (Number.isInteger(hintIdx) && hintIdx >= 0 && hintIdx < lutCount) {
      const radius = local ? 5 : 30;
      const windowCount = radius * 2 + 1;
      res = scanSegments(x, y, hintIdx - radius, windowCount);
      if (!local && (
        res.distanceSq > fallbackThreshSq ||
        res.k === 0 ||
        res.k === windowCount - 1
      )) {
        res = scanSegments(x, y, 0, lutCount);
      }
    } else {
      res = scanSegments(x, y, 0, lutCount);
    }

    const a = points[res.seg];
    const b = points[(res.seg + 1) % lutCount];
    const tan0 = norm({
      x: lerp(a.tx, b.tx, res.t),
      y: lerp(a.ty, b.ty, res.t),
    });
    const nx0 = -tan0.y;
    const ny0 = tan0.x;
    let d = (x - res.px) * nx0 + (y - res.py) * ny0;
    let s = ((a.s + res.t * ds) % totalLength + totalLength) % totalLength;
    let tangentAngle = Math.atan2(tan0.y, tan0.x);
    let idx = res.seg;

    const halfW = width * 0.5;
    if (Math.abs(d) <= halfW + curbWidth * 1.5) {
      let bestAbsDotT = Infinity;
      let sCand = s;
      for (let iter = 0; iter < 16; iter++) {
        const c = sampleAtS(sCand, 0);
        const dx = x - c.x;
        const dy = y - c.y;
        const dCand = dx * c.nx + dy * c.ny;
        const dotT = dx * c.tx + dy * c.ty;
        const absDotT = Math.abs(dotT);
        if (absDotT > bestAbsDotT) {
          break;
        }
        bestAbsDotT = absDotT;
        s = sCand;
        d = dCand;
        tangentAngle = c.angle;
        idx = Math.floor(s / ds) % lutCount;
        if (absDotT < 1e-4) break;
        const denom = Math.max(0.1, 1 - c.curvature * dCand);
        const step = clamp(dotT / denom, -ds, ds);
        sCand = ((sCand + step) % totalLength + totalLength) % totalLength;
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
    ds, width, curbWidth, bounds, points, itemZones, puddles, project, sampleAtS };
}
