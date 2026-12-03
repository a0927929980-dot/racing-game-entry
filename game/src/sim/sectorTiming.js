export function createSectorTiming(racers, length) {
  const best = [null, null, null];
  const clocks = racers.map(car => {
    car.sectors = [null, null, null];
    car.sectorBest = [null, null, null];
    car.sector = null;
    car.sectorLaps = [];
    return { car, progress: car.totalProgress, gate: 1, lastSplit: 0 };
  });
  let previousMs = 0;
  return function updateSectors(now) {
    for (const clock of clocks) {
      const { car, progress, gate } = clock;
      const s = car.totalProgress, target = (gate / 3) * length;
      if (s >= target && progress < target) {
        const index = (gate - 1) % 3;
        const crossing = index === 2 ? car.lapStartTime : previousMs + (now - previousMs) * (target - progress) / (s - progress);
        const timeMs = crossing - clock.lastSplit;
        const personal = car.sectorBest[index], session = best[index];
        const purple = session === null || timeMs < session;
        const reference = purple ? session : personal ?? session;
        const color = purple ? 'purple' : personal !== null && timeMs < personal ? 'green' : 'amber';
        const split = { index: index + 1, timeMs, color, deltaMs: reference === null ? null : timeMs - reference };
        car.sectors[index] = car.sector = split;
        car.sectorBest[index] = Math.min(personal ?? Infinity, timeMs);
        best[index] = Math.min(session ?? Infinity, timeMs);
        if (index === 2) car.sectorLaps.push(car.sectors.map(part => part.timeMs));
        clock.lastSplit = crossing;
        clock.gate++;
      }
      clock.progress = s;
    }
    previousMs = now;
  };
}
