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

function spline(a,b,c,d,t,tangent) {
  const t2=t*t;
  function axis(k) {
    const p=a[k],q=b[k],r=c[k],s=d[k];
    const linear=-p+r, square=2*p-5*q+4*r-s, cubic=-p+3*q-3*r+s;
    return .5*(tangent ? linear+2*square*t+3*cubic*t2 : 2*q+linear*t+square*t2+cubic*(t2*t));
  }
  return {x:axis('x'),y:axis('y')};
}
export const catmullRomPoint=(a,b,c,d,t)=>spline(a,b,c,d,t,false);
export const catmullRomTangent=(a,b,c,d,t)=>spline(a,b,c,d,t,true);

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
