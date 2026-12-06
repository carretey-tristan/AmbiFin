const PATCH_FLAG = '__ambifinCopySrcPatch';
const LEGACY_PATCH_FLAG = '__jaCopySrcPatch';

const state = {
  patched: false,
  error: ''
};

function isWebGpuPlayerCanvas(canvas) {
  if (!canvas) return false;
  return Boolean(
    canvas.classList?.contains('webgpuPlayerCanvas') ||
    String(canvas.className || '').includes('webgpuPlayerCanvas')
  );
}

export function installWebGpuCopyPatch() {
  if (typeof GPUCanvasContext === 'undefined' || typeof GPUTextureUsage === 'undefined') {
    state.error = 'WebGPU indisponible';
    return state;
  }

  const currentConfigure = GPUCanvasContext.prototype.configure;
  if (currentConfigure?.[PATCH_FLAG] || currentConfigure?.[LEGACY_PATCH_FLAG]) {
    state.patched = true;
    state.error = '';
    return state;
  }

  try {
    const wrappedConfigure = function configureWithCopySrc(options) {
      if (!isWebGpuPlayerCanvas(this.canvas)) {
        return currentConfigure.call(this, options);
      }
      return currentConfigure.call(this, {
        ...options,
        usage: (options.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC
      });
    };
    wrappedConfigure[PATCH_FLAG] = true;
    GPUCanvasContext.prototype.configure = wrappedConfigure;
    state.patched = true;
    state.error = '';
  } catch (error) {
    state.error = error?.message || String(error);
  }

  return state;
}

export function getWebGpuPatchState() {
  return { ...state };
}
