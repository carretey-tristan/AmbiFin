import { AmbiFinApp } from './app.js';
import { installWebGpuCopyPatch } from './webgpu/patch.js';

function cleanupPreviousInstances() {
  window.AmbiFin?.destroy?.();
  // Compatibilite avec les anciennes versions mono-fichier deja injectees dans la page.
  window.__jellyfinAmbientPreferences?.destroy?.();
  window.__jellyfinAmbilightInjector?.stop?.();
  window.__jellyfinAmbilight?.destroy?.();
  window.__jaGpuCapture?.stopAll?.();
}

cleanupPreviousInstances();

// Doit s'executer immediatement, avant l'initialisation du contexte WebGPU de Jellyfin.
installWebGpuCopyPatch();

const version = typeof __AMBIFIN_VERSION__ !== 'undefined' ? __AMBIFIN_VERSION__ : '2.0.0';
const app = new AmbiFinApp({ version });
const publicApi = app.createPublicApi();

// Nettoyer la reference globale lors de destroy().
const originalDestroy = publicApi.destroy;
publicApi.destroy = () => {
  originalDestroy();
  if (window.AmbiFin === publicApi) {
    delete window.AmbiFin;
  }
};

window.AmbiFin = publicApi;
app.start();

console.log(`[AmbiFin] v${version} chargé (diagnostic : AmbiFin.diagnostic())`);
