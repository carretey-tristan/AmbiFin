import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeHorizontalFadeRow } from '../src/engine/fade-mask.js';

describe('computeHorizontalFadeRow', () => {
  it('conserve une opacite pleine dans la zone video et diminue vers les bords', () => {
    const width = 200;
    const leftEdge = 50;
    const rightEdge = 150;
    const row = computeHorizontalFadeRow(width, leftEdge, rightEdge, {
      fadeStart: 0,
      fadeEnd: 1,
      fadePower: 1,
      fadeStrength: 1
    });

    assert.equal(row.length, width * 4);
    // Centre de la video : alpha = 255
    assert.equal(row[100 * 4 + 3], 255);
    assert.equal(row[60 * 4 + 3], 255);
    assert.equal(row[140 * 4 + 3], 255);

    // Proche des bords exterieurs : proche de 0
    assert.ok(row[0 * 4 + 3] < 10);
    assert.ok(row[(width - 1) * 4 + 3] < 10);

    // Monotonie sur la marge gauche (croissant de 0 vers leftEdge)
    for (let x = 1; x < leftEdge; x++) {
      assert.ok(row[x * 4 + 3] >= row[(x - 1) * 4 + 3]);
    }

    // Monotonie sur la marge droite (decroissant de rightEdge vers width - 1)
    for (let x = rightEdge + 1; x < width; x++) {
      assert.ok(row[x * 4 + 3] <= row[(x - 1) * 4 + 3]);
    }
  });

  it('desactive le fondu quand fadeStrength vaut 0', () => {
    const row = computeHorizontalFadeRow(100, 25, 75, {
      fadeStart: 0,
      fadeEnd: 1,
      fadePower: 1.5,
      fadeStrength: 0
    });

    for (let x = 0; x < 100; x++) {
      assert.equal(row[x * 4 + 3], 255);
    }
  });

  it('adapte independamment les marges gauche et droite asymetriques', () => {
    const row = computeHorizontalFadeRow(200, 20, 120, {
      fadeStart: 0,
      fadeEnd: 1,
      fadePower: 1,
      fadeStrength: 1
    });

    // A mi-distance de la marge gauche (x=10, 50% de 20) et droite (x=160, 50% de 80)
    const midLeftAlpha = row[10 * 4 + 3];
    const midRightAlpha = row[160 * 4 + 3];
    assert.ok(Math.abs(midLeftAlpha - midRightAlpha) <= 10);
  });

  it('ne fonce pas l overscan quand la video occupe toute la largeur', () => {
    const pad = 40;
    const width = 200 + 2 * pad;
    const row = computeHorizontalFadeRow(width, pad, width - pad, {
      fadeStart: 0,
      fadeEnd: 1,
      fadePower: 0.15,
      fadeStrength: 1,
      viewportLeft: pad,
      viewportRight: width - pad
    });

    for (let x = 0; x < width; x++) {
      assert.equal(row[x * 4 + 3], 255);
    }
  });
});
