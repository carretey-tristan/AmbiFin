import { clamp } from '../config/schema.js';
import { COMPOSITOR_WGSL } from './shaders.js';

const MAX_TRANSFER_WIDTH = 640;

export class WebGpuCompositor {
  constructor({ device, context, originalSubmit }) {
    this._device = device;
    this._context = context;
    this._queue = device.queue;
    this._originalSubmit = originalSubmit;

    this._ambientCanvas = null;
    this._geometryProvider = null;

    this._texture = null;
    this._uniformBuffer = null;
    this._uniformData = new Float32Array(8);
    this._sampler = null;
    this._pipeline = null;
    this._bindGroup = null;
    this._scratchCanvas = null;
    this._scratchCtx = null;

    this._width = 0;
    this._height = 0;
    this._scratchWidth = 0;
    this._scratchHeight = 0;
    this._format = '';
    this._lastUploadAt = -Infinity;
    this._lastUploadedVersion = -1;
    this._lastFilterKey = '';
    this._compositedTextures = new WeakSet();

    this._frames = 0;
    this._status = 'En attente de la source Ambilight';
    this._lastErrorLogAt = -Infinity;
  }

  get status() {
    return this._status;
  }

  get frames() {
    return this._frames;
  }

  setAmbientSource(sourceCanvas, geometryProvider) {
    this._ambientCanvas = sourceCanvas;
    this._geometryProvider = geometryProvider;
    this._lastUploadedVersion = -1;
    this._lastFilterKey = '';
    this._status = 'Source Ambilight connectée';
  }

