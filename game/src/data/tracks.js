import { indexById, record } from '../core/records.js';
function circuit(spec, colors, points, boxes, puddles) {
  const freeze = Object.freeze;
  const controlPoints = points.map(([x, y]) => freeze({ x, y }));
  const puddleSpecs = puddles.map(([sFraction, dFraction, radius]) => freeze({
    sFraction, dFraction, radius, rainOnly: spec.defaultWeather !== 'rain',
  }));
  spec.palette = record('bg terrain terrainAccent road roadEdge curbA curbB centerline accent secondary scenery', colors.split(' '));
  return freeze({ ...spec, maxDifficulty: 5, controlPoints: freeze(controlPoints),
    itemZoneFractions: freeze(boxes), puddleSpecs: freeze(puddleSpecs) });
}

export const TRACKS = Object.freeze([
  circuit({
    id: 'night_city', name: '城市夜赛', nameEn: 'Night City', difficulty: 2, difficultyLabel: '★★☆☆☆ 中等',
    defaultWeather: 'night', width: 156, curbWidth: 14, surfaceGrip: 1, offroadGrip: 0.62, offroadDrag: 0.45,
  }, '#080C18 #0B1020 #131C33 #1C2333 #2E3B56 #00F0FF #FF2A85 #4B5E82 #00F0FF #FF2A85 city', [
    [1860,1480], [2100,1410], [2340,1450], [2510,1250], [2380,1010], [2140,480], [1740,300], [1360,420], [1120,740], [780,740],
    [580,360], [320,340], [240,660], [260,1100], [360,1390], [640,1480], [1240,1480], [1630,1530],
  ], [0.028,0.31,0.55,0.79], [[0.22,-0.25,34],[0.45,0.22,36],[0.68,-0.18,32],[0.89,0.2,35]]),
  circuit({
    id: 'desert_offroad', name: '沙漠越野', nameEn: 'Desert Offroad', difficulty: 3, difficultyLabel: '★★★☆☆ 挑战',
    defaultWeather: 'sunny', width: 162, curbWidth: 16, surfaceGrip: 0.9, offroadGrip: 0.52, offroadDrag: 0.65,
  }, '#B9522B #D9934E #C85A32 #8C583A #B87A4B #F59E0B #FFF7ED #C9966B #F59E0B #C85A32 desert', [
    [660,1500], [1300,1520], [1920,1440], [2260,1160], [2240,720], [1960,360], [1540,380], [1340,740],
    [1140,1020], [820,980], [700,600], [560,330], [280,380], [240,740], [280,1160], [420,1420],
  ], [0.12,0.35,0.62,0.84], [[0.26,0.2,36],[0.52,-0.22,34],[0.77,0.15,38]]),
  circuit({
    id: 'rainy_mountain', name: '雨夜山道', nameEn: 'Rainy Mountain', difficulty: 4, difficultyLabel: '★★★★☆ 困难',
    defaultWeather: 'rain', width: 138, curbWidth: 14, surfaceGrip: 0.92, offroadGrip: 0.5, offroadDrag: 0.55,
  }, '#071014 #0D171E #13242E #17222B #273A47 #10B981 #F59E0B #3F5A6B #10B981 #F59E0B mountain', [
    [620,1540],[1260,1540],[1920,1520],[2280,1380],[2340,1120],[2040,990],[1620,1000],[1360,890],
    [1360,610],[1620,500],[2040,520],[2320,420],[2320,220],[1980,180],[1540,240],[1160,520],
    [920,490],[740,250],[380,270],[240,540],[520,780],[520,980],[260,1180],[340,1440],
  ], [0.1,0.28,0.43,0.64,0.85], [[0.18,0.22,32],[0.36,-0.25,30],[0.55,0.18,34],[0.70,-0.2,30],[0.86,0.24,32]]),
]);

export const TRACKS_BY_ID = indexById(TRACKS);

export function getTrackDef(id) {
  return (typeof id === 'string' && TRACKS_BY_ID[id]) || TRACKS[0];
}
