import { createDefaultProfile, DEFAULT_UPGRADES, readUpgradeLevels } from '../data/upgrades.js';
import { CAR_BY_ID } from '../data/cars.js';
import { TRACKS_BY_ID } from '../data/tracks.js';

export const DEFAULT_PROFILE = Object.freeze({
  ...createDefaultProfile(), upgrades: DEFAULT_UPGRADES, bestLaps: Object.freeze({}),
});

const record = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const choices = {
  selectedTrackId: Object.keys(TRACKS_BY_ID), selectedCarId: Object.keys(CAR_BY_ID),
  selectedMode: ['race','time_trial','practice','championship'], selectedWeather: ['night','rain','sunny','dynamic'],
};
export function sanitizeProfile(raw) {
  const input = record(raw), {credits, upgrades, bestLaps, totalDriftScore, racesCompleted, muted, selectedCompound} = input;
  const nonnegative = (n, fallback=0) => Number.isFinite(n) ? Math.max(0,n) : fallback;
  const result = {
    credits: Math.floor(nonnegative(credits, DEFAULT_PROFILE.credits)), upgrades: readUpgradeLevels(upgrades),
    bestLaps: Object.fromEntries(Object.entries(record(bestLaps)).filter(([id,ms]) => id && !(id in Object.prototype) && Number.isFinite(ms) && ms>0)),
    totalDriftScore: nonnegative(totalDriftScore), racesCompleted: Math.floor(nonnegative(racesCompleted)),
    muted: muted===true,
  };
  for(const [key,allowed] of Object.entries(choices)) {
    const value=input[key];
    result[key]=allowed.includes(value)?value:DEFAULT_PROFILE[key];
  }
  if(['soft','hard','wet'].includes(selectedCompound)) result.selectedCompound=selectedCompound;
  return result;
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
  function sync(key, method, value) {
    try {backing()?.[method](namespace+key,value);overrides.delete(key);}
    catch {overrides.add(key);}
  }
  function setJson(key, value) {
    let text;
    try {text=JSON.stringify(value);} catch {return false;}
    if(text===undefined)return false;
    cache.set(key,text);restored.add(key);
    sync(key,'setItem',text);
    return true;
  }
  function remove(key) {
    cache.delete(key);restored.delete(key);
    sync(key,'removeItem');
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
