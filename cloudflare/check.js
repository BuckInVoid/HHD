// Controle na het live zetten: is het slot dicht zonder wachtwoord, en open mét?
// Uitvoeren: HHD_PASSWORD=... node cloudflare/check.js https://hhd.<naam>.workers.dev
'use strict';
const fs = require('fs');
const path = require('path');

const site = (process.argv[2] || '').replace(/\/$/, '');
const password = process.env.HHD_PASSWORD || '';
const WAIT = Number(process.env.HHD_CHECK_WAIT || 10000);
const problems = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FOUT ') + what); if (!ok) problems.push(what); };
const get = (p, cookie) => fetch(site + p, { redirect: 'manual', headers: cookie ? { cookie } : {}, signal: AbortSignal.timeout(20000) });

(async () => {
  // Een nieuw workers.dev-adres is soms pas na een paar minuten bereikbaar.
  let first;
  for (let i = 0; i < 18 && !first; i++) {
    try { const r = await get('/'); if (r.status === 200) first = await r.text(); else console.log('wacht op de site: HTTP ' + r.status); }
    catch (e) { console.log('wacht op de site: ' + e.message); }
    if (!first) await new Promise((r) => setTimeout(r, WAIT));
  }
  if (!first) { console.error('FOUT de site antwoordt niet'); process.exit(1); }

  check(first.includes('action="/login"') && !first.includes('FALLBACK'), 'zonder wachtwoord: alleen het inlogscherm');
  check((await get('/api/data')).status === 401, 'zonder wachtwoord: geen gegevens');
  const direct = await get('/index.html');
  check(direct.status === 404, 'zonder wachtwoord: index.html niet rechtstreeks op te vragen');
  check((await get('/', '__Host-hhd=9999999999.' + '0'.repeat(64)).then((r) => r.text())).includes('action="/login"'), 'nagemaakte cookie werkt niet');

  const r = await fetch(site + '/login', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password }), signal: AbortSignal.timeout(20000) });
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  check(r.status === 303 && cookie.startsWith('__Host-hhd='), 'met wachtwoord: ingelogd');
  const page = await get('/', cookie).then((x) => x.text());
  check(page.includes('const DATA_URL="/api/data"'), 'met wachtwoord: het dashboard');
  check(page.includes('http-equiv="Content-Security-Policy"'), 'de pagina laat alleen eigen code toe');

  // De gegevens komen van Google. Lukt dat niet, dan toont het dashboard de laatst bekende stand; dus melden, niet blokkeren.
  const j = await get('/api/data', cookie).then((x) => x.json()).catch(() => ({}));
  const expected = (fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8').match(/var SCRIPT_BUILD = '([^']+)'/) || [])[1];
  if (j.ok !== true) console.log('::warning::Slot werkt, maar er komen geen live gegevens uit het Apps Script. Staat de nieuwe Code.gs live en is FEED_KEY daar gelijk aan HHD_FEED_KEY?');
  else if (j.build !== expected) console.log(`::warning::Het Apps Script draait versie ${j.build || 'onbekend'}, in de repo staat ${expected}. Plak Code.gs opnieuw en maak een nieuwe versie.`);
  else console.log('ok   live gegevens, Apps Script-versie ' + j.build);

  if (problems.length) { console.error(`\n${problems.length} controle(s) mislukt`); process.exit(1); }
  console.log('\nSlot in orde');
})().catch((e) => { console.error('FOUT ' + e.message); process.exit(1); });
