function pixelBrightness(pixels, width, x, y) {
  const index = (y * width + x) * 4;
  return Math.max(pixels[index], pixels[index + 1], pixels[index + 2]);
}

export function analyzeGpuMargins(pixels, width, height) {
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
    return count > 0 && visible / count > 0.20;
  };

  const borderLitRow = (y) => {
    let visible = 0;
    let count = 0;
    for (let x = Math.ceil(width * 0.15); x < width * 0.85; x += 4) {
      count++;
      if (pixelBrightness(pixels, width, x, y) > 32) visible++;
    }
    return count > 0 && visible / count > 0.20;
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

  const sideSymmetric =
    left >= width * 0.04 &&
    right >= width * 0.04 &&
    left < maxX &&
    right < maxX &&
    Math.abs(left - right) <= Math.max(4, width * 0.025);

  const topSymmetric =
    top >= height * 0.04 &&
    bottom >= height * 0.04 &&
    top < maxY &&
    bottom < maxY &&
    Math.abs(top - bottom) <= Math.max(3, height * 0.025);

  const sideOK =
    sideSymmetric &&
    edgeHasContent(true, left + 5) &&
    edgeHasContent(true, width - 1 - right - 5);

  const topOK =
    topSymmetric &&
    edgeHasContent(false, top + 4) &&
    edgeHasContent(false, height - 1 - bottom - 4);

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

export function analyzeHaloEdge(pixels, width, height, axis) {
  const vertical = axis === 'sides';
  const length = vertical ? width : height;
  const cross = vertical ? height : width;
  const begin = Math.floor(cross * 0.18);
  const end = Math.ceil(cross * 0.82);
  const step = vertical ? 2 : 3;

  const sample = (depth, crossPos, fromEnd) =>
    vertical
      ? pixelBrightness(pixels, width, fromEnd ? width - 1 - depth : depth, crossPos)
      : pixelBrightness(pixels, width, crossPos, fromEnd ? height - 1 - depth : depth);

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
    return { kind: 'no-bars' };
  }

  const symmetrical = Math.abs(startDepth - endDepth) <= Math.max(2, Math.round(length * 0.015));
  const valid =
    startDepth >= 2 &&
    endDepth >= 2 &&
    startDepth < maxDepth &&
    endDepth < maxDepth &&
    symmetrical;

  if (!valid) {
    return { kind: 'uncertain' };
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
    return count > 0 && bright / count >= 0.09 && (high - low >= 28 || bright / count >= 0.30);
  };

  if (!hasContentAfter(startDepth, false) || !hasContentAfter(endDepth, true)) {
    return { kind: 'uncertain' };
  }

  return { kind: 'bars', amount: (startDepth + endDepth) / (2 * length) };
}

export function analyzeStrictBars(pixels, width, height, axis) {
  const vertical = axis === 'vertical';
  const length = vertical ? width : height;
  const maxDepth = Math.floor(length * (vertical ? 0.24 : 0.22));

  const sample = (depth, crossPos, fromEnd) =>
    vertical
      ? pixelBrightness(pixels, width, fromEnd ? width - 1 - depth : depth, crossPos)
      : pixelBrightness(pixels, width, crossPos, fromEnd ? height - 1 - depth : depth);

  const darkRangeStart = vertical ? Math.ceil(height * 0.10) : 8;
  const darkRangeEnd = vertical ? Math.floor(height * 0.90) : width - 8;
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
  const plausible =
    startDepth >= 3 &&
    endDepth >= 3 &&
    startDepth < maxDepth &&
    endDepth < maxDepth &&
    symmetric;

  if (plausible && hasContentAfter(startDepth, false) && hasContentAfter(endDepth, true)) {
    return { kind: 'bars', amount: (startDepth + endDepth) / (2 * length) };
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
    return { kind: 'no-bars' };
  }

  return { kind: 'uncertain' };
}
