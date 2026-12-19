import { ConfigStore } from './config/store.js';
import { AmbilightEngine } from './engine/ambilight-engine.js';
import {
  findVideoCandidates,
  getActiveSourceDimensions,
  isReadyVideo,
  listVideos,
  pickHtmlVideo,
  pickMediaSource,
  scoreVideo
} from './player/source-detector.js';
import { findOsdAnchor } from './ui/osd-anchor.js';
import { AmbilightUi } from './ui/panel.js';
import { getWebGpuPatchState } from './webgpu/patch.js';
import { stopAllWebGpuSessions } from './webgpu/session.js';

export class AmbiFinApp {
  constructor({ version = '2.0.0' } = {}) {
    this.version = version;
    this._store = new ConfigStore();
    this._engine = null;
    this._source = null;
    this._mountAttempts = 0;
    this._lastMountError = '';
    this._observer = null;
    this._syncTimer = 0;
    this._heartbeatTimer = 0;
    this._uiMicrotaskPending = false;
    this._started = false;
    this._destroyed = false;

    this._ui = new AmbilightUi({
      store: this._store,
      getStatus: () => this.getStatus(),
      onRescan: () => this.rescanBars(),
      getDiagnosticReport: () => ({
        status: this.getStatus(),
        config: this._store.get(),
        videos: listVideos()
      })
    });

    this._unsubscribeConfig = this._store.subscribe((config) => {
      if (!config.enabled) {
        this._unmountEngine();
      } else if (this._engine) {
        this._engine.applyConfig(config);
      } else {
        this.syncEngine();
      }
    });

    this._onDomReady = () => this._boot();
  }

  start() {
    if (this._started || this._destroyed) return;
    this._started = true;
    if (document.body) {
      this._boot();
    } else {
      document.addEventListener('DOMContentLoaded', this._onDomReady, { once: true });
    }
  }

