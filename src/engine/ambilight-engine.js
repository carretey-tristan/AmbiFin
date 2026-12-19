import { clamp } from '../config/schema.js';
import {
  BAR_SCAN_INTERVAL_MS,
  GpuMarginTracker,
  HaloMarginTracker,
  StrictCropTracker
} from '../detection/margin-tracker.js';
import { attachWebGpuSession } from '../webgpu/session.js';
import { DarkSceneDamper } from './dark-scene.js';
import { FadeMaskCache } from './fade-mask.js';
import { WebGlRadialRenderer } from './webgl-radial.js';

const PROBE_WIDTH = 256;
const PROBE_HEIGHT = 144;
const MAX_ZOOM_LAYERS = 160;

function restoreInlineStyle(element, savedValue) {
  if (savedValue === null) {
    element.removeAttribute('style');
  } else {
    element.setAttribute('style', savedValue);
  }
}

export class AmbilightEngine {
  constructor(sourceElement, initialConfig) {
    this._source = sourceElement;
    this._parent = sourceElement.parentElement;
    if (!this._parent) {
      throw new Error('Conteneur du lecteur introuvable');
    }

    this._isGPU = sourceElement.tagName === 'CANVAS';
    this._config = { ...initialConfig };
    this._destroyed = false;

    this._gpuSession = this._isGPU ? attachWebGpuSession(sourceElement) : null;
    if (this._gpuSession) {
      this._gpuSession.setTargetFps(this._config.fps);
    }

    this._previousStyles = {
      parent: this._parent.getAttribute('style'),
      source: this._source.getAttribute('style')
    };

    this._canvas = document.createElement('canvas');
    this._canvas.id = 'jellyfin-ambient';
    this._ctx = this._canvas.getContext('2d', { alpha: true });

    this._fadeMask = new FadeMaskCache();
    this._darkDamper = new DarkSceneDamper();
    this._webglRenderer = this._config.gpuRadialRenderer ? new WebGlRadialRenderer() : null;

    this._snapshot = document.createElement('canvas');
    this._snapshot.width = PROBE_WIDTH;
    this._snapshot.height = PROBE_HEIGHT;
    this._snapCtx = this._snapshot.getContext('2d', {
      alpha: false,
      willReadFrequently: true
    });

    // En mode WebGPU, les pixels 256x144 sont lus directement depuis la session GPU.
    this._barProbe = this._isGPU ? null : document.createElement('canvas');
    if (this._barProbe) {
      this._barProbe.width = PROBE_WIDTH;
      this._barProbe.height = PROBE_HEIGHT;
    }
    this._barCtx = this._barProbe
      ? this._barProbe.getContext('2d', { willReadFrequently: true })
      : null;

    if (!this._ctx || !this._snapCtx || !this._fadeMask.available || (!this._isGPU && !this._barCtx)) {
      this._gpuSession?.destroy();
      throw new Error('Initialisation Canvas 2D indisponible');
    }

    this._gpuMarginTracker = new GpuMarginTracker();
    this._haloMarginTracker = new HaloMarginTracker();
    this._strictCropTracker = new StrictCropTracker();
    if (this._config.removeBlackBars) this._strictCropTracker.prepareHorizontal();
    if (this._config.removeBlackSidebars) this._strictCropTracker.prepareVertical();

    this._barReaderAvailable = true;
    this._lastBarScanAt = -Infinity;

    this._haloInsets = { left: 0, right: 0, top: 0, bottom: 0 };
    this._haloInsetKey = '';

    this._rafId = 0;
    this._lastFrameAt = -Infinity;
    this._lastFpsSampleAt = 0;
    this._measuredFps = 0;
    this._warnedCapture = false;
    this._snapshotReady = false;
    this._snapshotSequence = -1;
    this._snapshotUpdatedAt = 0;
    this._snapshotCropKey = '';
    this._lastDrawKey = '';
    this._haloVersion = 0;

    this._viewW = 0;
    this._viewH = 0;
    this._videoW = 0;
    this._videoH = 0;
    this._padCss = 0;

    this._onRefresh = () => this.refresh();
    this._onSeeked = () => this._handleSeeked();
    this._onLoop = (now) => this._loop(now);

    this._mountDom();
    this._bindEvents();
    this.refresh();
    this._rafId = requestAnimationFrame(this._onLoop);
  }

