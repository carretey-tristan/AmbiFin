import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_CONFIG,
  FIXED_LIGHT,
  STORAGE_KEY,
  formatFieldValue,
  sanitizeConfig
} from '../src/config/schema.js';
import { ConfigStore } from '../src/config/store.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  };
}

describe('schema', () => {
  it('borne les champs numeriques et force les constantes fixes', () => {
    const result = sanitizeConfig({
      blur: 999,
      fps: 3,
      resolution: 0.01,
      haloManualSidePx: 142.6,
      spread: 12,
      brightness: 5,
      saturation: 0,
      enabled: true,
      removeBlackBars: 'oui'
    });

    assert.equal(result.blur, 40);
    assert.equal(result.fps, 10);
    assert.equal(result.resolution, 0.25);
    assert.equal(result.haloManualSidePx, 143);
    assert.equal(result.spread, FIXED_LIGHT.spread);
    assert.equal(result.brightness, FIXED_LIGHT.brightness);
    assert.equal(result.saturation, FIXED_LIGHT.saturation);
    assert.equal(result.enabled, true);
    assert.equal(result.removeBlackBars, false);
  });

  it('formate correctement les valeurs selon le type de champ', () => {
    assert.equal(formatFieldValue('step', 0.015), '0.015');
    assert.equal(formatFieldValue('fps', 30.4), '30');
    assert.equal(formatFieldValue('blur', 12.7), '12.7%');
    assert.equal(formatFieldValue('edgeBlendWidth', 30), '30 px');
    assert.equal(formatFieldValue('resolution', 0.75), '0.75×');
  });
});

describe('ConfigStore', () => {
  it('charge, met a jour, persiste et reinitialise les preferences', () => {
    const storage = createMemoryStorage();
    const store = new ConfigStore({ storage, debounceMs: 0 });
    const events = [];
    const unsubscribe = store.subscribe((cfg) => events.push(cfg));

    assert.equal(store.getValue('enabled'), false);

    store.update({ enabled: true, blur: 20 }, { immediate: true });
    assert.equal(store.getValue('enabled'), true);
    assert.equal(store.getValue('blur'), 20);
    assert.equal(events.length, 1);

    const saved = JSON.parse(storage.getItem(STORAGE_KEY));
    assert.equal(saved.enabled, true);
    assert.equal(saved.blur, 20);

    store.reset();
    assert.deepEqual(store.get(), DEFAULT_CONFIG);
    assert.equal(events.length, 2);

    unsubscribe();
    store.destroy();
  });

  it('migre les anciennes marges en pourcentage vers des pixels reels', () => {
    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        haloManualSidePct: 10,
        haloManualTopPct: 12.5
      })
    });

    const store = new ConfigStore({ storage, debounceMs: 0 });
    assert.equal(store.getValue('haloManualSidePx'), 0);
    assert.equal(store.getValue('haloManualTopPx'), 0);

    const migrated = store.migrateLegacyPercents(1920, 1080);
    assert.equal(migrated, true);
    assert.equal(store.getValue('haloManualSidePx'), 192);
    assert.equal(store.getValue('haloManualTopPx'), 135);

    // Une seconde migration ne doit rien refaire.
    assert.equal(store.migrateLegacyPercents(3840, 2160), false);
    assert.equal(store.getValue('haloManualSidePx'), 192);
    store.destroy();
  });
});
