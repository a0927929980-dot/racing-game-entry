export const TAU = Math.PI * 2;

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  if (edge1 === edge0) {
    return x < edge0 ? 0 : 1;
  }
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function vec2(x = 0, y = 0) {
  return { x, y };
}

export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(v, s) {
  return { x: v.x * s, y: v.y * s };
}

export function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}

export function cross(a, b) {
  return a.x * b.y - a.y * b.x;
}

export function lenSq(v) {
  return v.x * v.x + v.y * v.y;
}

export function len(v) {
  return Math.hypot(v.x, v.y);
}

export function norm(v) {
  const l = Math.hypot(v.x, v.y);
  return l > 1e-9 ? { x: v.x / l, y: v.y / l } : { x: 0, y: 0 };
}

export function distSq(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function wrapAngle(a) {
  let x = (((a + Math.PI) % TAU) + TAU) % TAU - Math.PI;
  if (x <= -Math.PI) x = Math.PI;
  return x === 0 ? 0 : x;
}

export function angleDiff(from, to) {
  return wrapAngle(to - from);
}

export function lerpAngle(from, to, t) {
  return wrapAngle(from + angleDiff(from, to) * t);
}

export function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (
      2 * p1.x +
      (-p0.x + p2.x) * t +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3
    ),
    y: 0.5 * (
      2 * p1.y +
      (-p0.y + p2.y) * t +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3
    ),
  };
}

export function catmullRomTangent(p0, p1, p2, p3, t) {
  const t2 = t * t;
  return {
    x: 0.5 * (
      (-p0.x + p2.x) +
      2 * (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t +
      3 * (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t2
    ),
    y: 0.5 * (
      (-p0.y + p2.y) +
      2 * (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t +
      3 * (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t2
    ),
  };
}

export function sampleClosedSpline(controlPoints, samplesPerSegment = 32) {
  if (!Array.isArray(controlPoints) || controlPoints.length < 3) {
    throw new RangeError('sampleClosedSpline requires at least 3 control points');
  }
  const m = controlPoints.length;
  const steps = Math.max(1, Math.floor(samplesPerSegment));
  const out = [];
  let s = 0;

  for (let i = 0; i < m; i++) {
    const p0 = controlPoints[(i - 1 + m) % m];
    const p1 = controlPoints[i];
    const p2 = controlPoints[(i + 1) % m];
    const p3 = controlPoints[(i + 2) % m];

    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const pt = catmullRomPoint(p0, p1, p2, p3, t);
      const tan = norm(catmullRomTangent(p0, p1, p2, p3, t));
      if (out.length > 0) {
        s += dist(out[out.length - 1], pt);
      }
      out.push({
        x: pt.x,
        y: pt.y,
        tx: tan.x,
        ty: tan.y,
        s,
      });
    }
  }
  return out;
}

function orient2d(p, q, r) {
  return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
}

function pointToSegmentDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function pointOnSegmentBox(p, a, b) {
  return (
    p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) &&
    p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)
  );
}

function pointNearSegment(p, a, b, eps) {
  if (orient2d(a, b, p) === 0 && pointOnSegmentBox(p, a, b)) {
    return true;
  }
  return pointToSegmentDist(p, a, b) <= eps;
}

export function segmentsIntersect(a1, a2, b1, b2, eps = 1e-9) {
  if (
    !Number.isFinite(a1?.x) || !Number.isFinite(a1?.y) ||
    !Number.isFinite(a2?.x) || !Number.isFinite(a2?.y) ||
    !Number.isFinite(b1?.x) || !Number.isFinite(b1?.y) ||
    !Number.isFinite(b2?.x) || !Number.isFinite(b2?.y) ||
    !Number.isFinite(eps) || eps < 0
  ) {
    return false;
  }

  if (
    Math.max(a1.x, a2.x) + eps < Math.min(b1.x, b2.x) ||
    Math.max(b1.x, b2.x) + eps < Math.min(a1.x, a2.x) ||
    Math.max(a1.y, a2.y) + eps < Math.min(b1.y, b2.y) ||
    Math.max(b1.y, b2.y) + eps < Math.min(a1.y, a2.y)
  ) {
    return false;
  }

  const lenA = Math.hypot(a2.x - a1.x, a2.y - a1.y);
  const lenB = Math.hypot(b2.x - b1.x, b2.y - b1.y);

  if (lenA <= eps || lenB <= eps) {
    return (
      pointNearSegment(a1, b1, b2, eps) ||
      pointNearSegment(a2, b1, b2, eps) ||
      pointNearSegment(b1, a1, a2, eps) ||
      pointNearSegment(b2, a1, a2, eps)
    );
  }

  const d1 = orient2d(a1, a2, b1) / lenA;
  const d2 = orient2d(a1, a2, b2) / lenA;
  const d3 = orient2d(b1, b2, a1) / lenB;
  const d4 = orient2d(b1, b2, a2) / lenB;

  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
      ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }

  if (Math.abs(d1) <= eps && pointNearSegment(b1, a1, a2, eps)) return true;
  if (Math.abs(d2) <= eps && pointNearSegment(b2, a1, a2, eps)) return true;
  if (Math.abs(d3) <= eps && pointNearSegment(a1, b1, b2, eps)) return true;
  if (Math.abs(d4) <= eps && pointNearSegment(a2, b1, b2, eps)) return true;

  return false;
}

export function polylineSelfIntersects(points, closed = true, eps = 1e-9) {
  const n = points.length;
  const segCount = closed ? n : n - 1;
  if (segCount < 3) return false;

  for (let i = 0; i < segCount; i++) {
    const a1 = points[i];
    const a2 = points[(i + 1) % n];
    for (let j = i + 2; j < segCount; j++) {
      if (closed && i === 0 && j === segCount - 1) continue;
      const b1 = points[j];
      const b2 = points[(j + 1) % n];
      if (segmentsIntersect(a1, a2, b1, b2, eps)) {
        return true;
      }
    }
  }
  return false;
}

export function polylinesIntersect(ptsA, ptsB, closedA = true, closedB = true, eps = 1e-9) {
  const countA = closedA ? ptsA.length : ptsA.length - 1;
  const countB = closedB ? ptsB.length : ptsB.length - 1;
  if (countA <= 0 || countB <= 0) return false;

  for (let i = 0; i < countA; i++) {
    const a1 = ptsA[i];
    const a2 = ptsA[(i + 1) % ptsA.length];
    for (let j = 0; j < countB; j++) {
      const b1 = ptsB[j];
      const b2 = ptsB[(j + 1) % ptsB.length];
      if (segmentsIntersect(a1, a2, b1, b2, eps)) {
        return true;
      }
    }
  }
  return false;
}
