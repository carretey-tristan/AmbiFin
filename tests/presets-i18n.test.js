import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PRESETS,
  computeQuickAspectOffsets,
  findMatchingPreset
} from '../src/config/presets.js';
import { DEFAULT_CONFIG } from '../src/config/schema.js';
import { createTranslator, detectLocale } from '../src/i18n.js';

describe('presets', () => {
  it('identifie correctement un prereglage actif', () => {
    const cinema = PRESETS.find((p) => p.id === 'cinema');
    const merged = { ...DEFAULT_CONFIG, ...cinema.values };
    assert.equal(findMatchingPreset(merged), 'cinema');
    assert.equal(findMatchingPreset({ ...merged, blur: 33 }), null);
  });

  it('calcule les decalages pixels pour 2.39:1, 16:9 et 4:3 sur une source 1920x1080', () => {
    const scope = computeQuickAspectOffsets(2.39, 1920, 1080);
    assert.equal(scope.haloManualSidePx, 0);
    assert.ok(scope.haloManualTopPx > 130 && scope.haloManualTopPx < 145);

    const widescreen = computeQuickAspectOffsets(16 / 9, 1920, 1080);
    assert.deepEqual(widescreen, { haloManualSidePx: 0, haloManualTopPx: 0 });

    const classic = computeQuickAspectOffsets(4 / 3, 1920, 1080);
    assert.equal(classic.haloManualTopPx, 0);
    assert.equal(classic.haloManualSidePx, 240);
  });
});

describe('i18n', () => {
  it('detecte la langue et interpole les parametres', () => {
    assert.equal(detectLocale('fr-FR'), 'fr');
    assert.equal(detectLocale('en-US'), 'en');
    assert.equal(detectLocale('de-DE'), 'en');

    const tEn = createTranslator('en');
    assert.equal(tEn('tabLight'), 'Light');
    assert.equal(tEn('statusNoReady', { ready: 0, total: 2 }), 'No ready HTML5 video (0/2)');

    const tFr = createTranslator('fr');
    assert.equal(tFr('tabLight'), 'Lumière');
  });
});
