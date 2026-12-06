import {
  BOOLEAN_KEYS,
  DEFAULT_CONFIG,
  FIELD_BY_KEY,
  FIXED_LIGHT,
  STORAGE_KEY,
  clamp,
  sanitizeConfig,
  sanitizeFieldValue
} from './schema.js';

function getDefaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export class ConfigStore {
  constructor({ storage = getDefaultStorage(), storageKey = STORAGE_KEY, debounceMs = 80 } = {}) {
    this._storage = storage;
    this._storageKey = storageKey;
    this._debounceMs = debounceMs;
    this._listeners = new Set();
    this._debounceTimer = 0;
    this._legacySidePercent = null;
    this._legacyTopPercent = null;
    this._state = this._load();
  }

  _load() {
    if (!this._storage) return { ...DEFAULT_CONFIG };
    try {
      const raw = this._storage.getItem(this._storageKey);
      if (!raw) return { ...DEFAULT_CONFIG };
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (!Object.prototype.hasOwnProperty.call(parsed, 'haloManualSidePx') &&
            Number(parsed.haloManualSidePct) > 0) {
          this._legacySidePercent = Number(parsed.haloManualSidePct);
        }
        if (!Object.prototype.hasOwnProperty.call(parsed, 'haloManualTopPx') &&
            Number(parsed.haloManualTopPct) > 0) {
          this._legacyTopPercent = Number(parsed.haloManualTopPct);
        }
      }
      return sanitizeConfig(parsed);
    } catch (error) {
      console.warn('[AmbiFin] Lecture des préférences impossible', error);
      return { ...DEFAULT_CONFIG };
    }
  }

  _persist() {
    if (!this._storage) return;
    try {
      this._storage.setItem(this._storageKey, JSON.stringify(this._state));
    } catch (error) {
      console.warn('[AmbiFin] Enregistrement des préférences impossible', error);
    }
  }

  _notify() {
    const snapshot = this.get();
    for (const listener of this._listeners) {
      try {
        listener(snapshot);
      } catch (error) {
        console.warn('[AmbiFin] Erreur dans un écouteur de configuration', error);
      }
    }
  }

  get() {
    return { ...this._state };
  }

  getValue(key) {
    return this._state[key];
  }

  update(patch, { immediate = false } = {}) {
    if (!patch || typeof patch !== 'object') return this.get();

    const next = { ...this._state };
    for (const [key, value] of Object.entries(patch)) {
      if (Object.prototype.hasOwnProperty.call(FIELD_BY_KEY, key)) {
        next[key] = sanitizeFieldValue(key, value);
        if (key === 'haloManualSidePx') this._legacySidePercent = null;
        if (key === 'haloManualTopPx') this._legacyTopPercent = null;
      } else if (BOOLEAN_KEYS.includes(key) && typeof value === 'boolean') {
        next[key] = value;
      }
    }
    Object.assign(next, FIXED_LIGHT);
    this._state = next;
    this._persist();

    globalThis.clearTimeout(this._debounceTimer);
    this._debounceTimer = 0;

    if (immediate || this._debounceMs <= 0) {
      this._notify();
    } else {
      this._debounceTimer = globalThis.setTimeout(() => {
        this._debounceTimer = 0;
        this._notify();
      }, this._debounceMs);
    }
    return this.get();
  }

  migrateLegacyPercents(sourceWidth, sourceHeight) {
    if (this._legacySidePercent === null && this._legacyTopPercent === null) return false;
    if (!sourceWidth || !sourceHeight) return false;

    const patch = {};
    if (this._legacySidePercent !== null) {
      const max = FIELD_BY_KEY.haloManualSidePx.max;
      patch.haloManualSidePx = clamp(Math.round(sourceWidth * this._legacySidePercent / 100), 0, max);
      this._legacySidePercent = null;
    }
    if (this._legacyTopPercent !== null) {
      const max = FIELD_BY_KEY.haloManualTopPx.max;
      patch.haloManualTopPx = clamp(Math.round(sourceHeight * this._legacyTopPercent / 100), 0, max);
      this._legacyTopPercent = null;
    }
    this.update(patch, { immediate: true });
    return true;
  }

  reset() {
    this._legacySidePercent = null;
    this._legacyTopPercent = null;
    this._state = { ...DEFAULT_CONFIG };
    this._persist();
    globalThis.clearTimeout(this._debounceTimer);
    this._debounceTimer = 0;
    this._notify();
    return this.get();
  }

  subscribe(listener) {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  destroy() {
    globalThis.clearTimeout(this._debounceTimer);
    this._debounceTimer = 0;
    this._listeners.clear();
  }
}
