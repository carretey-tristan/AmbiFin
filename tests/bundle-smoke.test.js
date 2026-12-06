import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bundleFiles = [
  path.resolve(__dirname, '../dist/AmbiFin.js'),
  path.resolve(__dirname, '../dist/AmbiFin.min.js')
];

function createMockBrowserContext() {
  const configureCalls = [];
  const originalConfigure = function configure(options) {
    configureCalls.push({ canvas: this.canvas, options });
    return options;
  };

  class MockGPUCanvasContext {
    constructor(canvas) {
      this.canvas = canvas;
    }
  }
  MockGPUCanvasContext.prototype.configure = originalConfigure;

  const listeners = new Map();
  const mockDocument = {
    body: null,
    documentElement: null,
    visibilityState: 'visible',
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null
  };

  const storageMap = new Map();
  const mockWindow = {
    document: mockDocument,
    innerWidth: 1920,
    innerHeight: 1080,
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k)
    },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    addEventListener: () => {},
    removeEventListener: () => {},
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    GPUCanvasContext: MockGPUCanvasContext,
    GPUTextureUsage: {
      COPY_SRC: 1,
      COPY_DST: 2,
      TEXTURE_BINDING: 4,
      RENDER_ATTACHMENT: 16
    },
    console: {
      log: () => {},
      warn: () => {},
      error: () => {},
      table: () => {}
    }
  };
  mockWindow.window = mockWindow;
  mockWindow.globalThis = mockWindow;

  return { mockWindow, MockGPUCanvasContext, configureCalls, originalConfigure };
}

describe('dist bundles smoke test', () => {
  for (const filePath of bundleFiles) {
    const label = path.basename(filePath);

    it(`${label} : parse, patch WebGPU COPY_SRC, API window.AmbiFin et reinjection`, async () => {
      const code = await fs.readFile(filePath, 'utf8');

      // Meme verification de syntaxe que le plugin Jellyfin JavaScript Injector.
      assert.doesNotThrow(() => new Function(code));
      // Eviter la regression JSHint [E030] sur "throw a?.b(), new Error(...)".
      assert.equal(/throw\s+[^;'"`]*\?\.[^{;]*,/.test(code), false);

      const { mockWindow, MockGPUCanvasContext, configureCalls, originalConfigure } =
        createMockBrowserContext();

      const context = vm.createContext(mockWindow);
      vm.runInContext(code, context);

      // 1. Patch WebGPU actif immediatement
      assert.notEqual(MockGPUCanvasContext.prototype.configure, originalConfigure);
      assert.equal(mockWindow.AmbiFin.status.gpuCopyPatch, true);

      // Canvas lecteur WebGPU -> COPY_SRC ajoute
      const playerCtx = new MockGPUCanvasContext({
        className: 'webgpuPlayerCanvas webgpuPlayerCanvas-visible',
        classList: { contains: (cls) => cls === 'webgpuPlayerCanvas' }
      });
      playerCtx.configure({ device: {}, format: 'bgra8unorm' });
      assert.equal(configureCalls.length, 1);
      assert.equal(
        Boolean(configureCalls[0].options.usage & mockWindow.GPUTextureUsage.COPY_SRC),
        true
      );

      // Autre canvas WebGPU -> usage inchange
      const otherCtx = new MockGPUCanvasContext({
        className: 'otherCanvas',
        classList: { contains: () => false }
      });
      otherCtx.configure({ device: {}, format: 'bgra8unorm', usage: 16 });
      assert.equal(configureCalls[1].options.usage, 16);

      // 2. API publique
      assert.equal(typeof mockWindow.AmbiFin.version, 'string');
      assert.equal(mockWindow.AmbiFin.config.enabled, false);
      mockWindow.AmbiFin.set({ blur: 22.5 });
      assert.equal(mockWindow.AmbiFin.config.blur, 22.5);

      // 3. Reinjection sans erreur ni double wrapping
      const wrappedFn = MockGPUCanvasContext.prototype.configure;
      vm.runInContext(code, context);
      assert.equal(MockGPUCanvasContext.prototype.configure, wrappedFn);
      assert.equal(mockWindow.AmbiFin.config.blur, 22.5);

      // 4. Nettoyage complet
      mockWindow.AmbiFin.destroy();
      assert.equal(mockWindow.AmbiFin, undefined);
    });
  }
});
