export const STORAGE_KEY = 'jellyfin-ambilight-settings-v1';

export const FIXED_LIGHT = Object.freeze({
  spread: 400
});

export const DEFAULT_CONFIG = Object.freeze({
  enabled: false,
  blur: 12.7,
  smoothingMs: 140,
  spread: FIXED_LIGHT.spread,
  step: 0.015,
  fps: 30,
  resolution: 1.0,
  saturation: 1.0,
  brightness: 1.0,
  darkSceneDampening: false,
  gpuRadialRenderer: true,
  shortcutEnabled: true,

  fadeStart: 0,
  fadeEnd: 1,
  fadePower: 0.15,
  fadeStrength: 1.0,

  edgeBlendEnabled: false,
  edgeBlendWidth: 30,

  removeBlackBars: false,
  removeBlackSidebars: false,

  haloAutoMargins: true,
  haloManualSidePx: 0,
  haloManualTopPx: 0
});

export const SLIDER_FIELDS = Object.freeze([
  { key: 'blur', label: 'Flou', min: 0, max: 40, step: 0.1, unit: '%' },
  { key: 'smoothingMs', label: 'Lissage temporel', min: 20, max: 400, step: 10, unit: ' ms', integer: true },
  { key: 'edgeBlendWidth', label: 'Largeur de la transition', min: 10, max: 200, step: 5, unit: ' px', integer: true },
  { key: 'haloManualSidePx', label: 'Décalage gauche / droite', min: 0, max: 800, step: 1, unit: ' px', integer: true },
  { key: 'haloManualTopPx', label: 'Décalage haut / bas', min: 0, max: 500, step: 1, unit: ' px', integer: true },
  { key: 'fadePower', label: 'Progressivité du fondu', min: 0.15, max: 3, step: 0.05, unit: '' },
  { key: 'fadeStrength', label: 'Intensité du fondu', min: 0, max: 1, step: 0.05, unit: '' },
  { key: 'fadeStart', label: 'Début du fondu', min: 0, max: 0.8, step: 0.05, unit: '' },
  { key: 'fadeEnd', label: 'Fin du fondu', min: 0.2, max: 1, step: 0.01, unit: '' },
  { key: 'fps', label: 'FPS Ambilight', min: 10, max: 60, step: 5, unit: '', integer: true },
  { key: 'resolution', label: 'Qualité de rendu', min: 0.25, max: 1, step: 0.05, unit: '×' },
  { key: 'saturation', label: 'Saturation', min: 0.5, max: 2.0, step: 0.05, unit: '×' },
  { key: 'brightness', label: 'Luminosité', min: 0.5, max: 1.8, step: 0.05, unit: '×' },
  { key: 'step', label: 'Espacement des zooms', min: 0.002, max: 0.05, step: 0.001, unit: '', decimals: 3 }
]);

export const FIELD_BY_KEY = Object.freeze(
  Object.fromEntries(SLIDER_FIELDS.map((field) => [field.key, field]))
);

export const BOOLEAN_KEYS = Object.freeze([
  'enabled',
  'darkSceneDampening',
  'gpuRadialRenderer',
  'shortcutEnabled',
  'edgeBlendEnabled',
  'removeBlackBars',
  'removeBlackSidebars',
  'haloAutoMargins'
]);

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function sanitizeFieldValue(key, rawValue) {
  const field = FIELD_BY_KEY[key];
  if (!field) return undefined;
  const num = Number(rawValue);
  if (!Number.isFinite(num)) return DEFAULT_CONFIG[key];
  const clamped = clamp(num, field.min, field.max);
  return field.integer ? Math.round(clamped) : clamped;
}

export function sanitizeConfig(raw = {}) {
  const next = { ...DEFAULT_CONFIG };
  if (raw && typeof raw === 'object') {
    for (const field of SLIDER_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(raw, field.key)) {
        const num = Number(raw[field.key]);
        if (Number.isFinite(num)) {
          const clamped = clamp(num, field.min, field.max);
          next[field.key] = field.integer ? Math.round(clamped) : clamped;
        }
      }
    }
    for (const key of BOOLEAN_KEYS) {
      if (typeof raw[key] === 'boolean') {
        next[key] = raw[key];
      }
    }
  }
  return Object.assign(next, FIXED_LIGHT);
}

export function formatFieldValue(key, value) {
  const field = FIELD_BY_KEY[key];
  const unit = field?.unit ?? '';
  const num = Number(value);
  if (!Number.isFinite(num)) return `0${unit}`;
  if (field?.decimals !== undefined) {
    return `${num.toFixed(field.decimals)}${unit}`;
  }
  if (field?.integer || key === 'spread') {
    return `${Math.round(num)}${unit}`;
  }
  return `${Number(num.toFixed(2))}${unit}`;
}
