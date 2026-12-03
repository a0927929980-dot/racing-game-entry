import { clamp, lerp, lerpAngle } from '../core/math.js';

const SECTOR_COUNT = 4;
const trackerStateMap = new WeakMap();

function normalizeS(s, totalLength) {
  let ws = ((s % totalLength) + totalLength) % totalLength;
  if (ws === 0) ws = 0;
  return ws;
}

export function getSectorIndex(s, totalLength) {
  if (!Number.isFinite(s) || !Number.isFinite(totalLength) || totalLength <= 0) {
    return 0;
  }
  const ws = normalizeS(s, totalLength);
  return Math.min(SECTOR_COUNT - 1, Math.max(0, Math.floor((ws / totalLength) * SECTOR_COUNT)));
}

function normalizeTotalLaps(totalLaps) {
  if (totalLaps === Infinity) return Infinity;
  if (!Number.isFinite(totalLaps) || totalLaps <= 0) return 3;
  return Math.max(1, Math.floor(totalLaps));
}

function sanitizeCarLapFields(car) {
  if (!Number.isInteger(car.lap) || car.lap < 1) car.lap = 1;
  if (!Number.isInteger(car.maxSector) || car.maxSector < 0 || car.maxSector > 3) car.maxSector = 0;
  if (!Number.isFinite(car.lapStartTime) || car.lapStartTime < 0) car.lapStartTime = 0;
  if (!Array.isArray(car.lapTimes)) car.lapTimes = [];
  if (car.bestLapMs !== null && (!Number.isFinite(car.bestLapMs) || car.bestLapMs < 0)) {
    car.bestLapMs = null;
  }
  if (typeof car.finished !== 'boolean') car.finished = false;
  if (car.finishTimeMs !== null && (!Number.isFinite(car.finishTimeMs) || car.finishTimeMs < 0)) {
    car.finishTimeMs = null;
  }
  if (!Number.isFinite(car.totalProgress)) car.totalProgress = 0;
}

export function rankRacers(racers) {
  if (!Array.isArray(racers) || racers.length === 0) return [];
  const indexed = [];
  for (let i = 0; i < racers.length; i++) {
    const r = racers[i];
    if (r !== null && typeof r === 'object') {
      indexed.push({ racer: r, idx: i });
    }
  }
  indexed.sort((a, b) => {
    const ra = a.racer;
    const rb = b.racer;
    const aFin = Boolean(ra.finished);
    const bFin = Boolean(rb.finished);
    if (aFin !== bFin) return aFin ? -1 : 1;
    if (aFin && bFin) {
      const ta = Number.isFinite(ra.finishTimeMs) ? ra.finishTimeMs : Infinity;
      const tb = Number.isFinite(rb.finishTimeMs) ? rb.finishTimeMs : Infinity;
      if (ta !== tb) return ta - tb;
    }
    const pa = Number.isFinite(ra.totalProgress) ? ra.totalProgress : -Infinity;
    const pb = Number.isFinite(rb.totalProgress) ? rb.totalProgress : -Infinity;
    if (pa !== pb) return pb - pa;
    return a.idx - b.idx;
  });

  const sorted = new Array(indexed.length);
  for (let i = 0; i < indexed.length; i++) {
    const racer = indexed[i].racer;
    racer.rank = i + 1;
    sorted[i] = racer;
  }
  return sorted;
}

