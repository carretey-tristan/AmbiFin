/*
 * AmbiFin v2.0.0
 * Ambilight HTML5 et WebGPU natif pour Jellyfin (JavaScript Injector).
 * Doit etre charge avant l'initialisation du lecteur WebGPU.
 */
(() => {
  // src/config/schema.js
  var STORAGE_KEY = "jellyfin-ambilight-settings-v1";
  var FIXED_LIGHT = Object.freeze({
    spread: 400
  });
  var DEFAULT_CONFIG = Object.freeze({
    enabled: false,
    blur: 12.7,
    smoothingMs: 140,
    spread: FIXED_LIGHT.spread,
    step: 0.015,
    fps: 30,
    resolution: 1,
    saturation: 1,
    brightness: 1,
    darkSceneDampening: false,
    gpuRadialRenderer: true,
    shortcutEnabled: true,
    fadeStart: 0,
    fadeEnd: 1,
    fadePower: 0.15,
    fadeStrength: 1,
    edgeBlendEnabled: false,
    edgeBlendWidth: 30,
    removeBlackBars: false,
    removeBlackSidebars: false,
    haloAutoMargins: true,
    haloManualSidePx: 0,
    haloManualTopPx: 0
  });
  var SLIDER_FIELDS = Object.freeze([
    { key: "blur", label: "Flou", min: 0, max: 40, step: 0.1, unit: "%" },
    { key: "smoothingMs", label: "Lissage temporel", min: 20, max: 400, step: 10, unit: " ms", integer: true },
    { key: "edgeBlendWidth", label: "Largeur de la transition", min: 10, max: 200, step: 5, unit: " px", integer: true },
    { key: "haloManualSidePx", label: "Décalage gauche / droite", min: 0, max: 800, step: 1, unit: " px", integer: true },
    { key: "haloManualTopPx", label: "Décalage haut / bas", min: 0, max: 500, step: 1, unit: " px", integer: true },
    { key: "fadePower", label: "Progressivité du fondu", min: 0.15, max: 3, step: 0.05, unit: "" },
    { key: "fadeStrength", label: "Intensité du fondu", min: 0, max: 1, step: 0.05, unit: "" },
    { key: "fadeStart", label: "Début du fondu", min: 0, max: 0.8, step: 0.05, unit: "" },
    { key: "fadeEnd", label: "Fin du fondu", min: 0.2, max: 1, step: 0.01, unit: "" },
    { key: "fps", label: "FPS Ambilight", min: 10, max: 60, step: 5, unit: "", integer: true },
    { key: "resolution", label: "Qualité de rendu", min: 0.25, max: 1, step: 0.05, unit: "×" },
    { key: "saturation", label: "Saturation", min: 0.5, max: 2, step: 0.05, unit: "×" },
    { key: "brightness", label: "Luminosité", min: 0.5, max: 1.8, step: 0.05, unit: "×" },
    { key: "step", label: "Espacement des zooms", min: 2e-3, max: 0.05, step: 1e-3, unit: "", decimals: 3 }
  ]);
  var FIELD_BY_KEY = Object.freeze(
    Object.fromEntries(SLIDER_FIELDS.map((field) => [field.key, field]))
  );
  var BOOLEAN_KEYS = Object.freeze([
    "enabled",
    "darkSceneDampening",
    "gpuRadialRenderer",
    "shortcutEnabled",
    "edgeBlendEnabled",
    "removeBlackBars",
    "removeBlackSidebars",
    "haloAutoMargins"
  ]);
  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
  function sanitizeFieldValue(key, rawValue) {
    const field = FIELD_BY_KEY[key];
    if (!field) return void 0;
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return DEFAULT_CONFIG[key];
    const clamped = clamp(num, field.min, field.max);
    return field.integer ? Math.round(clamped) : clamped;
  }
  function sanitizeConfig(raw = {}) {
    const next = { ...DEFAULT_CONFIG };
    if (raw && typeof raw === "object") {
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
        if (typeof raw[key] === "boolean") {
          next[key] = raw[key];
        }
      }
    }
    return Object.assign(next, FIXED_LIGHT);
  }
  function formatFieldValue(key, value) {
    const field = FIELD_BY_KEY[key];
    const unit = field?.unit ?? "";
    const num = Number(value);
    if (!Number.isFinite(num)) return `0${unit}`;
    if (field?.decimals !== void 0) {
      return `${num.toFixed(field.decimals)}${unit}`;
    }
    if (field?.integer || key === "spread") {
      return `${Math.round(num)}${unit}`;
    }
    return `${Number(num.toFixed(2))}${unit}`;
  }

  // src/config/store.js
  function getDefaultStorage() {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  }
  var ConfigStore = class {
    constructor({ storage = getDefaultStorage(), storageKey = STORAGE_KEY, debounceMs = 80 } = {}) {
      this._storage = storage;
      this._storageKey = storageKey;
      this._debounceMs = debounceMs;
      this._listeners = /* @__PURE__ */ new Set();
      this._debounceTimer = 0;
      this._legacySidePercent = null;
      this._legacyTopPercent = null;
      this._state = this._load();
    }
    _load() {
      if (!this._storage) return { ...DEFAULT_CONFIG };
      try {
        const raw = this._storage.getItem(this._storageKey);
        if (!raw) return { ...DEFAULT_CONFIG };
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          if (!Object.prototype.hasOwnProperty.call(parsed, "haloManualSidePx") && Number(parsed.haloManualSidePct) > 0) {
            this._legacySidePercent = Number(parsed.haloManualSidePct);
          }
          if (!Object.prototype.hasOwnProperty.call(parsed, "haloManualTopPx") && Number(parsed.haloManualTopPct) > 0) {
            this._legacyTopPercent = Number(parsed.haloManualTopPct);
          }
        }
        return sanitizeConfig(parsed);
      } catch (error) {
        console.warn("[AmbiFin] Lecture des préférences impossible", error);
        return { ...DEFAULT_CONFIG };
      }
    }
    _persist() {
      if (!this._storage) return;
      try {
        this._storage.setItem(this._storageKey, JSON.stringify(this._state));
      } catch (error) {
        console.warn("[AmbiFin] Enregistrement des préférences impossible", error);
      }
    }
    _notify() {
      const snapshot = this.get();
      for (const listener of this._listeners) {
        try {
          listener(snapshot);
        } catch (error) {
          console.warn("[AmbiFin] Erreur dans un écouteur de configuration", error);
        }
      }
    }
    get() {
      return { ...this._state };
    }
    getValue(key) {
      return this._state[key];
    }
    update(patch, { immediate = false } = {}) {
      if (!patch || typeof patch !== "object") return this.get();
      const next = { ...this._state };
      for (const [key, value] of Object.entries(patch)) {
        if (Object.prototype.hasOwnProperty.call(FIELD_BY_KEY, key)) {
          next[key] = sanitizeFieldValue(key, value);
          if (key === "haloManualSidePx") this._legacySidePercent = null;
          if (key === "haloManualTopPx") this._legacyTopPercent = null;
        } else if (BOOLEAN_KEYS.includes(key) && typeof value === "boolean") {
          next[key] = value;
        }
      }
      Object.assign(next, FIXED_LIGHT);
      this._state = next;
      this._persist();
      globalThis.clearTimeout(this._debounceTimer);
      this._debounceTimer = 0;
      if (immediate || this._debounceMs <= 0) {
        this._notify();
      } else {
        this._debounceTimer = globalThis.setTimeout(() => {
          this._debounceTimer = 0;
          this._notify();
        }, this._debounceMs);
      }
      return this.get();
    }
    migrateLegacyPercents(sourceWidth, sourceHeight) {
      if (this._legacySidePercent === null && this._legacyTopPercent === null) return false;
      if (!sourceWidth || !sourceHeight) return false;
      const patch = {};
      if (this._legacySidePercent !== null) {
        const max = FIELD_BY_KEY.haloManualSidePx.max;
        patch.haloManualSidePx = clamp(Math.round(sourceWidth * this._legacySidePercent / 100), 0, max);
        this._legacySidePercent = null;
      }
      if (this._legacyTopPercent !== null) {
        const max = FIELD_BY_KEY.haloManualTopPx.max;
        patch.haloManualTopPx = clamp(Math.round(sourceHeight * this._legacyTopPercent / 100), 0, max);
        this._legacyTopPercent = null;
      }
      this.update(patch, { immediate: true });
      return true;
    }
    reset() {
      this._legacySidePercent = null;
      this._legacyTopPercent = null;
      this._state = { ...DEFAULT_CONFIG };
      this._persist();
      globalThis.clearTimeout(this._debounceTimer);
      this._debounceTimer = 0;
      this._notify();
      return this.get();
    }
    subscribe(listener) {
      this._listeners.add(listener);
      return () => {
        this._listeners.delete(listener);
      };
    }
    destroy() {
      globalThis.clearTimeout(this._debounceTimer);
      this._debounceTimer = 0;
      this._listeners.clear();
    }
  };

  // src/detection/pixel-analysis.js
  function pixelBrightness(pixels, width, x, y) {
    const index = (y * width + x) * 4;
    return Math.max(pixels[index], pixels[index + 1], pixels[index + 2]);
  }
  function analyzeGpuMargins(pixels, width, height) {
    const darkCol = (x) => {
      let dark = 0;
      let count = 0;
      for (let y = Math.ceil(height * 0.15); y < height * 0.85; y += 3) {
        count++;
        if (pixelBrightness(pixels, width, x, y) < 14) dark++;
      }
      return count > 0 && dark / count >= 0.96;
    };
    const darkRow = (y) => {
      let dark = 0;
      let count = 0;
      for (let x = Math.ceil(width * 0.15); x < width * 0.85; x += 4) {
        count++;
        if (pixelBrightness(pixels, width, x, y) < 14) dark++;
      }
      return count > 0 && dark / count >= 0.96;
    };
    const edgeHasContent = (isVertical, where) => {
      let bright = 0;
      let count = 0;
      for (let delta = -2; delta <= 4; delta += 2) {
        if (isVertical) {
          const x = Math.max(0, Math.min(width - 1, where + delta));
          for (let y = Math.floor(height * 0.2); y < height * 0.8; y += 5) {
            count++;
            if (pixelBrightness(pixels, width, x, y) > 24) bright++;
          }
        } else {
          const y = Math.max(0, Math.min(height - 1, where + delta));
          for (let x = Math.floor(width * 0.2); x < width * 0.8; x += 7) {
            count++;
            if (pixelBrightness(pixels, width, x, y) > 24) bright++;
          }
        }
      }
      return count > 0 && bright / count > 0.08;
    };
    const borderLitCol = (x) => {
      let visible = 0;
      let count = 0;
      for (let y = Math.ceil(height * 0.15); y < height * 0.85; y += 3) {
        count++;
        if (pixelBrightness(pixels, width, x, y) > 32) visible++;
      }
      return count > 0 && visible / count > 0.2;
    };
    const borderLitRow = (y) => {
      let visible = 0;
      let count = 0;
      for (let x = Math.ceil(width * 0.15); x < width * 0.85; x += 4) {
        count++;
        if (pixelBrightness(pixels, width, x, y) > 32) visible++;
      }
      return count > 0 && visible / count > 0.2;
    };
    let left = 0;
    let right = 0;
    let top = 0;
    let bottom = 0;
    const maxX = Math.floor(width * 0.32);
    const maxY = Math.floor(height * 0.32);
    while (left < maxX && darkCol(left)) left++;
    while (right < maxX && darkCol(width - 1 - right)) right++;
    while (top < maxY && darkRow(top)) top++;
    while (bottom < maxY && darkRow(height - 1 - bottom)) bottom++;
    const sideSymmetric = left >= width * 0.04 && right >= width * 0.04 && left < maxX && right < maxX && Math.abs(left - right) <= Math.max(4, width * 0.025);
    const topSymmetric = top >= height * 0.04 && bottom >= height * 0.04 && top < maxY && bottom < maxY && Math.abs(top - bottom) <= Math.max(3, height * 0.025);
    const sideOK = sideSymmetric && edgeHasContent(true, left + 5) && edgeHasContent(true, width - 1 - right - 5);
    const topOK = topSymmetric && edgeHasContent(false, top + 4) && edgeHasContent(false, height - 1 - bottom - 4);
    return {
      sideOK,
      topOK,
      left: sideOK ? left / width : 0,
      right: sideOK ? right / width : 0,
      top: topOK ? top / height : 0,
      bottom: topOK ? bottom / height : 0,
      sidesBorderLit: borderLitCol(0) && borderLitCol(width - 1),
      topBorderLit: borderLitRow(0) && borderLitRow(height - 1)
    };
  }
  function analyzeHaloEdge(pixels, width, height, axis) {
    const vertical = axis === "sides";
    const length = vertical ? width : height;
    const cross = vertical ? height : width;
    const begin = Math.floor(cross * 0.18);
    const end = Math.ceil(cross * 0.82);
    const step = vertical ? 2 : 3;
    const sample = (depth, crossPos, fromEnd) => vertical ? pixelBrightness(pixels, width, fromEnd ? width - 1 - depth : depth, crossPos) : pixelBrightness(pixels, width, crossPos, fromEnd ? height - 1 - depth : depth);
    const isLineBlack = (depth, fromEnd) => {
      let black = 0;
      let total = 0;
      for (let pos = begin; pos < end; pos += step) {
        if (sample(depth, pos, fromEnd) <= 23) black++;
        total++;
      }
      return total > 0 && black / total >= 0.96;
    };
    const maxDepth = Math.floor(length * 0.27);
    let startDepth = 0;
    let endDepth = 0;
    while (startDepth < maxDepth && isLineBlack(startDepth, false)) startDepth++;
    while (endDepth < maxDepth && isLineBlack(endDepth, true)) endDepth++;
    const isClearEdge = (fromEnd) => {
      let lit = 0;
      let total = 0;
      for (let depth = 0; depth < 3; depth++) {
        for (let pos = begin; pos < end; pos += step) {
          if (sample(depth, pos, fromEnd) > 45) lit++;
          total++;
        }
      }
      return total > 0 && lit / total > 0.16;
    };
    if (startDepth < 2 && endDepth < 2 && isClearEdge(false) && isClearEdge(true)) {
      return { kind: "no-bars" };
    }
    const symmetrical = Math.abs(startDepth - endDepth) <= Math.max(2, Math.round(length * 0.015));
    const valid = startDepth >= 2 && endDepth >= 2 && startDepth < maxDepth && endDepth < maxDepth && symmetrical;
    if (!valid) {
      return { kind: "uncertain" };
    }
    const hasContentAfter = (depth, fromEnd) => {
      let bright = 0;
      let count = 0;
      let low = 255;
      let high = 0;
      for (const offset of [1, 2, 4, 7, 10]) {
        const targetDepth = Math.min(length - 1, depth + offset);
        for (let pos = begin; pos < end; pos += step) {
          const value = sample(targetDepth, pos, fromEnd);
          if (value > 45) bright++;
          if (value < low) low = value;
          if (value > high) high = value;
          count++;
        }
      }
      return count > 0 && bright / count >= 0.09 && (high - low >= 28 || bright / count >= 0.3);
    };
    if (!hasContentAfter(startDepth, false) || !hasContentAfter(endDepth, true)) {
      return { kind: "uncertain" };
    }
    return { kind: "bars", amount: (startDepth + endDepth) / (2 * length) };
  }
  function analyzeStrictBars(pixels, width, height, axis) {
    const vertical = axis === "vertical";
    const length = vertical ? width : height;
    const maxDepth = Math.floor(length * (vertical ? 0.24 : 0.22));
    const sample = (depth, crossPos, fromEnd) => vertical ? pixelBrightness(pixels, width, fromEnd ? width - 1 - depth : depth, crossPos) : pixelBrightness(pixels, width, crossPos, fromEnd ? height - 1 - depth : depth);
    const darkRangeStart = vertical ? Math.ceil(height * 0.1) : 8;
    const darkRangeEnd = vertical ? Math.floor(height * 0.9) : width - 8;
    const darkStep = vertical ? 3 : 5;
    const isUniformDark = (depth, fromEnd) => {
      let black = 0;
      let samples = 0;
      for (let pos = darkRangeStart; pos < darkRangeEnd; pos += darkStep) {
        if (sample(depth, pos, fromEnd) <= 17) black++;
        samples++;
      }
      return samples > 0 && black / samples >= 0.98;
    };
    let startDepth = 0;
    let endDepth = 0;
    while (startDepth < maxDepth && isUniformDark(startDepth, false)) startDepth++;
    while (endDepth < maxDepth && isUniformDark(endDepth, true)) endDepth++;
    const contentRangeStart = vertical ? Math.ceil(height * 0.15) : 12;
    const contentRangeEnd = vertical ? Math.floor(height * 0.85) : width - 12;
    const contentStep = vertical ? 4 : 6;
    const minLit = vertical ? 19 : 24;
    const strongLit = vertical ? 53 : 70;
    const hasContentAfter = (depth, fromEnd) => {
      let lit = 0;
      let varied = 0;
      for (let delta = 2; delta <= 7; delta += 2) {
        const targetDepth = depth + delta;
        if (targetDepth < 0 || targetDepth >= length) continue;
        let lineMin = 255;
        let lineMax = 0;
        for (let pos = contentRangeStart; pos < contentRangeEnd; pos += contentStep) {
          const value = sample(targetDepth, pos, fromEnd);
          if (value > 48) lit++;
          if (value < lineMin) lineMin = value;
          if (value > lineMax) lineMax = value;
        }
        if (lineMax - lineMin >= 35) varied++;
      }
      return lit >= minLit && (varied >= 1 || lit >= strongLit);
    };
    const symmetric = Math.abs(startDepth - endDepth) <= 2;
    const plausible = startDepth >= 3 && endDepth >= 3 && startDepth < maxDepth && endDepth < maxDepth && symmetric;
    if (plausible && hasContentAfter(startDepth, false) && hasContentAfter(endDepth, true)) {
      return { kind: "bars", amount: (startDepth + endDepth) / (2 * length) };
    }
    const clearStep = vertical ? 5 : 7;
    const minClearLit = vertical ? 15 : 18;
    let startContent = 0;
    let endContent = 0;
    for (let depth = 0; depth < 4; depth++) {
      for (let pos = contentRangeStart; pos < contentRangeEnd; pos += clearStep) {
        if (sample(depth, pos, false) > 40) startContent++;
        if (sample(depth, pos, true) > 40) endContent++;
      }
    }
    if (startContent >= minClearLit && endContent >= minClearLit) {
      return { kind: "no-bars" };
    }
    return { kind: "uncertain" };
  }

  // src/detection/margin-tracker.js
  var GPU_SCAN_INTERVAL_MS = 400;
  var GPU_CONFIRM_SAMPLES = 4;
  var GPU_CONFIRM_MS = 1200;
  var GPU_REMOVE_GRACE_MS = 6e3;
  var BAR_SCAN_INTERVAL_MS = 900;
  var BAR_CONFIRM_SAMPLES = 10;
  var BAR_CONFIRM_MS = 9e3;
  var GpuMarginTracker = class {
    constructor() {
      this.margins = { left: 0, right: 0, top: 0, bottom: 0 };
      this.locked = { sides: false, top: false };
      this._lastScanAt = -Infinity;
      this._candidateKey = "";
      this._candidateCount = 0;
      this._candidateStartAt = 0;
      this._sourceDimensionsKey = "";
    }
    reset() {
      this.margins = { left: 0, right: 0, top: 0, bottom: 0 };
      this.locked = { sides: false, top: false };
      this._candidateKey = "";
      this._candidateCount = 0;
      this._candidateStartAt = 0;
    }
    update(pixels, probeWidth, probeHeight, sourceWidth, sourceHeight, now) {
      if (!pixels || now - this._lastScanAt < GPU_SCAN_INTERVAL_MS) {
        return false;
      }
      this._lastScanAt = now;
      const dimensionsKey = `${sourceWidth}x${sourceHeight}`;
      let resetChanged = false;
      if (this._sourceDimensionsKey && this._sourceDimensionsKey !== dimensionsKey) {
        resetChanged = this.margins.left > 0 || this.margins.right > 0 || this.margins.top > 0 || this.margins.bottom > 0;
        this.reset();
      }
      this._sourceDimensionsKey = dimensionsKey;
      const analysis = analyzeGpuMargins(pixels, probeWidth, probeHeight);
      const candidate = {
        left: analysis.left,
        right: analysis.right,
        top: analysis.top,
        bottom: analysis.bottom
      };
      if (this.locked.sides) {
        candidate.left = this.margins.left;
        candidate.right = this.margins.right;
      }
      if (this.locked.top) {
        candidate.top = this.margins.top;
        candidate.bottom = this.margins.bottom;
      }
      if ((this.margins.left > 0 || this.margins.right > 0) && !analysis.sideOK && !analysis.sidesBorderLit) {
        candidate.left = this.margins.left;
        candidate.right = this.margins.right;
      }
      if ((this.margins.top > 0 || this.margins.bottom > 0) && !analysis.topOK && !analysis.topBorderLit) {
        candidate.top = this.margins.top;
        candidate.bottom = this.margins.bottom;
      }
      const key = [candidate.left, candidate.right, candidate.top, candidate.bottom].map((value) => Math.round(value * 100)).join(":");
      if (this._candidateKey !== key) {
        this._candidateKey = key;
        this._candidateCount = 1;
        this._candidateStartAt = now;
        return resetChanged;
      }
      this._candidateCount++;
      if (this._candidateCount < GPU_CONFIRM_SAMPLES || now - this._candidateStartAt < GPU_CONFIRM_MS) {
        return resetChanged;
      }
      const removing = this.margins.left > 0 && candidate.left === 0 || this.margins.top > 0 && candidate.top === 0;
      if (removing && now - this._candidateStartAt < GPU_REMOVE_GRACE_MS) {
        return resetChanged;
      }
      const unchanged = Math.abs(this.margins.left - candidate.left) < 6e-3 && Math.abs(this.margins.right - candidate.right) < 6e-3 && Math.abs(this.margins.top - candidate.top) < 6e-3 && Math.abs(this.margins.bottom - candidate.bottom) < 6e-3;
      if (unchanged) {
        return resetChanged;
      }
      Object.assign(this.margins, candidate);
      if (analysis.sideOK && candidate.left > 0 && candidate.right > 0) {
        this.locked.sides = true;
      }
      if (analysis.topOK && candidate.top > 0 && candidate.bottom > 0) {
        this.locked.top = true;
      }
      return true;
    }
  };
  function createHaloAxisState() {
    return { value: -1, since: 0, hits: 0, lastHit: 0, samples: [], locked: false };
  }
  var HaloMarginTracker = class {
    constructor() {
      this.auto = { sides: 0, top: 0 };
      this._candidates = {
        sides: createHaloAxisState(),
        top: createHaloAxisState()
      };
      this._status = "En attente";
    }
    get status() {
      return this._status;
    }
    setStatus(text) {
      this._status = text;
    }
    reset() {
      this.auto.sides = 0;
      this.auto.top = 0;
      this._candidates.sides = createHaloAxisState();
      this._candidates.top = createHaloAxisState();
      this._status = "En attente de confirmation";
    }
    update(pixels, probeWidth, probeHeight, sourceWidth, sourceHeight, now) {
      const results = {
        sides: analyzeHaloEdge(pixels, probeWidth, probeHeight, "sides"),
        top: analyzeHaloEdge(pixels, probeWidth, probeHeight, "top")
      };
      for (const key of ["sides", "top"]) {
        const result = results[key];
        const candidate = this._candidates[key];
        if (candidate.locked) continue;
        if (result.kind === "bars") {
          const stable = Math.abs(candidate.value - result.amount) <= 8e-3 && (!candidate.lastHit || now - candidate.lastHit <= 2700);
          if (!stable) {
            candidate.value = result.amount;
            candidate.hits = 0;
            candidate.since = now;
            candidate.samples = [];
          }
          candidate.hits++;
          candidate.lastHit = now;
          candidate.samples.push(result.amount);
          if (candidate.samples.length > 16) candidate.samples.shift();
          if (candidate.hits >= BAR_CONFIRM_SAMPLES && now - candidate.since >= BAR_CONFIRM_MS) {
            const sorted = candidate.samples.slice().sort((a, b) => a - b);
            const median = sorted[Math.floor(sorted.length / 2)];
            const probeSize = key === "sides" ? probeWidth : probeHeight;
            this.auto[key] = Math.round(median * probeSize) / probeSize;
            candidate.locked = true;
          }
        } else if (result.kind === "no-bars") {
          Object.assign(candidate, createHaloAxisState());
        } else if (candidate.lastHit && now - candidate.lastHit > 5e3) {
          Object.assign(candidate, createHaloAxisState());
        }
      }
      const formatAxis = (key) => {
        const candidate = this._candidates[key];
        if (candidate.locked) return "verrouillé pour cette lecture";
        if (candidate.hits > 0) {
          const hits = Math.min(candidate.hits, BAR_CONFIRM_SAMPLES);
          const seconds = Math.min(9, Math.floor((now - candidate.since) / 1e3));
          return `analyse ${hits}/${BAR_CONFIRM_SAMPLES} (${seconds} s/9)`;
        }
        return "aucune bande confirmée";
      };
      const sidesPx = Math.round(this.auto.sides * sourceWidth);
      const topPx = Math.round(this.auto.top * sourceHeight);
      this._status = `Côtés : ${sidesPx} px (${formatAxis("sides")}) ; haut/bas : ${topPx} px (${formatAxis("top")})`;
    }
  };
  function createStrictAxisState(tolerance) {
    return {
      crop: 0,
      candidate: 0,
      since: 0,
      samples: 0,
      tolerance,
      status: "Désactivé"
    };
  }
  var StrictCropTracker = class {
    constructor() {
      this._horizontal = createStrictAxisState(8e-3);
      this._vertical = createStrictAxisState(6e-3);
    }
    get cropTop() {
      return this._horizontal.crop;
    }
    get cropLeft() {
      return this._vertical.crop;
    }
    get horizontalStatus() {
      return this._horizontal.status;
    }
    get verticalStatus() {
      return this._vertical.status;
    }
    _resetCandidate(state2) {
      state2.candidate = 0;
      state2.since = 0;
      state2.samples = 0;
    }
    disableHorizontal() {
      const changed = this._horizontal.crop !== 0;
      this._horizontal.crop = 0;
      this._resetCandidate(this._horizontal);
      this._horizontal.status = "Désactivé";
      return changed;
    }
    disableVertical() {
      const changed = this._vertical.crop !== 0;
      this._vertical.crop = 0;
      this._resetCandidate(this._vertical);
      this._vertical.status = "Désactivé";
      return changed;
    }
    prepareHorizontal() {
      this._resetCandidate(this._horizontal);
      this._horizontal.status = "Vérification en cours";
    }
    prepareVertical() {
      this._resetCandidate(this._vertical);
      this._vertical.status = "Vérification en cours";
    }
    setUnavailable() {
      this._horizontal.status = "Capture indisponible";
      this._vertical.status = "Capture indisponible";
    }
    resetForSeek({ horizontalEnabled, verticalEnabled }) {
      const changed = this._horizontal.crop !== 0 || this._vertical.crop !== 0;
      this._horizontal.crop = 0;
      this._vertical.crop = 0;
      this._resetCandidate(this._horizontal);
      this._resetCandidate(this._vertical);
      this._horizontal.status = horizontalEnabled ? "Vérification en cours" : "Désactivé";
      this._vertical.status = verticalEnabled ? "Vérification en cours" : "Désactivé";
      return changed;
    }
    _applyAxis(state2, result, now) {
      if (result.kind === "bars") {
        if (Math.abs(result.amount - state2.candidate) <= state2.tolerance) {
          state2.samples++;
        } else {
          state2.candidate = result.amount;
          state2.since = now;
          state2.samples = 1;
        }
        if (state2.crop === 0) {
          state2.status = "Vérification en cours";
          if (state2.samples >= BAR_CONFIRM_SAMPLES && now - state2.since >= BAR_CONFIRM_MS) {
            state2.crop = result.amount;
            state2.status = "Bandes confirmées";
            return true;
          }
        } else {
          state2.status = "Bandes confirmées";
        }
        return false;
      }
      this._resetCandidate(state2);
      if (result.kind === "no-bars") {
        state2.status = state2.crop > 0 ? "Bandes verrouillées" : "Aucune bande";
      } else {
        state2.status = state2.crop > 0 ? "Bandes verrouillées" : "Image incertaine";
      }
      return false;
    }
    update(pixels, probeWidth, probeHeight, { horizontalEnabled, verticalEnabled }, now) {
      let changed = false;
      if (!horizontalEnabled && this._horizontal.crop !== 0) {
        changed = this.disableHorizontal() || changed;
      }
      if (!verticalEnabled && this._vertical.crop !== 0) {
        changed = this.disableVertical() || changed;
      }
      if (horizontalEnabled) {
        const result = analyzeStrictBars(pixels, probeWidth, probeHeight, "horizontal");
        changed = this._applyAxis(this._horizontal, result, now) || changed;
      }
      if (verticalEnabled) {
        const result = analyzeStrictBars(pixels, probeWidth, probeHeight, "vertical");
        changed = this._applyAxis(this._vertical, result, now) || changed;
      }
      return changed;
    }
  };

  // src/webgpu/shaders.js
  var DOWNSCALE_WGSL = `
struct VertexOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f
};

@vertex fn vs(@builtin(vertex_index) idx: u32) -> VertexOut {
  var positions = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0)
  );
  let p = positions[idx];
  var out: VertexOut;
  out.pos = vec4f(p, 0.0, 1.0);
  out.uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return out;
}

@group(0) @binding(0) var inputTexture: texture_2d<f32>;
@group(0) @binding(1) var inputSampler: sampler;

@fragment fn fs(in: VertexOut) -> @location(0) vec4f {
  return textureSample(inputTexture, inputSampler, in.uv);
}
`;
  var COMPOSITOR_WGSL = `
struct Varying {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f
};

@vertex fn vs(@builtin(vertex_index) idx: u32) -> Varying {
  var positions = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0)
  );
  let v = positions[idx];
  var out: Varying;
  out.pos = vec4f(v, 0.0, 1.0);
  out.uv = vec2f(0.5 * v.x + 0.5, 0.5 - 0.5 * v.y);
  return out;
}

struct Settings {
  content: vec4f, // left, top, right, bottom en coordonnees UV
  params: vec4f   // x: largeur fondu bord, y: intensite, z/w: reserve
};

@group(0) @binding(0) var halo: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var<uniform> settings: Settings;

@fragment fn fs(in: Varying) -> @location(0) vec4f {
  let p = in.uv;
  let r = settings.content;
  let blend = settings.params.x;
  let outside = p.x < r.x || p.x > r.z || p.y < r.y || p.y > r.w;
  var visibility = 0.0;

  if (outside) {
    visibility = 1.0;
  } else if (blend > 0.00001 && p.y >= r.y && p.y <= r.w) {
    let dist = min(p.x - r.x, r.z - p.x);
    visibility = 1.0 - smoothstep(0.0, blend, dist);
  }

  if (visibility < 0.0001) {
    discard;
  }

  let color = textureSampleLevel(halo, linearSampler, p, 0.0);
  return vec4f(color.rgb, color.a * visibility * settings.params.y);
}
`;

  // src/webgpu/compositor.js
  var MAX_TRANSFER_WIDTH = 640;
  var WebGpuCompositor = class {
    constructor({ device, context, originalSubmit }) {
      this._device = device;
      this._context = context;
      this._queue = device.queue;
      this._originalSubmit = originalSubmit;
      this._ambientCanvas = null;
      this._geometryProvider = null;
      this._texture = null;
      this._uniformBuffer = null;
      this._uniformData = new Float32Array(8);
      this._sampler = null;
      this._pipeline = null;
      this._bindGroup = null;
      this._scratchCanvas = null;
      this._scratchCtx = null;
      this._width = 0;
      this._height = 0;
      this._scratchWidth = 0;
      this._scratchHeight = 0;
      this._format = "";
      this._lastUploadAt = -Infinity;
      this._lastUploadedVersion = -1;
      this._lastFilterKey = "";
      this._compositedTextures = /* @__PURE__ */ new WeakSet();
      this._frames = 0;
      this._status = "En attente de la source Ambilight";
      this._lastErrorLogAt = -Infinity;
    }
    get status() {
      return this._status;
    }
    get frames() {
      return this._frames;
    }
    setAmbientSource(sourceCanvas, geometryProvider) {
      this._ambientCanvas = sourceCanvas;
      this._geometryProvider = geometryProvider;
      this._lastUploadedVersion = -1;
      this._lastFilterKey = "";
      this._status = "Source Ambilight connectée";
    }
    _ensureResources(targetFormat, width, height, scratchWidth, scratchHeight) {
      if (this._pipeline && this._texture && this._format === targetFormat && this._width === width && this._height === height && this._scratchWidth === scratchWidth && this._scratchHeight === scratchHeight) {
        return;
      }
      this._destroyResources();
      this._format = targetFormat;
      this._width = width;
      this._height = height;
      this._scratchWidth = scratchWidth;
      this._scratchHeight = scratchHeight;
      this._scratchCanvas = document.createElement("canvas");
      this._scratchCanvas.width = scratchWidth;
      this._scratchCanvas.height = scratchHeight;
      this._scratchCtx = this._scratchCanvas.getContext("2d", { alpha: true });
      if (!this._scratchCtx) {
        throw new Error("Canvas de composition indisponible");
      }
      this._texture = this._device.createTexture({
        size: [width, height],
        format: "rgba8unorm",
        usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
      });
      this._uniformBuffer = this._device.createBuffer({
        size: 32,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      });
      this._sampler = this._device.createSampler({
        magFilter: "linear",
        minFilter: "linear"
      });
      const shader = this._device.createShaderModule({ code: COMPOSITOR_WGSL });
      this._pipeline = this._device.createRenderPipeline({
        layout: "auto",
        vertex: { module: shader, entryPoint: "vs" },
        fragment: {
          module: shader,
          entryPoint: "fs",
          targets: [
            {
              format: targetFormat,
              blend: {
                color: {
                  srcFactor: "src-alpha",
                  dstFactor: "one-minus-src-alpha",
                  operation: "add"
                },
                alpha: {
                  srcFactor: "one",
                  dstFactor: "one-minus-src-alpha",
                  operation: "add"
                }
              }
            }
          ]
        },
        primitive: { topology: "triangle-list" }
      });
      this._bindGroup = this._device.createBindGroup({
        layout: this._pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this._texture.createView() },
          { binding: 1, resource: this._sampler },
          { binding: 2, resource: { buffer: this._uniformBuffer } }
        ]
      });
      this._lastUploadedVersion = -1;
      this._lastFilterKey = "";
    }
    _destroyResources() {
      this._texture?.destroy();
      this._uniformBuffer?.destroy();
      this._texture = null;
      this._uniformBuffer = null;
      this._pipeline = null;
      this._bindGroup = null;
      this._sampler = null;
      this._scratchCanvas = null;
      this._scratchCtx = null;
      this._width = 0;
      this._height = 0;
      this._scratchWidth = 0;
      this._scratchHeight = 0;
    }
    composite(now) {
      if (!this._ambientCanvas || !this._geometryProvider || document.visibilityState !== "visible") {
        return;
      }
      const geometry = this._geometryProvider();
      if (!geometry?.ready || !geometry.content || !geometry.surface) return;
      const rect = geometry.content;
      const surface = geometry.surface;
      if (surface.width < 2 || surface.height < 2 || rect.width < 2 || rect.height < 2) {
        return;
      }
      const hasMargin = rect.left > surface.left + 1 || rect.right < surface.right - 1 || rect.top > surface.top + 1 || rect.bottom < surface.bottom - 1;
      if (!hasMargin && !geometry.blendEnabled) return;
      try {
        const target = this._context.getCurrentTexture();
        if (this._compositedTextures.has(target)) return;
        const format = this._context.getConfiguration()?.format;
        if (!format) return;
        const viewW = Math.max(1, geometry.viewW || surface.width);
        const viewH = Math.max(1, geometry.viewH || surface.height);
        const padCss = Math.max(0, geometry.padCss || 0);
        const scale = Math.min(1, MAX_TRANSFER_WIDTH / viewW);
        const width = Math.max(1, Math.round(viewW * scale));
        const height = Math.max(1, Math.round(viewH * scale));
        const padPx = Math.round(padCss * scale);
        const scratchWidth = width + 2 * padPx;
        const scratchHeight = height + 2 * padPx;
        this._ensureResources(format, width, height, scratchWidth, scratchHeight);
        const fps = clamp(Number(geometry.fps) || 30, 10, 60);
        const cssBlur = rect.height * ((geometry.blur || 0) / 100) * 0.16;
        const scaledBlur = Math.max(0, cssBlur * width / Math.max(1, surface.width));
        const filterKey = `${scaledBlur.toFixed(2)}:${geometry.saturation}:${geometry.brightness}:${width}x${height}:${padPx}`;
        const version2 = geometry.haloVersion ?? 0;
        const needsFirstUpload = this._lastUploadedVersion < 0;
        const contentChanged = version2 !== this._lastUploadedVersion || filterKey !== this._lastFilterKey;
        const intervalElapsed = now - this._lastUploadAt >= 1e3 / fps - 1;
        if (needsFirstUpload || contentChanged && intervalElapsed) {
          this._lastUploadAt = now;
          this._lastUploadedVersion = version2;
          this._lastFilterKey = filterKey;
          this._scratchCtx.clearRect(0, 0, scratchWidth, scratchHeight);
          this._scratchCtx.filter = `blur(${scaledBlur.toFixed(2)}px) saturate(${geometry.saturation}) brightness(${geometry.brightness})`;
          this._scratchCtx.drawImage(this._ambientCanvas, 0, 0, scratchWidth, scratchHeight);
          this._scratchCtx.filter = "none";
          this._queue.copyExternalImageToTexture(
            { source: this._scratchCanvas, origin: { x: padPx, y: padPx } },
            { texture: this._texture, premultipliedAlpha: false },
            [width, height]
          );
        }
        const left = clamp((rect.left - surface.left) / surface.width, 0, 1);
        const top = clamp((rect.top - surface.top) / surface.height, 0, 1);
        const right = clamp((rect.right - surface.left) / surface.width, 0, 1);
        const bottom = clamp((rect.bottom - surface.top) / surface.height, 0, 1);
        if (right <= left || bottom <= top) return;
        const blend = geometry.blendEnabled ? Math.max(0, geometry.blendWidth || 0) / surface.width : 0;
        this._uniformData[0] = left;
        this._uniformData[1] = top;
        this._uniformData[2] = right;
        this._uniformData[3] = bottom;
        this._uniformData[4] = blend;
        this._uniformData[5] = 1;
        this._uniformData[6] = 0;
        this._uniformData[7] = 0;
        this._queue.writeBuffer(this._uniformBuffer, 0, this._uniformData);
        const encoder = this._device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: target.createView(),
              loadOp: "load",
              storeOp: "store"
            }
          ]
        });
        pass.setPipeline(this._pipeline);
        pass.setBindGroup(0, this._bindGroup);
        pass.draw(3);
        pass.end();
        this._originalSubmit.call(this._queue, [encoder.finish()]);
        this._compositedTextures.add(target);
        this._frames++;
        this._status = "Composition WebGPU native active";
      } catch (error) {
        this._status = `Composition GPU impossible : ${error?.message || String(error)}`;
        if (now - this._lastErrorLogAt > 5e3) {
          this._lastErrorLogAt = now;
          console.warn(`[AmbiFin] ${this._status}`);
        }
      }
    }
    destroy() {
      this._destroyResources();
      this._ambientCanvas = null;
      this._geometryProvider = null;
    }
  };

  // src/webgpu/session.js
  var CAPTURE_WIDTH = 256;
  var CAPTURE_HEIGHT = 144;
  var CAPTURE_STRIDE = CAPTURE_WIDTH * 4;
  var BLANK_GRACE_MS = 900;
  var activeSessions = /* @__PURE__ */ new Set();
  function isMostlyBlackFrame(pixels) {
    let nonBlack = 0;
    let checked = 0;
    for (let i = 0; i + 2 < pixels.length; i += 128) {
      checked++;
      if (pixels[i] > 3 || pixels[i + 1] > 3 || pixels[i + 2] > 3) {
        nonBlack++;
      }
    }
    return checked > 0 && nonBlack / checked < 5e-3;
  }
  function attachWebGpuSession(canvas) {
    const context = canvas.getContext("webgpu");
    const device = context?.getConfiguration?.()?.device;
    if (!device) {
      throw new Error("Périphérique GPU indisponible");
    }
    if (!(context.getCurrentTexture().usage & GPUTextureUsage.COPY_SRC)) {
      throw new Error("WebGPU COPY_SRC absent : actualiser Jellyfin puis relancer la vidéo");
    }
    const frame = document.createElement("canvas");
    frame.width = CAPTURE_WIDTH;
    frame.height = CAPTURE_HEIGHT;
    const frameCtx = frame.getContext("2d", { willReadFrequently: true });
    if (!frameCtx) {
      throw new Error("Canvas de capture indisponible");
    }
    const queue = device.queue;
    const previousDescriptor = Object.getOwnPropertyDescriptor(queue, "submit");
    const originalSubmit = queue.submit;
    const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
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
    let status = "En attente des images GPU";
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
        throw new Error("Format WebGPU indisponible");
      }
      sourceTexture = device.createTexture({
        size: [sourceW, sourceH],
        format,
        usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
      });
      outputTexture = device.createTexture({
        size: [CAPTURE_WIDTH, CAPTURE_HEIGHT],
        format: "rgba8unorm",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC
      });
      if (!pipeline) {
        const shader = device.createShaderModule({ code: DOWNSCALE_WGSL });
        pipeline = device.createRenderPipeline({
          layout: "auto",
          vertex: { module: shader, entryPoint: "vs" },
          fragment: {
            module: shader,
            entryPoint: "fs",
            targets: [{ format: "rgba8unorm" }]
          },
          primitive: { topology: "triangle-list" }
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
      if (!active || document.visibilityState !== "visible") return result;
      const now = performance.now();
      const minInterval = 1e3 / targetFps;
      if (busy || bufferDestroyed || now - lastCopyAt < minInterval) {
        compositor.composite(now);
        return result;
      }
      lastCopyAt = now;
      try {
        const texture = context.getCurrentTexture();
        if (!(texture.usage & GPUTextureUsage.COPY_SRC)) {
          status = "COPY_SRC indisponible";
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
              loadOp: "clear",
              storeOp: "store",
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
        readbackBuffer.mapAsync(GPUMapMode.READ).then(() => {
          if (!active || bufferDestroyed) return;
          const mapped = readbackBuffer.getMappedRange();
          const pixels = new Uint8ClampedArray(mapped.slice(0));
          const captureNow = performance.now();
          if (sequence > 0 && isMostlyBlackFrame(pixels)) {
            if (!blankCandidateSince) blankCandidateSince = captureNow;
            if (captureNow - blankCandidateSince < BLANK_GRACE_MS) {
              ignoredBlankFrames++;
              status = "Image WebGPU transitoire ignorée";
              return;
            }
          } else {
            blankCandidateSince = 0;
          }
          latestPixels = pixels;
          frameCtx.putImageData(new ImageData(pixels, CAPTURE_WIDTH, CAPTURE_HEIGHT), 0, 0);
          lastValidFrameAt = captureNow;
          sequence++;
          status = "Capture WebGPU active";
          healthy = true;
        }).catch((error) => {
          if (!active) return;
          status = `Lecture GPU : ${error?.message || String(error)}`;
          healthy = false;
        }).finally(() => {
          try {
            if (!bufferDestroyed && readbackBuffer.mapState === "mapped") {
              readbackBuffer.unmap();
            }
          } catch {
          }
          busy = false;
          if (!active) {
            destroyReadbackBufferIfIdle();
          }
        });
      } catch (error) {
        status = `Capture GPU : ${error?.message || String(error)}`;
        healthy = false;
        if (now - lastErrorLogAt > 5e3) {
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
        return healthy && (!lastValidFrameAt || performance.now() - lastValidFrameAt <= 2e3);
      },
      get status() {
        if (sequence > 0 && lastValidFrameAt && performance.now() - lastValidFrameAt > 2e3) {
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
          Object.defineProperty(queue, "submit", previousDescriptor);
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
      Object.defineProperty(queue, "submit", {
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
  function stopAllWebGpuSessions() {
    for (const session of [...activeSessions]) {
      session.destroy();
    }
  }

  // src/engine/dark-scene.js
  var DARK_LOW_LUMA = 6;
  var DARK_HIGH_LUMA = 28;
  function estimateAverageLuminance(pixels) {
    if (!pixels || pixels.length < 4) return 255;
    let total = 0;
    let samples = 0;
    for (let i = 0; i + 2 < pixels.length; i += 64) {
      total += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      samples++;
    }
    return samples > 0 ? total / samples : 255;
  }
  function computeDarkSceneGain(avgLuminance) {
    if (avgLuminance <= DARK_LOW_LUMA) return 0;
    if (avgLuminance >= DARK_HIGH_LUMA) return 1;
    const t = (avgLuminance - DARK_LOW_LUMA) / (DARK_HIGH_LUMA - DARK_LOW_LUMA);
    return t * t * (3 - 2 * t);
  }
  var DarkSceneDamper = class {
    constructor() {
      this._currentGain = 1;
      this._lastUpdateAt = 0;
    }
    get gain() {
      return this._currentGain;
    }
    reset() {
      this._currentGain = 1;
      this._lastUpdateAt = 0;
    }
    update(pixels, enabled, smoothingMs, now) {
      if (!enabled) {
        this._currentGain = 1;
        this._lastUpdateAt = now;
        return 1;
      }
      const avg = estimateAverageLuminance(pixels);
      const target = computeDarkSceneGain(avg);
      if (!this._lastUpdateAt) {
        this._currentGain = target;
        this._lastUpdateAt = now;
        return target;
      }
      const dt = Math.max(16, now - this._lastUpdateAt);
      const tau = Math.max(40, Number(smoothingMs) || 140);
      const alpha = clamp(1 - Math.exp(-dt / tau), 0.05, 0.85);
      this._currentGain += (target - this._currentGain) * alpha;
      this._lastUpdateAt = now;
      return this._currentGain;
    }
  };

  // src/engine/fade-mask.js
  function computeHorizontalFadeRow(width, leftEdge, rightEdge, options) {
    const start = clamp(Number(options.fadeStart) || 0, 0, 0.95);
    const end = clamp(Number(options.fadeEnd) || 0.94, start + 0.01, 1);
    const power = Math.max(0.1, Number(options.fadePower) || 1.5);
    const strength = clamp(Number(options.fadeStrength) || 0, 0, 1);
    const viewportLeft = Number.isFinite(options.viewportLeft) ? options.viewportLeft : 0;
    const viewportRight = Number.isFinite(options.viewportRight) ? options.viewportRight : width;
    const leftSpace = leftEdge - viewportLeft;
    const rightSpace = viewportRight - rightEdge;
    const data = new Uint8ClampedArray(width * 4);
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      let distance = 0;
      if (px < leftEdge && leftSpace > 1) {
        distance = clamp((leftEdge - px) / leftSpace, 0, 1);
      } else if (px > rightEdge && rightSpace > 1) {
        distance = clamp((px - rightEdge) / rightSpace, 0, 1);
      }
      const t = clamp((distance - start) / (end - start), 0, 1);
      const opacity = 1 - strength + strength * Math.pow(1 - t, power);
      const offset = x * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = Math.round(opacity * 255);
    }
    return data;
  }
  var FadeMaskCache = class {
    constructor() {
      this._canvas = document.createElement("canvas");
      this._ctx = this._canvas.getContext("2d");
      this._key = "";
    }
    get available() {
      return Boolean(this._ctx);
    }
    get key() {
      return this._key;
    }
    update(canvasWidth, leftEdge, rightEdge, config, viewportLeft = 0, viewportRight = canvasWidth) {
      if (!this._ctx || canvasWidth < 1) return false;
      const start = clamp(Number(config.fadeStart) || 0, 0, 0.95);
      const end = clamp(Number(config.fadeEnd) || 0.94, start + 0.01, 1);
      const power = Math.max(0.1, Number(config.fadePower) || 1.5);
      const strength = clamp(Number(config.fadeStrength) || 0, 0, 1);
      const nextKey = [
        canvasWidth,
        leftEdge.toFixed(2),
        rightEdge.toFixed(2),
        viewportLeft.toFixed(2),
        viewportRight.toFixed(2),
        start.toFixed(3),
        end.toFixed(3),
        power.toFixed(3),
        strength.toFixed(3)
      ].join(":");
      if (nextKey === this._key) return false;
      this._key = nextKey;
      this._canvas.width = canvasWidth;
      this._canvas.height = 1;
      const row = computeHorizontalFadeRow(canvasWidth, leftEdge, rightEdge, {
        fadeStart: start,
        fadeEnd: end,
        fadePower: power,
        fadeStrength: strength,
        viewportLeft,
        viewportRight
      });
      const imageData = new ImageData(row, canvasWidth, 1);
      this._ctx.putImageData(imageData, 0, 0);
      return true;
    }
    apply(targetCtx, width, height) {
      if (!this._ctx || !this._canvas.width) return;
      const previousSmoothing = targetCtx.imageSmoothingEnabled;
      targetCtx.imageSmoothingEnabled = false;
      targetCtx.globalCompositeOperation = "destination-in";
      targetCtx.drawImage(this._canvas, 0, 0, this._canvas.width, 1, 0, 0, width, height);
      targetCtx.globalCompositeOperation = "source-over";
      targetCtx.imageSmoothingEnabled = previousSmoothing;
    }
  };

  // src/engine/webgl-radial.js
  var VERTEX_SHADER_SRC = `#version 300 es
out vec2 vUv;
void main() {
  vec2 positions[3] = vec2[3](
    vec2(-1.0, -1.0),
    vec2(3.0, -1.0),
    vec2(-1.0, 3.0)
  );
  vec2 p = positions[gl_VertexID];
  gl_Position = vec4(p, 0.0, 1.0);
  vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
}
`;
  var FRAGMENT_SHADER_SRC = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uCanvasSize;
uniform vec4 uBox;
uniform vec4 uFadeBounds;
uniform vec4 uFadeParams;
uniform float uOpacity;
uniform float uOpaqueBg;

void main() {
  vec2 pos = vUv * uCanvasSize;
  vec2 halfBox = max(vec2(1.0), uBox.zw * 0.5);
  vec2 delta = pos - uBox.xy;
  float s = max(1.0, max(abs(delta.x) / halfBox.x, abs(delta.y) / halfBox.y));
  vec2 sampleUv = clamp(vec2(0.5) + delta / (uBox.zw * s), 0.0, 1.0);
  vec3 color = texture(uTex, sampleUv).rgb;

  float leftEdge = uFadeBounds.x;
  float rightEdge = uFadeBounds.y;
  float leftSpace = leftEdge - uFadeBounds.z;
  float rightSpace = uFadeBounds.w - rightEdge;
  float dist = 0.0;
  if (pos.x < leftEdge && leftSpace > 1.0) {
    dist = clamp((leftEdge - pos.x) / leftSpace, 0.0, 1.0);
  } else if (pos.x > rightEdge && rightSpace > 1.0) {
    dist = clamp((pos.x - rightEdge) / rightSpace, 0.0, 1.0);
  }

  float start = uFadeParams.x;
  float end = max(start + 0.01, uFadeParams.y);
  float power = max(0.1, uFadeParams.z);
  float strength = clamp(uFadeParams.w, 0.0, 1.0);
  float t = clamp((dist - start) / (end - start), 0.0, 1.0);
  float fadeAlpha = (1.0 - strength) + strength * pow(1.0 - t, power);
  float alpha = clamp(fadeAlpha * uOpacity, 0.0, 1.0);

  if (uOpaqueBg > 0.5) {
    vec3 bg = vec3(5.0 / 255.0);
    fragColor = vec4(mix(bg, color, alpha), 1.0);
  } else {
    fragColor = vec4(color * alpha, alpha);
  }
}
`;
  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }
  var WebGlRadialRenderer = class {
    constructor() {
      this._canvas = document.createElement("canvas");
      this._gl = this._canvas.getContext("webgl2", {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: "low-power"
      });
      this._available = false;
      this._program = null;
      this._texture = null;
      this._uniforms = null;
      if (this._gl) {
        this._init();
      }
    }
    get available() {
      return this._available && Boolean(this._gl && !this._gl.isContextLost());
    }
    get canvas() {
      return this._canvas;
    }
    _init() {
      const gl = this._gl;
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        return;
      }
      const program = gl.createProgram();
      if (!program) return;
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return;
      }
      const texture = gl.createTexture();
      if (!texture) {
        gl.deleteProgram(program);
        return;
      }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this._program = program;
      this._texture = texture;
      this._uniforms = {
        uTex: gl.getUniformLocation(program, "uTex"),
        uCanvasSize: gl.getUniformLocation(program, "uCanvasSize"),
        uBox: gl.getUniformLocation(program, "uBox"),
        uFadeBounds: gl.getUniformLocation(program, "uFadeBounds"),
        uFadeParams: gl.getUniformLocation(program, "uFadeParams"),
        uOpacity: gl.getUniformLocation(program, "uOpacity"),
        uOpaqueBg: gl.getUniformLocation(program, "uOpaqueBg")
      };
      this._available = true;
    }
    render({
      snapshot,
      width,
      height,
      cx,
      cy,
      boxW,
      boxH,
      leftEdge,
      rightEdge,
      viewportLeft,
      viewportRight,
      fadeStart,
      fadeEnd,
      fadePower,
      fadeStrength,
      opacity,
      opaqueBg
    }) {
      if (!this.available) return false;
      const gl = this._gl;
      const downScale = Math.min(1, 960 / Math.max(1, width));
      const rw = Math.max(1, Math.round(width * downScale));
      const rh = Math.max(1, Math.round(height * downScale));
      if (this._canvas.width !== rw || this._canvas.height !== rh) {
        this._canvas.width = rw;
        this._canvas.height = rh;
      }
      gl.viewport(0, 0, rw, rh);
      gl.useProgram(this._program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this._texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snapshot);
      const sx = rw / Math.max(1, width);
      const sy = rh / Math.max(1, height);
      gl.uniform1i(this._uniforms.uTex, 0);
      gl.uniform2f(this._uniforms.uCanvasSize, rw, rh);
      gl.uniform4f(this._uniforms.uBox, cx * sx, cy * sy, boxW * sx, boxH * sy);
      gl.uniform4f(
        this._uniforms.uFadeBounds,
        leftEdge * sx,
        rightEdge * sx,
        viewportLeft * sx,
        viewportRight * sx
      );
      gl.uniform4f(
        this._uniforms.uFadeParams,
        clamp(Number(fadeStart) || 0, 0, 0.95),
        clamp(Number(fadeEnd) || 0.94, 0.01, 1),
        Math.max(0.1, Number(fadePower) || 1.5),
        clamp(Number(fadeStrength) || 0, 0, 1)
      );
      gl.uniform1f(this._uniforms.uOpacity, clamp(opacity, 0, 1));
      gl.uniform1f(this._uniforms.uOpaqueBg, opaqueBg ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    }
    destroy() {
      if (this._gl) {
        if (this._texture) this._gl.deleteTexture(this._texture);
        if (this._program) this._gl.deleteProgram(this._program);
        this._gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
      this._available = false;
      this._program = null;
      this._texture = null;
      this._gl = null;
    }
  };

  // src/engine/ambilight-engine.js
  var PROBE_WIDTH = 256;
  var PROBE_HEIGHT = 144;
  var MAX_ZOOM_LAYERS = 160;
  function restoreInlineStyle(element, savedValue) {
    if (savedValue === null) {
      element.removeAttribute("style");
    } else {
      element.setAttribute("style", savedValue);
    }
  }
  var AmbilightEngine = class {
    constructor(sourceElement, initialConfig) {
      this._source = sourceElement;
      this._parent = sourceElement.parentElement;
      if (!this._parent) {
        throw new Error("Conteneur du lecteur introuvable");
      }
      this._isGPU = sourceElement.tagName === "CANVAS";
      this._config = { ...initialConfig };
      this._destroyed = false;
      this._gpuSession = this._isGPU ? attachWebGpuSession(sourceElement) : null;
      if (this._gpuSession) {
        this._gpuSession.setTargetFps(this._config.fps);
      }
      this._previousStyles = {
        parent: this._parent.getAttribute("style"),
        source: this._source.getAttribute("style")
      };
      this._canvas = document.createElement("canvas");
      this._canvas.id = "jellyfin-ambient";
      this._ctx = this._canvas.getContext("2d", { alpha: true });
      this._fadeMask = new FadeMaskCache();
      this._darkDamper = new DarkSceneDamper();
      this._webglRenderer = this._config.gpuRadialRenderer ? new WebGlRadialRenderer() : null;
      this._snapshot = document.createElement("canvas");
      this._snapshot.width = PROBE_WIDTH;
      this._snapshot.height = PROBE_HEIGHT;
      this._snapCtx = this._snapshot.getContext("2d", {
        alpha: false,
        willReadFrequently: true
      });
      this._barProbe = this._isGPU ? null : document.createElement("canvas");
      if (this._barProbe) {
        this._barProbe.width = PROBE_WIDTH;
        this._barProbe.height = PROBE_HEIGHT;
      }
      this._barCtx = this._barProbe ? this._barProbe.getContext("2d", { willReadFrequently: true }) : null;
      if (!this._ctx || !this._snapCtx || !this._fadeMask.available || !this._isGPU && !this._barCtx) {
        this._gpuSession?.destroy();
        throw new Error("Initialisation Canvas 2D indisponible");
      }
      this._gpuMarginTracker = new GpuMarginTracker();
      this._haloMarginTracker = new HaloMarginTracker();
      this._strictCropTracker = new StrictCropTracker();
      if (this._config.removeBlackBars) this._strictCropTracker.prepareHorizontal();
      if (this._config.removeBlackSidebars) this._strictCropTracker.prepareVertical();
      this._barReaderAvailable = true;
      this._lastBarScanAt = -Infinity;
      this._haloInsets = { left: 0, right: 0, top: 0, bottom: 0 };
      this._haloInsetKey = "";
      this._rafId = 0;
      this._lastFrameAt = -Infinity;
      this._lastFpsSampleAt = 0;
      this._measuredFps = 0;
      this._warnedCapture = false;
      this._snapshotReady = false;
      this._snapshotSequence = -1;
      this._snapshotUpdatedAt = 0;
      this._snapshotCropKey = "";
      this._lastDrawKey = "";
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
      return this._isGPU ? "WebGPU" : "HTML5";
    }
    get rendererMode() {
      return this._config.gpuRadialRenderer && this._webglRenderer?.available ? "WebGL2" : "Canvas2D";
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
      return this._isGPU ? this._gpuSession?.status ?? "Inactif" : "Capture HTML5 active";
    }
    get gpuFrameAgeMs() {
      return this._isGPU ? this._gpuSession?.lastFrameAgeMs ?? null : null;
    }
    get gpuFramesReceived() {
      return this._isGPU ? this._gpuSession?.sequence ?? null : null;
    }
    get gpuBlankFramesIgnored() {
      return this._isGPU ? this._gpuSession?.ignoredBlankFrames ?? null : null;
    }
    get gpuCompositeStatus() {
      return this._isGPU ? this._gpuSession?.compositorStatus ?? null : null;
    }
    get gpuCompositeFrames() {
      return this._isGPU ? this._gpuSession?.compositorFrames ?? null : null;
    }
    get overlayLocation() {
      return this._isGPU ? "Composition dans le canvas WebGPU natif" : "Conteneur HTML5";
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
      const effectiveSidesFrac = manualSidePx > 0 ? clamp(manualSidePx / Math.max(1, width), 0, 0.32) : this._config.haloAutoMargins ? this._haloMarginTracker.auto.sides : 0;
      const effectiveTopFrac = manualTopPx > 0 ? clamp(manualTopPx / Math.max(1, height), 0, 0.25) : this._config.haloAutoMargins ? this._haloMarginTracker.auto.top : 0;
      return {
        autoSidesPercent: Number((this._haloMarginTracker.auto.sides * 100).toFixed(2)),
        autoTopPercent: Number((this._haloMarginTracker.auto.top * 100).toFixed(2)),
        manualSidesPx: manualSidePx,
        manualTopPx,
        effectiveSidesPx: Math.round(effectiveSidesFrac * width),
        effectiveTopPx: Math.round(effectiveTopFrac * height),
        boundaryMode: this._isGPU ? "composition WebGPU" : "clip-path vidéo",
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
      return this._isGPU ? this._gpuSession?.width || 0 : this._source.videoWidth;
    }
    _inputHeight() {
      return this._isGPU ? this._gpuSession?.height || 0 : this._source.videoHeight;
    }
    _frameSource() {
      return this._isGPU ? this._gpuSession?.frame : this._source;
    }
    _mountDom() {
      if (this._isGPU) {
        Object.assign(this._canvas.style, {
          position: "absolute",
          left: "-10000px",
          top: "-10000px",
          width: "1px",
          height: "1px",
          display: "none",
          pointerEvents: "none",
          zIndex: "-1",
          filter: "none"
        });
        document.body.appendChild(this._canvas);
        this._gpuSession.setAmbientSource(this._canvas, () => {
          if (!this._snapshotReady || !this._canvas.width || !this._canvas.height) return null;
          const margins = this._gpuMarginTracker.margins;
          const insetActive = this._haloInsets.left > margins.left + 1e-4 || this._haloInsets.right > margins.right + 1e-4 || this._haloInsets.top > margins.top + 1e-4 || this._haloInsets.bottom > margins.bottom + 1e-4;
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
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: "0",
        display: "block"
      });
      Object.assign(this._parent.style, {
        position: "fixed",
        inset: "0",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        overflow: "hidden",
        isolation: "isolate",
        background: "#050505"
      });
      Object.assign(this._source.style, {
        position: "relative",
        zIndex: "1",
        flex: "0 0 auto",
        display: "block",
        maxWidth: "none",
        maxHeight: "none",
        background: "transparent",
        boxShadow: "none",
        maskImage: "none",
        webkitMaskImage: "none"
      });
      this._parent.insertBefore(this._canvas, this._source);
    }
    _bindEvents() {
      window.addEventListener("resize", this._onRefresh);
      document.addEventListener("fullscreenchange", this._onRefresh);
      if (this._isGPU) {
        this._resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => this.refresh()) : null;
        this._resizeObserver?.observe(this._source);
      } else {
        this._mediaEvents = ["loadedmetadata", "loadeddata", "playing"];
        for (const name of this._mediaEvents) {
          this._source.addEventListener(name, this._onRefresh);
        }
        this._source.addEventListener("seeked", this._onSeeked);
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
      const left = clamp(Math.max(margins.left, this._haloInsets.left), 0, 0.4);
      const right = clamp(Math.max(margins.right, this._haloInsets.right), 0, 0.4);
      const top = clamp(Math.max(margins.top, this._haloInsets.top), 0, 0.4);
      const bottom = clamp(Math.max(margins.bottom, this._haloInsets.bottom), 0, 0.4);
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
      let mask = "none";
      if (this._config.edgeBlendEnabled) {
        const width = this._source.getBoundingClientRect().width;
        const visible = Math.max(1, width * (1 - left - right));
        const blend = Math.min(Math.max(0, Number(this._config.edgeBlendWidth) || 0), visible / 4);
        if (width > 2 && blend > 0) {
          const leftPx = width * left;
          const rightPx = width * (1 - right);
          mask = `linear-gradient(to right, transparent ${leftPx.toFixed(2)}px, black ${(leftPx + blend).toFixed(2)}px, black ${(rightPx - blend).toFixed(2)}px, transparent ${rightPx.toFixed(2)}px)`;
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
      const leftEdge = actual ? (this._padCss + actual.left) * scaleX : (this._padCss + (this._viewW - this._videoW) / 2) * scaleX;
      const rightEdge = actual ? (this._padCss + actual.right) * scaleX : (this._padCss + (this._viewW + this._videoW) / 2) * scaleX;
      this._fadeMask.update(cw, leftEdge, rightEdge, this._config, viewportLeft, viewportRight);
    }
    resize() {
      const inW = this._inputWidth();
      const inH = this._inputHeight();
      if (!inW || !inH) return;
      this._viewW = this._isGPU ? window.innerWidth : this._parent.clientWidth || window.innerWidth;
      this._viewH = this._isGPU ? window.innerHeight : this._parent.clientHeight || window.innerHeight;
      if (!this._viewW || !this._viewH) return;
      const usableX = Math.max(0.5, 1 - 2 * this._strictCropTracker.cropLeft);
      const usableY = Math.max(0.5, 1 - 2 * this._strictCropTracker.cropTop);
      const ratio = inW * usableX / (inH * usableY);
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
          objectFit: "fill"
        });
        this._updateHtml5VideoBoundary();
      }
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
          right: "auto",
          bottom: "auto",
          width: `${totalW}px`,
          height: `${totalH}px`,
          filter: `blur(${blurPx.toFixed(2)}px) saturate(${this._config.saturation}) brightness(${this._config.brightness})`
        });
      }
      this._lastDrawKey = "";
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
        console.warn("[AmbiFin] Analyse des bandes impossible", error);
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
      if (this._destroyed || !this._isGPU && this._source.readyState < 2 || !this._inputWidth() || this._isGPU && !this._gpuSession?.frame) {
        return;
      }
      if (now - this._lastFrameAt < 1e3 / this._config.fps - 1) {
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
        const nextInsetKey = [effectiveLeft, effectiveRight, effectiveTop, effectiveBottom].map((value) => value.toFixed(6)).join(":");
        if (nextInsetKey !== this._haloInsetKey) {
          this._haloInsetKey = nextInsetKey;
          this._haloInsets = {
            left: effectiveLeft,
            right: effectiveRight,
            top: effectiveTop,
            bottom: effectiveBottom
          };
          this._updateHtml5VideoBoundary();
          this._lastDrawKey = "";
        }
        const sourceX = Math.round(effectiveLeft * pixelW);
        const sourceY = Math.round(effectiveTop * pixelH);
        const sourceW = Math.max(1, pixelW - sourceX - Math.round(effectiveRight * pixelW));
        const sourceH = Math.max(1, pixelH - sourceY - Math.round(effectiveBottom * pixelH));
        const newSequence = this._isGPU ? this._gpuSession.sequence : -1;
        const cropKey = `${sourceX}:${sourceY}:${sourceW}:${sourceH}`;
        const snapshotUpdated = !this._snapshotReady || !this._isGPU || newSequence !== this._snapshotSequence || cropKey !== this._snapshotCropKey;
        if (snapshotUpdated) {
          const fresh = !this._snapshotReady || cropKey !== this._snapshotCropKey;
          const dt = Math.max(16, now - this._snapshotUpdatedAt);
          const tau = Math.max(20, Number(this._config.smoothingMs) || 140);
          this._snapCtx.globalAlpha = fresh ? 1 : clamp(1 - Math.exp(-dt / tau), 0.05, 0.9);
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
        const cx = actualBox ? (this._padCss + actualBox.left + actualBox.width / 2) * scaleX : cw / 2;
        const cy = actualBox ? (this._padCss + actualBox.top + actualBox.height / 2) * scaleY : ch / 2;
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
          useWebGl ? "gl" : "2d"
        ].join("|");
        if (this._isGPU && !snapshotUpdated && drawKey === this._lastDrawKey) {
          return;
        }
        this._lastDrawKey = drawKey;
        const viewportLeft = this._padCss * scaleX;
        const viewportRight = (this._padCss + this._viewW) * scaleX;
        const leftEdge = actualBox ? (this._padCss + actualBox.left) * scaleX : (this._padCss + (this._viewW - this._videoW) / 2) * scaleX;
        const rightEdge = actualBox ? (this._padCss + actualBox.right) * scaleX : (this._padCss + (this._viewW + this._videoW) / 2) * scaleX;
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
          this._ctx.imageSmoothingQuality = "high";
          if (this._isGPU) {
            this._ctx.clearRect(0, 0, cw, ch);
          }
          this._ctx.drawImage(this._webglRenderer.canvas, 0, 0, cw, ch);
        } else {
          this._ctx.imageSmoothingEnabled = true;
          this._ctx.imageSmoothingQuality = "high";
          if (this._isGPU) {
            this._ctx.clearRect(0, 0, cw, ch);
          } else {
            this._ctx.fillStyle = "#050505";
            this._ctx.fillRect(0, 0, cw, ch);
          }
          const needed = Math.max(totalW / this._videoW, totalH / this._videoH);
          const maxScale = 1 + (needed - 1) * (1 + this._config.spread / 400);
          const count = Math.min(MAX_ZOOM_LAYERS, Math.ceil((maxScale - 1) / this._config.step));
          for (let i = count; i >= 0; i--) {
            const scale = 1 + (maxScale - 1) * i / Math.max(1, count);
            const w = boxW * scale;
            const h = boxH * scale;
            this._ctx.drawImage(this._snapshot, cx - w / 2, cy - h / 2, w, h);
          }
          this._fadeMask.apply(this._ctx, cw, ch);
          if (darkGain < 0.999) {
            if (this._isGPU) {
              this._ctx.globalCompositeOperation = "destination-in";
              this._ctx.fillStyle = `rgba(255, 255, 255, ${darkGain.toFixed(3)})`;
              this._ctx.fillRect(0, 0, cw, ch);
              this._ctx.globalCompositeOperation = "source-over";
            } else {
              this._ctx.fillStyle = `rgba(5, 5, 5, ${(1 - darkGain).toFixed(3)})`;
              this._ctx.fillRect(0, 0, cw, ch);
            }
          }
        }
        if (this._lastFpsSampleAt > 0) {
          const frameDt = now - this._lastFpsSampleAt;
          if (frameDt > 1 && frameDt < 2e3) {
            const instFps = 1e3 / frameDt;
            this._measuredFps = this._measuredFps ? this._measuredFps * 0.85 + instFps * 0.15 : instFps;
          }
        }
        this._lastFpsSampleAt = now;
        this._haloVersion++;
      } catch (error) {
        this._ctx.globalCompositeOperation = "source-over";
        if (!this._warnedCapture) {
          this._warnedCapture = true;
          console.warn("[AmbiFin] Capture vidéo impossible", error);
        }
      }
    }
    _loop(now) {
      if (this._destroyed) return;
      const shouldRender = (this._isGPU || !this._source.paused && !this._source.ended) && document.visibilityState === "visible";
      if (shouldRender) {
        this._render(now);
      }
      this._rafId = requestAnimationFrame(this._onLoop);
    }
    _handleSeeked() {
      this._haloMarginTracker.reset();
      this._haloInsetKey = "";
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
      this._lastDrawKey = "";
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
      window.removeEventListener("resize", this._onRefresh);
      document.removeEventListener("fullscreenchange", this._onRefresh);
      if (this._mediaEvents) {
        for (const name of this._mediaEvents) {
          this._source.removeEventListener(name, this._onRefresh);
        }
        this._source.removeEventListener("seeked", this._onSeeked);
      }
      this._resizeObserver?.disconnect();
      this._webglRenderer?.destroy();
      this._webglRenderer = null;
      this._gpuSession?.destroy();
      this._canvas.remove();
      restoreInlineStyle(this._source, this._previousStyles.source);
      restoreInlineStyle(this._parent, this._previousStyles.parent);
    }
  };

  // src/player/source-detector.js
  function isReadyVideo(video) {
    return Boolean(
      video && video.isConnected && video.readyState >= 1 && video.videoWidth > 0 && video.videoHeight > 0
    );
  }
  function findVideoCandidates(rootDocument = document) {
    const found = /* @__PURE__ */ new Set();
    const collect = (root) => {
      if (!root?.querySelectorAll) return;
      root.querySelectorAll("video").forEach((video) => found.add(video));
    };
    collect(rootDocument);
    const hasReady = [...found].some(isReadyVideo);
    if (!hasReady) {
      const visited = /* @__PURE__ */ new Set();
      const walkShadowRoots = (root) => {
        if (!root || visited.has(root) || !root.querySelectorAll) return;
        visited.add(root);
        for (const element of root.querySelectorAll("*")) {
          if (element.shadowRoot) {
            collect(element.shadowRoot);
            walkShadowRoots(element.shadowRoot);
          }
        }
      };
      walkShadowRoots(rootDocument);
    }
    return [...found].filter((video) => video.isConnected && video.parentElement);
  }
  function scoreVideo(video) {
    const rect = video.getBoundingClientRect();
    const visibleWidth = Math.max(0, Math.min(window.innerWidth, rect.right) - Math.max(0, rect.left));
    const visibleHeight = Math.max(0, Math.min(window.innerHeight, rect.bottom) - Math.max(0, rect.top));
    const area = visibleWidth * visibleHeight;
    const style = getComputedStyle(video);
    const shown = style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0;
    return (shown ? area : 0) + (!video.paused && !video.ended ? 1e7 : 0) + (video.currentSrc ? 1e6 : 0);
  }
  function pickHtmlVideo(rootDocument = document) {
    const ready = findVideoCandidates(rootDocument).filter(isReadyVideo);
    ready.sort((a, b) => scoreVideo(b) - scoreVideo(a));
    return ready[0] || null;
  }
  function pickWebGpuCanvas(rootDocument = document) {
    const candidates = [...rootDocument.querySelectorAll("canvas.webgpuPlayerCanvas")].filter((canvas) => {
      if (!canvas.isConnected || !canvas.parentElement) return false;
      if (canvas.width <= 0 || canvas.height <= 0) return false;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 100 || rect.height <= 100) return false;
      return getComputedStyle(canvas).display !== "none";
    });
    candidates.sort((a, b) => {
      const aRect = a.getBoundingClientRect();
      const bRect = b.getBoundingClientRect();
      const aVisible = a.classList.contains("webgpuPlayerCanvas-visible") ? 1e9 : 0;
      const bVisible = b.classList.contains("webgpuPlayerCanvas-visible") ? 1e9 : 0;
      return bVisible + bRect.width * bRect.height - (aVisible + aRect.width * aRect.height);
    });
    return candidates[0] || null;
  }
  function pickMediaSource(rootDocument = document) {
    const webgpu = pickWebGpuCanvas(rootDocument);
    const html = pickHtmlVideo(rootDocument);
    if (webgpu && (!html || !html.currentSrc || html.paused)) {
      return webgpu;
    }
    return html || webgpu;
  }
  function getActiveSourceDimensions(rootDocument = document) {
    const webgpu = rootDocument.querySelector("canvas.webgpuPlayerCanvas-visible");
    if (webgpu?.width > 0 && webgpu?.height > 0) {
      return { width: webgpu.width, height: webgpu.height };
    }
    const video = pickHtmlVideo(rootDocument);
    if (video) {
      return { width: video.videoWidth, height: video.videoHeight };
    }
    return null;
  }
  function listVideos(rootDocument = document) {
    const selected = pickHtmlVideo(rootDocument);
    return findVideoCandidates(rootDocument).map((video, index) => {
      const rect = video.getBoundingClientRect();
      return {
        index,
        id: video.id || "(aucun)",
        classes: String(video.className || "").slice(0, 100),
        ready: isReadyVideo(video),
        readyState: video.readyState,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        elementWidth: Math.round(rect.width),
        elementHeight: Math.round(rect.height),
        paused: video.paused,
        currentTime: Number(video.currentTime.toFixed(1)),
        hasSource: Boolean(video.currentSrc),
        selected: video === selected
      };
    });
  }

  // src/ui/osd-anchor.js
  var OSD_SELECTORS = [
    ".videoOsdBottom",
    '[class*="videoOsdBottom"]',
    ".osdControls",
    ".videoOsdControls",
    '[class*="osdControls"]'
  ];
  var SETTINGS_SELECTORS = [
    "button.btnVideoOsdSettings",
    ".btnVideoOsdSettings",
    'button[class*="VideoOsdSettings"]',
    'button[class*="OsdSettings"]',
    'button[aria-label="Playback settings"]',
    'button[aria-label="Paramètres de lecture"]'
  ];
  var FULLSCREEN_SELECTOR = 'button.btnVideoOsdFullscreen, button.btnFullscreen, button[class*="OsdFullscreen"], button[title="Fullscreen"]';
  var CONTROL_ROW_SELECTOR = ".buttons.focuscontainer-x, .osdControls .buttons, .buttons";
  var MATERIAL_ICON_SELECTOR = ".material-icons, .material-symbols-rounded, .material-symbols-outlined";
  function hasSettingsMaterialIcon(button) {
    return [...button.querySelectorAll(MATERIAL_ICON_SELECTOR)].some(
      (icon) => icon.textContent.trim() === "settings"
    );
  }
  function findSettingsButton(root) {
    for (const selector of SETTINGS_SELECTORS) {
      const match = root.querySelector(selector);
      if (match) return match;
    }
    return null;
  }
  function scoreAnchor(location) {
    const holder = location.holder;
    if (!holder?.isConnected) return -100;
    const rect = holder.getBoundingClientRect();
    let score = location.source.startsWith("settings") ? 30 : 10;
    if (rect.width > 0 && rect.height > 0) score += 20;
    if (rect.top >= window.innerHeight * 0.55) score += 12;
    if (holder.closest(".hide, [hidden]")) score -= 15;
    if (getComputedStyle(holder).display === "none") score -= 20;
    return score;
  }
  function findOsdAnchor(rootDocument = document) {
    const seen = /* @__PURE__ */ new Set();
    const osds = [];
    for (const selector of OSD_SELECTORS) {
      rootDocument.querySelectorAll(selector).forEach((el) => {
        if (!seen.has(el)) {
          seen.add(el);
          osds.push(el);
        }
      });
    }
    const candidates = [];
    for (const osd of osds) {
      const settingsBtn = findSettingsButton(osd);
      if (settingsBtn?.parentElement) {
        candidates.push({ holder: settingsBtn.parentElement, before: settingsBtn, source: "settings" });
        continue;
      }
      const iconBtn = [...osd.querySelectorAll("button")].find(hasSettingsMaterialIcon);
      if (iconBtn?.parentElement) {
        candidates.push({ holder: iconBtn.parentElement, before: iconBtn, source: "settings-icon" });
      }
    }
    if (!candidates.length) {
      for (const osd of osds) {
        const fullscreenBtn = osd.querySelector(FULLSCREEN_SELECTOR);
        if (fullscreenBtn?.parentElement) {
          candidates.push({
            holder: fullscreenBtn.parentElement,
            before: fullscreenBtn,
            source: "fullscreen"
          });
        }
      }
    }
    if (!candidates.length) {
      for (const osd of osds) {
        const rows = [...osd.querySelectorAll(CONTROL_ROW_SELECTOR)];
        if (rows.length) {
          candidates.push({ holder: rows[rows.length - 1], before: null, source: "controls" });
        }
      }
    }
    if (!candidates.length && rootDocument.querySelector("video, canvas.webgpuPlayerCanvas")) {
      const settingsBtn = SETTINGS_SELECTORS.map((sel) => rootDocument.querySelector(sel)).find(Boolean);
      if (settingsBtn?.parentElement) {
        candidates.push({
          holder: settingsBtn.parentElement,
          before: settingsBtn,
          source: "global-settings"
        });
      }
    }
    candidates.sort((a, b) => scoreAnchor(b) - scoreAnchor(a));
    return candidates[0] || null;
  }

  // src/config/presets.js
  var PRESETS = Object.freeze([
    {
      id: "cinema",
      labelKey: "presetCinema",
      values: {
        blur: 13,
        smoothingMs: 160,
        fadeStart: 0,
        fadeEnd: 1,
        fadePower: 0.25,
        fadeStrength: 0.9,
        saturation: 1.05,
        brightness: 1,
        darkSceneDampening: true,
        fps: 30,
        resolution: 0.85,
        step: 0.015
      }
    },
    {
      id: "soft",
      labelKey: "presetSoft",
      values: {
        blur: 18,
        smoothingMs: 220,
        fadeStart: 0,
        fadeEnd: 1,
        fadePower: 0.45,
        fadeStrength: 1,
        saturation: 0.95,
        brightness: 0.85,
        darkSceneDampening: true,
        fps: 25,
        resolution: 0.7,
        step: 0.02
      }
    },
    {
      id: "immersive",
      labelKey: "presetImmersive",
      values: {
        blur: 10,
        smoothingMs: 80,
        fadeStart: 0,
        fadeEnd: 1,
        fadePower: 0.15,
        fadeStrength: 0.75,
        saturation: 1.25,
        brightness: 1.15,
        darkSceneDampening: false,
        fps: 45,
        resolution: 1,
        step: 0.012
      }
    },
    {
      id: "eco",
      labelKey: "presetEco",
      values: {
        blur: 14,
        smoothingMs: 180,
        fadeStart: 0,
        fadeEnd: 1,
        fadePower: 0.25,
        fadeStrength: 1,
        saturation: 1,
        brightness: 1,
        darkSceneDampening: false,
        fps: 20,
        resolution: 0.4,
        step: 0.03
      }
    }
  ]);
  function presetMatches(preset, config) {
    return Object.entries(preset.values).every(([key, value]) => {
      if (typeof value === "boolean") return config[key] === value;
      return Math.abs(Number(config[key]) - value) < 1e-3;
    });
  }
  function findMatchingPreset(config) {
    const found = PRESETS.find((preset) => presetMatches(preset, config));
    return found ? found.id : null;
  }
  function computeQuickAspectOffsets(targetRatio, sourceWidth, sourceHeight) {
    if (!targetRatio || !sourceWidth || !sourceHeight) {
      return { haloManualSidePx: 0, haloManualTopPx: 0 };
    }
    const sourceRatio = sourceWidth / sourceHeight;
    if (Math.abs(sourceRatio - targetRatio) < 0.03) {
      return { haloManualSidePx: 0, haloManualTopPx: 0 };
    }
    if (targetRatio > sourceRatio) {
      const activeHeight = sourceWidth / targetRatio;
      const topPx = Math.max(0, Math.round((sourceHeight - activeHeight) / 2));
      return { haloManualSidePx: 0, haloManualTopPx: Math.min(500, topPx) };
    }
    const activeWidth = sourceHeight * targetRatio;
    const sidePx = Math.max(0, Math.round((sourceWidth - activeWidth) / 2));
    return { haloManualSidePx: Math.min(800, sidePx), haloManualTopPx: 0 };
  }

  // src/i18n.js
  var TRANSLATIONS = {
    fr: {
      title: "Ambilight",
      caption: "Paramètres du lecteur",
      closeAria: "Fermer les paramètres",
      btnAria: "Paramètres Ambilight",
      btnEnabled: "Ambilight activé (paramètres)",
      btnDisabled: "Ambilight désactivé (paramètres)",
      masterTitle: "Activer l'Ambilight",
      masterSub: "Crée un halo lumineux autour de la vidéo",
      tabLight: "Lumière",
      tabVideo: "Vidéo",
      tabAdvanced: "Avancé",
      tabsAria: "Catégories de paramètres",
      lightIntro: "Règle la douceur, la réactivité et la diffusion de la lumière.",
      presetsTitle: "Préréglages",
      presetCinema: "Cinéma",
      presetSoft: "Doux",
      presetImmersive: "Immersif",
      presetEco: "Éco",
      lightingTitle: "Éclairage",
      lightingCaption: "Halo et réactivité",
      darkDampTitle: "Atténuer les scènes noires",
      darkDampSub: "Évite un halo grisâtre sur les fondus au noir (OLED)",
      fadeTitle: "Fondu horizontal",
      fadeCaption: "Atténuation vers les côtés",
      fadeHelp: "Le fondu agit à gauche et à droite, jamais en haut ou en bas.",
      videoIntro: "Ajuste les bords du halo sans déformer le film.",
      edgeTitle: "Jonction avec la vidéo",
      edgeToggleTitle: "Transition douce",
      edgeToggleSub: "Adoucit les bords gauche et droit",
      barsTitle: "Bandes noires du halo",
      barsCaption: "Détection ou ajustement manuel",
      autoDetectTitle: "Détection automatique",
      autoDetectSub: "Attend 9 s de bandes stables",
      rescanBtn: "Réanalyser",
      rescanToast: "Nouvelle analyse des bandes lancée",
      quickFormatLabel: "Format rapide",
      quickAuto: "Auto (0 px)",
      manualHint: "À 0 px, l'automatique choisit le décalage. Une valeur manuelle prend la priorité.",
      manualHelp: "Les valeurs déplacent le bord du halo vers le centre de l'image, sans bande colorée ajoutée.",
      optionalCropSummary: "Options supplémentaires de recadrage vidéo",
      optionalCropHelp: "À utiliser seulement si tu veux également recadrer l'image visible.",
      cropHorizontal: "Bandes horizontales",
      cropVertical: "Bandes verticales",
      advancedIntro: "Paramètres techniques et réglages colorimétriques du halo.",
      perfTitle: "Performance",
      perfCaption: "Rendu, fluidité et résolution",
      gpuRadialTitle: "Rendu radial GPU (WebGL2)",
      gpuRadialSub: "Plus fluide et sans bandes, repli 2D automatique",
      colorsTitle: "Couleurs",
      colorsCaption: "Saturation et luminosité",
      projectionTitle: "Projection 2D",
      projectionHelp: "Utilisé uniquement si le rendu radial GPU est désactivé.",
      shortcutTitle: "Raccourci clavier",
      shortcutToggleTitle: "Basculer avec Alt + A",
      shortcutToggleSub: "Active ou coupe l'Ambilight sans ouvrir le panneau",
      savedNotice: "Enregistré automatiquement",
      copyDiagBtn: "Copier diag",
      copyDiagOk: "Diagnostic copié",
      copyDiagErr: "Copie impossible",
      resetBtn: "Réinitialiser",
      toastEnabled: "Ambilight activé",
      toastDisabled: "Ambilight désactivé",
      badgeIdle: "Inactif",
      statusEnableFirst: "Activer Ambilight pour analyser",
      statusDisabled: "Détection désactivée",
      statusNoVideo: "Source vidéo introuvable dans le lecteur",
      statusNoReady: "Aucune vidéo HTML5 prête ({ready}/{total})",
      statusEngineError: "Erreur moteur : {error}",
      statusInit: "Initialisation du moteur Ambilight...",
      statusAnalyzing: "Analyse en cours",
      previewWaiting: "En attente de lecture",
      field_blur: "Flou",
      field_smoothingMs: "Lissage temporel",
      field_edgeBlendWidth: "Largeur de la transition",
      field_haloManualSidePx: "Décalage gauche / droite",
      field_haloManualTopPx: "Décalage haut / bas",
      field_fadePower: "Progressivité du fondu",
      field_fadeStrength: "Intensité du fondu",
      field_fadeStart: "Début du fondu",
      field_fadeEnd: "Fin du fondu",
      field_fps: "FPS Ambilight",
      field_resolution: "Qualité de rendu",
      field_saturation: "Saturation",
      field_brightness: "Luminosité",
      field_step: "Espacement des zooms",
      ariaSidePx: "Décalage gauche droite en pixels",
      ariaTopPx: "Décalage haut bas en pixels"
    },
    en: {
      title: "Ambilight",
      caption: "Player settings",
      closeAria: "Close settings",
      btnAria: "Ambilight settings",
      btnEnabled: "Ambilight enabled (settings)",
      btnDisabled: "Ambilight disabled (settings)",
      masterTitle: "Enable Ambilight",
      masterSub: "Projects ambient light around the video",
      tabLight: "Light",
      tabVideo: "Video",
      tabAdvanced: "Advanced",
      tabsAria: "Settings categories",
      lightIntro: "Adjust blur, responsiveness and light falloff.",
      presetsTitle: "Presets",
      presetCinema: "Cinema",
      presetSoft: "Soft",
      presetImmersive: "Immersive",
      presetEco: "Eco",
      lightingTitle: "Lighting",
      lightingCaption: "Halo and responsiveness",
      darkDampTitle: "Dim dark scenes",
      darkDampSub: "Avoids a grayish glow during fade-to-black (OLED)",
      fadeTitle: "Horizontal fade",
      fadeCaption: "Side attenuation",
      fadeHelp: "Fade applies to the left and right sides only, never top or bottom.",
      videoIntro: "Tune halo boundaries without distorting the movie.",
      edgeTitle: "Video edge blend",
      edgeToggleTitle: "Soft transition",
      edgeToggleSub: "Blends the left and right edges smoothly",
      barsTitle: "Halo black bars",
      barsCaption: "Auto detection or manual offset",
      autoDetectTitle: "Auto detection",
      autoDetectSub: "Waits 9 s of stable black bars",
      rescanBtn: "Rescan",
      rescanToast: "Rescanning black bars",
      quickFormatLabel: "Quick aspect",
      quickAuto: "Auto (0 px)",
      manualHint: "At 0 px, auto detection picks the offset. A manual value takes priority.",
      manualHelp: "Values move the halo edge inward without adding colored strips.",
      optionalCropSummary: "Additional video cropping options",
      optionalCropHelp: "Only enable if you also want to crop the visible video frame.",
      cropHorizontal: "Horizontal bars",
      cropVertical: "Vertical bars",
      advancedIntro: "Technical rendering and color tuning options.",
      perfTitle: "Performance",
      perfCaption: "Renderer, framerate and resolution",
      gpuRadialTitle: "GPU radial renderer (WebGL2)",
      gpuRadialSub: "Smoother and band-free, automatic 2D fallback",
      colorsTitle: "Colors",
      colorsCaption: "Saturation and brightness",
      projectionTitle: "2D projection",
      projectionHelp: "Only used when the GPU radial renderer is disabled.",
      shortcutTitle: "Keyboard shortcut",
      shortcutToggleTitle: "Toggle with Alt + A",
      shortcutToggleSub: "Turn Ambilight on or off without opening the panel",
      savedNotice: "Saved automatically",
      copyDiagBtn: "Copy diag",
      copyDiagOk: "Diagnostic copied",
      copyDiagErr: "Copy failed",
      resetBtn: "Reset",
      toastEnabled: "Ambilight enabled",
      toastDisabled: "Ambilight disabled",
      badgeIdle: "Idle",
      statusEnableFirst: "Enable Ambilight to analyze",
      statusDisabled: "Detection disabled",
      statusNoVideo: "No video source found in player",
      statusNoReady: "No ready HTML5 video ({ready}/{total})",
      statusEngineError: "Engine error: {error}",
      statusInit: "Initializing Ambilight engine...",
      statusAnalyzing: "Analyzing",
      previewWaiting: "Waiting for playback",
      field_blur: "Blur",
      field_smoothingMs: "Temporal smoothing",
      field_edgeBlendWidth: "Transition width",
      field_haloManualSidePx: "Left / right offset",
      field_haloManualTopPx: "Top / bottom offset",
      field_fadePower: "Fade curve",
      field_fadeStrength: "Fade strength",
      field_fadeStart: "Fade start",
      field_fadeEnd: "Fade end",
      field_fps: "Ambilight FPS",
      field_resolution: "Render quality",
      field_saturation: "Saturation",
      field_brightness: "Brightness",
      field_step: "Zoom spacing",
      ariaSidePx: "Left and right offset in pixels",
      ariaTopPx: "Top and bottom offset in pixels"
    }
  };
  function detectLocale(langHint) {
    const raw = langHint || (typeof document !== "undefined" ? document.documentElement?.lang : "") || (typeof navigator !== "undefined" ? navigator.language : "") || "fr";
    return String(raw).toLowerCase().startsWith("fr") ? "fr" : "en";
  }
  function createTranslator(locale = detectLocale()) {
    const dict = TRANSLATIONS[locale] || TRANSLATIONS.fr;
    return function t(key, params) {
      let text = dict[key] ?? TRANSLATIONS.fr[key] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replace(`{${k}}`, String(v));
        }
      }
      return text;
    };
  }

  // src/ui/styles.js
  var STYLE_ELEMENT_ID = "ja-native-osd-styles";
  var UI_STYLES = `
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

  // src/ui/toast.js
  var StatusToast = class {
    constructor() {
      this._el = null;
      this._timer = 0;
    }
    _ensureElement() {
      if (this._el || !document.body) return;
      this._el = document.createElement("div");
      this._el.id = "ja-toast";
      this._el.setAttribute("role", "status");
      this._el.setAttribute("aria-live", "polite");
      this._el.hidden = true;
      document.body.appendChild(this._el);
    }
    _moveToFullscreen() {
      if (!this._el) return;
      const fs = document.fullscreenElement;
      const target = fs && fs.tagName !== "VIDEO" ? fs : document.body;
      if (target && this._el.parentElement !== target) {
        target.appendChild(this._el);
      }
    }
    show(message, durationMs = 1700) {
      this._ensureElement();
      if (!this._el) return;
      this._moveToFullscreen();
      this._el.textContent = message;
      this._el.hidden = false;
      this._el.classList.add("ja-toast-visible");
      window.clearTimeout(this._timer);
      this._timer = window.setTimeout(() => {
        if (!this._el) return;
        this._el.classList.remove("ja-toast-visible");
        this._el.hidden = true;
      }, durationMs);
    }
    destroy() {
      window.clearTimeout(this._timer);
      this._timer = 0;
      this._el?.remove();
      this._el = null;
    }
  };

  // src/ui/panel.js
  var SUN_ICON_SVG = `
  <circle cx="12" cy="12" r="4"/>
  <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>
`;
  var QUICK_FORMATS = [
    { id: "auto", labelKey: "quickAuto", ratio: 0 },
    { id: "239", label: "2.39:1", ratio: 2.39 },
    { id: "169", label: "16:9", ratio: 16 / 9 },
    { id: "43", label: "4:3", ratio: 4 / 3 }
  ];
  function isEditableElement(target) {
    if (!target) return false;
    const tag = target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    return Boolean(target.isContentEditable);
  }
  function updateRangeFill(input) {
    const min = Number(input.min);
    const max = Number(input.max);
    const value = Number(input.value);
    const pct = max > min ? (value - min) / (max - min) * 100 : 0;
    input.style.setProperty("--ja-progress", `${clamp(pct, 0, 100)}%`);
  }
  var AmbilightUi = class {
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
      this._lastPlacement = "aucun";
      this._onOutsidePointer = (event) => {
        if (!this._panel || this._panel.hidden) return;
        if (this._panel.contains(event.target) || this._button?.contains(event.target)) return;
        this.closePanel();
      };
      this._onPointerRelease = () => {
        this._panel?.classList.remove("ja-adjusting");
      };
      this._onKeyDown = (event) => {
        if (event.key === "Escape") {
          this.closePanel();
          return;
        }
        if (this._store.getValue("shortcutEnabled") && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key.toLowerCase() === "a" && !isEditableElement(event.target)) {
          event.preventDefault();
          const nextEnabled = !this._store.getValue("enabled");
          this._store.update({ enabled: nextEnabled }, { immediate: true });
          this._toast.show(this._t(nextEnabled ? "toastEnabled" : "toastDisabled"));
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
      return Boolean(this._button?.isConnected && getComputedStyle(this._button).display !== "none");
    }
    _renderSliderMarkup(key) {
      const field = FIELD_BY_KEY[key];
      if (!field) return "";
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
      if (!field) return "";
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
      document.addEventListener("pointerdown", this._onOutsidePointer);
      window.addEventListener("pointerup", this._onPointerRelease);
      window.addEventListener("pointercancel", this._onPointerRelease);
      document.addEventListener("keydown", this._onKeyDown);
      document.addEventListener("fullscreenchange", this._onFullscreen);
      window.addEventListener("resize", this._onResize);
      this.syncButton();
    }
    _createDom() {
      if (this._panel || !document.body) return;
      document.getElementById(STYLE_ELEMENT_ID)?.remove();
      this._style = document.createElement("style");
      this._style.id = STYLE_ELEMENT_ID;
      this._style.textContent = UI_STYLES;
      document.head.appendChild(this._style);
      const config = this._store.get();
      const t = this._t;
      this._button = document.createElement("button");
      this._button.type = "button";
      this._button.id = "ja-native-ambient-button";
      this._button.className = "paper-icon-button-light ja-native-osd-button";
      this._button.setAttribute("aria-label", t("btnAria"));
      this._button.setAttribute("aria-haspopup", "dialog");
      this._button.setAttribute("aria-expanded", "false");
      this._button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SUN_ICON_SVG}</svg>`;
      this._button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.togglePanel();
      });
      this._panel = document.createElement("div");
      this._panel.id = "ja-preferences";
      this._panel.hidden = true;
      this._panel.setAttribute("role", "dialog");
      this._panel.setAttribute("aria-label", t("btnAria"));
      this._panel.setAttribute("aria-modal", "false");
      const presetsHtml = PRESETS.map(
        (preset) => `<button type="button" class="ja-chip" data-ja-preset="${preset.id}" aria-pressed="false">${t(preset.labelKey)}</button>`
      ).join("");
      const quickFormatsHtml = QUICK_FORMATS.map(
        (fmt) => `<button type="button" class="ja-chip" data-ja-format="${fmt.ratio}">${fmt.labelKey ? t(fmt.labelKey) : fmt.label}</button>`
      ).join("");
      this._panel.innerHTML = `
      <div class="ja-header">
        <div class="ja-heading">
          <span class="ja-heading-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              ${SUN_ICON_SVG}
            </svg>
          </span>
          <div>
            <div class="ja-heading-title">${t("title")}</div>
            <div class="ja-heading-caption">${t("caption")}</div>
          </div>
        </div>
        <div class="ja-header-right">
          <span class="ja-mode-badge" id="ja-mode-badge">${t("badgeIdle")}</span>
          <button type="button" class="ja-close paper-icon-button-light" aria-label="${t("closeAria")}">×</button>
        </div>
      </div>
      <div class="ja-master">
        <label class="ja-toggle-row">
          <span>
            <span class="ja-master-title">${t("masterTitle")}</span>
            <span class="ja-subtitle">${t("masterSub")}</span>
          </span>
          <input class="ja-switch" type="checkbox" role="switch" id="ja-enable" aria-label="${t("masterTitle")}">
        </label>
      </div>
      <div class="ja-tabs" role="tablist" aria-label="${t("tabsAria")}">
        <button class="ja-tab" type="button" role="tab" id="ja-tab-light" aria-selected="true" aria-controls="ja-pane-light" data-ja-tab="light">${t("tabLight")}</button>
        <button class="ja-tab" type="button" role="tab" id="ja-tab-video" aria-selected="false" aria-controls="ja-pane-video" data-ja-tab="video" tabindex="-1">${t("tabVideo")}</button>
        <button class="ja-tab" type="button" role="tab" id="ja-tab-advanced" aria-selected="false" aria-controls="ja-pane-advanced" data-ja-tab="advanced" tabindex="-1">${t("tabAdvanced")}</button>
      </div>
      <div class="ja-scroll">
        <section id="ja-pane-light" role="tabpanel" aria-labelledby="ja-tab-light" data-ja-pane="light">
          <div class="ja-pane-intro">${t("lightIntro")}</div>
          <div class="ja-presets" role="group" aria-label="${t("presetsTitle")}">
            ${presetsHtml}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t("lightingTitle")}</span>
              <span class="ja-group-caption">${t("lightingCaption")}</span>
            </div>
            ${this._renderSliderMarkup("blur")}
            ${this._renderSliderMarkup("smoothingMs")}
            <div class="ja-option">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">${t("darkDampTitle")}</span>
                  <span class="ja-subtitle">${t("darkDampSub")}</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-dark-damp">
              </label>
            </div>
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t("fadeTitle")}</span>
              <span class="ja-group-caption">${t("fadeCaption")}</span>
            </div>
            ${this._renderSliderMarkup("fadePower")}
            ${this._renderSliderMarkup("fadeStrength")}
            ${this._renderSliderMarkup("fadeStart")}
            ${this._renderSliderMarkup("fadeEnd")}
            <p class="ja-help">${t("fadeHelp")}</p>
          </div>
        </section>
        <section id="ja-pane-video" role="tabpanel" aria-labelledby="ja-tab-video" data-ja-pane="video" hidden>
          <div class="ja-pane-intro">${t("videoIntro")}</div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t("edgeTitle")}</span>
            </div>
            <div class="ja-option ja-option-first">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">${t("edgeToggleTitle")}</span>
                  <span class="ja-subtitle">${t("edgeToggleSub")}</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-edge-enable">
              </label>
            </div>
            ${this._renderSliderMarkup("edgeBlendWidth")}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t("barsTitle")}</span>
              <span class="ja-group-caption">${t("barsCaption")}</span>
            </div>
            <div class="ja-option ja-option-first">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">${t("autoDetectTitle")}</span>
                  <span class="ja-subtitle">${t("autoDetectSub")}</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-halo-auto">
              </label>
            </div>
            <div class="ja-preview-row">
              <div class="ja-preview-frame" aria-hidden="true">
                <div class="ja-preview-video" id="ja-preview-video"></div>
              </div>
              <div class="ja-preview-meta" id="ja-halo-status">${t("previewWaiting")}</div>
              <button type="button" class="ja-mini-btn" id="ja-rescan-btn">${t("rescanBtn")}</button>
            </div>
            <div class="ja-quick-formats" role="group" aria-label="${t("quickFormatLabel")}">
              ${quickFormatsHtml}
            </div>
            <div class="ja-manual-hint">${t("manualHint")}</div>
            ${this._renderPixelSettingMarkup("haloManualSidePx", "ariaSidePx")}
            ${this._renderPixelSettingMarkup("haloManualTopPx", "ariaTopPx")}
            <p class="ja-help">${t("manualHelp")}</p>
          </div>
          <details class="ja-optional">
            <summary>${t("optionalCropSummary")}</summary>
            <div class="ja-optional-body">
              <p class="ja-help">${t("optionalCropHelp")}</p>
              <div class="ja-option ja-option-first">
                <label class="ja-toggle-row">
                  <span class="ja-master-title">${t("cropHorizontal")}</span>
                  <input class="ja-switch" type="checkbox" role="switch" id="ja-blackbars-enable">
                </label>
                <div class="ja-status" id="ja-blackbars-status" aria-live="polite">${t("statusDisabled")}</div>
              </div>
              <div class="ja-option">
                <label class="ja-toggle-row">
                  <span class="ja-master-title">${t("cropVertical")}</span>
                  <input class="ja-switch" type="checkbox" role="switch" id="ja-sidebars-enable">
                </label>
                <div class="ja-status" id="ja-sidebars-status" aria-live="polite">${t("statusDisabled")}</div>
              </div>
            </div>
          </details>
        </section>
        <section id="ja-pane-advanced" role="tabpanel" aria-labelledby="ja-tab-advanced" data-ja-pane="advanced" hidden>
          <div class="ja-pane-intro">${t("advancedIntro")}</div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t("perfTitle")}</span>
              <span class="ja-group-caption">${t("perfCaption")}</span>
            </div>
            <div class="ja-option ja-option-first">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">${t("gpuRadialTitle")}</span>
                  <span class="ja-subtitle">${t("gpuRadialSub")}</span>
                </span>
                <input class="ja-switch" type="checkbox" role="switch" id="ja-gpu-radial">
              </label>
            </div>
            ${this._renderSliderMarkup("fps")}
            ${this._renderSliderMarkup("resolution")}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t("colorsTitle")}</span>
              <span class="ja-group-caption">${t("colorsCaption")}</span>
            </div>
            ${this._renderSliderMarkup("saturation")}
            ${this._renderSliderMarkup("brightness")}
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t("projectionTitle")}</span>
            </div>
            ${this._renderSliderMarkup("step")}
            <p class="ja-help">${t("projectionHelp")}</p>
          </div>
          <div class="ja-group">
            <div class="ja-group-heading">
              <span class="ja-section-title">${t("shortcutTitle")}</span>
            </div>
            <div class="ja-option ja-option-first">
              <label class="ja-toggle-row">
                <span>
                  <span class="ja-master-title">${t("shortcutToggleTitle")}</span>
                  <span class="ja-subtitle">${t("shortcutToggleSub")}</span>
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
          ${t("savedNotice")}
        </span>
        <div class="ja-footer-actions">
          <button class="ja-reset" id="ja-copy-diag" type="button">${t("copyDiagBtn")}</button>
          <button class="ja-reset" id="ja-reset-btn" type="button">${t("resetBtn")}</button>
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
      const tabs = [...panel.querySelectorAll("[data-ja-tab]")];
      const selectTab = (name) => {
        tabs.forEach((tab) => {
          const active = tab.dataset.jaTab === name;
          tab.setAttribute("aria-selected", String(active));
          tab.tabIndex = active ? 0 : -1;
        });
        panel.querySelectorAll("[data-ja-pane]").forEach((pane) => {
          pane.hidden = pane.dataset.jaPane !== name;
        });
        const scroller = panel.querySelector(".ja-scroll");
        if (scroller) scroller.scrollTop = 0;
        this._positionPanel();
      };
      tabs.forEach((tab) => {
        tab.addEventListener("click", () => selectTab(tab.dataset.jaTab));
        tab.addEventListener("keydown", (event) => {
          const index = tabs.indexOf(tab);
          let nextIndex = -1;
          if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
          if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
          if (nextIndex < 0) return;
          event.preventDefault();
          selectTab(tabs[nextIndex].dataset.jaTab);
          tabs[nextIndex].focus();
        });
      });
      panel.querySelector(".ja-close").addEventListener("click", () => this.closePanel());
      const bindCheckbox = (selector, key, immediate = true) => {
        panel.querySelector(selector).addEventListener("change", (event) => {
          this._store.update({ [key]: event.target.checked }, { immediate });
        });
      };
      bindCheckbox("#ja-enable", "enabled", true);
      bindCheckbox("#ja-dark-damp", "darkSceneDampening", true);
      bindCheckbox("#ja-gpu-radial", "gpuRadialRenderer", true);
      bindCheckbox("#ja-shortcut-enable", "shortcutEnabled", true);
      bindCheckbox("#ja-blackbars-enable", "removeBlackBars", true);
      bindCheckbox("#ja-sidebars-enable", "removeBlackSidebars", true);
      bindCheckbox("#ja-halo-auto", "haloAutoMargins", true);
      bindCheckbox("#ja-edge-enable", "edgeBlendEnabled", false);
      panel.querySelectorAll("[data-ja-preset]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const preset = PRESETS.find((item) => item.id === btn.dataset.jaPreset);
          if (!preset) return;
          this._store.update(preset.values, { immediate: true });
        });
      });
      panel.querySelector("#ja-rescan-btn").addEventListener("click", () => {
        this._onRescan?.();
        this._toast.show(this._t("rescanToast"));
        this.updateLiveIndicators();
      });
      panel.querySelectorAll("[data-ja-format]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const ratio = Number(btn.dataset.jaFormat) || 0;
          const dims = this._getStatus().sourceDimensions || { width: 1920, height: 1080 };
          const offsets = computeQuickAspectOffsets(ratio, dims.width, dims.height);
          this._store.update(offsets, { immediate: true });
        });
      });
      SLIDER_FIELDS.forEach((field) => {
        const slider = panel.querySelector(`[data-key="${field.key}"]`);
        if (!slider) return;
        slider.addEventListener("pointerdown", () => {
          panel.classList.add("ja-adjusting");
        });
        slider.addEventListener("input", () => {
          const value = Number(slider.value);
          const output = panel.querySelector(`[data-value="${field.key}"]`);
          if (output) output.textContent = formatFieldValue(field.key, value);
          const numeric = panel.querySelector(`[data-ja-number="${field.key}"]`);
          if (numeric) numeric.value = String(value);
          updateRangeFill(slider);
          this._store.update({ [field.key]: value });
        });
      });
      panel.querySelectorAll("[data-ja-number]").forEach((input) => {
        const key = input.dataset.jaNumber;
        const field = FIELD_BY_KEY[key];
        if (!field) return;
        input.addEventListener("input", () => {
          if (input.value === "") return;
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
        input.addEventListener("change", () => {
          const parsed = Number(input.value);
          const clamped = Number.isFinite(parsed) ? clamp(Math.round(parsed), field.min, field.max) : 0;
          input.value = String(clamped);
          this._store.update({ [key]: clamped }, { immediate: true });
        });
      });
      panel.querySelector("#ja-copy-diag").addEventListener("click", () => {
        const payload = this._getDiagnosticReport?.() || this._getStatus();
        const text = JSON.stringify(payload, null, 2);
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(text).then(() => this._toast.show(this._t("copyDiagOk"))).catch(() => this._toast.show(this._t("copyDiagErr")));
        } else {
          this._toast.show(this._t("copyDiagErr"));
        }
      });
      panel.querySelector("#ja-reset-btn").addEventListener("click", () => {
        this._store.reset();
      });
    }
    _syncButtonState(config) {
      if (!this._button) return;
      this._button.setAttribute("aria-pressed", String(config.enabled));
      this._button.classList.toggle("ja-ambient-enabled", config.enabled);
      this._button.title = this._t(config.enabled ? "btnEnabled" : "btnDisabled");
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
      panel.querySelector("#ja-enable").checked = config.enabled;
      panel.querySelector("#ja-dark-damp").checked = config.darkSceneDampening;
      panel.querySelector("#ja-gpu-radial").checked = config.gpuRadialRenderer;
      panel.querySelector("#ja-shortcut-enable").checked = config.shortcutEnabled;
      panel.querySelector("#ja-blackbars-enable").checked = config.removeBlackBars;
      panel.querySelector("#ja-sidebars-enable").checked = config.removeBlackSidebars;
      panel.querySelector("#ja-halo-auto").checked = config.haloAutoMargins;
      panel.querySelector("#ja-edge-enable").checked = config.edgeBlendEnabled;
      panel.querySelector('[data-key="edgeBlendWidth"]').disabled = !config.edgeBlendEnabled;
      panel.querySelector('[data-key="step"]').disabled = config.gpuRadialRenderer;
      const activePreset = findMatchingPreset(config);
      panel.querySelectorAll("[data-ja-preset]").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(btn.dataset.jaPreset === activePreset));
      });
      panel.querySelectorAll("[data-ja-number]").forEach((input) => {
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
      const destination = fullscreen && fullscreen.tagName !== "VIDEO" ? fullscreen : document.body;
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
        this._panel.classList.remove("ja-adjusting");
      }
      if (this._button) this._button.setAttribute("aria-expanded", "false");
    }
    togglePanel() {
      if (!this._panel) return;
      this._panel.hidden = !this._panel.hidden;
      if (this._button) {
        this._button.setAttribute("aria-expanded", String(!this._panel.hidden));
      }
      if (!this._panel.hidden) {
        this._positionPanel();
        this.updateLiveIndicators();
      }
    }
    updateLiveIndicators() {
      if (!this._panel) return;
      const config = this._store.get();
      const state2 = this._getStatus();
      const t = this._t;
      const badge = this._panel.querySelector("#ja-mode-badge");
      if (badge) {
        let badgeText = t("badgeIdle");
        if (config.enabled && state2.engineMounted) {
          const fpsPart = state2.measuredFps > 0 ? ` · ${state2.measuredFps} FPS` : "";
          badgeText = `${state2.sourceType} · ${state2.rendererMode}${fpsPart}`;
        } else if (config.enabled && state2.sourceType !== "Aucune") {
          badgeText = state2.sourceType;
        }
        if (badge.textContent !== badgeText) badge.textContent = badgeText;
      }
      const haloStatusEl = this._panel.querySelector("#ja-halo-status");
      const previewVideoEl = this._panel.querySelector("#ja-preview-video");
      if (haloStatusEl) {
        const nextText = state2.haloCrop?.status || t("previewWaiting");
        if (haloStatusEl.textContent !== nextText) haloStatusEl.textContent = nextText;
      }
      if (previewVideoEl) {
        const dims = state2.sourceDimensions;
        const insets = state2.haloCrop?.overlayInsetsPx;
        if (dims && insets) {
          const l = clamp(insets.left / dims.width * 100, 0, 38);
          const r = clamp(insets.right / dims.width * 100, 0, 38);
          const top = clamp(insets.top / dims.height * 100, 0, 38);
          const b = clamp(insets.bottom / dims.height * 100, 0, 38);
          previewVideoEl.style.inset = `${top.toFixed(1)}% ${r.toFixed(1)}% ${b.toFixed(1)}% ${l.toFixed(1)}%`;
        } else {
          previewVideoEl.style.inset = "0";
        }
      }
      const horizontalEl = this._panel.querySelector("#ja-blackbars-status");
      const verticalEl = this._panel.querySelector("#ja-sidebars-status");
      const formatMessage = (enabled, engineStatus) => {
        if (!config.enabled) return t("statusEnableFirst");
        if (!enabled) return t("statusDisabled");
        if (!state2.videoPresent && state2.sourceType !== "WebGPU") {
          return t("statusNoVideo");
        }
        if (!state2.videoReady && state2.sourceType !== "WebGPU") {
          return t("statusNoReady", {
            ready: state2.readyVideoCount,
            total: state2.videoCount
          });
        }
        if (!state2.engineMounted) {
          return state2.lastMountError ? t("statusEngineError", { error: state2.lastMountError }) : t("statusInit");
        }
        if (state2.sourceType === "WebGPU" && !state2.captureHealthy) {
          return state2.captureStatus;
        }
        return engineStatus || t("statusAnalyzing");
      };
      if (horizontalEl) {
        const text = formatMessage(config.removeBlackBars, state2.blackBarsStatus);
        if (horizontalEl.textContent !== text) horizontalEl.textContent = text;
      }
      if (verticalEl) {
        const text = formatMessage(config.removeBlackSidebars, state2.blackSidebarsStatus);
        if (verticalEl.textContent !== text) verticalEl.textContent = text;
      }
    }
    syncButton() {
      if (this._destroyed) return;
      if (!this._panel) this._createDom();
      if (!this._panel || !this._button) return;
      const anchor = findOsdAnchor();
      if (!anchor?.holder?.isConnected) {
        this._lastPlacement = "OSD introuvable";
        this.closePanel();
        this._button.remove();
        return;
      }
      try {
        if (anchor.before?.parentElement === anchor.holder) {
          if (this._button.parentElement !== anchor.holder || this._button.nextElementSibling !== anchor.before) {
            anchor.holder.insertBefore(this._button, anchor.before);
          }
        } else if (this._button.parentElement !== anchor.holder) {
          anchor.holder.appendChild(this._button);
        }
        this._lastPlacement = anchor.source;
      } catch (error) {
        this._lastPlacement = `échec : ${error?.message || String(error)}`;
        console.warn("[AmbiFin] Insertion du bouton impossible", error);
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
      document.removeEventListener("pointerdown", this._onOutsidePointer);
      window.removeEventListener("pointerup", this._onPointerRelease);
      window.removeEventListener("pointercancel", this._onPointerRelease);
      document.removeEventListener("keydown", this._onKeyDown);
      document.removeEventListener("fullscreenchange", this._onFullscreen);
      window.removeEventListener("resize", this._onResize);
      this._toast.destroy();
      this._button?.remove();
      this._panel?.remove();
      this._style?.remove();
    }
  };

  // src/webgpu/patch.js
  var PATCH_FLAG = "__ambifinCopySrcPatch";
  var LEGACY_PATCH_FLAG = "__jaCopySrcPatch";
  var state = {
    patched: false,
    error: ""
  };
  function isWebGpuPlayerCanvas(canvas) {
    if (!canvas) return false;
    return Boolean(
      canvas.classList?.contains("webgpuPlayerCanvas") || String(canvas.className || "").includes("webgpuPlayerCanvas")
    );
  }
  function installWebGpuCopyPatch() {
    if (typeof GPUCanvasContext === "undefined" || typeof GPUTextureUsage === "undefined") {
      state.error = "WebGPU indisponible";
      return state;
    }
    const currentConfigure = GPUCanvasContext.prototype.configure;
    if (currentConfigure?.[PATCH_FLAG] || currentConfigure?.[LEGACY_PATCH_FLAG]) {
      state.patched = true;
      state.error = "";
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
      state.error = "";
    } catch (error) {
      state.error = error?.message || String(error);
    }
    return state;
  }
  function getWebGpuPatchState() {
    return { ...state };
  }

  // src/app.js
  var AmbiFinApp = class {
    constructor({ version: version2 = "2.0.0" } = {}) {
      this.version = version2;
      this._store = new ConfigStore();
      this._engine = null;
      this._source = null;
      this._mountAttempts = 0;
      this._lastMountError = "";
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
        document.addEventListener("DOMContentLoaded", this._onDomReady, { once: true });
      }
    }
    _boot() {
      if (this._destroyed || !document.documentElement) return;
      this._ui.mount();
      this.sync();
      this._observer = new MutationObserver(() => {
        if (this._destroyed) return;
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
      }, 1e3);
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
        this._lastMountError = "";
      } catch (error) {
        this._lastMountError = error?.message || String(error);
        this._engine = null;
        this._source = null;
        console.error("[AmbiFin] Impossible de monter le moteur :", error);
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
      const fallbackVideo = [...candidates].sort((a, b) => scoreVideo(b) - scoreVideo(a))[0] || null;
      const video = readyVideo || fallbackVideo;
      const source = pickMediaSource();
      const patchState = getWebGpuPatchState();
      return {
        version: this.version,
        enabled: config.enabled,
        sourceType: source?.tagName === "CANVAS" ? "WebGPU" : source?.tagName === "VIDEO" ? "HTML5" : "Aucune",
        gpuCopyPatch: patchState.patched,
        gpuCopyPatchError: patchState.error || null,
        captureHealthy: this._engine?.captureHealthy ?? false,
        captureStatus: this._engine?.captureStatus || "En attente",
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
        rendererMode: this._engine?.rendererMode || "Canvas2D",
        measuredFps: this._engine?.measuredFps || 0,
        sourceDimensions: this._engine?.sourceDimensions || getActiveSourceDimensions(),
        darkSceneGain: this._engine?.darkSceneGain ?? 1,
        overlayLocation: this._engine?.overlayLocation || "En attente",
        gpuContentMargins: this._engine?.gpuContentMargins || null,
        gpuMarginLocks: this._engine?.gpuMarginLocks || null,
        blackBarsStatus: this._engine?.blackBarsStatus || "Désactivé",
        blackBarsCrop: this._engine?.blackBarsCrop || 0,
        blackSidebarsStatus: this._engine?.blackSidebarsStatus || "Désactivé",
        blackSidebarsCrop: this._engine?.blackSidebarsCrop || 0,
        haloCrop: this._engine?.haloCrop || null,
        mountAttempts: this._mountAttempts,
        lastMountError: this._lastMountError || null
      };
    }
    diagnostic() {
      const osdCount = document.querySelectorAll(".videoOsdBottom, .osdControls").length;
      const settingsCount = document.querySelectorAll(".btnVideoOsdSettings").length;
      const anchor = findOsdAnchor();
      const status = this.getStatus();
      const report = {
        version: this.version,
        actif: status.enabled,
        source: status.sourceType,
        moteurMonte: status.engineMounted,
        capture: status.captureStatus,
        compositionGpu: status.gpuCompositeStatus || "N/A",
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
      const app2 = this;
      return {
        version: app2.version,
        get config() {
          return app2._store.get();
        },
        set: (patch) => app2._store.update(patch, { immediate: true }),
        reset: () => app2._store.reset(),
        rescan: () => app2.rescanBars(),
        sync: () => app2.sync(),
        listVideos: () => listVideos(),
        get status() {
          return app2.getStatus();
        },
        diagnostic: () => app2.diagnostic(),
        destroy: () => app2.destroy()
      };
    }
    destroy() {
      if (this._destroyed) return;
      this._destroyed = true;
      document.removeEventListener("DOMContentLoaded", this._onDomReady);
      this._observer?.disconnect();
      window.clearTimeout(this._syncTimer);
      window.clearInterval(this._heartbeatTimer);
      this._unsubscribeConfig?.();
      this._unmountEngine();
      stopAllWebGpuSessions();
      this._ui.destroy();
      this._store.destroy();
    }
  };

  // src/index.js
  function cleanupPreviousInstances() {
    window.AmbiFin?.destroy?.();
    window.__jellyfinAmbientPreferences?.destroy?.();
    window.__jellyfinAmbilightInjector?.stop?.();
    window.__jellyfinAmbilight?.destroy?.();
    window.__jaGpuCapture?.stopAll?.();
  }
  cleanupPreviousInstances();
  installWebGpuCopyPatch();
  var version = true ? "2.0.0" : "2.0.0";
  var app = new AmbiFinApp({ version });
  var publicApi = app.createPublicApi();
  var originalDestroy = publicApi.destroy;
  publicApi.destroy = () => {
    originalDestroy();
    if (window.AmbiFin === publicApi) {
      delete window.AmbiFin;
    }
  };
  window.AmbiFin = publicApi;
  app.start();
  console.log(`[AmbiFin] v${version} chargé (diagnostic : AmbiFin.diagnostic())`);
})();
