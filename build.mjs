// node build.mjs           -> dist/: index.html is the whole game in one file, the rest is icons and credits
// node build.mjs --serve   -> the same, built afresh on every request, on http://localhost:5190
import esbuild from 'esbuild';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url)), at = (...p) => path.join(root, ...p), read = (...p) => fs.readFileSync(at(...p), 'utf8');
const font = (pkg, file) => `url(data:font/woff2;base64,${fs.readFileSync(at('node_modules/@fontsource', pkg, 'files', file + '.woff2')).toString('base64')}) format('woff2')`;
const face = (fam, w, st, src) => `@font-face{font-family:'${fam}';font-weight:${w};font-style:${st};font-display:block;src:${src}}`;
const fonts = () => [
  face('Alfa Slab One', 400, 'normal', font('alfa-slab-one', 'alfa-slab-one-latin-400-normal')),
  face('Zilla Slab', 600, 'normal', font('zilla-slab', 'zilla-slab-latin-600-normal')),
  face('Zilla Slab', 700, 'normal', font('zilla-slab', 'zilla-slab-latin-700-normal')),
  face('Zilla Slab', 600, 'italic', font('zilla-slab', 'zilla-slab-latin-600-italic')),
].join('\n');
const credits = () => [['three.js', 'three'], ['Alfa Slab One', '@fontsource/alfa-slab-one'], ['Zilla Slab', '@fontsource/zilla-slab']].map(([n, p]) => `${n}\n${'='.repeat(n.length)}\n\n${read('node_modules', p, 'LICENSE').trim()}\n`).join('\n\n');

async function page(minify = true) {
  const r = await esbuild.build({ entryPoints: [at('src/main.js')], bundle: true, format: 'iife', target: ['es2020', 'safari15'], minify, write: false, legalComments: 'eof', logLevel: 'silent' });
  const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
  return read('src/index.html').replace('/*FONTS*/', fonts).replace('/*CSS*/', () => read('src/ui/styles.css')).replace('/*JS*/', () => js);
}
/** Writes dist/ and returns its path. */
export async function build() {
  const out = at('dist'); fs.rmSync(out, { recursive: true, force: true }); fs.cpSync(at('site'), out, { recursive: true });
  const html = await page(); fs.writeFileSync(path.join(out, 'index.html'), html); fs.writeFileSync(path.join(out, 'credits.txt'), credits()); fs.writeFileSync(path.join(out, '.nojekyll'), '');
  console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB`); return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv.includes('--serve')) await build();
  else {
    const port = +(process.env.PORT || 5190), type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
    http.createServer(async (q, s) => {
      const name = path.basename(new URL(q.url, 'http://x').pathname), send = (code, t, body) => { s.writeHead(code, { 'content-type': t, 'cache-control': 'no-store' }); s.end(body); };
      try {
        if (name === '' || name === 'index.html') return send(200, 'text/html; charset=utf-8', await page(false));
        const t = type[path.extname(name)]; return t && fs.existsSync(at('site', name)) ? send(200, t, fs.readFileSync(at('site', name))) : send(404, 'text/plain', 'Not here');
      } catch (e) { const m = e.errors ? e.errors.map((x) => `${x.location?.file}:${x.location?.line}: ${x.text}`).join('\n') : String(e.stack || e); console.error(m); send(500, 'text/plain', m); }
    }).listen(port, '127.0.0.1', () => console.log(`Woodwork on http://localhost:${port}`));
  }
}
