export const ITEM_CATEGORIES = Object.freeze([
  'boost',
  'defense',
  'hazard',
  'attack',
  'utility',
]);

export const ITEMS = Object.freeze([
  Object.freeze({
    id: 'nitro',
    nameCn: '氮气涡轮',
    nameEn: 'Nitro Boost',
    shortLabel: '氮气',
    icon: 'flame',
    color: '#00E5FF',
    glowColor: '#38BDF8',
    category: 'boost',
    rankWeights: Object.freeze([8, 14, 20, 24, 28, 30]),
    params: Object.freeze({
      durationSec: 2.2,
      speedBoostMult: 1.45,
      accelBoostMult: 1.60,
      nitroRefill: 35,
    }),
  }),
  Object.freeze({
    id: 'shield',
    nameCn: '能量护盾',
    nameEn: 'Energy Shield',
    shortLabel: '护盾',
    icon: 'shield',
    color: '#22D3EE',
    glowColor: '#67E8F9',
    category: 'defense',
    rankWeights: Object.freeze([30, 24, 16, 10, 6, 4]),
    params: Object.freeze({
      durationSec: 6.0,
      blocksCount: 1,
    }),
  }),
  Object.freeze({
    id: 'banana',
    nameCn: '香蕉皮',
    nameEn: 'Banana Peel',
    shortLabel: '香蕉',
    icon: 'banana',
    color: '#FACC15',
    glowColor: '#FEF08A',
    category: 'hazard',
    rankWeights: Object.freeze([28, 22, 14, 8, 2, 0]),
    params: Object.freeze({
      hazardLifetimeSec: 20.0,
      hazardRadius: 20,
      spawnOffsetBack: 38,
      spinDurationSec: 0.9,
      slowMult: 0.45,
    }),
  }),
  Object.freeze({
    id: 'missile',
    nameCn: '追踪导弹',
    nameEn: 'Homing Missile',
    shortLabel: '导弹',
    icon: 'missile',
    color: '#EF4444',
    glowColor: '#FCA5A5',
    category: 'attack',
    rankWeights: Object.freeze([0, 10, 20, 24, 24, 22]),
    params: Object.freeze({
      projectileSpeed: 760,
      maxLifetimeSec: 4.5,
      hitRadius: 22,
      lockRange: 850,
      turnRate: 4.2,
      stunDurationSec: 1.1,
      slowMult: 0.40,
    }),
  }),
  Object.freeze({
    id: 'oil',
    nameCn: '润滑油渍',
    nameEn: 'Oil Slick',
    shortLabel: '油渍',
    icon: 'oil',
    color: '#64748B',
    glowColor: '#A855F7',
    category: 'hazard',
    rankWeights: Object.freeze([24, 18, 12, 6, 2, 0]),
    params: Object.freeze({
      hazardLifetimeSec: 14.0,
      hazardRadius: 26,
      spawnOffsetBack: 42,
      slowDurationSec: 1.3,
      slowMult: 0.62,
      steeringWobble: 0.85,
    }),
  }),
  Object.freeze({
    id: 'emp',
    nameCn: '电磁脉冲',
    nameEn: 'EMP Shockwave',
    shortLabel: '脉冲',
    icon: 'bolt',
    color: '#3B82F6',
    glowColor: '#93C5FD',
    category: 'attack',
    rankWeights: Object.freeze([10, 12, 14, 14, 12, 10]),
    params: Object.freeze({
      shockRadius: 260,
      slowDurationSec: 1.2,
      slowMult: 0.55,
      stripsShield: true,
    }),
  }),
  Object.freeze({
    id: 'magnet',
    nameCn: '涡流磁铁',
    nameEn: 'Slipstream Magnet',
    shortLabel: '磁铁',
    icon: 'magnet',
    color: '#EC4899',
    glowColor: '#F9A8D4',
    category: 'utility',
    rankWeights: Object.freeze([0, 0, 4, 10, 16, 20]),
    params: Object.freeze({
      durationSec: 3.5,
      speedBoostMult: 1.28,
      pullRange: 720,
      pullStrength: 1.15,
      nitroBonusPerSec: 6,
    }),
  }),
  Object.freeze({
    id: 'phantom',
    nameCn: '幽灵超载',
    nameEn: 'Phantom Overdrive',
    shortLabel: '幽灵',
    icon: 'ghost',
    color: '#A855F7',
    glowColor: '#D8B4FE',
    category: 'utility',
    rankWeights: Object.freeze([0, 0, 4, 8, 14, 18]),
    params: Object.freeze({
      durationSec: 3.5,
      speedBoostMult: 1.22,
      gripBonusMult: 1.25,
      phaseThroughHazards: true,
      phaseThroughCars: true,
    }),
  }),
]);

export const ITEM_IDS = Object.freeze(ITEMS.map((item) => item.id));

export const ITEM_BY_ID = Object.freeze(
  Object.assign(Object.create(null), Object.fromEntries(ITEMS.map((item) => [item.id, item]))),
);

export function getItemDef(itemId) {
  return typeof itemId === 'string' && Object.hasOwn(ITEM_BY_ID, itemId)
    ? ITEM_BY_ID[itemId]
    : null;
}

export function rollItemForRank(rank, totalRacers, rngFloatFn) {
  const rand = typeof rngFloatFn === 'function' ? rngFloatFn : () => 0;
  const raw = rand();
  let num = 0;
  if (typeof raw !== 'symbol') {
    try {
      num = Number(raw);
    } catch {
      num = 0;
    }
  }
  const u = Math.min(0.999999999, Math.max(0, num || 0));

  if (!Number.isFinite(totalRacers) || totalRacers <= 1) {
    const idx = Math.floor(u * ITEMS.length);
    return ITEMS[idx] ?? ITEMS[0];
  }

  const safeRank = Number.isFinite(rank) ? rank : 1;
  const rankIdx = Math.min(5, Math.max(0, Math.round(safeRank) - 1));
  let totalWeight = 0;
  for (let i = 0; i < ITEMS.length; i++) {
    totalWeight += ITEMS[i].rankWeights[rankIdx];
  }

  if (totalWeight <= 0) {
    return ITEMS[Math.floor(u * ITEMS.length)] ?? ITEMS[0];
  }

  let threshold = u * totalWeight;
  for (let i = 0; i < ITEMS.length; i++) {
    const w = ITEMS[i].rankWeights[rankIdx];
    if (w <= 0) continue;
    threshold -= w;
    if (threshold < 0) {
      return ITEMS[i];
    }
  }

  for (let i = ITEMS.length - 1; i >= 0; i--) {
    if (ITEMS[i].rankWeights[rankIdx] > 0) return ITEMS[i];
  }
  return ITEMS[0];
}
