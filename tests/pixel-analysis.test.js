import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  analyzeGpuMargins,
  analyzeHaloEdge,
  analyzeStrictBars
} from '../src/detection/pixel-analysis.js';

const W = 256;
const H = 144;

function buildSyntheticFrame({
  topBar = 0,
  bottomBar = 0,
  leftBar = 0,
  rightBar = 0,
  darkScene = false
} = {}) {
  const pixels = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const inBar =
        y < topBar ||
        y >= H - bottomBar ||
        x < leftBar ||
        x >= W - rightBar;

      if (inBar || darkScene) {
        pixels[idx] = 2;
        pixels[idx + 1] = 2;
        pixels[idx + 2] = 2;
        pixels[idx + 3] = 255;
      } else {
        // Motif contraste simulant une vraie image video.
        const wave = ((x * 7 + y * 13) % 160) + 60;
        pixels[idx] = wave;
        pixels[idx + 1] = (wave + 40) % 240;
        pixels[idx + 2] = 180;
        pixels[idx + 3] = 255;
      }
    }
  }
  return pixels;
}

describe('analyzeGpuMargins', () => {
  it('detecte les marges pillarbox symetriques dans une frame WebGPU', () => {
    const pixels = buildSyntheticFrame({ leftBar: 32, rightBar: 32 });
    const res = analyzeGpuMargins(pixels, W, H);

    assert.equal(res.sideOK, true);
    assert.equal(res.topOK, false);
    assert.ok(Math.abs(res.left - 32 / W) < 0.01);
    assert.ok(Math.abs(res.right - 32 / W) < 0.01);
    assert.equal(res.sidesBorderLit, false);
  });

  it('detecte les marges letterbox symetriques dans une frame WebGPU', () => {
    const pixels = buildSyntheticFrame({ topBar: 18, bottomBar: 18 });
    const res = analyzeGpuMargins(pixels, W, H);

    assert.equal(res.topOK, true);
    assert.equal(res.sideOK, false);
    assert.ok(Math.abs(res.top - 18 / H) < 0.01);
    assert.ok(Math.abs(res.bottom - 18 / H) < 0.01);
  });

  it('ignore une scene completement noire', () => {
    const pixels = buildSyntheticFrame({ darkScene: true });
    const res = analyzeGpuMargins(pixels, W, H);

    assert.equal(res.sideOK, false);
    assert.equal(res.topOK, false);
  });

  it('signale des bordures eclairees sur une frame plein ecran', () => {
    const pixels = buildSyntheticFrame();
    const res = analyzeGpuMargins(pixels, W, H);

    assert.equal(res.sideOK, false);
    assert.equal(res.topOK, false);
    assert.equal(res.sidesBorderLit, true);
    assert.equal(res.topBorderLit, true);
  });
});

describe('analyzeHaloEdge', () => {
  it('detecte des bandes fines de 2 px pour le halo', () => {
    const pixels = buildSyntheticFrame({ topBar: 2, bottomBar: 2 });
    const res = analyzeHaloEdge(pixels, W, H, 'top');

    assert.equal(res.kind, 'bars');
    assert.ok(Math.abs(res.amount - 2 / H) < 0.005);
  });

  it('renvoie no-bars sur une image plein ecran lumineuse', () => {
    const pixels = buildSyntheticFrame();
    assert.equal(analyzeHaloEdge(pixels, W, H, 'sides').kind, 'no-bars');
    assert.equal(analyzeHaloEdge(pixels, W, H, 'top').kind, 'no-bars');
  });

  it('renvoie uncertain sur une scene noire', () => {
    const pixels = buildSyntheticFrame({ darkScene: true });
    assert.equal(analyzeHaloEdge(pixels, W, H, 'sides').kind, 'uncertain');
    assert.equal(analyzeHaloEdge(pixels, W, H, 'top').kind, 'uncertain');
  });
});

describe('analyzeStrictBars', () => {
  it('detecte les bandes letterbox horizontales strictes', () => {
    const pixels = buildSyntheticFrame({ topBar: 18, bottomBar: 18 });
    const res = analyzeStrictBars(pixels, W, H, 'horizontal');

    assert.equal(res.kind, 'bars');
    assert.ok(Math.abs(res.amount - 18 / H) < 0.005);
  });

  it('detecte les bandes pillarbox verticales strictes', () => {
    const pixels = buildSyntheticFrame({ leftBar: 32, rightBar: 32 });
    const res = analyzeStrictBars(pixels, W, H, 'vertical');

    assert.equal(res.kind, 'bars');
    assert.ok(Math.abs(res.amount - 32 / W) < 0.005);
  });

  it('rejette des bandes trop asymetriques', () => {
    const pixels = buildSyntheticFrame({ topBar: 18, bottomBar: 4 });
    const res = analyzeStrictBars(pixels, W, H, 'horizontal');

    assert.equal(res.kind, 'uncertain');
  });

  it('renvoie no-bars sur une image sans bande', () => {
    const pixels = buildSyntheticFrame();
    assert.equal(analyzeStrictBars(pixels, W, H, 'horizontal').kind, 'no-bars');
    assert.equal(analyzeStrictBars(pixels, W, H, 'vertical').kind, 'no-bars');
  });
});
