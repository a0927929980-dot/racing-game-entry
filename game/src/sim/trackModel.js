import { angleDiff, clamp, dist, lerp, norm, sampleClosedSpline } from '../core/math.js';

export function createTrackModel(trackDef, lutCount = 400) {
  const dense = sampleClosedSpline(trackDef.controlPoints, 48);
  const denseCount = dense.length;
  const closeSegLen = dist(dense[denseCount - 1], dense[0]);
  const totalLength = dense[denseCount - 1].s + closeSegLen;
  const ds = totalLength / lutCount;

  const cumS = new Float64Array(denseCount + 1);
  for (let i = 0; i < denseCount; i++) {
    cumS[i] = dense[i].s;
  }
  cumS[denseCount] = totalLength;

  const resampled = new Array(lutCount);
  let denseIdx = 0;
  for (let i = 0; i < lutCount; i++) {
    const targetS = i * ds;
    while (denseIdx + 1 < denseCount && cumS[denseIdx + 1] < targetS) {
      denseIdx++;
    }
    const a = dense[denseIdx];
    const b = dense[(denseIdx + 1) % denseCount];
    const sA = cumS[denseIdx];
    const sB = cumS[denseIdx + 1];
    const span = sB - sA;
    const t = span > 1e-9 ? clamp((targetS - sA) / span, 0, 1) : 0;
    resampled[i] = {
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      s: targetS,
    };
  }

  const width = trackDef.width;
  const curbWidth = trackDef.curbWidth ?? 14;
  const halfOuter = width * 0.5 + curbWidth;

  const points = new Array(lutCount);
  for (let i = 0; i < lutCount; i++) {
    const prev = resampled[(i - 1 + lutCount) % lutCount];
    const curr = resampled[i];
    const next = resampled[(i + 1) % lutCount];
    const tan = norm({ x: next.x - prev.x, y: next.y - prev.y });
    const nx = -tan.y;
    const ny = tan.x;
    const angle = Math.atan2(tan.y, tan.x);
    points[i] = {
      idx: i,
      x: curr.x,
      y: curr.y,
      tx: tan.x,
      ty: tan.y,
      nx,
      ny,
      angle,
      s: curr.s,
      width,
      curvature: 0,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < lutCount; i++) {
    const prev = points[(i - 1 + lutCount) % lutCount];
    const curr = points[i];
    const next = points[(i + 1) % lutCount];
    curr.curvature = angleDiff(prev.angle, next.angle) / (2 * ds);

    if (curr.x - halfOuter < minX) minX = curr.x - halfOuter;
    if (curr.y - halfOuter < minY) minY = curr.y - halfOuter;
    if (curr.x + halfOuter > maxX) maxX = curr.x + halfOuter;
    if (curr.y + halfOuter > maxY) maxY = curr.y + halfOuter;
  }

  const bounds = {
    minX,
    minY,
    maxX,
    maxY,
    worldWidth: 2600,
    worldHeight: 1900,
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
    const angle = Math.atan2(tan.y, tan.x);
    const w = lerp(p0.width, p1.width, t);
    const curvature = lerp(p0.curvature, p1.curvature, t);

    return {
      x: cx + nx * d,
      y: cy + ny * d,
      tx: tan.x,
      ty: tan.y,
      nx,
      ny,
      angle,
      width: w,
      curvature,
    };
  }

  function scanSegments(x, y, startOffset, count) {
    let bestSeg = 0;
    let bestLocalOffset = 0;
    let bestT = 0;
    let bestPx = points[0].x;
    let bestPy = points[0].y;
    let bestDistSq = Infinity;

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
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSeg = seg;
        bestLocalOffset = k;
        bestT = t;
        bestPx = px;
        bestPy = py;
      }
    }

    return { bestSeg, bestLocalOffset, bestT, bestPx, bestPy, bestDistSq };
  }

  function project(x, y, hintIdx = null) {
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
      const windowCount = 61;
      res = scanSegments(x, y, hintIdx - 30, windowCount);
      if (
        res.bestDistSq > fallbackThreshSq ||
        res.bestLocalOffset === 0 ||
        res.bestLocalOffset === windowCount - 1
      ) {
        res = scanSegments(x, y, 0, lutCount);
      }
    } else {
      res = scanSegments(x, y, 0, lutCount);
    }

    const a = points[res.bestSeg];
    const b = points[(res.bestSeg + 1) % lutCount];
    const tan0 = norm({
      x: lerp(a.tx, b.tx, res.bestT),
      y: lerp(a.ty, b.ty, res.bestT),
    });
    const nx0 = -tan0.y;
    const ny0 = tan0.x;
    let d = (x - res.bestPx) * nx0 + (y - res.bestPy) * ny0;
    let s = ((a.s + res.bestT * ds) % totalLength + totalLength) % totalLength;
    let tangentAngle = Math.atan2(tan0.y, tan0.x);
    let idx = res.bestSeg;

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
    const onTrack = absD <= halfW;
    const onCurb = absD > halfW && absD <= halfW + curbWidth;
    const offTrack = absD > halfW + curbWidth;

    return {
      s,
      d,
      idx,
      tangentAngle,
      onTrack,
      onCurb,
      offTrack,
    };
  }

  const itemZones = (trackDef.itemZoneFractions ?? []).map((frac) => ({
    s: frac * totalLength,
    offsets: [-width * 0.28, 0, width * 0.28],
  }));

  const puddles = (trackDef.puddleSpecs ?? []).map((p) => {
    const s = p.sFraction * totalLength;
    const d = p.dFraction * (width * 0.5);
    const pt = sampleAtS(s, d);
    return {
      s,
      d,
      radius: p.radius,
      rainOnly: Boolean(p.rainOnly),
      x: pt.x,
      y: pt.y,
    };
  });

  return {
    id: trackDef.id,
    name: trackDef.name,
    nameEn: trackDef.nameEn,
    difficulty: trackDef.difficulty,
    maxDifficulty: trackDef.maxDifficulty ?? 5,
    difficultyLabel: trackDef.difficultyLabel,
    palette: trackDef.palette,
    defaultWeather: trackDef.defaultWeather,
    surfaceGrip: trackDef.surfaceGrip,
    offroadGrip: trackDef.offroadGrip,
    offroadDrag: trackDef.offroadDrag,
    totalLength,
    ds,
    width,
    curbWidth,
    bounds,
    points,
    itemZones,
    puddles,
    project,
    sampleAtS,
  };
}
