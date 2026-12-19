# AmbiFin

Effet Ambilight pour le lecteur web de Jellyfin (HTML5 et WebGPU natif), conçu pour être injecté en un seul fichier via le plugin **Jellyfin JavaScript Injector**.

## Fonctionnalités

- **Lecteur HTML5 (`<video>`)** : halo radial placé derrière la vidéo avec `clip-path`, overscan anti-vignettage sur les bords et transition douce optionnelle gauche/droite.
- **Lecteur WebGPU (`canvas.webgpuPlayerCanvas`)** : interception précoce de `GPUCanvasContext.prototype.configure` (`COPY_SRC`), capture GPU downscalée en `256x144` et composition directe sur la texture WebGPU du lecteur pour laisser les contrôles OSD natifs au-dessus.
- **Rendu radial GPU (WebGL2)** : projection radiale continue en une seule passe shader (sans banding, plus légère sur GPU) avec repli automatique vers Canvas 2D.
- **Détection des bandes noires** :
  - Marges WebGPU (verrouillées par résolution de surface).
  - Bandes noires du halo (détection automatique stabilisée sur 9 s, aperçu miniature en direct, bouton *Réanalyser*, formats rapides `2.39:1` / `16:9` / `4:3` et réglage manuel en pixels).
  - Recadrage strict optionnel des bandes horizontales et verticales de la vidéo.
- **Confort & réglages** : préréglages en 1 clic (*Cinéma*, *Doux*, *Immersif*, *Éco*), lissage temporel réglable, atténuation des scènes sombres (OLED), saturation/luminosité, transparence du panneau pendant l'ajustement d'un curseur, raccourci `Alt + A` avec notification et interface FR/EN automatique.

## Installation dans Jellyfin

### Option 1 : Mise à jour automatique via URL (recommandé)
1. Dans le plugin **JavaScript Injector**, cocher **Allow external script URLs**.
2. Créer une entrée **AmbiFin** et coller ce lien dans **Script URL** (laisser *Load as module* décoché) :
   ```text
   https://cdn.jsdelivr.net/gh/carretey-tristan/AmbiFin@main/dist/AmbiFin.min.js
   ```
3. Sauvegarder puis actualiser Jellyfin (`Ctrl + F5`).

### Option 2 : Script inline manuel
1. Construire le bundle (ou récupérer directement le fichier généré dans `dist/`) :
   ```bash
   npm install
   npm run build
   ```
2. Dans **JavaScript Injector**, créer un script activé et coller le contenu de `dist/AmbiFin.min.js` (ou `dist/AmbiFin.js`).
3. Actualiser Jellyfin (nécessaire pour que le patch WebGPU `COPY_SRC` soit en place avant la création du lecteur).

## Développement

```bash
# Construire dist/AmbiFin.js et dist/AmbiFin.min.js
npm run build

# Reconstruire automatiquement à chaque modification
npm run watch

# Lancer les tests unitaires (node:test)
npm test

# Build + tests
npm run check
```

## Architecture

```text
src/
├── index.js                     # Point d'entrée, nettoyage d'instance et patch WebGPU immédiat
├── app.js                       # Coordinateur principal (MutationObserver unique, cycle de vie, API)
├── config/
│   ├── schema.js                # Valeurs par défaut, bornes, formatage
│   └── store.js                 # Store réactif, persistance localStorage et migration legacy
├── webgpu/
│   ├── patch.js                 # Hook GPUCanvasContext.prototype.configure (COPY_SRC)
│   ├── shaders.js               # Shaders WGSL (downscale 256x144 + compositeur natif)
│   ├── compositor.js            # Upload texture floutée et passe de rendu sur la swapchain
│   └── session.js               # Interception queue.submit et buffer de lecture réutilisé
├── detection/
│   ├── pixel-analysis.js        # Analyseurs purs de bandes noires (GPU, halo, strict)
│   └── margin-tracker.js        # Stabilisation temporelle et verrouillage des marges
├── player/
│   └── source-detector.js       # Détection et scoring des <video> (Shadow DOM inclus) et WebGPU
├── engine/
│   ├── fade-mask.js             # Génération du masque de fondu horizontal (1 px de haut)
│   └── ambilight-engine.js      # Moteur de rendu multicouche, gestion HTML5/WebGPU
└── ui/
    ├── styles.js                # Feuille CSS thématisée Jellyfin
    ├── osd-anchor.js            # Recherche du point d'ancrage dans la barre OSD
    └── panel.js                 # Bouton OSD et panneau de paramètres à 3 onglets
```

## Diagnostic (console F12)

```js
// Résumé complet de l'état (moteur, source, WebGPU, bouton OSD)
AmbiFin.diagnostic();

// Liste des éléments <video> détectés dans la page
console.table(AmbiFin.listVideos());

// Lecture ou modification rapide de la configuration
AmbiFin.config;
AmbiFin.set({ enabled: true, blur: 15 });
```
