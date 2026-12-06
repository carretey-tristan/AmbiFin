import {
  FIELD_BY_KEY,
  SLIDER_FIELDS,
  clamp,
  formatFieldValue
} from '../config/schema.js';
import { findOsdAnchor } from './osd-anchor.js';
import { STYLE_ELEMENT_ID, UI_STYLES } from './styles.js';

const SUN_ICON_SVG = `
  <circle cx="12" cy="12" r="4"/>
  <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>
`;

function renderSliderMarkup(key) {
  const field = FIELD_BY_KEY[key];
  if (!field) return '';
  return `
    <div class="ja-field">
      <label class="ja-label" for="ja-slider-${field.key}">
        <span>${field.label}</span>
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

function renderPixelSettingMarkup(key, ariaLabel) {
  const field = FIELD_BY_KEY[key];
  if (!field) return '';
  return `
    <div class="ja-pixel-setting">
      ${renderSliderMarkup(key)}
      <label class="ja-pixel-box" for="ja-number-${field.key}">
        <input
          id="ja-number-${field.key}"
          data-ja-number="${field.key}"
          type="number"
          min="${field.min}"
          max="${field.max}"
          step="${field.step}"
          inputmode="numeric"
          aria-label="${ariaLabel}"
        >
        <span>px</span>
      </label>
    </div>
  `;
}

function updateRangeFill(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const value = Number(input.value);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--ja-progress', `${clamp(pct, 0, 100)}%`);
}

export class AmbilightUi {
  constructor({ store, getStatus }) {
    this._store = store;
    this._getStatus = getStatus;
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
    this._onKeyDown = (event) => {
      if (event.key === 'Escape') this.closePanel();
    };
    this._onFullscreen = () => {
      this._movePanelToFullscreen();
      this.syncButton();
    };
    this._onResize = () => this._positionPanel();

    this._unsubscribe = this._store.subscribe((config) => {
      this._syncButtonState(config);
      this._syncInputs(config);
      this.updateBarStatus();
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

  mount() {
    if (this._destroyed || !document.body) return;
    this._createDom();

    document.addEventListener('pointerdown', this._onOutsidePointer);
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

    this._button = document.createElement('button');
    this._button.type = 'button';
    this._button.id = 'ja-native-ambient-button';
    this._button.className = 'paper-icon-button-light ja-native-osd-button';
    this._button.setAttribute('aria-label', 'Paramètres Ambilight');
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
    this._panel.setAttribute('aria-label', 'Paramètres Ambilight');
    this._panel.setAttribute('aria-modal', 'false');

    this._panel.innerHTML = `
      <div class="ja-header">
        <div class="ja-heading">
          <span class="ja-heading-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              ${SUN_ICON_SVG}
            </svg>
          </span>
          <div>
            <div class="ja-heading-title">Ambilight</div>
            <div class="ja-heading-caption">Paramètres du lecteur</div>
          </div>
        </div>
        <button type="button" class="ja-close paper-icon-button-light" aria-label="Fermer les paramètres">×</button>
      </div>
      <div class="ja-master">
        <label class="ja-toggle-row">
          <span>
            <span class="ja-master-title">Activer l'Ambilight</span>
            <span class="ja-subtitle">Crée un halo lumineux autour de la vidéo</span>
          </span>
          <input class="ja-switch" type="checkbox" role="switch" id="ja-enable" aria-label="Activer l'Ambilight">
        </label>
      </div>
      <div class="ja-tabs" role="tablist" aria-label="Catégories de paramètres">
        <button class="ja-tab" type="button" role="tab" id="ja-tab-light" aria-selected="true" aria-controls="ja-pane-light" data-ja-tab="light">Lumière</button>
        <button class="ja-tab" type="button" role="tab" id="ja-tab-video" aria-selected="false" aria-controls="ja-pane-video" data-ja-tab="video" tabindex="-1">Vidéo</button>
        <button class="ja-tab" type="button" role="tab" id="ja-tab-advanced" aria-selected="false" aria-controls="ja-pane-advanced" data-ja-tab="advanced" tabindex="-1">Avancé</button>
      </div>
      <div class="ja-scroll">
        <section id="ja-pane-light" role="tabpanel" aria-labelledby="ja-tab-light" data-ja-pane="light">
          <div class="ja-pane-intro">Règle la douceur et la diffusion de la lumière.</div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">Éclairage</span>
              <span class="ja-group-caption">Halo lumineux</span>
            </div>
            ${renderSliderMarkup('blur')}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">Fondu horizontal</span>
              <span class="ja-group-caption">Atténuation vers les côtés</span>
            </div>
            ${renderSliderMarkup('fadePower')}
            ${renderSliderMarkup('fadeStrength')}
            ${renderSliderMarkup('fadeStart')}
            ${renderSliderMarkup('fadeEnd')}
            <p class="ja-help">Le fondu agit à gauche et à droite, jamais en haut ou en bas.</p>
          </div>
        </section>
        <section id="ja-pane-video" role="tabpanel" aria-labelledby="ja-tab-video" data-ja-pane="video" hidden>
          <div class="ja-pane-intro">Ajuste les bords du halo sans déformer le film.</div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">Jonction avec la vidéo</span>
            </div>
            <div class="ja-option ja-option-first">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">Transition douce</span>
                  <span class="ja-subtitle">Adoucit les bords gauche et droit</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-edge-enable">
              </label>
            </div>
            ${renderSliderMarkup('edgeBlendWidth')}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">Bandes noires du halo</span>
              <span class="ja-group-caption">Détection ou ajustement manuel</span>
            </div>
            <div class="ja-option ja-option-first">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">Détection automatique</span>
                  <span class="ja-subtitle">Attend 9 s de bandes stables</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-halo-auto">
              </label>
            </div>
            <div class="ja-manual-hint">À 0 px, l'automatique choisit le décalage. Une valeur manuelle prend la priorité.</div>
            ${renderPixelSettingMarkup('haloManualSidePx', 'Décalage gauche droite en pixels')}
            ${renderPixelSettingMarkup('haloManualTopPx', 'Décalage haut bas en pixels')}
            <p class="ja-help">Les valeurs déplacent le bord du halo vers le centre de l'image, sans bande colorée ajoutée.</p>
          </div>
          <details class="ja-optional">
            <summary>Options supplémentaires de recadrage vidéo</summary>
            <div class="ja-optional-body">
              <p class="ja-help">À utiliser seulement si tu veux également recadrer l'image visible.</p>
              <div class="ja-option ja-option-first">
                <label class="ja-toggle-row">
                  <span class="ja-master-title">Bandes horizontales</span>
                  <input class="ja-switch" type="checkbox" role="switch" id="ja-blackbars-enable">
                </label>
                <div class="ja-status" id="ja-blackbars-status" aria-live="polite">Détection désactivée</div>
              </div>
              <div class="ja-option">
                <label class="ja-toggle-row">
                  <span class="ja-master-title">Bandes verticales</span>
                  <input class="ja-switch" type="checkbox" role="switch" id="ja-sidebars-enable">
                </label>
                <div class="ja-status" id="ja-sidebars-status" aria-live="polite">Détection désactivée</div>
              </div>
            </div>
          </details>
        </section>
        <section id="ja-pane-advanced" role="tabpanel" aria-labelledby="ja-tab-advanced" data-ja-pane="advanced" hidden>
          <div class="ja-pane-intro">Paramètres techniques pouvant augmenter l'utilisation du GPU.</div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">Performance</span>
              <span class="ja-group-caption">Fluidité et résolution</span>
            </div>
            ${renderSliderMarkup('fps')}
            ${renderSliderMarkup('resolution')}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">Projection</span>
            </div>
            ${renderSliderMarkup('step')}
            <p class="ja-help">Un espacement plus petit crée davantage de copies de l'image.</p>
          </div>
          <p class="ja-advanced-note">Les couleurs et la luminosité restent fixées aux valeurs de base.</p>
        </section>
      </div>
      <div class="ja-footer">
        <span class="ja-saved">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 6 9 17l-5-5"/>
          </svg>
          Modifications enregistrées automatiquement
        </span>
        <button class="ja-reset" type="button">Réinitialiser</button>
      </div>
    `;

    document.body.appendChild(this._panel);
    this._bindPanelControls();
    this._syncButtonState(config);
    this._syncInputs(config);
    this.updateBarStatus();
  }

  _bindPanelControls() {
    const panel = this._panel;
    const tabs = [...panel.querySelectorAll('[data-ja-tab]')];

    const selectTab = (name) => {
      for (const tab of tabs) {
        const active = tab.dataset.jaTab === name;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
      }
      panel.querySelectorAll('[data-ja-pane]').forEach((pane) => {
        pane.hidden = pane.dataset.jaPane !== name;
      });
      const scroller = panel.querySelector('.ja-scroll');
      if (scroller) scroller.scrollTop = 0;
      this._positionPanel();
    };

    for (const tab of tabs) {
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
    }

    panel.querySelector('.ja-close').addEventListener('click', () => this.closePanel());

    const bindCheckbox = (selector, key, immediate = true) => {
      panel.querySelector(selector).addEventListener('change', (event) => {
        this._store.update({ [key]: event.target.checked }, { immediate });
      });
    };

    bindCheckbox('#ja-enable', 'enabled', true);
    bindCheckbox('#ja-blackbars-enable', 'removeBlackBars', true);
    bindCheckbox('#ja-sidebars-enable', 'removeBlackSidebars', true);
    bindCheckbox('#ja-halo-auto', 'haloAutoMargins', true);
    bindCheckbox('#ja-edge-enable', 'edgeBlendEnabled', false);

    SLIDER_FIELDS.forEach((field) => {
      const slider = panel.querySelector(`[data-key="${field.key}"]`);
      if (!slider) return;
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

    panel.querySelector('.ja-reset').addEventListener('click', () => {
      this._store.reset();
    });
  }

  _syncButtonState(config) {
    if (!this._button) return;
    this._button.setAttribute('aria-pressed', String(config.enabled));
    this._button.classList.toggle('ja-ambient-enabled', config.enabled);
    this._button.title = config.enabled
      ? 'Ambilight activé (paramètres)'
      : 'Ambilight désactivé (paramètres)';
  }

  _syncInputs(config) {
    if (!this._panel) return;
    const panel = this._panel;

    for (const field of SLIDER_FIELDS) {
      const slider = panel.querySelector(`[data-key="${field.key}"]`);
      const output = panel.querySelector(`[data-value="${field.key}"]`);
      const nextValue = String(config[field.key]);
      if (slider && slider.value !== nextValue) {
        slider.value = nextValue;
        updateRangeFill(slider);
      } else if (slider) {
        updateRangeFill(slider);
      }
      if (output) {
        output.textContent = formatFieldValue(field.key, config[field.key]);
      }
    }

    panel.querySelector('#ja-enable').checked = config.enabled;
    panel.querySelector('#ja-blackbars-enable').checked = config.removeBlackBars;
    panel.querySelector('#ja-sidebars-enable').checked = config.removeBlackSidebars;
    panel.querySelector('#ja-halo-auto').checked = config.haloAutoMargins;
    panel.querySelector('#ja-edge-enable').checked = config.edgeBlendEnabled;
    panel.querySelector('[data-key="edgeBlendWidth"]').disabled = !config.edgeBlendEnabled;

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
    if (this._panel) this._panel.hidden = true;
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
      this.updateBarStatus();
    }
  }

  updateBarStatus() {
    if (!this._panel) return;
    const config = this._store.get();
    const state = this._getStatus();

    const horizontalEl = this._panel.querySelector('#ja-blackbars-status');
    const verticalEl = this._panel.querySelector('#ja-sidebars-status');

    const formatMessage = (enabled, engineStatus) => {
      if (!config.enabled) return 'Activer Ambilight pour analyser';
      if (!enabled) return 'Détection désactivée';
      if (!state.videoPresent && state.sourceType !== 'WebGPU') {
        return 'Source vidéo introuvable dans le lecteur';
      }
      if (!state.videoReady && state.sourceType !== 'WebGPU') {
        return `Aucune vidéo HTML5 prête (${state.readyVideoCount}/${state.videoCount})`;
      }
      if (!state.engineMounted) {
        return state.lastMountError
          ? `Erreur moteur : ${state.lastMountError}`
          : 'Initialisation du moteur Ambilight...';
      }
      if (state.sourceType === 'WebGPU' && !state.captureHealthy) {
        return state.captureStatus;
      }
      return engineStatus || 'Analyse en cours';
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
      this.updateBarStatus();
    }
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._unsubscribe?.();

    document.removeEventListener('pointerdown', this._onOutsidePointer);
    document.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('fullscreenchange', this._onFullscreen);
    window.removeEventListener('resize', this._onResize);

    this._button?.remove();
    this._panel?.remove();
    this._style?.remove();
  }
}
