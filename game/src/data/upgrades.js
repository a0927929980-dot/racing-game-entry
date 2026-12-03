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
  if (n <= 0) return 0;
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
  const src = upgrades !== null && typeof upgrades === 'object' && !Array.isArray(upgrades) ? upgrades : {};
  const engine = clampUpgradeLevel(Object.hasOwn(src, 'engine') ? src.engine : 0);
  const turbo = clampUpgradeLevel(Object.hasOwn(src, 'turbo') ? src.turbo : 0);
  const tires = clampUpgradeLevel(Object.hasOwn(src, 'tires') ? src.tires : 0);
  const nitro = clampUpgradeLevel(Object.hasOwn(src, 'nitro') ? src.nitro : 0);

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
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const id = raw.id;
  if (typeof id !== 'string') {
    return null;
  }
  const rawStats = raw.stats;
  if (rawStats === null || typeof rawStats !== 'object' || Array.isArray(rawStats)) {
    return null;
  }
  const speed = rawStats.speed;
  const accel = rawStats.accel;
  const handling = rawStats.handling;
  if (!Number.isFinite(speed) || !Number.isFinite(accel) || !Number.isFinite(handling)) {
    return null;
  }
  const rawPhysics = raw.physics;
  if (rawPhysics === null || typeof rawPhysics !== 'object' || Array.isArray(rawPhysics)) {
    return null;
  }
  const maxSpeed = rawPhysics.maxSpeed;
  const physAccel = rawPhysics.accel;
  const brakeDecel = rawPhysics.brakeDecel;
  const physHandling = rawPhysics.handling;
  const lateralGrip = rawPhysics.lateralGrip;
  const driftFactor = rawPhysics.driftFactor;
  const driftBonus = rawPhysics.driftBonus;
  const offroadResist = rawPhysics.offroadResist;
  const mass = rawPhysics.mass;
  const nitroEfficiency = rawPhysics.nitroEfficiency;
  if (
    !Number.isFinite(maxSpeed) ||
    !Number.isFinite(physAccel) ||
    !Number.isFinite(brakeDecel) ||
    !Number.isFinite(physHandling) ||
    !Number.isFinite(lateralGrip) ||
    !Number.isFinite(driftFactor) ||
    !Number.isFinite(driftBonus) ||
    !Number.isFinite(offroadResist) ||
    !Number.isFinite(mass) ||
    !Number.isFinite(nitroEfficiency)
  ) {
    return null;
  }
  return {
    id,
    stats: { speed, accel, handling },
    physics: {
      maxSpeed,
      accel: physAccel,
      brakeDecel,
      handling: physHandling,
      lateralGrip,
      driftFactor,
      driftBonus,
      offroadResist,
      mass,
      nitroEfficiency,
    },
  };
}

export function getEffectiveCarStats(carOrId, upgrades = {}) {
  const car = typeof carOrId === 'string'
    ? getCarDef(carOrId)
    : (snapshotCarDef(carOrId) ?? getCarDef());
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
  const safeProfile =
    profile !== null && typeof profile === 'object' && !Array.isArray(profile)
      ? profile
      : createDefaultProfile();
  if (typeof trackId !== 'string' || !Object.hasOwn(UPGRADE_BY_ID, trackId)) {
    return { ok: false, reason: 'invalid_track', profile: safeProfile };
  }

  const rawUpgrades = safeProfile.upgrades;
  const currentUpgrades =
    rawUpgrades !== null && typeof rawUpgrades === 'object' && !Array.isArray(rawUpgrades)
      ? rawUpgrades
      : DEFAULT_UPGRADES;

  const levels = {
    engine: clampUpgradeLevel(Object.hasOwn(currentUpgrades, 'engine') ? currentUpgrades.engine : 0),
    turbo: clampUpgradeLevel(Object.hasOwn(currentUpgrades, 'turbo') ? currentUpgrades.turbo : 0),
    tires: clampUpgradeLevel(Object.hasOwn(currentUpgrades, 'tires') ? currentUpgrades.tires : 0),
    nitro: clampUpgradeLevel(Object.hasOwn(currentUpgrades, 'nitro') ? currentUpgrades.nitro : 0),
  };
  const currentLevel = levels[trackId];
  if (currentLevel >= MAX_UPGRADE_LEVEL) {
    return { ok: false, reason: 'max_level', profile: safeProfile };
  }

  const cost = getUpgradeCost(trackId, currentLevel);
  const rawCredits = safeProfile.credits;
  const credits = Number.isFinite(rawCredits) ? rawCredits : 0;
  if (cost === null || credits < cost) {
    return { ok: false, reason: 'insufficient_credits', profile: safeProfile };
  }

  const nextUpgrades = {
    ...levels,
    [trackId]: currentLevel + 1,
  };
  const defineDataProp = (target, key, value) => {
    Object.defineProperty(target, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  };
  const nextProfile = {};
  for (const key of Object.keys(safeProfile)) {
    const value =
      key === 'credits'
        ? credits - cost
        : key === 'upgrades'
          ? nextUpgrades
          : safeProfile[key];
    defineDataProp(nextProfile, key, value);
  }
  if (!Object.hasOwn(nextProfile, 'credits')) {
    defineDataProp(nextProfile, 'credits', credits - cost);
  }
  if (!Object.hasOwn(nextProfile, 'upgrades')) {
    defineDataProp(nextProfile, 'upgrades', nextUpgrades);
  }

  return { ok: true, cost, profile: nextProfile };
}
