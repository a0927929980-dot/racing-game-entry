const targets = {
  night_city: [12800, 14000, 15700, 18200],
  desert_offroad: [13600, 14900, 16600, 19400],
  rainy_mountain: [19300, 21100, 23800, 27400],
};
const medals = ['Author', 'Gold', 'Silver', 'Bronze'];
export function medalTargets(trackId) {
  return Object.fromEntries((Object.hasOwn(targets,trackId) ? targets[trackId] : targets.night_city).map((ms,i) => [medals[i],ms]));
}
export function earnedMedal(trackId, ms) {
  return Number.isFinite(ms) && ms > 0 ? Object.entries(medalTargets(trackId)).find(([,target]) => ms <= target)?.[0] ?? null : null;
}
export function recordLap(car) {
  return { lap: car.lapTimes.length, ms: car.lapTimes.at(-1), compound: car.compound,
    life: Math.round(Math.min(...car.tires)), stops: car.pitStops };
}
