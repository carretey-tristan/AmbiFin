export const PRESETS = Object.freeze([
  {
    id: 'cinema',
    labelKey: 'presetCinema',
    values: {
      blur: 13.0,
      smoothingMs: 160,
      fadeStart: 0,
      fadeEnd: 1,
      fadePower: 0.25,
      fadeStrength: 0.9,
      saturation: 1.05,
      brightness: 1.0,
      darkSceneDampening: true,
      fps: 30,
      resolution: 0.85,
      step: 0.015
    }
  },
  {
    id: 'soft',
    labelKey: 'presetSoft',
    values: {
      blur: 18.0,
      smoothingMs: 220,
      fadeStart: 0,
      fadeEnd: 1,
      fadePower: 0.45,
      fadeStrength: 1.0,
      saturation: 0.95,
      brightness: 0.85,
      darkSceneDampening: true,
      fps: 25,
      resolution: 0.7,
      step: 0.02
    }
  },
  {
    id: 'immersive',
    labelKey: 'presetImmersive',
    values: {
      blur: 10.0,
      smoothingMs: 80,
      fadeStart: 0,
      fadeEnd: 1,
      fadePower: 0.15,
      fadeStrength: 0.75,
      saturation: 1.25,
      brightness: 1.15,
      darkSceneDampening: false,
      fps: 45,
      resolution: 1.0,
      step: 0.012
    }
  },
  {
    id: 'eco',
    labelKey: 'presetEco',
    values: {
      blur: 14.0,
      smoothingMs: 180,
      fadeStart: 0,
      fadeEnd: 1,
      fadePower: 0.25,
      fadeStrength: 1.0,
      saturation: 1.0,
      brightness: 1.0,
      darkSceneDampening: false,
      fps: 20,
      resolution: 0.4,
      step: 0.03
    }
  }
]);

function presetMatches(preset, config) {
  return Object.entries(preset.values).every(([key, value]) => {
    if (typeof value === 'boolean') return config[key] === value;
    return Math.abs(Number(config[key]) - value) < 0.001;
  });
}

export function findMatchingPreset(config) {
  const found = PRESETS.find((preset) => presetMatches(preset, config));
  return found ? found.id : null;
}

export function computeQuickAspectOffsets(targetRatio, sourceWidth, sourceHeight) {
  if (!targetRatio || !sourceWidth || !sourceHeight) {
    return { haloManualSidePx: 0, haloManualTopPx: 0 };
  }
  const sourceRatio = sourceWidth / sourceHeight;
  if (Math.abs(sourceRatio - targetRatio) < 0.03) {
    return { haloManualSidePx: 0, haloManualTopPx: 0 };
  }
  if (targetRatio > sourceRatio) {
    // Film plus large que le conteneur (ex. 2.39:1 dans 16:9) -> bandes haut/bas.
    const activeHeight = sourceWidth / targetRatio;
    const topPx = Math.max(0, Math.round((sourceHeight - activeHeight) / 2));
    return { haloManualSidePx: 0, haloManualTopPx: Math.min(500, topPx) };
  }
  // Film plus etroit que le conteneur (ex. 4:3 dans 16:9) -> bandes gauche/droite.
  const activeWidth = sourceHeight * targetRatio;
  const sidePx = Math.max(0, Math.round((sourceWidth - activeWidth) / 2));
  return { haloManualSidePx: Math.min(800, sidePx), haloManualTopPx: 0 };
}
