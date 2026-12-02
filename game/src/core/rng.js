export function normalizeSeed(seed) {
  if (typeof seed === 'string') {
    let h = 0x811c9dc5;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }
  if (Number.isFinite(seed)) {
    return seed >>> 0;
  }
  return 0x6d2b79f5;
}

export function createRng(seed = 1) {
  let state = normalizeSeed(seed);

  function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function range(min, max) {
    return min + next() * (max - min);
  }

  function int(min, maxInclusive) {
    if (!Number.isFinite(min) || !Number.isFinite(maxInclusive) || maxInclusive < min) {
      throw new RangeError('int(min, maxInclusive) requires finite bounds with maxInclusive >= min');
    }
    const lo = Math.ceil(min);
    const hi = Math.floor(maxInclusive);
    if (hi < lo) {
      throw new RangeError('int(min, maxInclusive) has empty integer range');
    }
    return Math.min(hi, Math.floor(lo + next() * (hi - lo + 1)));
  }

  function pick(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return undefined;
    return arr[Math.floor(next() * arr.length)];
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function chance(p) {
    return next() < p;
  }

  function fork(salt = 0) {
    return createRng((state ^ normalizeSeed(salt)) >>> 0);
  }

  return {
    next,
    range,
    int,
    pick,
    shuffle,
    chance,
    fork,
  };
}
