import { clamp } from '../config/schema.js';

export function computeHorizontalFadeRow(width, leftEdge, rightEdge, options) {
  const start = clamp(Number(options.fadeStart) || 0, 0, 0.95);
  const end = clamp(Number(options.fadeEnd) || 0.94, start + 0.01, 1);
  const power = Math.max(0.1, Number(options.fadePower) || 1.5);
  const strength = clamp(Number(options.fadeStrength) || 0, 0, 1);

  const viewportLeft = Number.isFinite(options.viewportLeft) ? options.viewportLeft : 0;
  const viewportRight = Number.isFinite(options.viewportRight) ? options.viewportRight : width;
  const leftSpace = leftEdge - viewportLeft;
  const rightSpace = viewportRight - rightEdge;
  const data = new Uint8ClampedArray(width * 4);

  for (let x = 0; x < width; x++) {
    const px = x + 0.5;
    let distance = 0;
    if (px < leftEdge && leftSpace > 1) {
      distance = clamp((leftEdge - px) / leftSpace, 0, 1);
    } else if (px > rightEdge && rightSpace > 1) {
      distance = clamp((px - rightEdge) / rightSpace, 0, 1);
    }

    const t = clamp((distance - start) / (end - start), 0, 1);
    const opacity = (1 - strength) + strength * Math.pow(1 - t, power);
    const offset = x * 4;
    data[offset] = 255;
    data[offset + 1] = 255;
    data[offset + 2] = 255;
    data[offset + 3] = Math.round(opacity * 255);
  }

  return data;
}

export class FadeMaskCache {
  constructor() {
    this._canvas = document.createElement('canvas');
    this._ctx = this._canvas.getContext('2d');
    this._key = '';
  }

  get available() {
    return Boolean(this._ctx);
  }

  get key() {
    return this._key;
  }

  update(canvasWidth, leftEdge, rightEdge, config, viewportLeft = 0, viewportRight = canvasWidth) {
    if (!this._ctx || canvasWidth < 1) return false;

    const start = clamp(Number(config.fadeStart) || 0, 0, 0.95);
    const end = clamp(Number(config.fadeEnd) || 0.94, start + 0.01, 1);
    const power = Math.max(0.1, Number(config.fadePower) || 1.5);
    const strength = clamp(Number(config.fadeStrength) || 0, 0, 1);

    const nextKey = [
      canvasWidth,
      leftEdge.toFixed(2),
      rightEdge.toFixed(2),
      viewportLeft.toFixed(2),
      viewportRight.toFixed(2),
      start.toFixed(3),
      end.toFixed(3),
      power.toFixed(3),
      strength.toFixed(3)
    ].join(':');

    if (nextKey === this._key) return false;
    this._key = nextKey;

    // Un masque de 1 pixel de haut suffit car le fondu est strictement horizontal.
    this._canvas.width = canvasWidth;
    this._canvas.height = 1;

    const row = computeHorizontalFadeRow(canvasWidth, leftEdge, rightEdge, {
      fadeStart: start,
      fadeEnd: end,
      fadePower: power,
      fadeStrength: strength,
      viewportLeft,
      viewportRight
    });
    const imageData = new ImageData(row, canvasWidth, 1);
    this._ctx.putImageData(imageData, 0, 0);
    return true;
  }

  apply(targetCtx, width, height) {
    if (!this._ctx || !this._canvas.width) return;
    const previousSmoothing = targetCtx.imageSmoothingEnabled;
    targetCtx.imageSmoothingEnabled = false;
    targetCtx.globalCompositeOperation = 'destination-in';
    targetCtx.drawImage(this._canvas, 0, 0, this._canvas.width, 1, 0, 0, width, height);
    targetCtx.globalCompositeOperation = 'source-over';
    targetCtx.imageSmoothingEnabled = previousSmoothing;
  }
}
