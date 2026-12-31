// Maakt de bestanden voor Cloudflare in _worker_site/. Uitvoeren: node cloudflare/build.js https://hhd.<naam>.workers.dev
// index.html blijft de enige bron; alleen de adressen verschillen van de versie op GitHub Pages.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '_worker_site');
const OLD_SITE = 'https://buckinvoid.github.io/HHD/';

function swap(html, from, to) {
  if (!html.includes(from)) throw new Error('niet gevonden in index.html: ' + from);
  return html.split(from).join(to);
}

/**
 * Zet in de pagina wat de browser mag laden en uitvoeren: alleen het eigen script (herkend aan zijn hash),
 * gegevens van de eigen site, de lettertypen en de videospeler van Google. Komt er toch vreemde code in de pagina, dan draait die niet.
 */
function addPolicy(html) {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  if (scripts.length !== 1 || scripts[0][1]) throw new Error('verwacht precies één <script> zonder kenmerken in index.html');
  const hash = crypto.createHash('sha256').update(scripts[0][2]).digest('base64');
  const policy = [
    "default-src 'none'", `script-src 'sha256-${hash}'`, "style-src 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
    "img-src 'self' data:", "connect-src 'self'", 'frame-src https://*.google.com', "form-action 'none'", "base-uri 'none'"
  ].join('; ');
  return swap(html, '<meta charset="utf-8">', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">`);
}

function build(site) {
  if (!/^(https:\/\/[\w.-]+|http:\/\/localhost)(:\d+)?\/?$/.test(site || '')) throw new Error('geef het adres van de site mee, bijvoorbeeld https://hhd.naam.workers.dev');
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const feed = (html.match(/const DATA_URL="([^"]+)"/) || [])[1];
  html = swap(html, `const DATA_URL="${feed}"`, 'const DATA_URL="/api/data"');
  html = swap(html, OLD_SITE, site.replace(/\/?$/, '/'));
  if (html.includes('script.google.com/macros')) throw new Error('het adres van het Apps Script staat nog in de pagina');
  html = addPolicy(html);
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
