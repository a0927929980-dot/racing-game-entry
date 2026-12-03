import { CAR_BY_ID } from '../data/cars.js';
import { TRACKS_BY_ID } from '../data/tracks.js';

export const DEFAULT_PROFILE = Object.freeze({
  credits: 300,
  upgrades: Object.freeze({ engine: 0, turbo: 0, tires: 0, nitro: 0 }),
  bestLaps: Object.freeze({}),
  totalDriftScore: 0,
  racesCompleted: 0,
  selectedTrackId: 'night_city',
  selectedCarId: 'apex_gt',
  selectedMode: 'race',
  selectedWeather: 'night',
  muted: false,
});

const FORBIDDEN_BEST_LAP_KEYS = new Set([
  '__proto__',
  'constructor',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'toLocaleString',
  'isPrototypeOf',
  'propertyIsEnumerable',
]);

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
      if (
        typeof trackId === 'string' &&
        trackId.length > 0 &&
        !FORBIDDEN_BEST_LAP_KEYS.has(trackId) &&
        !(trackId in Object.prototype) &&
        Number.isFinite(ms) &&
        ms > 0
      ) {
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
    totalDriftScore: Number.isFinite(src.totalDriftScore)
      ? Math.max(0, src.totalDriftScore)
      : DEFAULT_PROFILE.totalDriftScore,
    racesCompleted: Number.isFinite(src.racesCompleted)
      ? Math.max(0, Math.floor(src.racesCompleted))
      : DEFAULT_PROFILE.racesCompleted,
    selectedTrackId: typeof src.selectedTrackId === 'string' && Object.hasOwn(TRACKS_BY_ID, src.selectedTrackId)
      ? src.selectedTrackId
      : DEFAULT_PROFILE.selectedTrackId,
    selectedCarId: typeof src.selectedCarId === 'string' && Object.hasOwn(CAR_BY_ID, src.selectedCarId)
      ? src.selectedCarId
      : DEFAULT_PROFILE.selectedCarId,
    selectedMode: validModes.has(src.selectedMode) ? src.selectedMode : DEFAULT_PROFILE.selectedMode,
    selectedWeather: validWeathers.has(src.selectedWeather) ? src.selectedWeather : DEFAULT_PROFILE.selectedWeather,
    muted: typeof src.muted === 'boolean' ? src.muted : DEFAULT_PROFILE.muted,
  };
}

export function createStorage(namespace = 'brg_v2_', backingStorage = undefined) {
  const memory = new Map();
  const dirtyKeys = new Set();
  const deletedKeys = new Set();
  const restoredAfterClear = new Set();
  let backingClearFailed = false;

  function getBacking() {
    return resolveBackingStorage(backingStorage);
  }

  function hasPersistentStorage() {
    return getBacking() !== null;
  }

  function getJson(key, fallback = null) {
    if (deletedKeys.has(key)) {
      return cloneValue(fallback);
    }
    if (dirtyKeys.has(key)) {
      if (memory.has(key)) {
        try {
          return cloneValue(JSON.parse(memory.get(key)));
        } catch {
          return cloneValue(fallback);
        }
      }
      return cloneValue(fallback);
    }
    if (backingClearFailed && !restoredAfterClear.has(key)) {
      return cloneValue(fallback);
    }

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
        // Fall through to in-memory fallback when backing read or parse fails.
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
    deletedKeys.delete(key);
    if (backingClearFailed) restoredAfterClear.add(key);

    const backing = getBacking();
    if (backing) {
      try {
        backing.setItem(namespace + key, raw);
        dirtyKeys.delete(key);
      } catch {
        // QuotaExceededError or SecurityError: in-memory fallback becomes authoritative for key.
        dirtyKeys.add(key);
      }
    } else {
      dirtyKeys.delete(key);
    }
    return true;
  }

  function remove(key) {
    memory.delete(key);
    dirtyKeys.delete(key);
    restoredAfterClear.delete(key);
    const backing = getBacking();
    if (backing) {
      try {
        backing.removeItem(namespace + key);
        deletedKeys.delete(key);
      } catch {
        deletedKeys.add(key);
      }
    } else {
      deletedKeys.delete(key);
    }
  }

  function clear() {
    const knownKeys = new Set([...memory.keys(), ...dirtyKeys, ...deletedKeys, 'profile']);
    memory.clear();
    dirtyKeys.clear();
    deletedKeys.clear();
    restoredAfterClear.clear();
    backingClearFailed = false;

    const backing = getBacking();
    if (backing) {
      try {
        const toRemove = new Set();
        for (const k of knownKeys) {
          toRemove.add(namespace + k);
        }
        if (typeof backing.length === 'number' && typeof backing.key === 'function') {
          for (let i = 0; i < backing.length; i++) {
            const k = backing.key(i);
            if (typeof k === 'string' && k.startsWith(namespace)) {
              toRemove.add(k);
            }
          }
        }
        for (const fullKey of toRemove) {
          try {
            backing.removeItem(fullKey);
          } catch {
            backingClearFailed = true;
            if (fullKey.startsWith(namespace)) {
              deletedKeys.add(fullKey.slice(namespace.length));
            }
          }
        }
      } catch {
        backingClearFailed = true;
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
