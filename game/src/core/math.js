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

export function norm(v) {
  const l = Math.hypot(v.x, v.y);
  return l > 1e-9 ? { x: v.x / l, y: v.y / l } : { x: 0, y: 0 };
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
