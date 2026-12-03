export const CUP_CIRCUITS = ['night_city', 'desert_offroad', 'rainy_mountain'];
const awards = [25, 18, 15, 12, 10, 8];

export function createChampionshipCup() {
  const drivers = new Map();
  let completed = 0, standings = [];
  return {
    get trackId() { return CUP_CIRCUITS[completed] ?? null; },
    get round() { return Math.min(3, completed + 1); },
    get complete() { return completed === 3; },
    get standings() { return standings; },
    get trophy() {
      return this.complete ? ['GOLD CUP', 'SILVER CUP', 'BRONZE CUP'][standings.findIndex(row => row.isPlayer)] ?? null : null;
    },
    record(results) {
      if (!results?.finished || this.complete || results.trackId !== this.trackId || results.rankings?.length !== 6 ||
          results.rankings.some(row => !Number.isFinite(row.finishTimeMs))) return standings;
      for (const { id, name, carDefId, rank, isPlayer, finishTimeMs } of results.rankings) {
        const row = drivers.get(id) || { id, name, carDefId, isPlayer, points: 0, elapsed: 0, placings: [0, 0, 0, 0, 0, 0] };
        row.lastPoints = awards[rank - 1] + (id === results.fastestLapId ? 2 : 0);
        row.points += row.lastPoints;
        row.elapsed += finishTimeMs;
        row.placings[rank - 1]++;
        drivers.set(id, row);
      }
      standings = [...drivers.values()].sort((a, b) => {
        if (a.points !== b.points) return b.points - a.points;
        for (let i = 0; i < 6; i++) if (a.placings[i] !== b.placings[i]) return b.placings[i] - a.placings[i];
        return a.elapsed - b.elapsed;
      }).map(({ placings, elapsed, ...row }, i) => ({ ...row, rank: i + 1 }));
      completed++;
      return standings;
    },
  };
}
