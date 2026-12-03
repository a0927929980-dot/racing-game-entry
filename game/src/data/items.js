export const ITEM_CATEGORIES = Object.freeze(['boost', 'defense', 'hazard', 'attack', 'utility']);

function powerup(id, nameCn, nameEn, shortLabel, icon, color, glowColor, category, weights, params) {
  return Object.freeze({
    id, nameCn, nameEn, shortLabel, icon, color, glowColor, category,
    rankWeights: Object.freeze(weights), params: Object.freeze(params),
  });
}

export const ITEMS = Object.freeze([
  powerup('nitro', '氮气涡轮', 'Nitro Boost', '氮气', 'flame', '#00E5FF', '#38BDF8', 'boost',
    [8, 14, 20, 24, 28, 30], { durationSec: 2.2, speedBoostMult: 1.45, accelBoostMult: 1.6, nitroRefill: 35 }),
  powerup('shield', '能量护盾', 'Energy Shield', '护盾', 'shield', '#22D3EE', '#67E8F9', 'defense',
    [30, 24, 16, 10, 6, 4], { durationSec: 6, blocksCount: 1 }),
  powerup('banana', '香蕉皮', 'Banana Peel', '香蕉', 'banana', '#FACC15', '#FEF08A', 'hazard',
    [28, 22, 14, 8, 2, 0], { hazardLifetimeSec: 20, hazardRadius: 20, spawnOffsetBack: 38, spinDurationSec: 0.9, slowMult: 0.45 }),
  powerup('missile', '追踪导弹', 'Homing Missile', '导弹', 'missile', '#EF4444', '#FCA5A5', 'attack',
    [0, 10, 20, 24, 24, 22], { projectileSpeed: 760, maxLifetimeSec: 4.5, hitRadius: 22, lockRange: 850, turnRate: 4.2, stunDurationSec: 1.1, slowMult: 0.4 }),
  powerup('oil', '润滑油渍', 'Oil Slick', '油渍', 'oil', '#64748B', '#A855F7', 'hazard',
    [24, 18, 12, 6, 2, 0], { hazardLifetimeSec: 14, hazardRadius: 26, spawnOffsetBack: 42, slowDurationSec: 1.3, slowMult: 0.62, steeringWobble: 0.85 }),
  powerup('emp', '电磁脉冲', 'EMP Shockwave', '脉冲', 'bolt', '#3B82F6', '#93C5FD', 'attack',
    [10, 12, 14, 14, 12, 10], { shockRadius: 260, slowDurationSec: 1.2, slowMult: 0.55, stripsShield: true }),
  powerup('magnet', '涡流磁铁', 'Slipstream Magnet', '磁铁', 'magnet', '#EC4899', '#F9A8D4', 'utility',
    [0, 0, 4, 10, 16, 20], { durationSec: 3.5, speedBoostMult: 1.28, pullRange: 720, pullStrength: 1.15, nitroBonusPerSec: 6 }),
  powerup('phantom', '幽灵超载', 'Phantom Overdrive', '幽灵', 'ghost', '#A855F7', '#D8B4FE', 'utility',
    [0, 0, 4, 8, 14, 18], { durationSec: 3.5, speedBoostMult: 1.22, gripBonusMult: 1.25, phaseThroughHazards: true, phaseThroughCars: true }),
]);

export const ITEM_IDS = Object.freeze(ITEMS.map(item => item.id));
export const ITEM_BY_ID = Object.freeze(Object.assign(Object.create(null),
  Object.fromEntries(ITEMS.map(item => [item.id, item]))));

export function getItemDef(id) {
  return typeof id === 'string' ? ITEM_BY_ID[id] ?? null : null;
}

export function rollItemForRank(rank, totalRacers, rng) {
  const raw = typeof rng === 'function' ? rng() : 0;
  let roll;
  try { roll = Math.min(0.999999999, Math.max(0, Number(raw) || 0)); }
  catch { roll = 0; }
  if (!Number.isFinite(totalRacers) || totalRacers <= 1) return ITEMS[Math.floor(roll * ITEMS.length)];
  const slot = Number.isFinite(rank) ? Math.min(5, Math.max(0, Math.round(rank) - 1)) : 0;
  let ticket = roll * ITEMS.reduce((sum, item) => sum + item.rankWeights[slot], 0);
  for (const item of ITEMS) {
    ticket -= item.rankWeights[slot];
    if (ticket < 0) return item;
  }
  return ITEMS[0];
}
