import {
  analyzeGpuMargins,
  analyzeHaloEdge,
  analyzeStrictBars
} from './pixel-analysis.js';

const GPU_SCAN_INTERVAL_MS = 400;
const GPU_CONFIRM_SAMPLES = 4;
const GPU_CONFIRM_MS = 1200;
const GPU_REMOVE_GRACE_MS = 6000;

const BAR_SCAN_INTERVAL_MS = 900;
const BAR_CONFIRM_SAMPLES = 10;
const BAR_CONFIRM_MS = 9000;

export class GpuMarginTracker {
  constructor() {
    this.margins = { left: 0, right: 0, top: 0, bottom: 0 };
    this.locked = { sides: false, top: false };
    this._lastScanAt = -Infinity;
    this._candidateKey = '';
    this._candidateCount = 0;
    this._candidateStartAt = 0;
    this._sourceDimensionsKey = '';
  }

  reset() {
    this.margins = { left: 0, right: 0, top: 0, bottom: 0 };
    this.locked = { sides: false, top: false };
    this._candidateKey = '';
    this._candidateCount = 0;
    this._candidateStartAt = 0;
  }

  update(pixels, probeWidth, probeHeight, sourceWidth, sourceHeight, now) {
    if (!pixels || now - this._lastScanAt < GPU_SCAN_INTERVAL_MS) {
      return false;
    }
    this._lastScanAt = now;

    // Un changement reel des dimensions du canvas WebGPU autorise une nouvelle detection.
    const dimensionsKey = `${sourceWidth}x${sourceHeight}`;
    let resetChanged = false;
    if (this._sourceDimensionsKey && this._sourceDimensionsKey !== dimensionsKey) {
      resetChanged =
        this.margins.left > 0 ||
        this.margins.right > 0 ||
        this.margins.top > 0 ||
        this.margins.bottom > 0;
      this.reset();
    }
    this._sourceDimensionsKey = dimensionsKey;

    const analysis = analyzeGpuMargins(pixels, probeWidth, probeHeight);
    const candidate = {
      left: analysis.left,
      right: analysis.right,
      top: analysis.top,
      bottom: analysis.bottom
    };

    if (this.locked.sides) {
      candidate.left = this.margins.left;
      candidate.right = this.margins.right;
    }
    if (this.locked.top) {
      candidate.top = this.margins.top;
      candidate.bottom = this.margins.bottom;
    }

    if ((this.margins.left > 0 || this.margins.right > 0) && !analysis.sideOK && !analysis.sidesBorderLit) {
      candidate.left = this.margins.left;
      candidate.right = this.margins.right;
    }
    if ((this.margins.top > 0 || this.margins.bottom > 0) && !analysis.topOK && !analysis.topBorderLit) {
      candidate.top = this.margins.top;
      candidate.bottom = this.margins.bottom;
    }

    const key = [candidate.left, candidate.right, candidate.top, candidate.bottom]
      .map((value) => Math.round(value * 100))
      .join(':');

    if (this._candidateKey !== key) {
      this._candidateKey = key;
      this._candidateCount = 1;
      this._candidateStartAt = now;
      return resetChanged;
    }

    this._candidateCount++;
    if (this._candidateCount < GPU_CONFIRM_SAMPLES || now - this._candidateStartAt < GPU_CONFIRM_MS) {
      return resetChanged;
    }

    const removing =
      (this.margins.left > 0 && candidate.left === 0) ||
      (this.margins.top > 0 && candidate.top === 0);
    if (removing && now - this._candidateStartAt < GPU_REMOVE_GRACE_MS) {
      return resetChanged;
    }

    const unchanged =
      Math.abs(this.margins.left - candidate.left) < 0.006 &&
      Math.abs(this.margins.right - candidate.right) < 0.006 &&
      Math.abs(this.margins.top - candidate.top) < 0.006 &&
      Math.abs(this.margins.bottom - candidate.bottom) < 0.006;

    if (unchanged) {
      return resetChanged;
    }

    Object.assign(this.margins, candidate);
    if (analysis.sideOK && candidate.left > 0 && candidate.right > 0) {
      this.locked.sides = true;
    }
    if (analysis.topOK && candidate.top > 0 && candidate.bottom > 0) {
      this.locked.top = true;
    }
    return true;
  }
}

function createHaloAxisState() {
  return { value: -1, since: 0, hits: 0, lastHit: 0, samples: [], locked: false };
}

export class HaloMarginTracker {
  constructor() {
    this.auto = { sides: 0, top: 0 };
    this._candidates = {
      sides: createHaloAxisState(),
      top: createHaloAxisState()
    };
    this._status = 'En attente';
  }

  get status() {
    return this._status;
  }

  setStatus(text) {
    this._status = text;
  }

  reset() {
    this.auto.sides = 0;
    this.auto.top = 0;
    this._candidates.sides = createHaloAxisState();
    this._candidates.top = createHaloAxisState();
    this._status = 'En attente de confirmation';
  }

