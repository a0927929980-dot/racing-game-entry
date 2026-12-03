import { clamp, lerp, lerpAngle } from '../core/math.js';

const timing = new WeakMap();

function wrap(s, length) {
  return ((s % length) + length) % length;
}

export function getSectorIndex(s, length) {
  return Number.isFinite(s) && length > 0 ? Math.floor(4 * wrap(s, length) / length) : 0;
}

export function rankRacers(racers) {
  const ordered = Array.isArray(racers) ? racers.filter(car => car && typeof car === 'object') : [];
  ordered.sort((a, b) => {
    if (!!a.finished !== !!b.finished) return a.finished ? -1 : 1;
    if (a.finished && a.finishTimeMs !== b.finishTimeMs) return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
    return (b.totalProgress ?? -Infinity) - (a.totalProgress ?? -Infinity);
  });
  ordered.forEach((car, index) => { car.rank = index + 1; });
  return ordered;
}

export function stepLapTracking(racers, track, elapsedMs, totalLaps = 3, recorder = null) {
  const length = track?.totalLength;
  if (!Array.isArray(racers) || !Number.isFinite(length) || length <= 0) return rankRacers(racers);
  const laps = totalLaps === Infinity || (Number.isInteger(totalLaps) && totalLaps > 0) ? totalLaps : 3;
  const now = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const ghost = racers.find(car => car?.isPlayer) || racers.find(Boolean);
  const wasFinished = ghost?.finished;
  for (const car of racers) {
    if (!car || typeof car !== 'object') continue;
    if (!Number.isFinite(car.totalProgress)) car.totalProgress = 0;
    if (car.finished || !Number.isFinite(car.s)) continue;
    if (!Number.isInteger(car.lap) || car.lap < 1) car.lap = 1;
    if (!Number.isInteger(car.maxSector)) car.maxSector = 0;
    if (!Array.isArray(car.lapTimes)) car.lapTimes = [];
    if (!Number.isFinite(car.lapStartTime)) car.lapStartTime = 0;
    const s = wrap(car.s, length);
    const sector = getSectorIndex(s, length);
    let prev = timing.get(car);
    if (!prev || (car.lap === 1 && !car.lapTimes.length && (now < prev.t || prev.lap > 1))) {
      prev = { s, t: now, behind: sector === 3 && car.maxSector === 0 && car.lap === 1 ? 1 : 0, lap: car.lap };
      timing.set(car, prev);
    }
    const t = Math.max(prev.t, now);
    const delta = s - prev.s;
    const crossed = prev.s >= length * 0.75 && delta < -length * 0.5;
    if (s >= length * 0.75 && delta > length * 0.5) {
      prev.behind++;
    } else if (crossed) {
      if (prev.behind > 0) prev.behind--;
      else if (car.maxSector === 3) {
        const crossing = lerp(prev.t, t, (length - prev.s) / (length + delta));
        const lapMs = crossing - car.lapStartTime;
        car.lapTimes.push(lapMs);
        car.bestLapMs = Math.min(car.bestLapMs ?? Infinity, lapMs);
        car.lapStartTime = crossing;
        car.maxSector = sector === 1 ? 1 : 0;
        if (car.lapTimes.length === laps) {
          car.finishTimeMs = crossing;
          car.finished = true;
        } else car.lap++;
      }
    } else if (prev.behind === 0 && sector === car.maxSector + 1 && delta > 0 && delta < length / 2) {
      car.maxSector = sector;
    }
    const validS = prev.behind ? s - prev.behind * length : Math.min(s, (car.maxSector + 1) * length / 4 - 0.001);
    car.totalProgress = car.finished ? laps * length : (car.lap - 1) * length + validS;
    prev.s = s;
    prev.t = t;
    prev.lap = car.lap;
  }
  if (recorder && ghost && !wasFinished) recorder.record(ghost, now);
  return rankRacers(racers);
}

function ghostFrame(car, t) {
  return { t, x: car.x, y: car.y, angle: car.angle || 0, s: car.s || 0, lap: car.lap || 1, speed: car.speed || 0,
    d: car.d || 0, air: car.air ?? Math.max(0, (car.z ?? 0) - (car.groundZ ?? 0)) };
}

export function sampleGhostAtTime(frames, t, length = null) {
  if (!Array.isArray(frames) || !frames.length || !Number.isFinite(t)) return null;
  const first = frames[0];
  const last = frames.at(-1);
  if (!Number.isFinite(first?.x) || !Number.isFinite(first?.y) || !Number.isFinite(last?.t)) return null;
  if (frames.length === 1 || t <= first.t || t >= last.t) {
    return { ...ghostFrame(t <= first.t ? first : last, t), finished: t >= last.t };
  }
  let low = 0;
  let high = frames.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (frames[mid].t <= t) low = mid;
    else high = mid;
  }
  const a = frames[low];
  const b = frames[high];
  if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) return null;
  const u = clamp((t - a.t) / (b.t - a.t || 1), 0, 1);
  let deltaS = (b.s || 0) - (a.s || 0);
  if (length > 0) deltaS = wrap(deltaS + length / 2, length) - length / 2;
  const s = (a.s || 0) + deltaS * u;
  return {
    t, x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), angle: lerpAngle(a.angle || 0, b.angle || 0, u),
    d: lerp(a.d || 0, b.d || 0, u), air: lerp(a.air || 0, b.air || 0, u),
    s: length > 0 ? wrap(s, length) : s, lap: a.lap || 1, speed: lerp(a.speed || 0, b.speed || 0, u), finished: false,
  };
}

export function createGhostRecorder({ sampleIntervalMs = 50, maxFrames = 36000 } = {}) {
  const frames = [];
  function record(car, t) {
    if (!Number.isFinite(t) || t < 0 || !Number.isFinite(car?.x) || !Number.isFinite(car.y)) return false;
    const last = frames.at(-1);
    if (last && (t < last.t || (!car.finished && (frames.length >= maxFrames || t - last.t < sampleIntervalMs)))) return false;
    const next = ghostFrame(car, t);
    if (last && (t === last.t || frames.length >= maxFrames)) frames[frames.length - 1] = next;
    else frames.push(next);
    return true;
  }
  return {
    record,
    getFrames: () => frames.slice(),
    reset() { frames.length = 0; },
    sampleAt: (t, length) => sampleGhostAtTime(frames, t, length),
  };
}
