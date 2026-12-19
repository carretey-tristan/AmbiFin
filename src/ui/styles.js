export const STYLE_ELEMENT_ID = 'ja-native-osd-styles';

export const UI_STYLES = `
#ja-native-ambient-button {
  display: inline-flex !important;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 38px;
  min-width: 38px;
  height: 38px;
  padding: 0;
  margin: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;
  vertical-align: middle;
  box-sizing: border-box;
  position: relative;
  z-index: 1;
}

#ja-native-ambient-button:hover,
#ja-native-ambient-button:focus-visible {
  background-color: rgba(var(--jf-palette-primary-mainChannel, 255 255 255) / 0.15);
}

#ja-native-ambient-button.ja-ambient-enabled {
  color: var(--jf-palette-primary-main, #00a4dc);
}

#ja-native-ambient-button svg {
  width: 23px;
  height: 23px;
  display: block;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

#ja-preferences {
  --ja-accent: var(--jf-palette-primary-main, #00a4dc);
  --ja-text: var(--jf-palette-text-primary, #f5f5f5);
  --ja-muted: var(--jf-palette-text-secondary, #a6a6a6);
  --ja-surface: var(--jf-palette-background-paper, var(--jf-palette-background-default, #202124));
  --ja-divider: var(--jf-palette-divider, rgba(160, 160, 160, 0.22));
  position: fixed;
  z-index: 2147483647;
  display: flex;
  flex-direction: column;
  width: min(430px, calc(100vw - 20px));
  max-height: min(84dvh, 785px);
  box-sizing: border-box;
  overflow: hidden;
  border: 1px solid var(--ja-divider);
  border-radius: 15px;
  background-color: var(--ja-surface);
  color: var(--ja-text);
  box-shadow: 0 18px 55px rgba(0, 0, 0, 0.4);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.4;
  text-align: left;
  pointer-events: auto;
  isolation: isolate;
  transition: opacity 0.14s ease;
}

#ja-preferences.ja-adjusting {
  opacity: 0.38;
}

#ja-toast {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483647;
  padding: 8px 16px;
  border-radius: 999px;
  background: rgba(20, 22, 26, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #f5f5f5;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s ease;
}

#ja-toast.ja-toast-visible {
  opacity: 1;
}

#ja-preferences,
#ja-preferences * {
  box-sizing: border-box;
}

#ja-preferences[hidden],
#ja-preferences [hidden] {
  display: none !important;
}

#ja-preferences button,
#ja-preferences input {
  font: inherit;
}

#ja-preferences button {
  cursor: pointer;
}

#ja-preferences .ja-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 17px 19px 13px;
  flex: 0 0 auto;
}

#ja-preferences .ja-heading {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

#ja-preferences .ja-heading-icon {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  color: var(--ja-accent);
  background-color: rgba(var(--jf-palette-primary-mainChannel, 0 164 220) / 0.12);
  border-radius: 10px;
}

#ja-preferences .ja-heading-icon svg {
  width: 19px;
  height: 19px;
}

#ja-preferences .ja-heading-title {
  font-size: 17px;
  font-weight: 650;
  letter-spacing: -0.015em;
  line-height: 1.3;
}

#ja-preferences .ja-heading-caption {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ja-muted);
}

#ja-preferences .ja-close {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ja-muted);
  font-size: 21px;
}

#ja-preferences .ja-close:hover,
#ja-preferences .ja-close:focus-visible {
  color: var(--ja-text);
  background-color: rgba(var(--jf-palette-primary-mainChannel, 255 255 255) / 0.12);
}

#ja-preferences .ja-master {
  margin: 0 16px 13px;
  padding: 14px;
  border: 1px solid var(--ja-divider);
  border-radius: 9px;
  background: rgba(var(--jf-palette-text-primaryChannel, 255 255 255) / 0.035);
}

#ja-preferences .ja-toggle-row {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  cursor: pointer;
}

#ja-preferences .ja-master-title {
  font-weight: 650;
  font-size: 13.5px;
}

#ja-preferences .ja-subtitle {
  display: block;
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--ja-muted);
  margin-top: 3px;
}

#ja-preferences .ja-switch {
  appearance: none;
  -webkit-appearance: none;
  width: 37px;
  height: 21px;
  position: relative;
  flex: 0 0 37px;
  margin: 0;
  border-radius: 30px;
  border: 1px solid var(--ja-divider);
  background-color: rgba(130, 130, 130, 0.4);
  outline-offset: 3px;
  cursor: pointer;
  transition: background-color 0.16s ease;
}

#ja-preferences .ja-switch::before {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
  transition: transform 0.16s ease;
}

#ja-preferences .ja-switch:checked {
  background-color: var(--ja-accent);
  border-color: var(--ja-accent);
}

#ja-preferences .ja-switch:checked::before {
  transform: translateX(16px);
}

#ja-preferences .ja-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  margin: 0 16px;
  border-bottom: 1px solid var(--ja-divider);
  gap: 6px;
}

#ja-preferences .ja-tab {
  background: none;
  border: 0;
  border-bottom: 2px solid transparent;
  padding: 12px 4px 11px;
  border-radius: 0;
  color: var(--ja-muted);
  font-size: 12.5px;
  font-weight: 600;
  text-align: center;
}

#ja-preferences .ja-tab:hover {
  color: var(--ja-text);
}

#ja-preferences .ja-tab[aria-selected="true"] {
  border-bottom-color: var(--ja-accent);
  color: var(--ja-accent);
}

#ja-preferences .ja-scroll {
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--ja-divider) transparent;
  flex: 1 1 auto;
  min-height: 0;
  padding: 14px 14px 12px;
}

#ja-preferences .ja-pane-intro {
  font-size: 11.5px;
  line-height: 1.55;
  padding: 1px 3px 12px;
  color: var(--ja-muted);
}

#ja-preferences .ja-group {
  margin-bottom: 12px;
  padding: 15px 14px 2px;
  border: 1px solid var(--ja-divider);
  border-radius: 12px;
  background: rgba(var(--jf-palette-text-primaryChannel, 255 255 255) / 0.028);
}

#ja-preferences .ja-group-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 15px;
}

#ja-preferences .ja-section-title {
  display: block;
  margin: 0;
  font-size: 10.5px;
  font-weight: 750;
  text-transform: uppercase;
  letter-spacing: 0.085em;
  color: var(--ja-text);
}

#ja-preferences .ja-group-caption {
  font-size: 10.5px;
  color: var(--ja-muted);
}

#ja-preferences .ja-field {
  margin: 0 0 18px;
}

#ja-preferences .ja-label {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 11px;
  font-size: 12.8px;
}

#ja-preferences .ja-value {
  color: var(--ja-accent);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  white-space: nowrap;
  padding: 2px 7px;
  background: rgba(var(--jf-palette-primary-mainChannel, 0 164 220) / 0.12);
  border-radius: 6px;
}

#ja-preferences input[type="range"] {
  appearance: none;
  -webkit-appearance: none;
  cursor: pointer;
  display: block;
  width: 100%;
  height: 5px;
  margin: 0 0 3px;
  border: 0;
  border-radius: 8px;
  background: linear-gradient(
    to right,
    var(--ja-accent) 0%,
    var(--ja-accent) var(--ja-progress, 0%),
    rgba(125, 125, 125, 0.28) var(--ja-progress, 0%),
    rgba(125, 125, 125, 0.28) 100%
  );
  accent-color: var(--ja-accent);
}

#ja-preferences input[type="range"]::-webkit-slider-thumb {
  appearance: none;
  -webkit-appearance: none;
  width: 15px;
  height: 15px;
  border: 2px solid var(--ja-surface);
  border-radius: 50%;
  background-color: var(--ja-accent);
  box-shadow: 0 0 0 1px var(--ja-accent);
}

#ja-preferences input[type="range"]::-moz-range-thumb {
  width: 11px;
  height: 11px;
  border: 1px solid var(--ja-surface);
  border-radius: 50%;
  background-color: var(--ja-accent);
}

#ja-preferences input[type="range"]:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

#ja-preferences .ja-option {
  padding: 11px 0;
  border-bottom: 1px solid var(--ja-divider);
}

#ja-preferences .ja-option-first {
  padding-top: 0;
}

#ja-preferences .ja-option:last-of-type {
  border-bottom: 0;
}

#ja-preferences .ja-manual-hint,
#ja-preferences .ja-help {
  font-size: 11px;
  line-height: 1.5;
  color: var(--ja-muted);
  margin: 5px 0 15px;
}

#ja-preferences .ja-manual-hint {
  border-left: 2px solid var(--ja-accent);
  padding: 3px 9px;
  margin-top: 12px;
}

#ja-preferences .ja-pixel-setting {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 80px;
  align-items: end;
  gap: 10px;
  margin-bottom: 12px;
}

#ja-preferences .ja-pixel-setting .ja-field {
  margin: 0 0 7px;
}

#ja-preferences .ja-pixel-setting .ja-value {
  display: none;
}

#ja-preferences .ja-pixel-box {
  display: flex;
  align-items: center;
  gap: 3px;
  height: 33px;
  padding: 0 7px;
  border: 1px solid var(--ja-divider);
  border-radius: 8px;
  color: var(--ja-muted);
  background: var(--ja-surface);
}

#ja-preferences .ja-pixel-box:focus-within {
  border-color: var(--ja-accent);
  outline: 1px solid var(--ja-accent);
}

#ja-preferences .ja-pixel-box input {
  min-width: 0;
  width: 100%;
  border: 0;
  outline: none;
  padding: 0;
  background: transparent;
  color: var(--ja-text);
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  appearance: textfield;
  -moz-appearance: textfield;
}

#ja-preferences .ja-pixel-box input::-webkit-inner-spin-button,
#ja-preferences .ja-pixel-box input::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

#ja-preferences .ja-optional {
  border: 1px solid var(--ja-divider);
  border-radius: 11px;
  margin: 2px 0 7px;
  overflow: hidden;
}

#ja-preferences .ja-optional summary {
  cursor: pointer;
  color: var(--ja-text);
  font-size: 12px;
  font-weight: 600;
  padding: 12px 14px;
}

#ja-preferences .ja-optional[open] summary {
  border-bottom: 1px solid var(--ja-divider);
}

#ja-preferences .ja-optional-body {
  padding: 10px 14px;
}

#ja-preferences .ja-status {
  display: inline-flex;
  margin-top: 5px;
  padding: 3px 7px;
  border-radius: 5px;
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  background-color: rgba(var(--jf-palette-text-primaryChannel, 255 255 255) / 0.07);
  color: var(--ja-muted);
}

#ja-preferences .ja-advanced-note {
  color: var(--ja-muted);
  font-size: 11px;
  line-height: 1.5;
  padding: 2px 7px;
  margin-bottom: 7px;
}

#ja-preferences .ja-footer {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 11px 16px;
  border-top: 1px solid var(--ja-divider);
  background-color: var(--ja-surface);
}

#ja-preferences .ja-footer-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

#ja-preferences .ja-header-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

#ja-preferences .ja-mode-badge {
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: var(--ja-accent);
  background: rgba(var(--jf-palette-primary-mainChannel, 0 164 220) / 0.14);
  white-space: nowrap;
}

#ja-preferences .ja-presets {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 12px;
}

#ja-preferences .ja-chip {
  border: 1px solid var(--ja-divider);
  border-radius: 8px;
  background: rgba(var(--jf-palette-text-primaryChannel, 255 255 255) / 0.03);
  color: var(--ja-text);
  padding: 7px 6px;
  font-size: 11.5px;
  font-weight: 600;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

#ja-preferences .ja-chip:hover {
  background: rgba(var(--jf-palette-text-primaryChannel, 255 255 255) / 0.09);
}

#ja-preferences .ja-chip[aria-pressed="true"] {
  border-color: var(--ja-accent);
  color: var(--ja-accent);
  background: rgba(var(--jf-palette-primary-mainChannel, 0 164 220) / 0.15);
}

#ja-preferences .ja-bars-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 10px 0 10px;
}

#ja-preferences .ja-mini-btn {
  border: 1px solid var(--ja-divider);
  border-radius: 7px;
  background: transparent;
  color: var(--ja-text);
  padding: 5px 9px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

#ja-preferences .ja-mini-btn:hover {
  background: rgba(var(--jf-palette-text-primaryChannel, 255 255 255) / 0.08);
}

#ja-preferences .ja-preview-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 10px;
  margin: 8px 0 10px;
  border: 1px solid var(--ja-divider);
  border-radius: 9px;
  background: rgba(var(--jf-palette-text-primaryChannel, 255 255 255) / 0.025);
}

#ja-preferences .ja-preview-frame {
  position: relative;
  width: 68px;
  height: 38px;
  flex: 0 0 68px;
  border-radius: 4px;
  overflow: hidden;
  background: rgba(var(--jf-palette-primary-mainChannel, 0 164 220) / 0.25);
  border: 1px solid var(--ja-divider);
}

#ja-preferences .ja-preview-video {
  position: absolute;
  inset: 0;
  background: rgba(20, 24, 30, 0.92);
  border: 1px solid var(--ja-accent);
}

#ja-preferences .ja-preview-meta {
  min-width: 0;
  flex: 1 1 auto;
  font-size: 11px;
  line-height: 1.45;
  color: var(--ja-muted);
}

#ja-preferences .ja-quick-formats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px;
  margin: 8px 0 12px;
}

#ja-preferences .ja-saved {
  color: var(--ja-muted);
  font-size: 10.5px;
  display: inline-flex;
  gap: 5px;
  align-items: center;
}

#ja-preferences .ja-saved svg {
  width: 14px;
  height: 14px;
  color: var(--ja-accent);
}

#ja-preferences .ja-reset {
  border: 1px solid var(--ja-divider);
  border-radius: 7px;
  background: transparent;
  padding: 8px 10px;
  color: var(--ja-text);
  font-size: 11.5px;
  font-weight: 550;
  white-space: nowrap;
}

#ja-preferences .ja-reset:hover {
  background-color: rgba(var(--jf-palette-text-primaryChannel, 255 255 255) / 0.08);
}

#ja-preferences input:focus-visible,
#ja-preferences button:focus-visible,
#ja-preferences summary:focus-visible {
  outline: 2px solid var(--ja-accent);
  outline-offset: 2px;
}

@media (max-width: 520px) {
  #ja-preferences {
    max-height: min(88dvh, 760px);
  }
  #ja-preferences .ja-scroll {
    padding: 12px 10px;
  }
  #ja-preferences .ja-group {
    padding: 12px 10px 1px;
  }
  #ja-preferences .ja-saved {
    font-size: 9.5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  #ja-preferences,
  #ja-toast,
  #ja-preferences .ja-chip,
  #ja-preferences .ja-switch,
  #ja-preferences .ja-switch::before {
    transition: none;
  }
}
`;
