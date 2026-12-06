import { clamp } from '../config/schema.js';
import { WebGpuCompositor } from './compositor.js';
import { DOWNSCALE_WGSL } from './shaders.js';

export const CAPTURE_WIDTH = 256;
export const CAPTURE_HEIGHT = 144;
const CAPTURE_STRIDE = CAPTURE_WIDTH * 4; // 1024, multiple de 256 requis par WebGPU
const BLANK_GRACE_MS = 900;

const activeSessions = new Set();

function isMostlyBlackFrame(pixels) {
  let nonBlack = 0;
  let checked = 0;
  for (let i = 0; i + 2 < pixels.length; i += 128) {
    checked++;
    if (pixels[i] > 3 || pixels[i + 1] > 3 || pixels[i + 2] > 3) {
      nonBlack++;
    }
  }
  return checked > 0 && nonBlack / checked < 0.005;
}

export function attachWebGpuSession(canvas) {
  const context = canvas.getContext('webgpu');
  const device = context?.getConfiguration?.()?.device;
  if (!device) {
    throw new Error('Périphérique GPU indisponible');
  }
  if (!(context.getCurrentTexture().usage & GPUTextureUsage.COPY_SRC)) {
    throw new Error('WebGPU COPY_SRC absent : actualiser Jellyfin puis relancer la vidéo');
  }

  const frame = document.createElement('canvas');
  frame.width = CAPTURE_WIDTH;
  frame.height = CAPTURE_HEIGHT;
  const frameCtx = frame.getContext('2d', { willReadFrequently: true });
  if (!frameCtx) {
    throw new Error('Canvas de capture indisponible');
  }

  const queue = device.queue;
  const previousDescriptor = Object.getOwnPropertyDescriptor(queue, 'submit');
  const originalSubmit = queue.submit;

  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const compositor = new WebGpuCompositor({ device, context, originalSubmit });

  const readbackBuffer = device.createBuffer({
    size: CAPTURE_STRIDE * CAPTURE_HEIGHT,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
  });

  let sourceTexture = null;
  let outputTexture = null;
  let pipeline = null;
  let bindGroup = null;
  let sourceW = 0;
  let sourceH = 0;

  let active = true;
  let busy = false;
  let bufferDestroyed = false;
  let targetFps = 30;
  let lastCopyAt = -Infinity;
  let sequence = 0;
  let latestPixels = null;
  let status = 'En attente des images GPU';
  let healthy = false;
  let lastErrorLogAt = -Infinity;
  let lastValidFrameAt = 0;
  let blankCandidateSince = 0;
  let ignoredBlankFrames = 0;

  function destroyReadbackBufferIfIdle() {
    if (bufferDestroyed || busy) return;
    bufferDestroyed = true;
    readbackBuffer.destroy();
  }

  function ensureDownscaleResources(texture) {
    if (sourceTexture && texture.width === sourceW && texture.height === sourceH) {
      return;
    }

    sourceTexture?.destroy();
    outputTexture?.destroy();
    sourceW = texture.width;
    sourceH = texture.height;

    const format = context.getConfiguration()?.format;
    if (!format) {
      throw new Error('Format WebGPU indisponible');
    }
    sourceTexture = device.createTexture({
      size: [sourceW, sourceH],
      format,
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
    });

    outputTexture = device.createTexture({
      size: [CAPTURE_WIDTH, CAPTURE_HEIGHT],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC
    });

    if (!pipeline) {
      const shader = device.createShaderModule({ code: DOWNSCALE_WGSL });
      pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module: shader, entryPoint: 'vs' },
        fragment: {
          module: shader,
          entryPoint: 'fs',
          targets: [{ format: 'rgba8unorm' }]
        },
        primitive: { topology: 'triangle-list' }
      });
    }

    bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: sourceTexture.createView() },
        { binding: 1, resource: sampler }
      ]
    });
  }

  function hookedSubmit(...args) {
    const result = originalSubmit.apply(this, args);
    if (!active || document.visibilityState !== 'visible') return result;

    const now = performance.now();
    const minInterval = 1000 / targetFps;

    if (busy || bufferDestroyed || now - lastCopyAt < minInterval) {
      compositor.composite(now);
      return result;
    }

    lastCopyAt = now;
    try {
      const texture = context.getCurrentTexture();
      if (!(texture.usage & GPUTextureUsage.COPY_SRC)) {
        status = 'COPY_SRC indisponible';
        healthy = false;
        compositor.composite(now);
        return result;
      }

      ensureDownscaleResources(texture);

      const encoder = device.createCommandEncoder();
      encoder.copyTextureToTexture(
        { texture },
        { texture: sourceTexture },
        { width: sourceW, height: sourceH, depthOrArrayLayers: 1 }
      );

      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: outputTexture.createView(),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: 0, g: 0, b: 0, a: 1 }
          }
        ]
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();

      encoder.copyTextureToBuffer(
        { texture: outputTexture },
        { buffer: readbackBuffer, bytesPerRow: CAPTURE_STRIDE },
        { width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT, depthOrArrayLayers: 1 }
      );

      busy = true;
      originalSubmit.call(queue, [encoder.finish()]);

      readbackBuffer
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          if (!active || bufferDestroyed) return;
          const mapped = readbackBuffer.getMappedRange();
          const pixels = new Uint8ClampedArray(mapped.slice(0));
          const captureNow = performance.now();

          if (sequence > 0 && isMostlyBlackFrame(pixels)) {
            if (!blankCandidateSince) blankCandidateSince = captureNow;
            if (captureNow - blankCandidateSince < BLANK_GRACE_MS) {
              ignoredBlankFrames++;
              status = 'Image WebGPU transitoire ignorée';
              return;
            }
          } else {
            blankCandidateSince = 0;
          }

          latestPixels = pixels;
          frameCtx.putImageData(new ImageData(pixels, CAPTURE_WIDTH, CAPTURE_HEIGHT), 0, 0);
          lastValidFrameAt = captureNow;
          sequence++;
          status = 'Capture WebGPU active';
          healthy = true;
        })
        .catch((error) => {
          if (!active) return;
          status = `Lecture GPU : ${error?.message || String(error)}`;
          healthy = false;
        })
        .finally(() => {
          try {
            if (!bufferDestroyed && readbackBuffer.mapState === 'mapped') {
              readbackBuffer.unmap();
            }
          } catch {
            // Le buffer peut deja etre demappe lors d'un changement de contexte GPU.
          }
          busy = false;
          if (!active) {
            destroyReadbackBufferIfIdle();
          }
        });
    } catch (error) {
      status = `Capture GPU : ${error?.message || String(error)}`;
      healthy = false;
      if (now - lastErrorLogAt > 5000) {
        lastErrorLogAt = now;
        console.warn(`[AmbiFin] ${status}`);
      }
    }

    compositor.composite(now);
    return result;
  }

  const session = {
    get frame() {
      return sequence > 0 ? frame : null;
    },
    get pixels() {
      return latestPixels;
    },
    get pixelWidth() {
      return CAPTURE_WIDTH;
    },
    get pixelHeight() {
      return CAPTURE_HEIGHT;
    },
    get sequence() {
      return sequence;
    },
    get healthy() {
      return healthy && (!lastValidFrameAt || performance.now() - lastValidFrameAt <= 2000);
    },
    get status() {
      if (sequence > 0 && lastValidFrameAt && performance.now() - lastValidFrameAt > 2000) {
        const age = Math.round(performance.now() - lastValidFrameAt);
        return `Capture WebGPU ralentie (dernière image : ${age} ms)`;
      }
      return status;
    },
    get lastFrameAgeMs() {
      return lastValidFrameAt ? Math.round(performance.now() - lastValidFrameAt) : null;
    },
    get ignoredBlankFrames() {
      return ignoredBlankFrames;
    },
    get compositorStatus() {
      return compositor.status;
    },
    get compositorFrames() {
      return compositor.frames;
    },
    get width() {
      return canvas.width;
    },
    get height() {
      return canvas.height;
    },
    setTargetFps(fps) {
      targetFps = clamp(Number(fps) || 30, 10, 60);
    },
    setAmbientSource(sourceCanvas, geometryProvider) {
      compositor.setAmbientSource(sourceCanvas, geometryProvider);
    },
    destroy() {
      if (!active) return;
      active = false;
      if (previousDescriptor) {
        Object.defineProperty(queue, 'submit', previousDescriptor);
      } else {
        delete queue.submit;
      }
      sourceTexture?.destroy();
      outputTexture?.destroy();
      sourceTexture = null;
      outputTexture = null;
      compositor.destroy();
      destroyReadbackBufferIfIdle();
      activeSessions.delete(session);
    }
  };

  try {
    Object.defineProperty(queue, 'submit', {
      configurable: true,
      writable: true,
      value: hookedSubmit
    });
  } catch (error) {
    sourceTexture?.destroy();
    outputTexture?.destroy();
    compositor.destroy();
    destroyReadbackBufferIfIdle();
    throw new Error(`Interception queue.submit impossible : ${error?.message || String(error)}`);
  }

  activeSessions.add(session);
  return session;
}

export function stopAllWebGpuSessions() {
  for (const session of [...activeSessions]) {
    session.destroy();
  }
}
