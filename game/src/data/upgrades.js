import { getCarDef } from './cars.js';

export const MAX_UPGRADE_LEVEL = 5;
export const UPGRADE_COSTS = Object.freeze([150, 250, 400, 600, 850]);
export const DEFAULT_CREDITS = 300;
export const DEFAULT_UPGRADES = Object.freeze({
  engine: 0,
  turbo: 0,
  tires: 0,
  nitro: 0,
});
export const RACE_REWARD_CREDITS = Object.freeze([500, 350, 250, 180, 140, 100]);
export const BEST_LAP_BONUS_CREDITS = 150;
export const DRIFT_SCORE_TO_CREDITS_RATE = 0.10;

export const UPGRADE_TRACKS = Object.freeze([
  Object.freeze({
    id: 'engine',
    nameCn: '引擎',
    nameEn: 'Engine',
    statKey: 'speed',
    descriptionCn: '每级 +4% 最高极速',
    perLevelBonus: Object.freeze({ maxSpeedPct: 0.04, uiBar: 0.4 }),
  }),
  Object.freeze({
    id: 'turbo',
    nameCn: '涡轮',
    nameEn: 'Turbo',
    statKey: 'accel',
    descriptionCn: '每级 +5% 起步与加速',
    perLevelBonus: Object.freeze({ accelPct: 0.05, uiBar: 0.4 }),
  }),
  Object.freeze({
    id: 'tires',
    nameCn: '轮胎',
    nameEn: 'Tires',
    statKey: 'handling',
    descriptionCn: '每级 +5% 操控抓地，-8% 湿滑/沙地惩罚',
    perLevelBonus: Object.freeze({ handlingPct: 0.05, surfacePenaltyReduction: 0.08, uiBar: 0.4 }),
  }),
  Object.freeze({
    id: 'nitro',
    nameCn: '氮气系统',
    nameEn: 'Nitro System',
    statKey: 'nitro',
    descriptionCn: '每级 +8% 氮气效率，+10% 飘移充能',
    perLevelBonus: Object.freeze({ nitroDurationPct: 0.08, driftChargePct: 0.10 }),
  }),
]);

export const UPGRADE_BY_ID = Object.freeze(
  Object.assign(Object.create(null), Object.fromEntries(UPGRADE_TRACKS.map((track) => [track.id, track]))),
);

export function clampUpgradeLevel(level) {
  if (!Number.isFinite(level)) return 0;
  const n = Math.floor(level);
  if (n < 0) return 0;
  if (n > MAX_UPGRADE_LEVEL) return MAX_UPGRADE_LEVEL;
  return n;
}

export function getUpgradeCost(trackId, currentLevel) {
  if (typeof trackId !== 'string' || !Object.hasOwn(UPGRADE_BY_ID, trackId)) return null;
  if (!Number.isInteger(currentLevel) || currentLevel < 0 || currentLevel >= MAX_UPGRADE_LEVEL) {
    return null;
  }
  return UPGRADE_COSTS[currentLevel];
}

export function getUpgradeEffects(upgrades = {}) {
  const src = upgrades && typeof upgrades === 'object' ? upgrades : {};
  const engine = clampUpgradeLevel(src.engine);
  const turbo = clampUpgradeLevel(src.turbo);
  const tires = clampUpgradeLevel(src.tires);
  const nitro = clampUpgradeLevel(src.nitro);

  return {
    levels: { engine, turbo, tires, nitro },
    maxSpeedMult: 1 + 0.04 * engine,
    accelMult: 1 + 0.05 * turbo,
    handlingMult: 1 + 0.05 * tires,
    surfacePenaltyReduction: 0.08 * tires,
    nitroDurationMult: 1 + 0.08 * nitro,
    driftChargeMult: 1 + 0.10 * nitro,
    uiBonus: {
      speed: +(0.4 * engine).toFixed(2),
      accel: +(0.4 * turbo).toFixed(2),
      handling: +(0.4 * tires).toFixed(2),
    },
  };
}

