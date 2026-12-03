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

function upgrade(id, nameCn, nameEn, statKey, descriptionCn, bonus) {
  return Object.freeze({ id, nameCn, nameEn, statKey, descriptionCn, perLevelBonus: Object.freeze(bonus) });
}
export const UPGRADE_TRACKS = Object.freeze([
  upgrade('engine','引擎','Engine','speed','每级 +4% 最高极速',{ maxSpeedPct: 0.04, uiBar: 0.4 }),
  upgrade('turbo','涡轮','Turbo','accel','每级 +5% 起步与加速',{ accelPct: 0.05, uiBar: 0.4 }),
  upgrade('tires','轮胎','Tires','handling','每级 +5% 操控抓地，-8% 湿滑/沙地惩罚',{ handlingPct: 0.05, surfacePenaltyReduction: 0.08, uiBar: 0.4 }),
  upgrade('nitro','氮气系统','Nitro System','nitro','每级 +8% 氮气效率，+10% 飘移充能',{ nitroDurationPct: 0.08, driftChargePct: 0.1 }),
]);
export const UPGRADE_BY_ID = Object.freeze(Object.assign(Object.create(null),
  Object.fromEntries(UPGRADE_TRACKS.map(track => [track.id,track]))));

export function clampUpgradeLevel(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(value))) : 0;
}

export function getUpgradeCost(id, level) {
  if (typeof id !== 'string' || !UPGRADE_BY_ID[id] || !Number.isInteger(level)) return null;
  return UPGRADE_COSTS[level] ?? null;
}

export function readUpgradeLevels(source) {
  const levels = { ...DEFAULT_UPGRADES };
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    for (const key of Object.keys(levels)) {
      if (Object.hasOwn(source, key)) levels[key] = clampUpgradeLevel(source[key]);
    }
  }
  return levels;
}

export function getUpgradeEffects(upgrades = {}) {
  const { engine, turbo, tires, nitro } = readUpgradeLevels(upgrades);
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

function snapshotCarDef(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { id, stats, physics } = raw;
  if (typeof id !== 'string' || !stats || !physics || Array.isArray(stats) || Array.isArray(physics)) return null;
  const car = { id, stats: {}, physics: {} };
  for (const [name, values] of Object.entries({ stats, physics })) {
    for (const key of Object.keys(getCarDef()[name])) {
      const value = values[key];
      if (!Number.isFinite(value)) return null;
      car[name][key] = value;
    }
  }
  return car;
}

export function getEffectiveCarStats(carOrId, upgrades = {}) {
  const car = typeof carOrId === 'string'
    ? getCarDef(carOrId)
    : (snapshotCarDef(carOrId) ?? getCarDef());
  const effects = getUpgradeEffects(upgrades);
  const { tires } = effects.levels;
  const physics = { ...car.physics }, base = { ...car.stats }, bonus = effects.uiBonus;
  const total = Object.fromEntries(Object.keys(base).map(key =>
    [key, Math.min(12, +(base[key] + bonus[key]).toFixed(2))]));
  physics.maxSpeed *= effects.maxSpeedMult;
  physics.accel *= effects.accelMult;
  physics.brakeDecel *= 1 + 0.02 * tires;
  physics.handling *= effects.handlingMult;
  physics.lateralGrip = Math.min(0.99, physics.lateralGrip + 0.01 * tires);
  physics.driftBonus *= effects.driftChargeMult;
  physics.offroadResist = Math.min(0.95, physics.offroadResist + effects.surfacePenaltyReduction * (1 - physics.offroadResist));
  physics.nitroEfficiency *= effects.nitroDurationMult;
  return { carId: car.id, physics, uiBars: { base, bonus, total }, effects };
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
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) profile = createDefaultProfile();
  const fail = reason => ({ ok: false, reason, profile });
  if (typeof trackId !== 'string' || !UPGRADE_BY_ID[trackId]) return fail('invalid_track');
  const levels = readUpgradeLevels(profile.upgrades);
  const price = getUpgradeCost(trackId, levels[trackId]);
  if (price === null) return fail('max_level');
  const credits = profile.credits;
  if (!Number.isFinite(credits) || credits < price) return fail('insufficient_credits');
  const other = Object.keys(profile).filter(key => key !== 'credits' && key !== 'upgrades');
  const next = Object.fromEntries(other.map(key => [key, profile[key]]));
  levels[trackId]++;
  return { ok: true, cost: price, profile: { ...next, credits: credits - price, upgrades: levels } };
}