  get sourceElement() {
    return this._source;
  }

  get sourceType() {
    return this._isGPU ? 'WebGPU' : 'HTML5';
  }

  get rendererMode() {
    return this._config.gpuRadialRenderer && this._webglRenderer?.available
      ? 'WebGL2'
      : 'Canvas2D';
  }

  get measuredFps() {
    return Math.round(this._measuredFps);
  }

  get sourceDimensions() {
    const width = this._inputWidth();
    const height = this._inputHeight();
    return width > 0 && height > 0 ? { width, height } : null;
  }

  get darkSceneGain() {
    return Number(this._darkDamper.gain.toFixed(2));
  }

  get captureHealthy() {
    return this._isGPU ? Boolean(this._gpuSession?.healthy) : true;
  }

  get captureStatus() {
    return this._isGPU ? (this._gpuSession?.status ?? 'Inactif') : 'Capture HTML5 active';
  }

  get gpuFrameAgeMs() {
    return this._isGPU ? (this._gpuSession?.lastFrameAgeMs ?? null) : null;
  }

  get gpuFramesReceived() {
    return this._isGPU ? (this._gpuSession?.sequence ?? null) : null;
  }

  get gpuBlankFramesIgnored() {
    return this._isGPU ? (this._gpuSession?.ignoredBlankFrames ?? null) : null;
  }

  get gpuCompositeStatus() {
    return this._isGPU ? (this._gpuSession?.compositorStatus ?? null) : null;
  }

  get gpuCompositeFrames() {
    return this._isGPU ? (this._gpuSession?.compositorFrames ?? null) : null;
  }

  get overlayLocation() {
    return this._isGPU
      ? 'Composition dans le canvas WebGPU natif'
      : 'Conteneur HTML5';
  }

  get gpuContentMargins() {
    return this._isGPU ? { ...this._gpuMarginTracker.margins } : null;
  }

  get gpuMarginLocks() {
    return this._isGPU ? { ...this._gpuMarginTracker.locked } : null;
  }

  get blackBarsStatus() {
    return this._strictCropTracker.horizontalStatus;
  }

  get blackBarsCrop() {
    return this._strictCropTracker.cropTop;
  }

  get blackSidebarsStatus() {
    return this._strictCropTracker.verticalStatus;
  }

  get blackSidebarsCrop() {
    return this._strictCropTracker.cropLeft;
  }

  get haloCrop() {
    const width = this._inputWidth();
    const height = this._inputHeight();
    const manualSidePx = Number(this._config.haloManualSidePx || 0);
    const manualTopPx = Number(this._config.haloManualTopPx || 0);
    const effectiveSidesFrac =
      manualSidePx > 0
        ? clamp(manualSidePx / Math.max(1, width), 0, 0.32)
        : this._config.haloAutoMargins
          ? this._haloMarginTracker.auto.sides
          : 0;
    const effectiveTopFrac =
      manualTopPx > 0
        ? clamp(manualTopPx / Math.max(1, height), 0, 0.25)
        : this._config.haloAutoMargins
          ? this._haloMarginTracker.auto.top
          : 0;

    return {
      autoSidesPercent: Number((this._haloMarginTracker.auto.sides * 100).toFixed(2)),
      autoTopPercent: Number((this._haloMarginTracker.auto.top * 100).toFixed(2)),
      manualSidesPx: manualSidePx,
      manualTopPx: manualTopPx,
      effectiveSidesPx: Math.round(effectiveSidesFrac * width),
      effectiveTopPx: Math.round(effectiveTopFrac * height),
      boundaryMode: this._isGPU ? 'composition WebGPU' : 'clip-path vidéo',
      overlayInsetsPx: {
        left: Math.round(this._haloInsets.left * width),
        right: Math.round(this._haloInsets.right * width),
        top: Math.round(this._haloInsets.top * height),
        bottom: Math.round(this._haloInsets.bottom * height)
      },
      status: this._haloMarginTracker.status
    };
  }

