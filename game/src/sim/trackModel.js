import { angleDiff, clamp, dist, lerp, norm, sampleClosedSpline } from '../core/math.js';
import { namedCorners } from './namedCornersAndApex.js';
import { pitLane } from './tireWearAndPitStop.js';
import { circuitFeatures } from './slipstreamAndElevation.js';

export function createTrackModel(trackDef, lutCount = 400) {
  const dense = sampleClosedSpline(trackDef.controlPoints, 48);
  const totalLength = dense.at(-1).s + dist(dense.at(-1), dense[0]);
  const wrap = s => (s % totalLength + totalLength) % totalLength;
  const ds = totalLength / lutCount;

  const {width,curbWidth=14} = trackDef, half = width / 2, halfOuter = half + curbWidth;
  const points = [], indexAt = i => (i%lutCount + lutCount)%lutCount;
  let cursor = 0;
  for (let idx=0; idx<lutCount; idx++) {
    const s = idx*ds;
    while (dense[cursor+1]?.s < s) cursor++;
    const a=dense[cursor], b=dense[cursor+1] ?? dense[0];
    const span=(dense[cursor+1]?.s ?? totalLength) - a.s;
    const t=span>1e-9 ? clamp((s-a.s)/span,0,1) : 0;
    points.push({x:lerp(a.x,b.x,t), y:lerp(a.y,b.y,t), idx,s,width});
  }
  function basis(tx,ty) {
    return {tx,ty,nx:-ty,ny:tx,angle:Math.atan2(ty,tx)};
  }
  for (const p of points) {
    const prev=points[indexAt(p.idx-1)], next=points[indexAt(p.idx+1)];
    const tangent=norm({x:next.x-prev.x,y:next.y-prev.y});
    Object.assign(p,basis(tangent.x,tangent.y));
  }
  for (const p of points) p.curvature=angleDiff(points[indexAt(p.idx-1)].angle,points[indexAt(p.idx+1)].angle)/(2*ds);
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
    const a=points[index % lutCount], b=points[indexAt(index+1)], t=fraction%1;
    const tan = norm({ x: lerp(a.tx, b.tx, t), y: lerp(a.ty, b.ty, t) });
    return { x: lerp(a.x, b.x, t) - tan.y * d, y: lerp(a.y, b.y, t) + tan.x * d,
      ...basis(tan.x,tan.y),
      width, curvature: lerp(a.curvature, b.curvature, t) };
  }

  function scanSegments(x, y, startOffset, count) {
    let best = { distanceSq: Infinity };
    for (let k = 0; k < count; k++) {
      const seg = indexAt(startOffset+k);
      const a=points[seg], b=points[indexAt(seg+1)];
      const abx=b.x-a.x, aby=b.y-a.y;
      const abLenSq = abx * abx + aby * aby;
      const t = abLenSq > 1e-12
        ? clamp(((x - a.x) * abx + (y - a.y) * aby) / abLenSq, 0, 1)
        : 0;
      const px=a.x+abx*t, py=a.y+aby*t;
      const dSq=(x-px)**2 + (y-py)**2;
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
    if (Math.abs(d) <= half + curbWidth * 1.5) {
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
    return { s, d, idx, tangentAngle, onTrack: absD <= half,
      onCurb: absD > half && absD <= halfOuter, offTrack: absD > halfOuter };
  }

  const itemZones = (trackDef.itemZoneFractions ?? []).map((frac) => ({
    s: frac * totalLength,
    offsets: [-width * 0.28, 0, width * 0.28],
  }));

  const puddles = (trackDef.puddleSpecs ?? []).map((p) => {
    const s=p.sFraction*totalLength, d=p.dFraction*half, {x,y}=sampleAtS(s,d);
    return {s,d,x,y,radius:p.radius,rainOnly:!!p.rainOnly};
  });
  return { ...trackDef, maxDifficulty: trackDef.maxDifficulty ?? 5, totalLength,
    ds, width, curbWidth, bounds, points, itemZones, puddles, project, sampleAtS, corners: namedCorners(trackDef,totalLength,points),
    pitLane: pitLane(width,totalLength), ...circuitFeatures(trackDef, totalLength, points) };
}
