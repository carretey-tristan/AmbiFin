export function isReadyVideo(video) {
  return Boolean(
    video &&
    video.isConnected &&
    video.readyState >= 1 &&
    video.videoWidth > 0 &&
    video.videoHeight > 0
  );
}

export function findVideoCandidates(rootDocument = document) {
  const found = new Set();
  const collect = (root) => {
    if (!root?.querySelectorAll) return;
    root.querySelectorAll('video').forEach((video) => found.add(video));
  };

  collect(rootDocument);

  const hasReady = [...found].some(isReadyVideo);
  if (!hasReady) {
    const visited = new Set();
    const walkShadowRoots = (root) => {
      if (!root || visited.has(root) || !root.querySelectorAll) return;
      visited.add(root);
      for (const element of root.querySelectorAll('*')) {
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

export function scoreVideo(video) {
  const rect = video.getBoundingClientRect();
  const visibleWidth = Math.max(0, Math.min(window.innerWidth, rect.right) - Math.max(0, rect.left));
  const visibleHeight = Math.max(0, Math.min(window.innerHeight, rect.bottom) - Math.max(0, rect.top));
  const area = visibleWidth * visibleHeight;
  const style = getComputedStyle(video);
  const shown =
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    Number(style.opacity) > 0;

  return (
    (shown ? area : 0) +
    (!video.paused && !video.ended ? 1e7 : 0) +
    (video.currentSrc ? 1e6 : 0)
  );
}

export function pickHtmlVideo(rootDocument = document) {
  const ready = findVideoCandidates(rootDocument).filter(isReadyVideo);
  ready.sort((a, b) => scoreVideo(b) - scoreVideo(a));
  return ready[0] || null;
}

export function pickWebGpuCanvas(rootDocument = document) {
  const candidates = [...rootDocument.querySelectorAll('canvas.webgpuPlayerCanvas')].filter((canvas) => {
    if (!canvas.isConnected || !canvas.parentElement) return false;
    if (canvas.width <= 0 || canvas.height <= 0) return false;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 100 || rect.height <= 100) return false;
    return getComputedStyle(canvas).display !== 'none';
  });

  candidates.sort((a, b) => {
    const aRect = a.getBoundingClientRect();
    const bRect = b.getBoundingClientRect();
    const aVisible = a.classList.contains('webgpuPlayerCanvas-visible') ? 1e9 : 0;
    const bVisible = b.classList.contains('webgpuPlayerCanvas-visible') ? 1e9 : 0;
    return bVisible + bRect.width * bRect.height - (aVisible + aRect.width * aRect.height);
  });

  return candidates[0] || null;
}

export function pickMediaSource(rootDocument = document) {
  const webgpu = pickWebGpuCanvas(rootDocument);
  const html = pickHtmlVideo(rootDocument);
  // Jellyfin conserve parfois un <video> inactif meme quand WebGPU est actif.
  if (webgpu && (!html || !html.currentSrc || html.paused)) {
    return webgpu;
  }
  return html || webgpu;
}

export function getActiveSourceDimensions(rootDocument = document) {
  const webgpu = rootDocument.querySelector('canvas.webgpuPlayerCanvas-visible');
  if (webgpu?.width > 0 && webgpu?.height > 0) {
    return { width: webgpu.width, height: webgpu.height };
  }
  const video = pickHtmlVideo(rootDocument);
  if (video) {
    return { width: video.videoWidth, height: video.videoHeight };
  }
  return null;
}

export function listVideos(rootDocument = document) {
  const selected = pickHtmlVideo(rootDocument);
  return findVideoCandidates(rootDocument).map((video, index) => {
    const rect = video.getBoundingClientRect();
    return {
      index,
      id: video.id || '(aucun)',
      classes: String(video.className || '').slice(0, 100),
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