export function stepLapTracking(racers, trackModel, elapsedMs, totalLaps = 3, ghostRecorder = null) {
  if (!Array.isArray(racers) || racers.length === 0) return [];
  const totalLength = trackModel?.totalLength;
  if (!Number.isFinite(totalLength) || totalLength <= 0) {
    return rankRacers(racers);
  }

  const safeTotalLaps = normalizeTotalLaps(totalLaps);
  const rawElapsed = Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : 0;
  const quarterLen = totalLength * 0.25;
  const sector3Start = totalLength * 0.75;
  const halfLen = totalLength * 0.5;

  let ghostCandidate = null;
  let firstValidRacer = null;
  for (let i = 0; i < racers.length; i++) {
    const r = racers[i];
    if (r !== null && typeof r === 'object') {
      if (!firstValidRacer) firstValidRacer = r;
      if (r.isPlayer) {
        ghostCandidate = r;
        break;
      }
    }
  }
  if (!ghostCandidate) ghostCandidate = firstValidRacer;
  let ghostJustFinished = false;

  for (let i = 0; i < racers.length; i++) {
    const car = racers[i];
    if (car === null || typeof car !== 'object') continue;

    sanitizeCarLapFields(car);

    if (!Number.isFinite(car.s)) continue;
    const ws = normalizeS(car.s, totalLength);
    const sector = getSectorIndex(ws, totalLength);

    let state = trackerStateMap.get(car);
    const wasReset =
      state &&
      car.lap === 1 &&
      car.maxSector === 0 &&
      car.lapTimes.length === 0 &&
      !car.finished &&
      (state.lastLap > 1 || state.lastLapCount > 0 || rawElapsed < state.prevElapsedMs);

    if (!state || wasReset) {
      const isPreStart = ws >= sector3Start && car.lap === 1 && car.maxSector === 0 && car.lapTimes.length === 0;
      state = {
        prevS: ws,
        prevElapsedMs: rawElapsed,
        preStart: isPreStart,
        behindLaps: isPreStart ? 1 : 0,
        lastLap: car.lap,
        lastLapCount: car.lapTimes.length,
      };
      trackerStateMap.set(car, state);
    }

    const safeElapsedMs = Math.max(state.prevElapsedMs, rawElapsed);

    if (car.finished) {
      if (Number.isFinite(safeTotalLaps)) {
        car.totalProgress = Math.max(car.totalProgress, safeTotalLaps * totalLength);
      }
      state.prevS = ws;
      state.prevElapsedMs = safeElapsedMs;
      state.lastLap = car.lap;
      state.lastLapCount = car.lapTimes.length;
      continue;
    }

    const forwardDist = (ws - state.prevS + totalLength) % totalLength;
    const backwardDist = (state.prevS - ws + totalLength) % totalLength;
    const crossedFinishForward =
      state.prevS >= sector3Start && ws < halfLen && forwardDist > 0 && forwardDist < halfLen;
    const crossedFinishBackward =
      state.prevS < halfLen && ws >= sector3Start && backwardDist > 0 && backwardDist < halfLen;

    if (crossedFinishBackward) {
      state.behindLaps += 1;
    } else if (state.preStart) {
      if (crossedFinishForward) {
        state.behindLaps = Math.max(0, state.behindLaps - 1);
        if (state.behindLaps === 0) {
          state.preStart = false;
          car.maxSector = sector === 1 ? 1 : 0;
        }
      }
    } else if (crossedFinishForward) {
      if (state.behindLaps > 0) {
        state.behindLaps -= 1;
      } else if (car.maxSector === 3) {
        const distBefore = totalLength - state.prevS;
        const stepDist = distBefore + ws;
        const alpha =
          stepDist > 1e-9 && safeElapsedMs > state.prevElapsedMs
            ? clamp(distBefore / stepDist, 0, 1)
            : 1;
        const crossTimeMs = lerp(state.prevElapsedMs, safeElapsedMs, alpha);
        const lapDurationMs = Math.max(0, crossTimeMs - car.lapStartTime);

        car.lapTimes.push(lapDurationMs);
        car.bestLapMs = Number.isFinite(car.bestLapMs)
          ? Math.min(car.bestLapMs, lapDurationMs)
          : lapDurationMs;
        car.lapStartTime = crossTimeMs;

        if (Number.isFinite(safeTotalLaps) && car.lapTimes.length >= safeTotalLaps) {
          car.finished = true;
          car.finishTimeMs = crossTimeMs;
          car.lap = safeTotalLaps;
          car.maxSector = 0;
          car.totalProgress = safeTotalLaps * totalLength;
          if (car === ghostCandidate) {
            ghostJustFinished = true;
          }
        } else {
          car.lap += 1;
          car.maxSector = sector === 1 ? 1 : 0;
        }
      }
    } else if (
      state.behindLaps === 0 &&
      sector === car.maxSector + 1 &&
      forwardDist > 0 &&
      forwardDist < halfLen
    ) {
      car.maxSector = sector;
    }

    if (!car.finished) {
      let effectiveS = ws;
      if (state.behindLaps > 0) {
        effectiveS = ws - state.behindLaps * totalLength;
      } else if (car.maxSector < 3) {
        const maxValidS = (car.maxSector + 1) * quarterLen - 1e-3;
        if (effectiveS > maxValidS) {
          effectiveS = maxValidS;
        }
      }
      car.totalProgress = (car.lap - 1) * totalLength + effectiveS;
    }

    state.prevS = ws;
    state.prevElapsedMs = safeElapsedMs;
    state.lastLap = car.lap;
    state.lastLapCount = car.lapTimes.length;
  }

  if (ghostRecorder && typeof ghostRecorder.record === 'function') {
    if (ghostCandidate && (!ghostCandidate.finished || ghostJustFinished)) {
      ghostRecorder.record(ghostCandidate, rawElapsed);
    }
  }

  return rankRacers(racers);
}