export function getEffectiveCarStats(carOrId, upgrades = {}) {
  const isCarDef =
    carOrId !== null &&
    typeof carOrId === 'object' &&
    typeof carOrId.id === 'string' &&
    carOrId.stats !== null &&
    typeof carOrId.stats === 'object' &&
    Number.isFinite(carOrId.stats.speed) &&
    Number.isFinite(carOrId.stats.accel) &&
    Number.isFinite(carOrId.stats.handling) &&
    carOrId.physics !== null &&
    typeof carOrId.physics === 'object' &&
    Number.isFinite(carOrId.physics.maxSpeed) &&
    Number.isFinite(carOrId.physics.accel) &&
    Number.isFinite(carOrId.physics.brakeDecel) &&
    Number.isFinite(carOrId.physics.handling) &&
    Number.isFinite(carOrId.physics.lateralGrip) &&
    Number.isFinite(carOrId.physics.driftFactor) &&
    Number.isFinite(carOrId.physics.driftBonus) &&
    Number.isFinite(carOrId.physics.offroadResist) &&
    Number.isFinite(carOrId.physics.mass) &&
    Number.isFinite(carOrId.physics.nitroEfficiency);
  const car = typeof carOrId === 'string' ? getCarDef(carOrId) : (isCarDef ? carOrId : getCarDef());
  const effects = getUpgradeEffects(upgrades);

  const base = { ...car.stats };
  const bonus = { ...effects.uiBonus };
  const total = {
    speed: Math.min(12, +(base.speed + bonus.speed).toFixed(2)),
    accel: Math.min(12, +(base.accel + bonus.accel).toFixed(2)),
    handling: Math.min(12, +(base.handling + bonus.handling).toFixed(2)),
  };

  return {
    carId: car.id,
    physics: {
      maxSpeed: car.physics.maxSpeed * effects.maxSpeedMult,
      accel: car.physics.accel * effects.accelMult,
      brakeDecel: car.physics.brakeDecel * (1 + 0.02 * effects.levels.tires),
      handling: car.physics.handling * effects.handlingMult,
      lateralGrip: Math.min(0.99, car.physics.lateralGrip + 0.01 * effects.levels.tires),
      driftFactor: car.physics.driftFactor,
      driftBonus: car.physics.driftBonus * effects.driftChargeMult,
      offroadResist: Math.min(
        0.95,
        car.physics.offroadResist + effects.surfacePenaltyReduction * (1 - car.physics.offroadResist),
      ),
      mass: car.physics.mass,
      nitroEfficiency: car.physics.nitroEfficiency * effects.nitroDurationMult,
    },
    uiBars: {
      base,
      bonus,
      total,
    },
    effects,
  };
}

export function createDefaultProfile() {
  return {
    credits: DEFAULT_CREDITS,
    upgrades: { ...DEFAULT_UPGRADES },
    bestLaps: {},
    totalDriftScore: 0,
    racesCompleted: 0,
    selectedTrackId: 'night_city',
    selectedCarId: 'apex_gt',
    selectedMode: 'race',
    selectedWeather: 'night',
    muted: false,
  };
}

export function purchaseUpgrade(profile, trackId) {
  const safeProfile = profile && typeof profile === 'object' ? profile : createDefaultProfile();
  if (typeof trackId !== 'string' || !Object.hasOwn(UPGRADE_BY_ID, trackId)) {
    return { ok: false, reason: 'invalid_track', profile: safeProfile };
  }

  const currentUpgrades = safeProfile.upgrades && typeof safeProfile.upgrades === 'object'
    ? safeProfile.upgrades
    : DEFAULT_UPGRADES;
  const currentLevel = clampUpgradeLevel(currentUpgrades[trackId]);
  if (currentLevel >= MAX_UPGRADE_LEVEL) {
    return { ok: false, reason: 'max_level', profile: safeProfile };
  }

  const cost = getUpgradeCost(trackId, currentLevel);
  const credits = Number.isFinite(safeProfile.credits) ? safeProfile.credits : 0;
  if (cost === null || credits < cost) {
    return { ok: false, reason: 'insufficient_credits', profile: safeProfile };
  }

  const nextProfile = {
    ...safeProfile,
    credits: credits - cost,
    upgrades: {
      engine: clampUpgradeLevel(currentUpgrades.engine),
      turbo: clampUpgradeLevel(currentUpgrades.turbo),
      tires: clampUpgradeLevel(currentUpgrades.tires),
      nitro: clampUpgradeLevel(currentUpgrades.nitro),
      [trackId]: currentLevel + 1,
    },
  };

  return { ok: true, cost, profile: nextProfile };
}
