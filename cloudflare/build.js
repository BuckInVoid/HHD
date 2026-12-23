// Maakt de bestanden voor Cloudflare in _worker_site/. Uitvoeren: node cloudflare/build.js https://hhd.<naam>.workers.dev
// index.html blijft de enige bron; alleen de adressen verschillen van de versie op GitHub Pages.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '_worker_site');
const OLD_SITE = 'https://buckinvoid.github.io/HHD/';

function swap(html, from, to) {
  if (!html.includes(from)) throw new Error('niet gevonden in index.html: ' + from);
  return html.split(from).join(to);
}

function build(site) {
  if (!/^https?:\/\/[\w.:-]+\/?$/.test(site || '')) throw new Error('geef het adres van de site mee, bijvoorbeeld https://hhd.naam.workers.dev');
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const feed = (html.match(/const DATA_URL="([^"]+)"/) || [])[1];
  html = swap(html, `const DATA_URL="${feed}"`, 'const DATA_URL="/api/data"');
  html = swap(html, OLD_SITE, site.replace(/\/?$/, '/'));
  if (html.includes('script.google.com/macros')) throw new Error('het adres van het Apps Script staat nog in de pagina');
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT);
  fs.writeFileSync(path.join(OUT, 'index.html'), html);
  // Geen robots.txt: die zou zoekmachines tegenhouden vóórdat ze "noindex" zien.
  for (const f of ['og.jpg', 'icon.png']) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
  return OUT;
}

module.exports = { build };
if (require.main === module) {
  try { console.log('klaar: ' + build(process.argv[2])); } catch (e) { console.error('FOUT: ' + e.message); process.exit(1); }
}
