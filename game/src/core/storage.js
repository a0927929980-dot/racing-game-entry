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
  const src = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const upgradesVal = src.upgrades;
  const rawUpgrades =
    upgradesVal !== null && typeof upgradesVal === 'object' && !Array.isArray(upgradesVal)
      ? upgradesVal
      : {};
  const clampLevel = (v) => {
    if (!Number.isFinite(v)) return 0;
    const n = Math.floor(v);
    return n <= 0 ? 0 : n > 5 ? 5 : n;
  };

  const rawEngine = Object.hasOwn(rawUpgrades, 'engine') ? rawUpgrades.engine : 0;
  const rawTurbo = Object.hasOwn(rawUpgrades, 'turbo') ? rawUpgrades.turbo : 0;
  const rawTires = Object.hasOwn(rawUpgrades, 'tires') ? rawUpgrades.tires : 0;
  const rawNitro = Object.hasOwn(rawUpgrades, 'nitro') ? rawUpgrades.nitro : 0;

  const bestLaps = {};
  const rawBestLaps = src.bestLaps;
  if (rawBestLaps !== null && typeof rawBestLaps === 'object' && !Array.isArray(rawBestLaps)) {
    for (const [trackId, ms] of Object.entries(rawBestLaps)) {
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

  const rawCredits = src.credits;
  const rawTotalDriftScore = src.totalDriftScore;
  const rawRacesCompleted = src.racesCompleted;
  const rawSelectedTrackId = src.selectedTrackId;
  const rawSelectedCarId = src.selectedCarId;
  const rawSelectedMode = src.selectedMode;
  const rawSelectedWeather = src.selectedWeather;
  const rawMuted = src.muted;

  return {
    credits: Number.isFinite(rawCredits)
      ? (rawCredits < 1 ? 0 : Math.floor(rawCredits))
      : DEFAULT_PROFILE.credits,
    upgrades: {
      engine: clampLevel(rawEngine),
      turbo: clampLevel(rawTurbo),
      tires: clampLevel(rawTires),
      nitro: clampLevel(rawNitro),
    },
    bestLaps,
    totalDriftScore: Number.isFinite(rawTotalDriftScore)
      ? (rawTotalDriftScore <= 0 ? 0 : rawTotalDriftScore)
      : DEFAULT_PROFILE.totalDriftScore,
    racesCompleted: Number.isFinite(rawRacesCompleted)
      ? (rawRacesCompleted < 1 ? 0 : Math.floor(rawRacesCompleted))
      : DEFAULT_PROFILE.racesCompleted,
    selectedTrackId:
      typeof rawSelectedTrackId === 'string' && Object.hasOwn(TRACKS_BY_ID, rawSelectedTrackId)
        ? rawSelectedTrackId
        : DEFAULT_PROFILE.selectedTrackId,
    selectedCarId:
      typeof rawSelectedCarId === 'string' && Object.hasOwn(CAR_BY_ID, rawSelectedCarId)
        ? rawSelectedCarId
        : DEFAULT_PROFILE.selectedCarId,
    selectedMode:
      typeof rawSelectedMode === 'string' && validModes.has(rawSelectedMode)
        ? rawSelectedMode
        : DEFAULT_PROFILE.selectedMode,
    selectedWeather:
      typeof rawSelectedWeather === 'string' && validWeathers.has(rawSelectedWeather)
        ? rawSelectedWeather
        : DEFAULT_PROFILE.selectedWeather,
    muted: typeof rawMuted === 'boolean' ? rawMuted : DEFAULT_PROFILE.muted,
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
      let raw;
      let readOk = false;
      try {
        raw = backing.getItem(namespace + key);
        readOk = true;
      } catch {
        // Fall through to in-memory fallback when backing read fails.
      }
      if (readOk) {
        if (typeof raw === 'string') {
          try {
            const parsed = JSON.parse(raw);
            memory.set(key, raw);
            return cloneValue(parsed);
          } catch {
            // Fall through to in-memory fallback when backing value is corrupt.
          }
        } else {
          // Backing cleanly reported absent key; evict stale in-memory cache.
          memory.delete(key);
          restoredAfterClear.delete(key);
          return cloneValue(fallback);
        }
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

    const backing = getBacking();
    if (!backing) {
      backingClearFailed = false;
      return;
    }

    let enumerated = false;
    let clearFailed = false;
    const toRemove = new Set();
    for (const k of knownKeys) {
      toRemove.add(namespace + k);
    }
    try {
      const len = backing.length;
      if (Number.isInteger(len) && len >= 0 && typeof backing.key === 'function') {
        for (let i = 0; i < len; i++) {
          const k = backing.key(i);
          if (typeof k === 'string' && k.startsWith(namespace)) {
            toRemove.add(k);
          }
        }
        enumerated = true;
      }
    } catch {
      clearFailed = true;
    }

    for (const fullKey of toRemove) {
      try {
        backing.removeItem(fullKey);
      } catch {
        clearFailed = true;
        if (fullKey.startsWith(namespace)) {
          deletedKeys.add(fullKey.slice(namespace.length));
        }
      }
    }

    if (clearFailed) {
      backingClearFailed = true;
    } else if (enumerated) {
      backingClearFailed = false;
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
