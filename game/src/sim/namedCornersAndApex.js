const layouts = {
  night_city: [
    [.964,'Cyber Overpass'],[.037,'Neon Chicane'],[.072,'Signal Tower'],[.120,'Glassworks'],[.383,'Harbor Hairpin'],
    [.438,'Arcade Esses'],[.495,'Lantern Rise'],[.560,'Tramline'],[.603,'Market Hook'],[.765,'Foundry Exit'],
  ],
  desert_offroad: [
    [.192,'Copper Bend'],[.265,'Dino Arch'],[.402,'Coyote Pass'],[.472,'Red Mesa Bank'],[.530,'Dry Wash'],
    [.585,'Prospector'],[.640,'Slickrock'],[.748,'Quarry Hairpin'],[.793,'Canyon Gate'],[.973,'Sundown'],
  ],
  rainy_mountain: [
    [.200,'Summit Approach'],[.230,'Eagle Hook'],[.387,'Waterfall Bridge'],[.505,'Cascade'],[.527,'Misty Switchback'],
    [.709,'Pine Crest'],[.740,'Cloudbank'],[.825,'Raven Hairpin'],[.880,'Avalanche'],[.930,'Glacier Gate'],
  ],
};
export function namedCorners(track, length, points) {
  return (layouts[track.id] || []).map(([fraction,name], i) => {
    const center = length * fraction;
    const apex = points.filter(p => Math.abs(p.s-center) <= Math.max(length/points.length, 92))
      .reduce((best,p) => Math.abs(p.curvature) > Math.abs(best.curvature) ? p : best);
    return { name, index: i+1, label: 'T'+(i+1)+' · '+name.toUpperCase(), s: apex.s,
      d: Math.sign(apex.curvature) * (track.width / 2 - 9) };
  });
}
export function stepApex(car, track, prevS, dt) {
  const length = track.totalLength, travel = (car.s - prevS + length) % length;
  let next, nearest = Infinity;
  car.apexTimer = Math.max(0, car.apexTimer - dt);
  for (const turn of track.corners) {
    const gap = (turn.s - prevS + length) % length;
    if (gap < nearest) { next = turn; nearest = gap; }
    if (gap >= 50 && gap <= 155 && car.brake > 0.16 && car.speed > 75) car.armedApex = turn.index;
    if (travel <= 0 || travel > 80 || gap > travel) continue;
    if (car.armedApex === turn.index && Math.abs(car.d - turn.d) <= 15 && !car.wallHitTimer && !car.airborne) {
      car.apexCombo++;
      car.apexTimer = 2.5;
      car.lastApex = turn.label;
      car.boostTimer = Math.max(car.boostTimer, 0.7);
    } else car.apexCombo = car.apexTimer = 0;
    car.armedApex = 0;
  }
  car.corner = car.apexTimer ? car.lastApex : next.label;
}
