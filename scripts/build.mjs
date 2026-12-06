import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(await fs.readFile(path.join(rootDir, 'package.json'), 'utf8'));

const isWatch = process.argv.includes('--watch');

const banner = [
  '/*',
  ` * AmbiFin v${pkg.version}`,
  ' * Ambilight HTML5 et WebGPU natif pour Jellyfin (JavaScript Injector).',
  ' * Doit etre charge avant l\'initialisation du lecteur WebGPU.',
  ' */'
].join('\n');

const sharedOptions = {
  entryPoints: [path.join(rootDir, 'src/index.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  charset: 'utf8',
  define: {
    __AMBIFIN_VERSION__: JSON.stringify(pkg.version)
  },
  banner: {
    js: banner
  }
};

const readableOptions = {
  ...sharedOptions,
  outfile: path.join(rootDir, 'dist/AmbiFin.js'),
  minify: false
};

const minifiedOptions = {
  ...sharedOptions,
  outfile: path.join(rootDir, 'dist/AmbiFin.min.js'),
  banner: {
    js: `${banner}\n/* jshint asi: true, -W008, -W058 */`
  },
  minifyWhitespace: true,
  minifyIdentifiers: true,
  minifySyntax: false
};

if (isWatch) {
  const ctxReadable = await esbuild.context(readableOptions);
  const ctxMinified = await esbuild.context(minifiedOptions);
  await Promise.all([ctxReadable.watch(), ctxMinified.watch()]);
  console.log('[build] Mode watch actif (dist/AmbiFin.js et dist/AmbiFin.min.js)');
} else {
  await fs.mkdir(path.join(rootDir, 'dist'), { recursive: true });
  await Promise.all([
    esbuild.build(readableOptions),
    esbuild.build(minifiedOptions)
  ]);

  const [readableStat, minifiedStat] = await Promise.all([
    fs.stat(readableOptions.outfile),
    fs.stat(minifiedOptions.outfile)
  ]);

  const kb = (bytes) => `${(bytes / 1024).toFixed(1)} Ko`;
  console.log(`[build] dist/AmbiFin.js (${kb(readableStat.size)})`);
  console.log(`[build] dist/AmbiFin.min.js (${kb(minifiedStat.size)})`);
}
