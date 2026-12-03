function circuit(spec, points, boxes, puddles) {
  const freeze = Object.freeze;
  const controlPoints = points.map(([x, y]) => freeze({ x, y }));
  const puddleSpecs = puddles.map(([sFraction, dFraction, radius]) => freeze({
    sFraction, dFraction, radius, rainOnly: spec.defaultWeather !== 'rain',
  }));
  spec.palette = freeze(spec.palette);
  return freeze({ ...spec, maxDifficulty: 5, controlPoints: freeze(controlPoints),
    itemZoneFractions: freeze(boxes), puddleSpecs: freeze(puddleSpecs) });
}

export const TRACKS = Object.freeze([
  circuit({
    id: 'night_city', name: '城市夜赛', nameEn: 'Night City', difficulty: 2, difficultyLabel: '★★☆☆☆ 中等',
    defaultWeather: 'night', width: 156, curbWidth: 14, surfaceGrip: 1, offroadGrip: 0.62, offroadDrag: 0.45,
    palette: { bg: '#080C18', terrain: '#0B1020', terrainAccent: '#131C33', road: '#1C2333', roadEdge: '#2E3B56',
      curbA: '#00F0FF', curbB: '#FF2A85', centerline: '#4B5E82', accent: '#00F0FF', secondary: '#FF2A85', scenery: 'city' },
  }, [
    [1860,1480], [2220,1320], [2300,920], [2140,480], [1740,300], [1360,420], [1120,740], [780,740],
    [580,360], [320,340], [240,660], [260,1100], [360,1390], [640,1480], [1240,1480],
  ], [0.028,0.31,0.55,0.79], [[0.22,-0.25,34],[0.45,0.22,36],[0.68,-0.18,32],[0.89,0.2,35]]),
  circuit({
    id: 'desert_offroad', name: '沙漠越野', nameEn: 'Desert Offroad', difficulty: 3, difficultyLabel: '★★★☆☆ 挑战',
    defaultWeather: 'sunny', width: 162, curbWidth: 16, surfaceGrip: 0.9, offroadGrip: 0.52, offroadDrag: 0.65,
    palette: { bg: '#B9522B', terrain: '#D9934E', terrainAccent: '#C85A32', road: '#8C583A', roadEdge: '#B87A4B',
      curbA: '#F59E0B', curbB: '#FFF7ED', centerline: '#C9966B', accent: '#F59E0B', secondary: '#C85A32', scenery: 'desert' },
  }, [
    [660,1500], [1300,1520], [1920,1440], [2260,1160], [2240,720], [1960,360], [1540,380], [1340,740],
    [1140,1020], [820,980], [700,600], [560,330], [280,380], [240,740], [280,1160], [420,1420],
  ], [0.12,0.35,0.62,0.84], [[0.26,0.2,36],[0.52,-0.22,34],[0.77,0.15,38]]),
  circuit({
    id: 'rainy_mountain', name: '雨夜山道', nameEn: 'Rainy Mountain', difficulty: 4, difficultyLabel: '★★★★☆ 困难',
    defaultWeather: 'rain', width: 138, curbWidth: 14, surfaceGrip: 0.92, offroadGrip: 0.5, offroadDrag: 0.55,
    palette: { bg: '#071014', terrain: '#0D171E', terrainAccent: '#13242E', road: '#17222B', roadEdge: '#273A47',
      curbA: '#10B981', curbB: '#F59E0B', centerline: '#3F5A6B', accent: '#10B981', secondary: '#F59E0B', scenery: 'mountain' },
  }, [
    [620,1540],[1260,1540],[1920,1520],[2280,1380],[2340,1120],[2040,990],[1620,1000],[1360,890],
    [1360,610],[1620,500],[2040,520],[2320,420],[2320,220],[1980,180],[1540,240],[1160,520],
    [920,490],[740,250],[380,270],[240,540],[520,780],[520,980],[260,1180],[340,1440],
  ], [0.1,0.28,0.43,0.64,0.85], [[0.18,0.22,32],[0.36,-0.25,30],[0.55,0.18,34],[0.70,-0.2,30],[0.86,0.24,32]]),
]);

export const TRACKS_BY_ID = Object.freeze(Object.assign(Object.create(null),
  Object.fromEntries(TRACKS.map(track => [track.id, track]))));

export function getTrackDef(id) {
  return (typeof id === 'string' && TRACKS_BY_ID[id]) || TRACKS[0];
}
