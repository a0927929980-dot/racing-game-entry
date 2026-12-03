import { createDefaultProfile, DEFAULT_UPGRADES, readUpgradeLevels } from '../data/upgrades.js';
import { CAR_BY_ID } from '../data/cars.js';
import { TRACKS_BY_ID } from '../data/tracks.js';

export const DEFAULT_PROFILE = Object.freeze({
  ...createDefaultProfile(), upgrades: DEFAULT_UPGRADES, bestLaps: Object.freeze({}),
});

export function sanitizeProfile(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const { credits, upgrades, bestLaps, totalDriftScore, racesCompleted, selectedTrackId, selectedCarId,
    selectedMode, selectedWeather, muted } = src;
  const laps = Object.entries(bestLaps && typeof bestLaps === 'object' && !Array.isArray(bestLaps) ? bestLaps : {})
    .filter(([id, ms]) => id && !(id in Object.prototype) && Number.isFinite(ms) && ms > 0);
  const defaults = DEFAULT_PROFILE;
  const nonnegative = (n, fallback) => Number.isFinite(n) ? Math.max(0, n) : fallback;
  return {
    credits: Math.floor(nonnegative(credits, defaults.credits)),
    upgrades: readUpgradeLevels(upgrades),
    bestLaps: Object.fromEntries(laps),
    totalDriftScore: nonnegative(totalDriftScore, 0),
    racesCompleted: Math.floor(nonnegative(racesCompleted, 0)),
    selectedTrackId: typeof selectedTrackId === 'string' && Object.hasOwn(TRACKS_BY_ID, selectedTrackId) ? selectedTrackId : defaults.selectedTrackId,
    selectedCarId: typeof selectedCarId === 'string' && Object.hasOwn(CAR_BY_ID, selectedCarId) ? selectedCarId : defaults.selectedCarId,
    selectedMode: ['race','time_trial','practice','championship'].includes(selectedMode) ? selectedMode : defaults.selectedMode,
    selectedWeather: ['night','rain','sunny'].includes(selectedWeather) ? selectedWeather : defaults.selectedWeather,
    muted: muted === true,
  };
}

export function createStorage(namespace = 'brg_v2_', backingStorage = undefined) {
  const cache = new Map(), overrides = new Set(), restored = new Set();
  let suppressOldKeys = false;
  function backing() {
    try { return backingStorage === undefined ? globalThis?.localStorage : backingStorage; }
    catch { return null; }
  }
  function getJson(key, fallback = null) {
    const store = backing();
    if (store && !overrides.has(key) && (!suppressOldKeys || restored.has(key))) {
      try {
        const text = store.getItem(namespace + key);
        if (typeof text === 'string') {
          const value = JSON.parse(text);
          cache.set(key, text);
          return value;
        }
        cache.delete(key);
        restored.delete(key);
      } catch { /* Retain the last readable value. */ }
    }
    if (cache.has(key)) return JSON.parse(cache.get(key));
    return fallback && typeof fallback === 'object' ? JSON.parse(JSON.stringify(fallback)) : fallback;
  }
  function setJson(key, value) {
    let text;
    try { text = JSON.stringify(value); } catch { return false; }
    if (text === undefined) return false;
    cache.set(key, text);
    restored.add(key);
    try {
      backing()?.setItem(namespace + key, text);
      overrides.delete(key);
    } catch { overrides.add(key); }
    return true;
  }
  function remove(key) {
    cache.delete(key);
    restored.delete(key);
    try {
      backing()?.removeItem(namespace + key);
      overrides.delete(key);
    } catch { overrides.add(key); }
  }
  function clear() {
    const keys = new Set([...cache.keys(), ...overrides, 'profile']);
    const store = backing();
    let scanned = false;
    try {
      const count = store?.length;
      if (Number.isInteger(count) && typeof store.key === 'function') {
        for (let i = 0; i < count; i++) {
          const key = store.key(i);
          if (key?.startsWith(namespace)) keys.add(key.slice(namespace.length));
        }
        scanned = true;
      }
    } catch { suppressOldKeys = true; }
    for (const key of keys) remove(key);
    if (overrides.size) suppressOldKeys = true;
    else if (scanned || !store) suppressOldKeys = false;
  }
  function saveProfile(profile) {
    const clean = sanitizeProfile(profile);
    setJson('profile', clean);
    return clean;
  }
  return { getJson, setJson, remove, clear, hasPersistentStorage: () => Boolean(backing()), saveProfile,
    loadProfile: () => sanitizeProfile(getJson('profile')),
    resetProfile: () => saveProfile(DEFAULT_PROFILE) };
}

export const storage = createStorage();
export const { getJson, setJson, remove, clear, loadProfile, saveProfile, resetProfile } = storage;
