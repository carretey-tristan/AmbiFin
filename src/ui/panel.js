import {
  PRESETS,
  computeQuickAspectOffsets,
  findMatchingPreset
} from '../config/presets.js';
import {
  FIELD_BY_KEY,
  SLIDER_FIELDS,
  clamp,
  formatFieldValue
} from '../config/schema.js';
import { createTranslator } from '../i18n.js';
import { findOsdAnchor } from './osd-anchor.js';
import { STYLE_ELEMENT_ID, UI_STYLES } from './styles.js';
import { StatusToast } from './toast.js';

const SUN_ICON_SVG = `
  <circle cx="12" cy="12" r="4"/>
  <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>
`;

const QUICK_FORMATS = [
  { id: 'auto', labelKey: 'quickAuto', ratio: 0 },
  { id: '239', label: '2.39:1', ratio: 2.39 },
  { id: '169', label: '16:9', ratio: 16 / 9 },
  { id: '43', label: '4:3', ratio: 4 / 3 }
];

function isEditableElement(target) {
  if (!target) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(target.isContentEditable);
}

function updateRangeFill(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const value = Number(input.value);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--ja-progress', `${clamp(pct, 0, 100)}%`);
}

export class AmbilightUi {
  constructor({ store, getStatus, onRescan, getDiagnosticReport }) {
    this._store = store;
    this._getStatus = getStatus;
    this._onRescan = onRescan;
    this._getDiagnosticReport = getDiagnosticReport;
    this._t = createTranslator();
    this._toast = new StatusToast();
    this._destroyed = false;

    this._style = null;
    this._button = null;
    this._panel = null;
    this._lastPlacement = 'aucun';

    this._onOutsidePointer = (event) => {
      if (!this._panel || this._panel.hidden) return;
      if (this._panel.contains(event.target) || this._button?.contains(event.target)) return;
      this.closePanel();
    };
    this._onPointerRelease = () => {
      this._panel?.classList.remove('ja-adjusting');
    };
    this._onKeyDown = (event) => {
      if (event.key === 'Escape') {
        this.closePanel();
        return;
      }
      if (
        this._store.getValue('shortcutEnabled') &&
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'a' &&
        !isEditableElement(event.target)
      ) {
        event.preventDefault();
        const nextEnabled = !this._store.getValue('enabled');
        this._store.update({ enabled: nextEnabled }, { immediate: true });
        this._toast.show(this._t(nextEnabled ? 'toastEnabled' : 'toastDisabled'));
      }
    };
    this._onFullscreen = () => {
      this._movePanelToFullscreen();
      this.syncButton();
    };
    this._onResize = () => this._positionPanel();

    this._unsubscribe = this._store.subscribe((config) => {
      this._syncButtonState(config);
      this._syncInputs(config);
      this.updateLiveIndicators();
    });
  }

  get isButtonConnected() {
    return Boolean(this._button?.isConnected);
  }

  get isPanelOpen() {
    return Boolean(this._panel && !this._panel.hidden);
  }

  get placement() {
    return this._lastPlacement;
  }

  get buttonVisible() {
    return Boolean(this._button?.isConnected && getComputedStyle(this._button).display !== 'none');
  }

  _renderSliderMarkup(key) {
    const field = FIELD_BY_KEY[key];
    if (!field) return '';
    const label = this._t(`field_${field.key}`);
    return `
      <div class="ja-field">
        <label class="ja-label" for="ja-slider-${field.key}">
          <span>${label}</span>
          <strong class="ja-value" data-value="${field.key}"></strong>
        </label>
        <input
          id="ja-slider-${field.key}"
          type="range"
          data-key="${field.key}"
          min="${field.min}"
          max="${field.max}"
          step="${field.step}"
        >
      </div>
    `;
  }

