// Packs the page and the rules into one HTML file that needs no server.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const plain = js => js.replace(/^import .*;$/gm, '').replace(/^export /gm, '');
// Each file keeps its own scope, so names in one cannot clash with another's.
const script = `${plain(read('public/engine.js'))}
const api = (() => {
${plain(read('preview-api.js'))}
return api;
})();
{
${plain(read('public/app.js'))}
}`;
const html = read('public/index.html')
  .replace(/<link rel="stylesheet" href="style.css">/, () => `<style>\n${read('public/style.css')}</style>`)
  .replace(/<script type="module" src="app.js"><\/script>/, () => `<script type="module">\n${script}</script>`);
mkdirSync(new URL('build', import.meta.url), { recursive: true });
writeFileSync(new URL('build/preview.html', import.meta.url), html);
console.log('Wrote build/preview.html');