  _ensureResources(targetFormat, width, height, scratchWidth, scratchHeight) {
    if (
      this._pipeline &&
      this._texture &&
      this._format === targetFormat &&
      this._width === width &&
      this._height === height &&
      this._scratchWidth === scratchWidth &&
      this._scratchHeight === scratchHeight
    ) {
      return;
    }

    this._destroyResources();
    this._format = targetFormat;
    this._width = width;
    this._height = height;
    this._scratchWidth = scratchWidth;
    this._scratchHeight = scratchHeight;

    this._scratchCanvas = document.createElement('canvas');
    this._scratchCanvas.width = scratchWidth;
    this._scratchCanvas.height = scratchHeight;
    this._scratchCtx = this._scratchCanvas.getContext('2d', { alpha: true });
    if (!this._scratchCtx) {
      throw new Error('Canvas de composition indisponible');
    }

    this._texture = this._device.createTexture({
      size: [width, height],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
    });

    this._uniformBuffer = this._device.createBuffer({
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });

    this._sampler = this._device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear'
    });

    const shader = this._device.createShaderModule({ code: COMPOSITOR_WGSL });
    this._pipeline = this._device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: shader, entryPoint: 'vs' },
      fragment: {
        module: shader,
        entryPoint: 'fs',
        targets: [
          {
            format: targetFormat,
            blend: {
              color: {
                srcFactor: 'src-alpha',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add'
              },
              alpha: {
                srcFactor: 'one',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add'
              }
            }
          }
        ]
      },
      primitive: { topology: 'triangle-list' }
    });

    this._bindGroup = this._device.createBindGroup({
      layout: this._pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: this._texture.createView() },
        { binding: 1, resource: this._sampler },
        { binding: 2, resource: { buffer: this._uniformBuffer } }
      ]
    });

    this._lastUploadedVersion = -1;
    this._lastFilterKey = '';
  }

  _destroyResources() {
    this._texture?.destroy();
    this._uniformBuffer?.destroy();
    this._texture = null;
    this._uniformBuffer = null;
    this._pipeline = null;
    this._bindGroup = null;
    this._sampler = null;
    this._scratchCanvas = null;
    this._scratchCtx = null;
    this._width = 0;
    this._height = 0;
    this._scratchWidth = 0;
    this._scratchHeight = 0;
  }

  composite(now) {
    if (
      !this._ambientCanvas ||
      !this._geometryProvider ||
      document.visibilityState !== 'visible'
    ) {
      return;
    }

    const geometry = this._geometryProvider();
    if (!geometry?.ready || !geometry.content || !geometry.surface) return;

    const rect = geometry.content;
    const surface = geometry.surface;
    if (surface.width < 2 || surface.height < 2 || rect.width < 2 || rect.height < 2) {
      return;
    }

    const hasMargin =
      rect.left > surface.left + 1 ||
      rect.right < surface.right - 1 ||
      rect.top > surface.top + 1 ||
      rect.bottom < surface.bottom - 1;
    if (!hasMargin && !geometry.blendEnabled) return;

    try {
      const target = this._context.getCurrentTexture();
      if (this._compositedTextures.has(target)) return;

      const format = this._context.getConfiguration()?.format;
      if (!format) return;

      const viewW = Math.max(1, geometry.viewW || surface.width);
      const viewH = Math.max(1, geometry.viewH || surface.height);
      const padCss = Math.max(0, geometry.padCss || 0);
      const scale = Math.min(1, MAX_TRANSFER_WIDTH / viewW);
      const width = Math.max(1, Math.round(viewW * scale));
      const height = Math.max(1, Math.round(viewH * scale));
      const padPx = Math.round(padCss * scale);
      const scratchWidth = width + 2 * padPx;
      const scratchHeight = height + 2 * padPx;
      this._ensureResources(format, width, height, scratchWidth, scratchHeight);

      const fps = clamp(Number(geometry.fps) || 30, 10, 60);
      const cssBlur = rect.height * ((geometry.blur || 0) / 100) * 0.16;
      const scaledBlur = Math.max(0, (cssBlur * width) / Math.max(1, surface.width));
      const filterKey =
        `${scaledBlur.toFixed(2)}:${geometry.saturation}:${geometry.brightness}:` +
        `${width}x${height}:${padPx}`;
      const version = geometry.haloVersion ?? 0;

      const needsFirstUpload = this._lastUploadedVersion < 0;
      const contentChanged = version !== this._lastUploadedVersion || filterKey !== this._lastFilterKey;
      const intervalElapsed = now - this._lastUploadAt >= 1000 / fps - 1;

      if (needsFirstUpload || (contentChanged && intervalElapsed)) {
        this._lastUploadAt = now;
        this._lastUploadedVersion = version;
        this._lastFilterKey = filterKey;

        this._scratchCtx.clearRect(0, 0, scratchWidth, scratchHeight);
        this._scratchCtx.filter =
          `blur(${scaledBlur.toFixed(2)}px) ` +
          `saturate(${geometry.saturation}) brightness(${geometry.brightness})`;
        this._scratchCtx.drawImage(this._ambientCanvas, 0, 0, scratchWidth, scratchHeight);
        this._scratchCtx.filter = 'none';

        this._queue.copyExternalImageToTexture(
          { source: this._scratchCanvas, origin: { x: padPx, y: padPx } },
          { texture: this._texture, premultipliedAlpha: false },
          [width, height]
        );
      }

      const left = clamp((rect.left - surface.left) / surface.width, 0, 1);
      const top = clamp((rect.top - surface.top) / surface.height, 0, 1);
      const right = clamp((rect.right - surface.left) / surface.width, 0, 1);
      const bottom = clamp((rect.bottom - surface.top) / surface.height, 0, 1);
      if (right <= left || bottom <= top) return;

      const blend = geometry.blendEnabled
        ? Math.max(0, geometry.blendWidth || 0) / surface.width
        : 0;

      this._uniformData[0] = left;
      this._uniformData[1] = top;
      this._uniformData[2] = right;
      this._uniformData[3] = bottom;
      this._uniformData[4] = blend;
      this._uniformData[5] = 1;
      this._uniformData[6] = 0;
      this._uniformData[7] = 0;

      this._queue.writeBuffer(this._uniformBuffer, 0, this._uniformData);

      const encoder = this._device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: target.createView(),
            loadOp: 'load',
            storeOp: 'store'
          }
        ]
      });
      pass.setPipeline(this._pipeline);
      pass.setBindGroup(0, this._bindGroup);
      pass.draw(3);
      pass.end();

      this._originalSubmit.call(this._queue, [encoder.finish()]);
      this._compositedTextures.add(target);
      this._frames++;
      this._status = 'Composition WebGPU native active';
    } catch (error) {
      this._status = `Composition GPU impossible : ${error?.message || String(error)}`;
      if (now - this._lastErrorLogAt > 5000) {
        this._lastErrorLogAt = now;
        console.warn(`[AmbiFin] ${this._status}`);
      }
    }
  }

  destroy() {
    this._destroyResources();
    this._ambientCanvas = null;
    this._geometryProvider = null;
  }
}