  _inputWidth() {
    return this._isGPU ? (this._gpuSession?.width || 0) : this._source.videoWidth;
  }

  _inputHeight() {
    return this._isGPU ? (this._gpuSession?.height || 0) : this._source.videoHeight;
  }

  _frameSource() {
    return this._isGPU ? this._gpuSession?.frame : this._source;
  }

  _mountDom() {
    if (this._isGPU) {
      Object.assign(this._canvas.style, {
        position: 'absolute',
        left: '-10000px',
        top: '-10000px',
        width: '1px',
        height: '1px',
        display: 'none',
        pointerEvents: 'none',
        zIndex: '-1',
        filter: 'none'
      });
      document.body.appendChild(this._canvas);

      this._gpuSession.setAmbientSource(this._canvas, () => {
        if (!this._snapshotReady || !this._canvas.width || !this._canvas.height) return null;
        const margins = this._gpuMarginTracker.margins;
        const insetActive =
          this._haloInsets.left > margins.left + 0.0001 ||
          this._haloInsets.right > margins.right + 0.0001 ||
          this._haloInsets.top > margins.top + 0.0001 ||
          this._haloInsets.bottom > margins.bottom + 0.0001;

        return {
          ready: true,
          content: this._haloCompositorRect(),
          surface: this._source.getBoundingClientRect(),
          viewW: this._viewW,
          viewH: this._viewH,
          padCss: this._padCss,
          blur: this._config.blur,
          saturation: this._config.saturation,
          brightness: this._config.brightness,
          fps: this._config.fps,
          haloVersion: this._haloVersion,
          blendEnabled: this._config.edgeBlendEnabled || insetActive,
          blendWidth: this._config.edgeBlendEnabled ? this._config.edgeBlendWidth : 14
        };
      });
      return;
    }

    Object.assign(this._canvas.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      zIndex: '0',
      display: 'block'
    });

    Object.assign(this._parent.style, {
      position: 'fixed',
      inset: '0',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      overflow: 'hidden',
      isolation: 'isolate',
      background: '#050505'
    });

    Object.assign(this._source.style, {
      position: 'relative',
      zIndex: '1',
      flex: '0 0 auto',
      display: 'block',
      maxWidth: 'none',
      maxHeight: 'none',
      background: 'transparent',
      boxShadow: 'none',
      maskImage: 'none',
      webkitMaskImage: 'none'
    });

