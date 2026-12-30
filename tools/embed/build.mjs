// Aufruf über build.sh. Sprachdateien werden auf die Texte gekürzt, die hier vorkommen (Namensnennung der Bilder)
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..');
// Diese Dateien kommen echt hinein, alles andere der App ersetzt stubs.js
const REAL = /\/js\/(core\/config|map\/(map|satellite|aerial|aerial-lands|mapterhorn))\.js$|\/tools\/embed\//;
const version = JSON.parse(await readFile(path.join(root, 'appdata/messages.json'), 'utf8')).version ?? '';
await build({
  entryPoints: [path.join(here, 'embed-src.js')], outfile: path.join(root, 'embed.js'), bundle: true, format: 'iife', minify: true, target: 'es2022', charset: 'utf8', legalComments: 'none',
  banner: { js: `/* WMap${version && ` ${version}`} – Karte für deine Webseite: https://app.wuefl.de/wmap/einbinden.html · Quelltext: tools/embed/ */` },
  plugins: [{ name: 'wmap', setup(b) {
b.onResolve({ filter: /\.js$/ }, (a) => {
      const p = path.resolve(a.resolveDir, a.path).replaceAll('\\', '/');
      return a.importer && !REAL.test(p) ? { path: 'stub', namespace: 'stub' } : undefined;
    });
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', resolveDir: here, contents: "module.exports = { ...require('./stubs.js') };" }));
    b.onLoad({ filter: /lang\/\w+\.json$/ }, async (a) => { const d = JSON.parse(await readFile(a.path, 'utf8')); return { loader: 'json', contents: JSON.stringify({ layers_menu: { attribution: d.layers_menu.attribution } }) }; });
  } }],
});
