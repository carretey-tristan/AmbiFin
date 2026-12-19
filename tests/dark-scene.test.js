import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DarkSceneDamper,
  computeDarkSceneGain,
  estimateAverageLuminance
} from '../src/engine/dark-scene.js';

function solidPixels(r, g, b, count = 256 * 144) {
  const arr = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    const k = i * 4;
    arr[k] = r;
    arr[k + 1] = g;
    arr[k + 2] = b;
    arr[k + 3] = 255;
  }
  return arr;
}

describe('dark-scene', () => {
  it('estime la luminance moyenne et applique une courbe douce', () => {
    assert.equal(Math.round(estimateAverageLuminance(solidPixels(0, 0, 0))), 0);
    assert.equal(Math.round(estimateAverageLuminance(solidPixels(200, 200, 200))), 200);

    assert.equal(computeDarkSceneGain(3), 0);
    assert.equal(computeDarkSceneGain(40), 1);
    const mid = computeDarkSceneGain(17);
    assert.ok(mid > 0.3 && mid < 0.7);
  });

  it('lisse le gain dans le temps et renvoie 1 quand desactive', () => {
    const damper = new DarkSceneDamper();
    const bright = solidPixels(180, 180, 180);
    const black = solidPixels(0, 0, 0);

    assert.equal(damper.update(black, false, 140, 1000), 1);

    damper.reset();
    assert.equal(damper.update(bright, true, 140, 1000), 1);
    const step1 = damper.update(black, true, 140, 1050);
    const step2 = damper.update(black, true, 140, 1150);
    assert.ok(step1 < 1 && step1 > 0.5);
    assert.ok(step2 < step1);
  });
});
