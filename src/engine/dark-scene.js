import { clamp } from '../config/schema.js';

const DARK_LOW_LUMA = 6;
const DARK_HIGH_LUMA = 28;

export function estimateAverageLuminance(pixels) {
  if (!pixels || pixels.length < 4) return 255;
  let total = 0;
  let samples = 0;
  // Echantillonnage d'un pixel sur 16 pour rester sous 0.05 ms.
  for (let i = 0; i + 2 < pixels.length; i += 64) {
    total += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    samples++;
  }
  return samples > 0 ? total / samples : 255;
}

export function computeDarkSceneGain(avgLuminance) {
  if (avgLuminance <= DARK_LOW_LUMA) return 0;
  if (avgLuminance >= DARK_HIGH_LUMA) return 1;
  const t = (avgLuminance - DARK_LOW_LUMA) / (DARK_HIGH_LUMA - DARK_LOW_LUMA);
  // Courbe smoothstep pour une transition sans a-coup.
  return t * t * (3 - 2 * t);
}

export class DarkSceneDamper {
  constructor() {
    this._currentGain = 1;
    this._lastUpdateAt = 0;
  }

  get gain() {
    return this._currentGain;
  }

  reset() {
    this._currentGain = 1;
    this._lastUpdateAt = 0;
  }

  update(pixels, enabled, smoothingMs, now) {
    if (!enabled) {
      this._currentGain = 1;
      this._lastUpdateAt = now;
      return 1;
    }

    const avg = estimateAverageLuminance(pixels);
    const target = computeDarkSceneGain(avg);
    if (!this._lastUpdateAt) {
      this._currentGain = target;
      this._lastUpdateAt = now;
      return target;
    }

    const dt = Math.max(16, now - this._lastUpdateAt);
    const tau = Math.max(40, Number(smoothingMs) || 140);
    const alpha = clamp(1 - Math.exp(-dt / tau), 0.05, 0.85);
    this._currentGain += (target - this._currentGain) * alpha;
    this._lastUpdateAt = now;
    return this._currentGain;
  }
}