  _boot() {
    if (this._destroyed || !document.documentElement) return;

    this._ui.mount();
    this.sync();

    this._observer = new MutationObserver(() => {
      if (this._destroyed) return;

      // Insertion immediate du bouton OSD des son apparition, sans couter cher pendant la lecture.
      if (!this._ui.isButtonConnected && !this._uiMicrotaskPending) {
        this._uiMicrotaskPending = true;
        queueMicrotask(() => {
          this._uiMicrotaskPending = false;
          if (!this._destroyed) this._ui.syncButton();
        });
      }

      if (!this._syncTimer) {
        this._syncTimer = window.setTimeout(() => {
          this._syncTimer = 0;
          if (!this._destroyed) this.syncEngine();
        }, 100);
      }
    });

    this._observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });

    this._heartbeatTimer = window.setInterval(() => {
      if (this._destroyed) return;
      this.sync();
    }, 1000);
  }

  _migrateLegacySettings() {
    const dims = getActiveSourceDimensions();
    if (dims) {
      this._store.migrateLegacyPercents(dims.width, dims.height);
    }
  }

  _unmountEngine() {
    if (this._engine) {
      this._engine.destroy();
      this._engine = null;
    }
    this._source = null;
  }

  syncEngine() {
    if (this._destroyed) return;
    this._migrateLegacySettings();

    const config = this._store.get();
    const nextSource = config.enabled ? pickMediaSource() : null;

    if (nextSource === this._source && (nextSource === null || this._engine)) {
      return;
    }

    this._unmountEngine();

    if (!nextSource) return;

    this._mountAttempts++;
    try {
      this._engine = new AmbilightEngine(nextSource, config);
      this._source = nextSource;
      this._lastMountError = '';
    } catch (error) {
      this._lastMountError = error?.message || String(error);
      this._engine = null;
      this._source = null;
      console.error('[AmbiFin] Impossible de monter le moteur :', error);
    }
  }

  rescanBars() {
    this._engine?.rescanBars();
  }

  sync() {
    if (this._destroyed) return;
    this.syncEngine();
    this._ui.syncButton();
    if (this._ui.isPanelOpen) {
      this._ui.updateLiveIndicators();
    }
  }

  getStatus() {
    const config = this._store.get();
    const readyVideo = pickHtmlVideo();
    const candidates = findVideoCandidates();
    const fallbackVideo =
      [...candidates].sort((a, b) => scoreVideo(b) - scoreVideo(a))[0] || null;
    const video = readyVideo || fallbackVideo;
    const source = pickMediaSource();
    const patchState = getWebGpuPatchState();

    return {
      version: this.version,
      enabled: config.enabled,
      sourceType:
        source?.tagName === 'CANVAS'
          ? 'WebGPU'
          : source?.tagName === 'VIDEO'
            ? 'HTML5'
            : 'Aucune',
      gpuCopyPatch: patchState.patched,
      gpuCopyPatchError: patchState.error || null,
      captureHealthy: this._engine?.captureHealthy ?? false,
      captureStatus: this._engine?.captureStatus || 'En attente',
      gpuFrameAgeMs: this._engine?.gpuFrameAgeMs ?? null,
      gpuFramesReceived: this._engine?.gpuFramesReceived ?? null,
      gpuBlankFramesIgnored: this._engine?.gpuBlankFramesIgnored ?? null,
      gpuCompositeStatus: this._engine?.gpuCompositeStatus ?? null,
      gpuCompositeFrames: this._engine?.gpuCompositeFrames ?? null,
      videoPresent: Boolean(video),
      videoCount: candidates.length,
      readyVideoCount: candidates.filter(isReadyVideo).length,
      videoReady: Boolean(readyVideo),
      videoWidth: video?.videoWidth || 0,
      videoHeight: video?.videoHeight || 0,
      readyState: video?.readyState ?? -1,
      engineMounted: Boolean(this._engine),
      rendererMode: this._engine?.rendererMode || 'Canvas2D',
      measuredFps: this._engine?.measuredFps || 0,
      sourceDimensions: this._engine?.sourceDimensions || getActiveSourceDimensions(),
      darkSceneGain: this._engine?.darkSceneGain ?? 1,
      overlayLocation: this._engine?.overlayLocation || 'En attente',
      gpuContentMargins: this._engine?.gpuContentMargins || null,
      gpuMarginLocks: this._engine?.gpuMarginLocks || null,
      blackBarsStatus: this._engine?.blackBarsStatus || 'Désactivé',
      blackBarsCrop: this._engine?.blackBarsCrop || 0,
      blackSidebarsStatus: this._engine?.blackSidebarsStatus || 'Désactivé',
      blackSidebarsCrop: this._engine?.blackSidebarsCrop || 0,
      haloCrop: this._engine?.haloCrop || null,
      mountAttempts: this._mountAttempts,
      lastMountError: this._lastMountError || null
    };
  }

  diagnostic() {
    const osdCount = document.querySelectorAll('.videoOsdBottom, .osdControls').length;
    const settingsCount = document.querySelectorAll('.btnVideoOsdSettings').length;
    const anchor = findOsdAnchor();
    const status = this.getStatus();

    const report = {
      version: this.version,
      actif: status.enabled,
      source: status.sourceType,
      moteurMonte: status.engineMounted,
      capture: status.captureStatus,
      compositionGpu: status.gpuCompositeStatus || 'N/A',
      patchWebGpu: status.gpuCopyPatch,
      osdTrouves: osdCount,
      boutonsReglages: settingsCount,
      pointAncrage: anchor?.source || null,
      placement: this._ui.placement,
      boutonInsere: this._ui.isButtonConnected,
      boutonVisible: this._ui.buttonVisible,
      erreurMontage: status.lastMountError
    };

    console.table(report);
    return { report, status, videos: listVideos() };
  }

  createPublicApi() {
    const app = this;
    return {
      version: app.version,
      get config() {
        return app._store.get();
      },
      set: (patch) => app._store.update(patch, { immediate: true }),
      reset: () => app._store.reset(),
      rescan: () => app.rescanBars(),
      sync: () => app.sync(),
      listVideos: () => listVideos(),
      get status() {
        return app.getStatus();
      },
      diagnostic: () => app.diagnostic(),
      destroy: () => app.destroy()
    };
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;

    document.removeEventListener('DOMContentLoaded', this._onDomReady);
    this._observer?.disconnect();
    window.clearTimeout(this._syncTimer);
    window.clearInterval(this._heartbeatTimer);
    this._unsubscribeConfig?.();

    this._unmountEngine();
    stopAllWebGpuSessions();
    this._ui.destroy();
    this._store.destroy();
  }
}
