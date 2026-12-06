const OSD_SELECTORS = [
  '.videoOsdBottom',
  '[class*="videoOsdBottom"]',
  '.osdControls',
  '.videoOsdControls',
  '[class*="osdControls"]'
];

const SETTINGS_SELECTORS = [
  'button.btnVideoOsdSettings',
  '.btnVideoOsdSettings',
  'button[class*="VideoOsdSettings"]',
  'button[class*="OsdSettings"]',
  'button[aria-label="Playback settings"]',
  'button[aria-label="Paramètres de lecture"]'
];

const FULLSCREEN_SELECTOR =
  'button.btnVideoOsdFullscreen, button.btnFullscreen, button[class*="OsdFullscreen"], button[title="Fullscreen"]';

const CONTROL_ROW_SELECTOR = '.buttons.focuscontainer-x, .osdControls .buttons, .buttons';

const MATERIAL_ICON_SELECTOR =
  '.material-icons, .material-symbols-rounded, .material-symbols-outlined';

function hasSettingsMaterialIcon(button) {
  return [...button.querySelectorAll(MATERIAL_ICON_SELECTOR)].some(
    (icon) => icon.textContent.trim() === 'settings'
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
  let score = location.source.startsWith('settings') ? 30 : 10;
  if (rect.width > 0 && rect.height > 0) score += 20;
  if (rect.top >= window.innerHeight * 0.55) score += 12;
  if (holder.closest('.hide, [hidden]')) score -= 15;
  if (getComputedStyle(holder).display === 'none') score -= 20;
  return score;
}

export function findOsdAnchor(rootDocument = document) {
  const seen = new Set();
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
      candidates.push({ holder: settingsBtn.parentElement, before: settingsBtn, source: 'settings' });
      continue;
    }

    const iconBtn = [...osd.querySelectorAll('button')].find(hasSettingsMaterialIcon);
    if (iconBtn?.parentElement) {
      candidates.push({ holder: iconBtn.parentElement, before: iconBtn, source: 'settings-icon' });
    }
  }

  if (!candidates.length) {
    for (const osd of osds) {
      const fullscreenBtn = osd.querySelector(FULLSCREEN_SELECTOR);
      if (fullscreenBtn?.parentElement) {
        candidates.push({
          holder: fullscreenBtn.parentElement,
          before: fullscreenBtn,
          source: 'fullscreen'
        });
      }
    }
  }

  if (!candidates.length) {
    for (const osd of osds) {
      const rows = [...osd.querySelectorAll(CONTROL_ROW_SELECTOR)];
      if (rows.length) {
        candidates.push({ holder: rows[rows.length - 1], before: null, source: 'controls' });
      }
    }
  }

  if (!candidates.length && rootDocument.querySelector('video, canvas.webgpuPlayerCanvas')) {
    const settingsBtn = SETTINGS_SELECTORS.map((sel) => rootDocument.querySelector(sel)).find(Boolean);
    if (settingsBtn?.parentElement) {
      candidates.push({
        holder: settingsBtn.parentElement,
        before: settingsBtn,
        source: 'global-settings'
      });
    }
  }

  candidates.sort((a, b) => scoreAnchor(b) - scoreAnchor(a));
  return candidates[0] || null;
}