export function sampleGhostAtTime(ghostFrames, timeMs, totalLength = null) {
  if (!Array.isArray(ghostFrames) || ghostFrames.length === 0 || !Number.isFinite(timeMs)) {
    return null;
  }
  const first = ghostFrames[0];
  if (!first || !Number.isFinite(first.t) || !Number.isFinite(first.x) || !Number.isFinite(first.y)) {
    return null;
  }
  if (timeMs <= first.t || ghostFrames.length === 1) {
    return {
      t: timeMs,
      x: first.x,
      y: first.y,
      angle: Number.isFinite(first.angle) ? first.angle : 0,
      s: Number.isFinite(first.s) ? first.s : 0,
      lap: Number.isInteger(first.lap) ? first.lap : 1,
      speed: Number.isFinite(first.speed) ? first.speed : 0,
      finished: ghostFrames.length === 1 && timeMs >= first.t,
    };
  }

  const last = ghostFrames[ghostFrames.length - 1];
  if (!last || !Number.isFinite(last.t)) return null;
  if (timeMs >= last.t) {
    return {
      t: timeMs,
      x: Number.isFinite(last.x) ? last.x : first.x,
      y: Number.isFinite(last.y) ? last.y : first.y,
      angle: Number.isFinite(last.angle) ? last.angle : 0,
      s: Number.isFinite(last.s) ? last.s : 0,
      lap: Number.isInteger(last.lap) ? last.lap : 1,
      speed: Number.isFinite(last.speed) ? last.speed : 0,
      finished: true,
    };
  }

  let lo = 0;
  let hi = ghostFrames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (ghostFrames[mid].t <= timeMs) lo = mid;
    else hi = mid;
  }

  const a = ghostFrames[lo];
  const b = ghostFrames[hi];
  if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(b.x) || !Number.isFinite(b.y)) {
    return null;
  }

  const span = b.t - a.t;
  const u = span > 1e-9 ? clamp((timeMs - a.t) / span, 0, 1) : 0;

  let interpS = lerp(Number.isFinite(a.s) ? a.s : 0, Number.isFinite(b.s) ? b.s : 0, u);
  if (Number.isFinite(totalLength) && totalLength > 0 && Number.isFinite(a.s) && Number.isFinite(b.s)) {
    let bS = b.s;
    if (a.s - b.s > totalLength * 0.5) bS += totalLength;
    else if (b.s - a.s > totalLength * 0.5) bS -= totalLength;
    interpS = normalizeS(lerp(a.s, bS, u), totalLength);
  }

  return {
    t: timeMs,
    x: lerp(a.x, b.x, u),
    y: lerp(a.y, b.y, u),
    angle: lerpAngle(Number.isFinite(a.angle) ? a.angle : 0, Number.isFinite(b.angle) ? b.angle : 0, u),
    s: interpS,
    lap: u < 1 ? (a.lap ?? 1) : (b.lap ?? a.lap ?? 1),
    speed: lerp(Number.isFinite(a.speed) ? a.speed : 0, Number.isFinite(b.speed) ? b.speed : 0, u),
    finished: false,
  };
}

export function createGhostRecorder(options = {}) {
  const sampleIntervalMs =
    Number.isFinite(options?.sampleIntervalMs) && options.sampleIntervalMs > 0
      ? options.sampleIntervalMs
      : 50;
  const maxFrames =
    Number.isInteger(options?.maxFrames) && options.maxFrames > 0 ? options.maxFrames : 36000;

  const frames = [];
  let lastSampleTime = -Infinity;

  function record(car, elapsedMs) {
    if (
      car === null ||
      typeof car !== 'object' ||
      !Number.isFinite(elapsedMs) ||
      elapsedMs < 0 ||
      !Number.isFinite(car.x) ||
      !Number.isFinite(car.y)
    ) {
      return false;
    }
    if (elapsedMs < lastSampleTime) return false;
    if (frames.length >= maxFrames && !car.finished) return false;

    const shouldRecord =
      frames.length === 0 ||
      elapsedMs - lastSampleTime >= sampleIntervalMs ||
      Boolean(car.finished);
    if (!shouldRecord) return false;

    const frame = {
      t: elapsedMs,
      x: car.x,
      y: car.y,
      angle: Number.isFinite(car.angle) ? car.angle : 0,
      s: Number.isFinite(car.s) ? car.s : 0,
      lap: Number.isInteger(car.lap) ? car.lap : 1,
      speed: Number.isFinite(car.speed) ? car.speed : 0,
    };

    if (frames.length > 0 && frames[frames.length - 1].t === elapsedMs) {
      frames[frames.length - 1] = frame;
    } else if (frames.length < maxFrames) {
      frames.push(frame);
    } else if (car.finished) {
      frames[frames.length - 1] = frame;
    } else {
      return false;
    }
    lastSampleTime = elapsedMs;
    return true;
  }

  function getFrames() {
    return frames.slice();
  }

  function reset() {
    frames.length = 0;
    lastSampleTime = -Infinity;
  }

  function sampleAt(timeMs, totalLength = null) {
    return sampleGhostAtTime(frames, timeMs, totalLength);
  }

  return { record, getFrames, reset, sampleAt };
}