  update(pixels, probeWidth, probeHeight, sourceWidth, sourceHeight, now) {
    const results = {
      sides: analyzeHaloEdge(pixels, probeWidth, probeHeight, 'sides'),
      top: analyzeHaloEdge(pixels, probeWidth, probeHeight, 'top')
    };

    for (const key of ['sides', 'top']) {
      const result = results[key];
      const candidate = this._candidates[key];
      if (candidate.locked) continue;

      if (result.kind === 'bars') {
        const stable =
          Math.abs(candidate.value - result.amount) <= 0.008 &&
          (!candidate.lastHit || now - candidate.lastHit <= 2700);

        if (!stable) {
          candidate.value = result.amount;
          candidate.hits = 0;
          candidate.since = now;
          candidate.samples = [];
        }

        candidate.hits++;
        candidate.lastHit = now;
        candidate.samples.push(result.amount);
        if (candidate.samples.length > 16) candidate.samples.shift();

        if (candidate.hits >= BAR_CONFIRM_SAMPLES && now - candidate.since >= BAR_CONFIRM_MS) {
          const sorted = candidate.samples.slice().sort((a, b) => a - b);
          const median = sorted[Math.floor(sorted.length / 2)];
          const probeSize = key === 'sides' ? probeWidth : probeHeight;
          this.auto[key] = Math.round(median * probeSize) / probeSize;
          candidate.locked = true;
        }
      } else if (result.kind === 'no-bars') {
        Object.assign(candidate, createHaloAxisState());
      } else if (candidate.lastHit && now - candidate.lastHit > 5000) {
        Object.assign(candidate, createHaloAxisState());
      }
    }

    const formatAxis = (key) => {
      const candidate = this._candidates[key];
      if (candidate.locked) return 'verrouillé pour cette lecture';
      if (candidate.hits > 0) {
        const hits = Math.min(candidate.hits, BAR_CONFIRM_SAMPLES);
        const seconds = Math.min(9, Math.floor((now - candidate.since) / 1000));
        return `analyse ${hits}/${BAR_CONFIRM_SAMPLES} (${seconds} s/9)`;
      }
      return 'aucune bande confirmée';
    };

    const sidesPx = Math.round(this.auto.sides * sourceWidth);
    const topPx = Math.round(this.auto.top * sourceHeight);
    this._status =
      `Côtés : ${sidesPx} px (${formatAxis('sides')}) ; ` +
      `haut/bas : ${topPx} px (${formatAxis('top')})`;
  }
}

function createStrictAxisState(tolerance) {
  return {
    crop: 0,
    candidate: 0,
    since: 0,
    samples: 0,
    tolerance,
    status: 'Désactivé'
  };
}

export class StrictCropTracker {
  constructor() {
    this._horizontal = createStrictAxisState(0.008);
    this._vertical = createStrictAxisState(0.006);
  }

  get cropTop() {
    return this._horizontal.crop;
  }

  get cropLeft() {
    return this._vertical.crop;
  }

  get horizontalStatus() {
    return this._horizontal.status;
  }

  get verticalStatus() {
    return this._vertical.status;
  }

  _resetCandidate(state) {
    state.candidate = 0;
    state.since = 0;
    state.samples = 0;
  }

  disableHorizontal() {
    const changed = this._horizontal.crop !== 0;
    this._horizontal.crop = 0;
    this._resetCandidate(this._horizontal);
    this._horizontal.status = 'Désactivé';
    return changed;
  }

  disableVertical() {
    const changed = this._vertical.crop !== 0;
    this._vertical.crop = 0;
    this._resetCandidate(this._vertical);
    this._vertical.status = 'Désactivé';
    return changed;
  }

  prepareHorizontal() {
    this._resetCandidate(this._horizontal);
    this._horizontal.status = 'Vérification en cours';
  }

  prepareVertical() {
    this._resetCandidate(this._vertical);
    this._vertical.status = 'Vérification en cours';
  }

  setUnavailable() {
    this._horizontal.status = 'Capture indisponible';
    this._vertical.status = 'Capture indisponible';
  }

  resetForSeek({ horizontalEnabled, verticalEnabled }) {
    const changed = this._horizontal.crop !== 0 || this._vertical.crop !== 0;
    this._horizontal.crop = 0;
    this._vertical.crop = 0;
    this._resetCandidate(this._horizontal);
    this._resetCandidate(this._vertical);
    this._horizontal.status = horizontalEnabled ? 'Vérification en cours' : 'Désactivé';
    this._vertical.status = verticalEnabled ? 'Vérification en cours' : 'Désactivé';
    return changed;
  }

  _applyAxis(state, result, now) {
    if (result.kind === 'bars') {
      if (Math.abs(result.amount - state.candidate) <= state.tolerance) {
        state.samples++;
      } else {
        state.candidate = result.amount;
        state.since = now;
        state.samples = 1;
      }

      if (state.crop === 0) {
        state.status = 'Vérification en cours';
        if (state.samples >= BAR_CONFIRM_SAMPLES && now - state.since >= BAR_CONFIRM_MS) {
          state.crop = result.amount;
          state.status = 'Bandes confirmées';
          return true;
        }
      } else {
        state.status = 'Bandes confirmées';
      }
      return false;
    }

    this._resetCandidate(state);
    if (result.kind === 'no-bars') {
      state.status = state.crop > 0 ? 'Bandes verrouillées' : 'Aucune bande';
    } else {
      state.status = state.crop > 0 ? 'Bandes verrouillées' : 'Image incertaine';
    }
    return false;
  }

  update(pixels, probeWidth, probeHeight, { horizontalEnabled, verticalEnabled }, now) {
    let changed = false;
    if (!horizontalEnabled && this._horizontal.crop !== 0) {
      changed = this.disableHorizontal() || changed;
    }
    if (!verticalEnabled && this._vertical.crop !== 0) {
      changed = this.disableVertical() || changed;
    }

    if (horizontalEnabled) {
      const result = analyzeStrictBars(pixels, probeWidth, probeHeight, 'horizontal');
      changed = this._applyAxis(this._horizontal, result, now) || changed;
    }
    if (verticalEnabled) {
      const result = analyzeStrictBars(pixels, probeWidth, probeHeight, 'vertical');
      changed = this._applyAxis(this._vertical, result, now) || changed;
    }
    return changed;
  }
}

export { BAR_SCAN_INTERVAL_MS };
