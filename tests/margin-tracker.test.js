import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GpuMarginTracker,
  HaloMarginTracker,
  StrictCropTracker
} from '../src/detection/margin-tracker.js';

const W = 256;
const H = 144;

function makeFrame({ topBar = 0, bottomBar = 0, leftBar = 0, rightBar = 0, dark = false } = {}) {
  const pixels = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const bar = y < topBar || y >= H - bottomBar || x < leftBar || x >= W - rightBar;
      if (bar || dark) {
        pixels[idx] = 0;
        pixels[idx + 1] = 0;
        pixels[idx + 2] = 0;
        pixels[idx + 3] = 255;
      } else {
        const v = ((x * 11 + y * 17) % 150) + 70;
        pixels[idx] = v;
        pixels[idx + 1] = (v + 30) % 230;
        pixels[idx + 2] = 200;
        pixels[idx + 3] = 255;
      }
    }
  }
  return pixels;
}

describe('GpuMarginTracker', () => {
  it('confirme et verrouille les marges apres 4 mesures sur 1.2s puis reinitialise sur changement de resolution reelle', () => {
    const tracker = new GpuMarginTracker();
    const pillarbox = makeFrame({ leftBar: 32, rightBar: 32 });
    const darkFrame = makeFrame({ dark: true });
    const fullFrame = makeFrame();

    // 4 echantillons espaces de 450 ms (total 1350 ms >= 1200 ms)
    assert.equal(tracker.update(pillarbox, W, H, 1920, 1080, 1000), false);
    assert.equal(tracker.update(pillarbox, W, H, 1920, 1080, 1450), false);
    assert.equal(tracker.update(pillarbox, W, H, 1920, 1080, 1900), false);
    assert.equal(tracker.update(pillarbox, W, H, 1920, 1080, 2350), true);

    assert.equal(tracker.locked.sides, true);
    assert.ok(tracker.margins.left > 0.12);

    // Une scene sombre ne doit pas deverrouiller les marges.
    assert.equal(tracker.update(darkFrame, W, H, 1920, 1080, 4000), false);
    assert.equal(tracker.locked.sides, true);
    assert.ok(tracker.margins.left > 0.12);

    // Un changement reel des dimensions du canvas WebGPU reinitialise bien la detection.
    assert.equal(tracker.update(fullFrame, W, H, 2560, 1440, 5000), true);
    assert.equal(tracker.locked.sides, false);
    assert.equal(tracker.margins.left, 0);
  });
});

describe('HaloMarginTracker', () => {
  it('verrouille la mediane apres 10 mesures sur 9 secondes', () => {
    const tracker = new HaloMarginTracker();
    const letterbox = makeFrame({ topBar: 18, bottomBar: 18 });

    let t = 1000;
    for (let i = 0; i < 9; i++) {
      tracker.update(letterbox, W, H, 1920, 1080, t);
      assert.equal(tracker.auto.top, 0);
      t += 1000;
    }

    // 10e mesure a t = 10000 (9000 ms ecoules)
    tracker.update(letterbox, W, H, 1920, 1080, t);
    assert.ok(Math.abs(tracker.auto.top - 18 / H) < 0.01);
    assert.match(tracker.status, /verrouillé/);

    // Reset apres seek
    tracker.reset();
    assert.equal(tracker.auto.top, 0);
  });
});

describe('StrictCropTracker', () => {
  it('confirme le recadrage strict apres 10 echantillons et le reinitialise apres seek', () => {
    const tracker = new StrictCropTracker();
    const letterbox = makeFrame({ topBar: 18, bottomBar: 18 });
    const fullFrame = makeFrame();

    let t = 1000;
    for (let i = 0; i < 9; i++) {
      const changed = tracker.update(
        letterbox,
        W,
        H,
        { horizontalEnabled: true, verticalEnabled: false },
        t
      );
      assert.equal(changed, false);
      t += 1000;
    }

    const confirmed = tracker.update(
      letterbox,
      W,
      H,
      { horizontalEnabled: true, verticalEnabled: false },
      t
    );
    assert.equal(confirmed, true);
    assert.ok(Math.abs(tracker.cropTop - 18 / H) < 0.01);
    assert.equal(tracker.horizontalStatus, 'Bandes confirmées');

    // Une image claire ne retire pas un recadrage deja verrouille.
    const afterBright = tracker.update(
      fullFrame,
      W,
      H,
      { horizontalEnabled: true, verticalEnabled: false },
      t + 1000
    );
    assert.equal(afterBright, false);
    assert.equal(tracker.horizontalStatus, 'Bandes verrouillées');
    assert.ok(tracker.cropTop > 0);

    // Seek remet le recadrage a zero.
    const seekChanged = tracker.resetForSeek({ horizontalEnabled: true, verticalEnabled: false });
    assert.equal(seekChanged, true);
    assert.equal(tracker.cropTop, 0);
  });
});
