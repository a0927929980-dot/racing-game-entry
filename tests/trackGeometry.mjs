import { clamp } from '../game/src/core/math.js';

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
