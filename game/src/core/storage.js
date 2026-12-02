export const DEFAULT_PROFILE = Object.freeze({
  credits: 300,
  upgrades: Object.freeze({ engine: 0, turbo: 0, tires: 0, nitro: 0 }),
  bestLaps: Object.freeze({}),
  selectedTrackId: 'night_city',
  selectedCarId: 'apex_gt',
  selectedMode: 'race',
  selectedWeather: null,
  muted: false,
});

function cloneValue(val) {
  if (val === null || typeof val !== 'object') return val;
  return JSON.parse(JSON.stringify(val));
}

function resolveBackingStorage(backingStorage) {
  if (backingStorage !== undefined) return backingStorage;
  try {
    const ls = globalThis?.localStorage;
    if (ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function') {
      return ls;
    }
  } catch {
    // Restricted iframe/CSP environments throw SecurityError on web storage access.
  }
  return null;
}

export function sanitizeProfile(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawUpgrades = src.upgrades && typeof src.upgrades === 'object' ? src.upgrades : {};
  const clampLevel = (v) => {
    if (!Number.isFinite(v)) return 0;
    const n = Math.floor(v);
    return n < 0 ? 0 : n > 5 ? 5 : n;
  };

  const bestLaps = {};
  if (src.bestLaps && typeof src.bestLaps === 'object' && !Array.isArray(src.bestLaps)) {
    for (const [trackId, ms] of Object.entries(src.bestLaps)) {
      if (typeof trackId === 'string' && trackId.length > 0 && Number.isFinite(ms) && ms > 0) {
        bestLaps[trackId] = ms;
      }
    }
  }

  const validModes = new Set(['time_trial', 'race', 'practice']);
  const validWeathers = new Set(['sunny', 'rain', 'night']);

  return {
    credits: Number.isFinite(src.credits) ? Math.max(0, Math.floor(src.credits)) : DEFAULT_PROFILE.credits,
    upgrades: {
      engine: clampLevel(rawUpgrades.engine),
      turbo: clampLevel(rawUpgrades.turbo),
      tires: clampLevel(rawUpgrades.tires),
      nitro: clampLevel(rawUpgrades.nitro),
    },
    bestLaps,
    selectedTrackId: typeof src.selectedTrackId === 'string' && src.selectedTrackId.length > 0
      ? src.selectedTrackId
      : DEFAULT_PROFILE.selectedTrackId,
    selectedCarId: typeof src.selectedCarId === 'string' && src.selectedCarId.length > 0
      ? src.selectedCarId
      : DEFAULT_PROFILE.selectedCarId,
    selectedMode: validModes.has(src.selectedMode) ? src.selectedMode : DEFAULT_PROFILE.selectedMode,
    selectedWeather: validWeathers.has(src.selectedWeather) ? src.selectedWeather : null,
    muted: typeof src.muted === 'boolean' ? src.muted : DEFAULT_PROFILE.muted,
  };
}

export function createStorage(namespace = 'brg_v2_', backingStorage = undefined) {
  const memory = new Map();

  function getBacking() {
    return resolveBackingStorage(backingStorage);
  }

  function hasPersistentStorage() {
    return getBacking() !== null;
  }

  function getJson(key, fallback = null) {
    const backing = getBacking();
    if (backing) {
      try {
        const raw = backing.getItem(namespace + key);
        if (typeof raw === 'string') {
          const parsed = JSON.parse(raw);
          memory.set(key, raw);
          return cloneValue(parsed);
        }
      } catch {
        return cloneValue(fallback);
      }
    }
    if (memory.has(key)) {
      try {
        return cloneValue(JSON.parse(memory.get(key)));
      } catch {
        return cloneValue(fallback);
      }
    }
    return cloneValue(fallback);
  }

  function setJson(key, value) {
    let raw;
    try {
      raw = JSON.stringify(value);
      if (raw === undefined) return false;
    } catch {
      return false;
    }
    memory.set(key, raw);
    const backing = getBacking();
    if (backing) {
      try {
        backing.setItem(namespace + key, raw);
      } catch {
        // QuotaExceededError or SecurityError: in-memory fallback remains intact.
      }
    }
    return true;
  }

  function remove(key) {
    memory.delete(key);
    const backing = getBacking();
    if (backing) {
      try {
        backing.removeItem(namespace + key);
      } catch {
        // Ignore backing errors.
      }
    }
  }

  function clear() {
    memory.clear();
    const backing = getBacking();
    if (backing) {
      try {
        if (typeof backing.length === 'number' && typeof backing.key === 'function') {
          const toRemove = [];
          for (let i = 0; i < backing.length; i++) {
            const k = backing.key(i);
            if (typeof k === 'string' && k.startsWith(namespace)) {
              toRemove.push(k);
            }
          }
          for (const k of toRemove) {
            backing.removeItem(k);
          }
        } else {
          backing.removeItem(namespace + 'profile');
        }
      } catch {
        // Ignore backing errors.
      }
    }
  }

  function loadProfile() {
    const raw = getJson('profile', null);
    return sanitizeProfile(raw);
  }

  function saveProfile(profile) {
    const clean = sanitizeProfile(profile);
    setJson('profile', clean);
    return clean;
  }

  function resetProfile() {
    const clean = sanitizeProfile(DEFAULT_PROFILE);
    setJson('profile', clean);
    return clean;
  }

  return {
    getJson,
    setJson,
    remove,
    clear,
    hasPersistentStorage,
    loadProfile,
    saveProfile,
    resetProfile,
  };
}

export const storage = createStorage();

export const getJson = (key, fallback = null) => storage.getJson(key, fallback);
export const setJson = (key, value) => storage.setJson(key, value);
export const remove = (key) => storage.remove(key);
export const clear = () => storage.clear();
export const loadProfile = () => storage.loadProfile();
export const saveProfile = (profile) => storage.saveProfile(profile);
export const resetProfile = () => storage.resetProfile();