    this._parent.insertBefore(this._canvas, this._source);
  }

  _bindEvents() {
    window.addEventListener('resize', this._onRefresh);
    document.addEventListener('fullscreenchange', this._onRefresh);

    if (this._isGPU) {
      this._resizeObserver =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(() => this.refresh())
          : null;
      this._resizeObserver?.observe(this._source);
    } else {
      this._mediaEvents = ['loadedmetadata', 'loadeddata', 'playing'];
      for (const name of this._mediaEvents) {
        this._source.addEventListener(name, this._onRefresh);
      }
      this._source.addEventListener('seeked', this._onSeeked);
    }
  }

  _gpuContentRect() {
    const rect = this._source.getBoundingClientRect();
    if (!this._isGPU) return rect;
    const margins = this._gpuMarginTracker.margins;
    return {
      left: rect.left + rect.width * margins.left,
      right: rect.right - rect.width * margins.right,
      top: rect.top + rect.height * margins.top,
      bottom: rect.bottom - rect.height * margins.bottom,
      width: rect.width * (1 - margins.left - margins.right),
      height: rect.height * (1 - margins.top - margins.bottom)
    };
  }

  _haloCompositorRect() {
    const rect = this._source.getBoundingClientRect();
    const margins = this._gpuMarginTracker.margins;
    const left = clamp(Math.max(margins.left, this._haloInsets.left), 0, 0.40);
    const right = clamp(Math.max(margins.right, this._haloInsets.right), 0, 0.40);
    const top = clamp(Math.max(margins.top, this._haloInsets.top), 0, 0.40);
    const bottom = clamp(Math.max(margins.bottom, this._haloInsets.bottom), 0, 0.40);
    return {
      left: rect.left + rect.width * left,
      right: rect.right - rect.width * right,
      top: rect.top + rect.height * top,
      bottom: rect.bottom - rect.height * bottom,
      width: rect.width * (1 - left - right),
      height: rect.height * (1 - top - bottom)
    };
  }

  _updateHtml5VideoBoundary() {
    if (this._isGPU || !this._source.isConnected) return;

    const cropLeft = this._strictCropTracker.cropLeft;
    const cropTop = this._strictCropTracker.cropTop;
    const left = Math.max(cropLeft, this._haloInsets.left);
    const right = Math.max(cropLeft, this._haloInsets.right);
    const top = Math.max(cropTop, this._haloInsets.top);
    const bottom = Math.max(cropTop, this._haloInsets.bottom);

    const pct = (value) => `${(100 * clamp(value, 0, 0.38)).toFixed(4)}%`;
    const inset = `inset(${pct(top)} ${pct(right)} ${pct(bottom)} ${pct(left)})`;
    if (this._source.style.clipPath !== inset) {
      this._source.style.clipPath = inset;
      this._source.style.webkitClipPath = inset;
    }

    let mask = 'none';
    if (this._config.edgeBlendEnabled) {
      const width = this._source.getBoundingClientRect().width;
      const visible = Math.max(1, width * (1 - left - right));
      const blend = Math.min(Math.max(0, Number(this._config.edgeBlendWidth) || 0), visible / 4);
      if (width > 2 && blend > 0) {
        const leftPx = width * left;
        const rightPx = width * (1 - right);
        mask =
          `linear-gradient(to right, ` +
          `transparent ${leftPx.toFixed(2)}px, ` +
          `black ${(leftPx + blend).toFixed(2)}px, ` +
          `black ${(rightPx - blend).toFixed(2)}px, ` +
          `transparent ${rightPx.toFixed(2)}px)`;
      }
    }

    if (this._source.style.maskImage !== mask) {
      this._source.style.maskImage = mask;
      this._source.style.webkitMaskImage = mask;
    }
  }

  _updateFadeMask() {
    if (!this._viewW || !this._viewH || !this._videoW || !this._videoH) return;

    const cw = this._canvas.width;
    const totalW = this._viewW + 2 * this._padCss;
    const scaleX = cw / Math.max(1, totalW);
    const viewportLeft = this._padCss * scaleX;
    const viewportRight = (this._padCss + this._viewW) * scaleX;

    const actual = this._isGPU ? this._gpuContentRect() : null;
    const leftEdge = actual
      ? (this._padCss + actual.left) * scaleX
      : (this._padCss + (this._viewW - this._videoW) / 2) * scaleX;
    const rightEdge = actual
      ? (this._padCss + actual.right) * scaleX
      : (this._padCss + (this._viewW + this._videoW) / 2) * scaleX;

    this._fadeMask.update(cw, leftEdge, rightEdge, this._config, viewportLeft, viewportRight);
  }

  resize() {
    const inW = this._inputWidth();
    const inH = this._inputHeight();
    if (!inW || !inH) return;

    this._viewW = this._isGPU
      ? window.innerWidth
      : this._parent.clientWidth || window.innerWidth;
    this._viewH = this._isGPU
      ? window.innerHeight
      : this._parent.clientHeight || window.innerHeight;

    if (!this._viewW || !this._viewH) return;

    const usableX = Math.max(0.5, 1 - 2 * this._strictCropTracker.cropLeft);
    const usableY = Math.max(0.5, 1 - 2 * this._strictCropTracker.cropTop);
    const ratio = (inW * usableX) / (inH * usableY);

    if (this._isGPU) {
      const rect = this._gpuContentRect();
      this._videoW = rect.width;
      this._videoH = rect.height;
    } else {
      this._videoW = Math.min(this._viewW, this._viewH * ratio);
      this._videoH = this._videoW / ratio;
      Object.assign(this._source.style, {
        width: `${this._videoW / usableX}px`,
        height: `${this._videoH / usableY}px`,
        objectFit: 'fill'
      });
      this._updateHtml5VideoBoundary();
    }

    // Marge d'overscan pour eviter que le flou gaussien n'assombrisse les bords de l'ecran.
    const blurPx = this._videoH * (this._config.blur / 100) * 0.16;
    this._padCss = blurPx > 0.01 ? Math.min(200, Math.ceil(blurPx * 2.5)) : 0;

    const totalW = this._viewW + 2 * this._padCss;
    const totalH = this._viewH + 2 * this._padCss;

    const cw = Math.max(1, Math.round(totalW * this._config.resolution));
    const ch = Math.max(1, Math.round(totalH * this._config.resolution));
    if (this._canvas.width !== cw || this._canvas.height !== ch) {
      this._canvas.width = cw;
      this._canvas.height = ch;
    }

    this._updateFadeMask();

    if (!this._isGPU) {
      Object.assign(this._canvas.style, {
        left: `${-this._padCss}px`,
        top: `${-this._padCss}px`,
        right: 'auto',
        bottom: 'auto',
        width: `${totalW}px`,
        height: `${totalH}px`,
        filter:
          `blur(${blurPx.toFixed(2)}px) ` +
          `saturate(${this._config.saturation}) ` +
          `brightness(${this._config.brightness})`
      });
    }

    this._lastDrawKey = '';
  }

  _runDetectors(now) {
    const inW = this._inputWidth();
    const inH = this._inputHeight();
    if (!inW || !inH) return;

    if (this._isGPU && this._gpuSession?.pixels) {
      const gpuChanged = this._gpuMarginTracker.update(
        this._gpuSession.pixels,
        this._gpuSession.pixelWidth,
        this._gpuSession.pixelHeight,
        inW,
        inH,
        now
      );
      if (gpuChanged) this.resize();
    }

    const wantsHaloAuto = this._config.haloAutoMargins;
    const wantsStrictH = this._config.removeBlackBars;
    const wantsStrictV = this._config.removeBlackSidebars;

    let strictChanged = false;
    if (!wantsStrictH && this._strictCropTracker.cropTop !== 0) {
      strictChanged = this._strictCropTracker.disableHorizontal() || strictChanged;
    }
    if (!wantsStrictV && this._strictCropTracker.cropLeft !== 0) {
      strictChanged = this._strictCropTracker.disableVertical() || strictChanged;
    }
    if (strictChanged) this.resize();

    if (!wantsHaloAuto && !wantsStrictH && !wantsStrictV) return;
    if (!this._barReaderAvailable || now - this._lastBarScanAt < BAR_SCAN_INTERVAL_MS) return;
    if (!this._isGPU && (this._source.readyState < 2 || this._source.seeking)) return;

    const source = this._frameSource();
    if (!source) return;

    this._lastBarScanAt = now;

    let pixels = null;
    let probeW = PROBE_WIDTH;
    let probeH = PROBE_HEIGHT;

    try {
      if (this._isGPU) {
        pixels = this._gpuSession.pixels;
        probeW = this._gpuSession.pixelWidth;
        probeH = this._gpuSession.pixelHeight;
      } else {
        this._barCtx.drawImage(source, 0, 0, PROBE_WIDTH, PROBE_HEIGHT);
        pixels = this._barCtx.getImageData(0, 0, PROBE_WIDTH, PROBE_HEIGHT).data;
      }
    } catch (error) {
      this._barReaderAvailable = false;
      this._strictCropTracker.setUnavailable();
      this._haloMarginTracker.setStatus(`Capture indisponible : ${error?.message || String(error)}`);
      console.warn('[AmbiFin] Analyse des bandes impossible', error);
      return;
    }

    if (!pixels) return;

    if (wantsHaloAuto) {
      this._haloMarginTracker.update(pixels, probeW, probeH, inW, inH, now);
    }

    if (wantsStrictH || wantsStrictV) {
      const cropChanged = this._strictCropTracker.update(
        pixels,
        probeW,
        probeH,
        { horizontalEnabled: wantsStrictH, verticalEnabled: wantsStrictV },
        now
      );
      if (cropChanged) this.resize();
    }
  }

  _render(now = performance.now()) {
    if (
      this._destroyed ||
      (!this._isGPU && this._source.readyState < 2) ||
      !this._inputWidth() ||
      (this._isGPU && !this._gpuSession?.frame)
    ) {
      return;
    }

    if (now - this._lastFrameAt < 1000 / this._config.fps - 1) {
      return;
    }
    this._lastFrameAt = now;

    this._runDetectors(now);

    if (!this._viewW || !this._viewH) this.resize();
    if (!this._videoW || !this._videoH) return;

    try {
      const inW = this._inputWidth();
      const inH = this._inputHeight();
      const pixelW = this._isGPU ? this._gpuSession.pixelWidth : inW;
      const pixelH = this._isGPU ? this._gpuSession.pixelHeight : inH;

      const manualSide = clamp(Number(this._config.haloManualSidePx || 0) / Math.max(1, inW), 0, 0.32);
      const manualTop = clamp(Number(this._config.haloManualTopPx || 0) / Math.max(1, inH), 0, 0.25);
      const haloSide = manualSide || (this._config.haloAutoMargins ? this._haloMarginTracker.auto.sides : 0);
      const haloTop = manualTop || (this._config.haloAutoMargins ? this._haloMarginTracker.auto.top : 0);

      const gpuMargins = this._gpuMarginTracker.margins;
      const cropLeft = this._strictCropTracker.cropLeft;
      const cropTop = this._strictCropTracker.cropTop;

      const effectiveLeft = Math.max(this._isGPU ? gpuMargins.left : 0, cropLeft, haloSide);
      const effectiveRight = Math.max(this._isGPU ? gpuMargins.right : 0, cropLeft, haloSide);
      const effectiveTop = Math.max(this._isGPU ? gpuMargins.top : 0, cropTop, haloTop);
      const effectiveBottom = Math.max(this._isGPU ? gpuMargins.bottom : 0, cropTop, haloTop);

      const nextInsetKey = [effectiveLeft, effectiveRight, effectiveTop, effectiveBottom]
        .map((value) => value.toFixed(6))
        .join(':');

      if (nextInsetKey !== this._haloInsetKey) {
        this._haloInsetKey = nextInsetKey;
        this._haloInsets = {
          left: effectiveLeft,
          right: effectiveRight,
          top: effectiveTop,
          bottom: effectiveBottom
        };
        this._updateHtml5VideoBoundary();
        this._lastDrawKey = '';
      }

      const sourceX = Math.round(effectiveLeft * pixelW);
      const sourceY = Math.round(effectiveTop * pixelH);
      const sourceW = Math.max(1, pixelW - sourceX - Math.round(effectiveRight * pixelW));
      const sourceH = Math.max(1, pixelH - sourceY - Math.round(effectiveBottom * pixelH));

      const newSequence = this._isGPU ? this._gpuSession.sequence : -1;
      const cropKey = `${sourceX}:${sourceY}:${sourceW}:${sourceH}`;
      const snapshotUpdated =
        !this._snapshotReady ||
        !this._isGPU ||
        newSequence !== this._snapshotSequence ||
        cropKey !== this._snapshotCropKey;

      if (snapshotUpdated) {
        const fresh = !this._snapshotReady || cropKey !== this._snapshotCropKey;
        const dt = Math.max(16, now - this._snapshotUpdatedAt);
        const tau = Math.max(20, Number(this._config.smoothingMs) || 140);
        this._snapCtx.globalAlpha = fresh
          ? 1
          : clamp(1 - Math.exp(-dt / tau), 0.05, 0.9);
        this._snapCtx.drawImage(
          this._frameSource(),
          sourceX,
          sourceY,
          sourceW,
          sourceH,
          0,
          0,
          this._snapshot.width,
          this._snapshot.height
        );
        this._snapCtx.globalAlpha = 1;
        this._snapshotReady = true;
        this._snapshotSequence = newSequence;
        this._snapshotCropKey = cropKey;
        this._snapshotUpdatedAt = now;
      }

      let darkGain = 1;
      if (this._config.darkSceneDampening) {
        let lumaPixels = null;
        if (this._isGPU && this._gpuSession?.pixels) {
          lumaPixels = this._gpuSession.pixels;
        } else {
          try {
            lumaPixels = this._snapCtx.getImageData(
              0,
              0,
              this._snapshot.width,
              this._snapshot.height
            ).data;
          } catch {
            lumaPixels = null;
          }
        }
        darkGain = this._darkDamper.update(lumaPixels, true, this._config.smoothingMs, now);
      } else {
        this._darkDamper.update(null, false, this._config.smoothingMs, now);
      }

      const cw = this._canvas.width;
      const ch = this._canvas.height;
      const totalW = this._viewW + 2 * this._padCss;
      const totalH = this._viewH + 2 * this._padCss;
      const scaleX = cw / Math.max(1, totalW);
      const scaleY = ch / Math.max(1, totalH);
      const boxW = this._videoW * scaleX;
      const boxH = this._videoH * scaleY;
      const actualBox = this._isGPU ? this._gpuContentRect() : null;
      const cx = actualBox
        ? (this._padCss + actualBox.left + actualBox.width / 2) * scaleX
        : cw / 2;
      const cy = actualBox
        ? (this._padCss + actualBox.top + actualBox.height / 2) * scaleY
        : ch / 2;

      const useWebGl = Boolean(this._config.gpuRadialRenderer && this._webglRenderer?.available);

      const drawKey = [
        newSequence,
        cropKey,
        cw,
        ch,
        boxW.toFixed(1),
        boxH.toFixed(1),
        cx.toFixed(1),
        cy.toFixed(1),
        this._config.step,
        this._config.spread,
        this._fadeMask.key,
        darkGain.toFixed(3),
        useWebGl ? 'gl' : '2d'
      ].join('|');

      // En mode WebGPU, eviter de redessiner toutes les couches si l'image n'a pas change.
      if (this._isGPU && !snapshotUpdated && drawKey === this._lastDrawKey) {
        return;
      }
      this._lastDrawKey = drawKey;

      const viewportLeft = this._padCss * scaleX;
      const viewportRight = (this._padCss + this._viewW) * scaleX;
      const leftEdge = actualBox
        ? (this._padCss + actualBox.left) * scaleX
        : (this._padCss + (this._viewW - this._videoW) / 2) * scaleX;
      const rightEdge = actualBox
        ? (this._padCss + actualBox.right) * scaleX
        : (this._padCss + (this._viewW + this._videoW) / 2) * scaleX;

      let renderedWithGl = false;
      if (useWebGl) {
        renderedWithGl = this._webglRenderer.render({
          snapshot: this._snapshot,
          width: cw,
          height: ch,
          cx,
          cy,
          boxW,
          boxH,
          leftEdge,
          rightEdge,
          viewportLeft,
          viewportRight,
          fadeStart: this._config.fadeStart,
          fadeEnd: this._config.fadeEnd,
          fadePower: this._config.fadePower,
          fadeStrength: this._config.fadeStrength,
          opacity: darkGain,
          opaqueBg: !this._isGPU
        });
      }

      if (renderedWithGl) {
        this._ctx.imageSmoothingEnabled = true;
        this._ctx.imageSmoothingQuality = 'high';
        if (this._isGPU) {
          this._ctx.clearRect(0, 0, cw, ch);
        }
        this._ctx.drawImage(this._webglRenderer.canvas, 0, 0, cw, ch);
      } else {
        this._ctx.imageSmoothingEnabled = true;
        this._ctx.imageSmoothingQuality = 'high';

        if (this._isGPU) {
          this._ctx.clearRect(0, 0, cw, ch);
        } else {
          this._ctx.fillStyle = '#050505';
          this._ctx.fillRect(0, 0, cw, ch);
        }

        const needed = Math.max(totalW / this._videoW, totalH / this._videoH);
        const maxScale = 1 + (needed - 1) * (1 + this._config.spread / 400);
        const count = Math.min(MAX_ZOOM_LAYERS, Math.ceil((maxScale - 1) / this._config.step));

        for (let i = count; i >= 0; i--) {
          const scale = 1 + ((maxScale - 1) * i) / Math.max(1, count);
          const w = boxW * scale;
          const h = boxH * scale;
          this._ctx.drawImage(this._snapshot, cx - w / 2, cy - h / 2, w, h);
        }

        this._fadeMask.apply(this._ctx, cw, ch);

        if (darkGain < 0.999) {
          if (this._isGPU) {
            this._ctx.globalCompositeOperation = 'destination-in';
            this._ctx.fillStyle = `rgba(255, 255, 255, ${darkGain.toFixed(3)})`;
            this._ctx.fillRect(0, 0, cw, ch);
            this._ctx.globalCompositeOperation = 'source-over';
          } else {
            this._ctx.fillStyle = `rgba(5, 5, 5, ${(1 - darkGain).toFixed(3)})`;
            this._ctx.fillRect(0, 0, cw, ch);
          }
        }
      }

      if (this._lastFpsSampleAt > 0) {
        const frameDt = now - this._lastFpsSampleAt;
        if (frameDt > 1 && frameDt < 2000) {
          const instFps = 1000 / frameDt;
          this._measuredFps = this._measuredFps
            ? this._measuredFps * 0.85 + instFps * 0.15
            : instFps;
        }
      }
      this._lastFpsSampleAt = now;

      this._haloVersion++;
    } catch (error) {
      this._ctx.globalCompositeOperation = 'source-over';
      if (!this._warnedCapture) {
        this._warnedCapture = true;
        console.warn('[AmbiFin] Capture vidéo impossible', error);
      }
    }
  }

  _loop(now) {
    if (this._destroyed) return;
    const shouldRender =
      (this._isGPU || (!this._source.paused && !this._source.ended)) &&
      document.visibilityState === 'visible';
    if (shouldRender) {
      this._render(now);
    }
    this._rafId = requestAnimationFrame(this._onLoop);
  }

  _handleSeeked() {
    this._haloMarginTracker.reset();
    this._haloInsetKey = '';
    this._lastBarScanAt = -Infinity;
    const cropReset = this._strictCropTracker.resetForSeek({
      horizontalEnabled: this._config.removeBlackBars,
      verticalEnabled: this._config.removeBlackSidebars
    });
    if (cropReset) {
      this.resize();
    }
    this.refresh();
  }

  rescanBars() {
    if (this._destroyed) return;
    this._gpuMarginTracker.reset();
    this._handleSeeked();
  }

  applyConfig(nextConfig) {
    if (this._destroyed) return;
    const prev = this._config;
    this._config = { ...nextConfig };

    if (this._config.gpuRadialRenderer && !this._webglRenderer) {
      this._webglRenderer = new WebGlRadialRenderer();
    } else if (!this._config.gpuRadialRenderer && this._webglRenderer) {
      this._webglRenderer.destroy();
      this._webglRenderer = null;
    }

    if (this._gpuSession) {
      this._gpuSession.setTargetFps(this._config.fps);
    }

    if (!prev.haloAutoMargins && this._config.haloAutoMargins) {
      this._haloMarginTracker.reset();
      this._lastBarScanAt = -Infinity;
    }

    if (!this._config.removeBlackBars) {
      if (this._strictCropTracker.disableHorizontal()) this.resize();
    } else if (!prev.removeBlackBars) {
      this._strictCropTracker.prepareHorizontal();
      this._lastBarScanAt = -Infinity;
    }

    if (!this._config.removeBlackSidebars) {
      if (this._strictCropTracker.disableVertical()) this.resize();
    } else if (!prev.removeBlackSidebars) {
      this._strictCropTracker.prepareVertical();
      this._lastBarScanAt = -Infinity;
    }

    this._lastDrawKey = '';
    this.refresh();
  }

  refresh() {
    if (this._destroyed) return;
    this.resize();
    this._lastFrameAt = -Infinity;
    this._render();
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    cancelAnimationFrame(this._rafId);

    window.removeEventListener('resize', this._onRefresh);
    document.removeEventListener('fullscreenchange', this._onRefresh);

    if (this._mediaEvents) {
      for (const name of this._mediaEvents) {
        this._source.removeEventListener(name, this._onRefresh);
      }
      this._source.removeEventListener('seeked', this._onSeeked);
    }

    this._resizeObserver?.disconnect();
    this._webglRenderer?.destroy();
    this._webglRenderer = null;
    this._gpuSession?.destroy();
    this._canvas.remove();

    restoreInlineStyle(this._source, this._previousStyles.source);
    restoreInlineStyle(this._parent, this._previousStyles.parent);
  }
}