  _renderPixelSettingMarkup(key, ariaKey) {
    const field = FIELD_BY_KEY[key];
    if (!field) return '';
    return `
      <div class="ja-pixel-setting">
        ${this._renderSliderMarkup(key)}
        <label class="ja-pixel-box" for="ja-number-${field.key}">
          <input
            id="ja-number-${field.key}"
            data-ja-number="${field.key}"
            type="number"
            min="${field.min}"
            max="${field.max}"
            step="${field.step}"
            inputmode="numeric"
            aria-label="${this._t(ariaKey)}"
          >
          <span>px</span>
        </label>
      </div>
    `;
  }

  mount() {
    if (this._destroyed || !document.body) return;
    this._createDom();

    document.addEventListener('pointerdown', this._onOutsidePointer);
    window.addEventListener('pointerup', this._onPointerRelease);
    window.addEventListener('pointercancel', this._onPointerRelease);
    document.addEventListener('keydown', this._onKeyDown);
    document.addEventListener('fullscreenchange', this._onFullscreen);
    window.addEventListener('resize', this._onResize);

    this.syncButton();
  }

  _createDom() {
    if (this._panel || !document.body) return;

    document.getElementById(STYLE_ELEMENT_ID)?.remove();
    this._style = document.createElement('style');
    this._style.id = STYLE_ELEMENT_ID;
    this._style.textContent = UI_STYLES;
    document.head.appendChild(this._style);

    const config = this._store.get();
    const t = this._t;

    this._button = document.createElement('button');
    this._button.type = 'button';
    this._button.id = 'ja-native-ambient-button';
    this._button.className = 'paper-icon-button-light ja-native-osd-button';
    this._button.setAttribute('aria-label', t('btnAria'));
    this._button.setAttribute('aria-haspopup', 'dialog');
    this._button.setAttribute('aria-expanded', 'false');
    this._button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SUN_ICON_SVG}</svg>`;
    this._button.addEventListener('click', (event) => {
      event.stopPropagation();
      this.togglePanel();
    });

    this._panel = document.createElement('div');
    this._panel.id = 'ja-preferences';
    this._panel.hidden = true;
    this._panel.setAttribute('role', 'dialog');
    this._panel.setAttribute('aria-label', t('btnAria'));
    this._panel.setAttribute('aria-modal', 'false');

    const presetsHtml = PRESETS.map(
      (preset) =>
        `<button type="button" class="ja-chip" data-ja-preset="${preset.id}" aria-pressed="false">${t(preset.labelKey)}</button>`
    ).join('');

    const quickFormatsHtml = QUICK_FORMATS.map(
      (fmt) =>
        `<button type="button" class="ja-chip" data-ja-format="${fmt.ratio}">${fmt.labelKey ? t(fmt.labelKey) : fmt.label}</button>`
    ).join('');

    this._panel.innerHTML = `
      <div class="ja-header">
        <div class="ja-heading">
          <span class="ja-heading-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              ${SUN_ICON_SVG}
            </svg>
          </span>
          <div>
            <div class="ja-heading-title">${t('title')}</div>
            <div class="ja-heading-caption">${t('caption')}</div>
          </div>
        </div>
        <div class="ja-header-right">
          <span class="ja-mode-badge" id="ja-mode-badge">${t('badgeIdle')}</span>
          <button type="button" class="ja-close paper-icon-button-light" aria-label="${t('closeAria')}">×</button>
        </div>
      </div>
      <div class="ja-master">
        <label class="ja-toggle-row">
          <span>
            <span class="ja-master-title">${t('masterTitle')}</span>
            <span class="ja-subtitle">${t('masterSub')}</span>
          </span>
          <input class="ja-switch" type="checkbox" role="switch" id="ja-enable" aria-label="${t('masterTitle')}">
        </label>
      </div>
      <div class="ja-tabs" role="tablist" aria-label="${t('tabsAria')}">
        <button class="ja-tab" type="button" role="tab" id="ja-tab-light" aria-selected="true" aria-controls="ja-pane-light" data-ja-tab="light">${t('tabLight')}</button>
        <button class="ja-tab" type="button" role="tab" id="ja-tab-video" aria-selected="false" aria-controls="ja-pane-video" data-ja-tab="video" tabindex="-1">${t('tabVideo')}</button>
        <button class="ja-tab" type="button" role="tab" id="ja-tab-advanced" aria-selected="false" aria-controls="ja-pane-advanced" data-ja-tab="advanced" tabindex="-1">${t('tabAdvanced')}</button>
      </div>
      <div class="ja-scroll">
        <section id="ja-pane-light" role="tabpanel" aria-labelledby="ja-tab-light" data-ja-pane="light">
          <div class="ja-pane-intro">${t('lightIntro')}</div>
          <div class="ja-presets" role="group" aria-label="${t('presetsTitle')}">
            ${presetsHtml}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t('lightingTitle')}</span>
              <span class="ja-group-caption">${t('lightingCaption')}</span>
            </div>
            ${this._renderSliderMarkup('blur')}
            ${this._renderSliderMarkup('smoothingMs')}
            <div class="ja-option">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">${t('darkDampTitle')}</span>
                  <span class="ja-subtitle">${t('darkDampSub')}</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-dark-damp">
              </label>
            </div>
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t('fadeTitle')}</span>
              <span class="ja-group-caption">${t('fadeCaption')}</span>
            </div>
            ${this._renderSliderMarkup('fadePower')}
            ${this._renderSliderMarkup('fadeStrength')}
            ${this._renderSliderMarkup('fadeStart')}
            ${this._renderSliderMarkup('fadeEnd')}
            <p class="ja-help">${t('fadeHelp')}</p>
          </div>
        </section>
        <section id="ja-pane-video" role="tabpanel" aria-labelledby="ja-tab-video" data-ja-pane="video" hidden>
          <div class="ja-pane-intro">${t('videoIntro')}</div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t('edgeTitle')}</span>
            </div>
            <div class="ja-option ja-option-first">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">${t('edgeToggleTitle')}</span>
                  <span class="ja-subtitle">${t('edgeToggleSub')}</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-edge-enable">
              </label>
            </div>
            ${this._renderSliderMarkup('edgeBlendWidth')}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t('barsTitle')}</span>
              <span class="ja-group-caption">${t('barsCaption')}</span>
            </div>
            <div class="ja-option ja-option-first">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">${t('autoDetectTitle')}</span>
                  <span class="ja-subtitle">${t('autoDetectSub')}</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-halo-auto">
              </label>
            </div>
            <div class="ja-preview-row">
              <div class="ja-preview-frame" aria-hidden="true">
                <div class="ja-preview-video" id="ja-preview-video"></div>
              </div>
              <div class="ja-preview-meta" id="ja-halo-status">${t('previewWaiting')}</div>
              <button type="button" class="ja-mini-btn" id="ja-rescan-btn">${t('rescanBtn')}</button>
            </div>
            <div class="ja-quick-formats" role="group" aria-label="${t('quickFormatLabel')}">
              ${quickFormatsHtml}
            </div>
            <div class="ja-manual-hint">${t('manualHint')}</div>
            ${this._renderPixelSettingMarkup('haloManualSidePx', 'ariaSidePx')}
            ${this._renderPixelSettingMarkup('haloManualTopPx', 'ariaTopPx')}
            <p class="ja-help">${t('manualHelp')}</p>
          </div>
          <details class="ja-optional">
            <summary>${t('optionalCropSummary')}</summary>
            <div class="ja-optional-body">
              <p class="ja-help">${t('optionalCropHelp')}</p>
              <div class="ja-option ja-option-first">
                <label class="ja-toggle-row">
                  <span class="ja-master-title">${t('cropHorizontal')}</span>
                  <input class="ja-switch" type="checkbox" role="switch" id="ja-blackbars-enable">
                </label>
                <div class="ja-status" id="ja-blackbars-status" aria-live="polite">${t('statusDisabled')}</div>
              </div>
              <div class="ja-option">
                <label class="ja-toggle-row">
                  <span class="ja-master-title">${t('cropVertical')}</span>
                  <input class="ja-switch" type="checkbox" role="switch" id="ja-sidebars-enable">
                </label>
                <div class="ja-status" id="ja-sidebars-status" aria-live="polite">${t('statusDisabled')}</div>
              </div>
            </div>
          </details>
        </section>
        <section id="ja-pane-advanced" role="tabpanel" aria-labelledby="ja-tab-advanced" data-ja-pane="advanced" hidden>
          <div class="ja-pane-intro">${t('advancedIntro')}</div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t('perfTitle')}</span>
              <span class="ja-group-caption">${t('perfCaption')}</span>
            </div>
            <div class="ja-option ja-option-first">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">${t('gpuRadialTitle')}</span>
                  <span class="ja-subtitle">${t('gpuRadialSub')}</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-gpu-radial">
              </label>
            </div>
            ${this._renderSliderMarkup('fps')}
            ${this._renderSliderMarkup('resolution')}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t('colorsTitle')}</span>
              <span class="ja-group-caption">${t('colorsCaption')}</span>
            </div>
            ${this._renderSliderMarkup('saturation')}
            ${this._renderSliderMarkup('brightness')}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t('projectionTitle')}</span>
            </div>
            ${this._renderSliderMarkup('step')}
            <p class="ja-help">${t('projectionHelp')}</p>
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t('shortcutTitle')}</span>
            </div>
            <div class="ja-option ja-option-first">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">${t('shortcutToggleTitle')}</span>
                  <span class="ja-subtitle">${t('shortcutToggleSub')}</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-shortcut-enable">
              </label>
            </div>
          </div>
        </section>
      </div>
      <div class="ja-footer">
        <span class="ja-saved">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 6 9 17l-5-5"/>
          </svg>
          ${t('savedNotice')}
        </span>
        <div class="ja-footer-actions">
          <button class="ja-reset" id="ja-copy-diag" type="button">${t('copyDiagBtn')}</button>
          <button class="ja-reset" id="ja-reset-btn" type="button">${t('resetBtn')}</button>
        </div>
      </div>
    `;

    document.body.appendChild(this._panel);
    this._bindPanelControls();
    this._syncButtonState(config);
    this._syncInputs(config);
    this.updateLiveIndicators();
  }

  _bindPanelControls() {
    const panel = this._panel;
    const tabs = [...panel.querySelectorAll('[data-ja-tab]')];

    const selectTab = (name) => {
      tabs.forEach((tab) => {
        const active = tab.dataset.jaTab === name;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
      });
      panel.querySelectorAll('[data-ja-pane]').forEach((pane) => {
        pane.hidden = pane.dataset.jaPane !== name;
      });
      const scroller = panel.querySelector('.ja-scroll');
      if (scroller) scroller.scrollTop = 0;
      this._positionPanel();
    };

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => selectTab(tab.dataset.jaTab));
      tab.addEventListener('keydown', (event) => {
        const index = tabs.indexOf(tab);
        let nextIndex = -1;
        if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
        if (nextIndex < 0) return;
        event.preventDefault();
        selectTab(tabs[nextIndex].dataset.jaTab);
        tabs[nextIndex].focus();
      });
    });

    panel.querySelector('.ja-close').addEventListener('click', () => this.closePanel());

    const bindCheckbox = (selector, key, immediate = true) => {
      panel.querySelector(selector).addEventListener('change', (event) => {
        this._store.update({ [key]: event.target.checked }, { immediate });
      });
    };

    bindCheckbox('#ja-enable', 'enabled', true);
    bindCheckbox('#ja-dark-damp', 'darkSceneDampening', true);
    bindCheckbox('#ja-gpu-radial', 'gpuRadialRenderer', true);
    bindCheckbox('#ja-shortcut-enable', 'shortcutEnabled', true);
    bindCheckbox('#ja-blackbars-enable', 'removeBlackBars', true);
    bindCheckbox('#ja-sidebars-enable', 'removeBlackSidebars', true);
    bindCheckbox('#ja-halo-auto', 'haloAutoMargins', true);
    bindCheckbox('#ja-edge-enable', 'edgeBlendEnabled', false);

    panel.querySelectorAll('[data-ja-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = PRESETS.find((item) => item.id === btn.dataset.jaPreset);
        if (!preset) return;
        this._store.update(preset.values, { immediate: true });
      });
    });

    panel.querySelector('#ja-rescan-btn').addEventListener('click', () => {
      this._onRescan?.();
      this._toast.show(this._t('rescanToast'));
      this.updateLiveIndicators();
    });

    panel.querySelectorAll('[data-ja-format]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ratio = Number(btn.dataset.jaFormat) || 0;
        const dims = this._getStatus().sourceDimensions || { width: 1920, height: 1080 };
        const offsets = computeQuickAspectOffsets(ratio, dims.width, dims.height);
        this._store.update(offsets, { immediate: true });
      });
    });

    SLIDER_FIELDS.forEach((field) => {
      const slider = panel.querySelector(`[data-key="${field.key}"]`);
      if (!slider) return;
      slider.addEventListener('pointerdown', () => {
        panel.classList.add('ja-adjusting');
      });
      slider.addEventListener('input', () => {
        const value = Number(slider.value);
        const output = panel.querySelector(`[data-value="${field.key}"]`);
        if (output) output.textContent = formatFieldValue(field.key, value);
        const numeric = panel.querySelector(`[data-ja-number="${field.key}"]`);
        if (numeric) numeric.value = String(value);
        updateRangeFill(slider);
        this._store.update({ [field.key]: value });
      });
    });

    panel.querySelectorAll('[data-ja-number]').forEach((input) => {
      const key = input.dataset.jaNumber;
      const field = FIELD_BY_KEY[key];
      if (!field) return;

      input.addEventListener('input', () => {
        if (input.value === '') return;
        const parsed = Number(input.value);
        if (!Number.isFinite(parsed)) return;
        const clamped = clamp(Math.round(parsed), field.min, field.max);
        const slider = panel.querySelector(`[data-key="${key}"]`);
        if (slider) {
          slider.value = String(clamped);
          updateRangeFill(slider);
        }
        this._store.update({ [key]: clamped });
      });

      input.addEventListener('change', () => {
        const parsed = Number(input.value);
        const clamped = Number.isFinite(parsed)
          ? clamp(Math.round(parsed), field.min, field.max)
          : 0;
        input.value = String(clamped);
        this._store.update({ [key]: clamped }, { immediate: true });
      });
    });

    panel.querySelector('#ja-copy-diag').addEventListener('click', () => {
      const payload = this._getDiagnosticReport?.() || this._getStatus();
      const text = JSON.stringify(payload, null, 2);
      if (navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(text)
          .then(() => this._toast.show(this._t('copyDiagOk')))
          .catch(() => this._toast.show(this._t('copyDiagErr')));
      } else {
        this._toast.show(this._t('copyDiagErr'));
      }
    });

    panel.querySelector('#ja-reset-btn').addEventListener('click', () => {
      this._store.reset();
    });
  }

  _syncButtonState(config) {
    if (!this._button) return;
    this._button.setAttribute('aria-pressed', String(config.enabled));
    this._button.classList.toggle('ja-ambient-enabled', config.enabled);
    this._button.title = this._t(config.enabled ? 'btnEnabled' : 'btnDisabled');
  }

  _syncInputs(config) {
    if (!this._panel) return;
    const panel = this._panel;

    SLIDER_FIELDS.forEach((field) => {
      const slider = panel.querySelector(`[data-key="${field.key}"]`);
      const output = panel.querySelector(`[data-value="${field.key}"]`);
      const nextValue = String(config[field.key]);
      if (slider && slider.value !== nextValue) {
        slider.value = nextValue;
      }
      if (slider) {
        updateRangeFill(slider);
      }
      if (output) {
        output.textContent = formatFieldValue(field.key, config[field.key]);
      }
    });

    panel.querySelector('#ja-enable').checked = config.enabled;
    panel.querySelector('#ja-dark-damp').checked = config.darkSceneDampening;
    panel.querySelector('#ja-gpu-radial').checked = config.gpuRadialRenderer;
    panel.querySelector('#ja-shortcut-enable').checked = config.shortcutEnabled;
    panel.querySelector('#ja-blackbars-enable').checked = config.removeBlackBars;
    panel.querySelector('#ja-sidebars-enable').checked = config.removeBlackSidebars;
    panel.querySelector('#ja-halo-auto').checked = config.haloAutoMargins;
    panel.querySelector('#ja-edge-enable').checked = config.edgeBlendEnabled;
    panel.querySelector('[data-key="edgeBlendWidth"]').disabled = !config.edgeBlendEnabled;
    panel.querySelector('[data-key="step"]').disabled = config.gpuRadialRenderer;

    const activePreset = findMatchingPreset(config);
    panel.querySelectorAll('[data-ja-preset]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.jaPreset === activePreset));
    });

    panel.querySelectorAll('[data-ja-number]').forEach((input) => {
      if (document.activeElement === input) return;
      const key = input.dataset.jaNumber;
      if (Object.prototype.hasOwnProperty.call(config, key)) {
        input.value = String(config[key]);
      }
    });
  }

  _movePanelToFullscreen() {
    if (!this._panel) return;
    const fullscreen = document.fullscreenElement;
    const destination = fullscreen && fullscreen.tagName !== 'VIDEO' ? fullscreen : document.body;
    if (destination && this._panel.parentElement !== destination) {
      destination.appendChild(this._panel);
    }
  }

  _positionPanel() {
    if (!this._panel || this._panel.hidden || !this._button?.isConnected) return;
    this._movePanelToFullscreen();
    const rect = this._button.getBoundingClientRect();
    const width = this._panel.getBoundingClientRect().width || 340;
    const height = this._panel.getBoundingClientRect().height || 500;
    const left = clamp(rect.right - width, 8, Math.max(8, window.innerWidth - width - 8));
    const top = clamp(rect.top - height - 10, 8, Math.max(8, window.innerHeight - height - 8));
    this._panel.style.left = `${left}px`;
    this._panel.style.top = `${top}px`;
  }

  closePanel() {
    if (this._panel) {
      this._panel.hidden = true;
      this._panel.classList.remove('ja-adjusting');
    }
    if (this._button) this._button.setAttribute('aria-expanded', 'false');
  }

  togglePanel() {
    if (!this._panel) return;
    this._panel.hidden = !this._panel.hidden;
    if (this._button) {
      this._button.setAttribute('aria-expanded', String(!this._panel.hidden));
    }
    if (!this._panel.hidden) {
      this._positionPanel();
      this.updateLiveIndicators();
    }
  }

  updateLiveIndicators() {
    if (!this._panel) return;
    const config = this._store.get();
    const state = this._getStatus();
    const t = this._t;

    const badge = this._panel.querySelector('#ja-mode-badge');
    if (badge) {
      let badgeText = t('badgeIdle');
      if (config.enabled && state.engineMounted) {
        const fpsPart = state.measuredFps > 0 ? ` · ${state.measuredFps} FPS` : '';
        badgeText = `${state.sourceType} · ${state.rendererMode}${fpsPart}`;
      } else if (config.enabled && state.sourceType !== 'Aucune') {
        badgeText = state.sourceType;
      }
      if (badge.textContent !== badgeText) badge.textContent = badgeText;
    }

    const haloStatusEl = this._panel.querySelector('#ja-halo-status');
    const previewVideoEl = this._panel.querySelector('#ja-preview-video');
    if (haloStatusEl) {
      const nextText = state.haloCrop?.status || t('previewWaiting');
      if (haloStatusEl.textContent !== nextText) haloStatusEl.textContent = nextText;
    }
    if (previewVideoEl) {
      const dims = state.sourceDimensions;
      const insets = state.haloCrop?.overlayInsetsPx;
      if (dims && insets) {
        const l = clamp((insets.left / dims.width) * 100, 0, 38);
        const r = clamp((insets.right / dims.width) * 100, 0, 38);
        const top = clamp((insets.top / dims.height) * 100, 0, 38);
        const b = clamp((insets.bottom / dims.height) * 100, 0, 38);
        previewVideoEl.style.inset = `${top.toFixed(1)}% ${r.toFixed(1)}% ${b.toFixed(1)}% ${l.toFixed(1)}%`;
      } else {
        previewVideoEl.style.inset = '0';
      }
    }

    const horizontalEl = this._panel.querySelector('#ja-blackbars-status');
    const verticalEl = this._panel.querySelector('#ja-sidebars-status');

    const formatMessage = (enabled, engineStatus) => {
      if (!config.enabled) return t('statusEnableFirst');
      if (!enabled) return t('statusDisabled');
      if (!state.videoPresent && state.sourceType !== 'WebGPU') {
        return t('statusNoVideo');
      }
      if (!state.videoReady && state.sourceType !== 'WebGPU') {
        return t('statusNoReady', {
          ready: state.readyVideoCount,
          total: state.videoCount
        });
      }
      if (!state.engineMounted) {
        return state.lastMountError
          ? t('statusEngineError', { error: state.lastMountError })
          : t('statusInit');
      }
      if (state.sourceType === 'WebGPU' && !state.captureHealthy) {
        return state.captureStatus;
      }
      return engineStatus || t('statusAnalyzing');
    };

    if (horizontalEl) {
      const text = formatMessage(config.removeBlackBars, state.blackBarsStatus);
      if (horizontalEl.textContent !== text) horizontalEl.textContent = text;
    }
    if (verticalEl) {
      const text = formatMessage(config.removeBlackSidebars, state.blackSidebarsStatus);
      if (verticalEl.textContent !== text) verticalEl.textContent = text;
    }
  }

  syncButton() {
    if (this._destroyed) return;
    if (!this._panel) this._createDom();
    if (!this._panel || !this._button) return;

    const anchor = findOsdAnchor();
    if (!anchor?.holder?.isConnected) {
      this._lastPlacement = 'OSD introuvable';
      this.closePanel();
      this._button.remove();
      return;
    }

    try {
      if (anchor.before?.parentElement === anchor.holder) {
        if (
          this._button.parentElement !== anchor.holder ||
          this._button.nextElementSibling !== anchor.before
        ) {
          anchor.holder.insertBefore(this._button, anchor.before);
        }
      } else if (this._button.parentElement !== anchor.holder) {
        anchor.holder.appendChild(this._button);
      }
      this._lastPlacement = anchor.source;
    } catch (error) {
      this._lastPlacement = `échec : ${error?.message || String(error)}`;
      console.warn('[AmbiFin] Insertion du bouton impossible', error);
    }

    if (!this._panel.hidden) {
      this._positionPanel();
      this.updateLiveIndicators();
    }
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._unsubscribe?.();

    document.removeEventListener('pointerdown', this._onOutsidePointer);
    window.removeEventListener('pointerup', this._onPointerRelease);
    window.removeEventListener('pointercancel', this._onPointerRelease);
    document.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('fullscreenchange', this._onFullscreen);
    window.removeEventListener('resize', this._onResize);

    this._toast.destroy();
    this._button?.remove();
    this._panel?.remove();
    this._style?.remove();
  }
}
