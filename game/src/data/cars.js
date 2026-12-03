export const DISPLAY_SPEED_SCALE = 0.42;
export const DEFAULT_CAR_ID = 'apex_gt';

function record(keys, values) {
  return Object.freeze(Object.fromEntries(keys.split(' ').map((key, i) => [key, values[i]])));
}

function chassis(id, nameCn, tagline, perk, stats, colors, body, dimensions, tune) {
  const [silhouette, spoiler, stripes, exhaustCount] = body;
  return Object.freeze({
    id, name: id.toUpperCase().replace('_', '-'), nameCn, tagline,
    trait: record('key labelCn labelEn', perk),
    stats: record('speed accel handling', stats),
    visual: Object.freeze({
      ...record('primaryColor secondaryColor accentColor glowColor', colors),
      silhouette, spoiler, stripes, exhaustCount, dimensions: record('length width', dimensions),
    }),
    physics: record('maxSpeed accel brakeDecel handling lateralGrip driftFactor driftBonus offroadResist mass nitroEfficiency', tune),
  });
}

export const CARS = Object.freeze([
  chassis('apex_gt', '均衡超跑', '全能均衡 · Balanced GT',
    ['balanced', '全能均衡', 'Balanced All-Rounder'], [8, 7, 7],
    ['#00E5FF', '#F1F5F9', '#0EA5E9', '#38BDF8'],
    ['coupe', 'gt_wing', 'center_twin', 2], [44, 22],
    [495, 365, 560, 3.2, 0.88, 1, 1, 0.12, 1, 1]),
  chassis('vortex_x', '极速风刃', '直道极速 · Hyper Velocity',
    ['top_speed', '直道极速', 'Hyper Velocity'], [10, 6, 5],
    ['#FF3355', '#FBBF24', '#FB7185', '#F43F5E'],
    ['hypercar', 'split_tail', 'center_single', 2], [46, 21],
    [540, 330, 540, 2.75, 0.8, 0.95, 0.95, 0.06, 0.92, 1.05]),
  chassis('drift_86', '山道飘移', '极致过弯 · +25% 飘移充能',
    ['drift_king', '+25% 飘移充能', 'Apex Drift Specialist'], [6, 8, 10],
    ['#FFD600', '#1E293B', '#F59E0B', '#FACC15'],
    ['widebody', 'ducktail', 'side_slash', 1], [42, 22],
    [455, 395, 590, 3.75, 0.94, 1.18, 1.25, 0.15, 0.88, 1.05]),
  chassis('dune_ranger', '荒野越野', '全地形抗阻 · -55% 沙地减速',
    ['all_terrain', '-55% 沙地减速', 'All-Terrain Suspension'], [7, 9, 8],
    ['#FF7A00', '#334155', '#FDBA74', '#FB923C'],
    ['buggy', 'rollcage', 'hood_vent', 2], [43, 24],
    [475, 425, 575, 3.4, 0.9, 1.05, 1.05, 0.55, 1.12, 1]),
  chassis('phantom_ev', '电驱幻影', '瞬时电驱 · 最强起步加速',
    ['instant_torque', '瞬时电驱起步', 'Instant Electric Torque'], [7, 10, 7],
    ['#A855F7', '#2DD4BF', '#E9D5FF', '#C084FC'],
    ['wedge', 'aero_fin', 'tech_circuit', 0], [44, 21],
    [478, 460, 600, 3.25, 0.89, 1.02, 1.05, 0.1, 0.98, 1.08]),
  chassis('iron_bull', '重装肌肉', '抗撞重装 · +20% 氮气续航',
    ['heavy_nitro', '+20% 氮气续航', 'Heavy Nitro Muscle'], [9, 7, 6],
    ['#2563EB', '#E2E8F0', '#60A5FA', '#3B82F6'],
    ['muscle', 'none', 'twin_muscle', 2], [46, 24],
    [520, 360, 530, 2.95, 0.83, 0.98, 1, 0.1, 1.35, 1.2]),
]);

export const CAR_BY_ID = Object.freeze(Object.assign(Object.create(null),
  Object.fromEntries(CARS.map(car => [car.id, car]))));

export function getCarDef(id) {
  return (typeof id === 'string' && CAR_BY_ID[id]) || CAR_BY_ID[DEFAULT_CAR_ID];
}
