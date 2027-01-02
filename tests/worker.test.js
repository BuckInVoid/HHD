// Controles voor het wachtwoordslot (cloudflare/). Uitvoeren: node tests/worker.test.js
// Draait de Worker lokaal in de echte Cloudflare-runtime (wrangler dev), met een nagebootst Apps Script.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const assert = require('assert');
const { spawn } = require('child_process');
const { chromium } = require('playwright');
const { build } = require('../cloudflare/build.js');
const { oldDoors, report } = require('../cloudflare/oude-deuren.js');

const ROOT = path.join(__dirname, '..');
const PASSWORD = 'zeven groene fietsen $HOME "x"';
const KEY = 'k'.repeat(40);
const BUILT = 'Wed, 23 Dec 2026 10:00:00 GMT';
const BUILD_ID = fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8').match(/var SCRIPT_BUILD = '([^']+)'/)[1];
const results = [];
let failed = 0;
async function test(name, fn) {
  try { await fn(); results.push('ok   ' + name); }
  catch (e) { failed++; results.push('FOUT ' + name + '\n     ' + String(e && e.message || e).split('\n').join('\n     ')); }
}
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });

// Apps Script: POST naar /exec geeft een doorverwijzing, die als GET het antwoord oplevert.
let feedMode = 'ok';
const feed = http.createServer((q, s) => {
  let body = '';
  q.on('data', (d) => { body += d; }).on('end', () => {
    if (q.url === '/exec') {
      let key; try { key = JSON.parse(body).key; } catch { /* geen sleutel */ }
      s.writeHead(302, { location: q.method === 'POST' && key === KEY ? '/echo' : '/nee' }); return s.end();
    }
    if (feedMode === 'html') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<h1>Google-fout</h1>'); }
    s.writeHead(200, { 'content-type': 'application/json' });
    s.end(JSON.stringify(q.url === '/echo' && q.method === 'GET'
      ? { ok: true, version: 1, build: BUILD_ID, warnings: [], planned: [], videos: [{ title: 'Film', url: 'https://drive.google.com/file/d/abcdefghijkl/view' }], events: [{ n: 1, date: '2018-11-10', orgs: ['Test'], dag: 'Uit de bron', avond: '', type: 'Mix' }] }
      : { ok: false, error: 'geen toegang' }));
  });
});

const running = new Set();
const stopAll = () => { for (const p of running) { try { process.kill(-p.pid, 'SIGKILL'); } catch { /* al gestopt */ } } running.clear(); };
process.on('exit', stopAll);
async function worker(secrets, limit = 1000) {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hhd-'));
  // Zelfde instellingen als live; alleen paden en de inloglimiet verschillen.
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'cloudflare', 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  cfg.main = path.join(ROOT, 'cloudflare', 'worker.js');
  cfg.assets.directory = path.join(ROOT, '_worker_site');
  cfg.ratelimits[0].simple.limit = limit;
  cfg.vars = { FEED_URL: `http://127.0.0.1:${feed.address().port}/exec`, BUILD_TIME: BUILT };
  fs.writeFileSync(path.join(dir, 'wrangler.json'), JSON.stringify(cfg));
  fs.writeFileSync(path.join(dir, '.dev.vars'), Object.entries(secrets).map(([k, v]) => `${k}='${v}'`).join('\n'));
  let log = '';
  const p = spawn(process.execPath, [path.join(path.dirname(require.resolve('wrangler/package.json')), 'bin', 'wrangler.js'), 'dev', '--config', path.join(dir, 'wrangler.json'), '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', String(await freePort())],
    { cwd: dir, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  running.add(p);
  p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) {
    try { await fetch(url + '/icon.png'); return url; } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
  throw new Error('Worker start niet:\n' + log);
}
const get = (url, cookie, more = {}) => fetch(url, { redirect: 'manual', ...more, headers: { ...(cookie ? { cookie } : {}), ...more.headers } });
const login = (url, password) => fetch(url + '/login', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password }) });
const cookieOf = (r) => (r.headers.get('set-cookie') || '').split(';')[0];

(async () => {
  await new Promise((r) => feed.listen(0, '127.0.0.1', r));
  build('https://hhd.test');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const site = fs.readFileSync(path.join(ROOT, '_worker_site', 'index.html'), 'utf8');

  await test('bouw: geen adres van het Apps Script of oude site in de pagina, verder gelijk aan index.html', () => {
    assert(!site.includes('script.google.com/macros') && !site.includes('https://buckinvoid.github.io'), 'oud adres gevonden');
    assert(site.includes('const DATA_URL="/api/data"') && site.includes('content="https://hhd.test/og.jpg"'));
    assert(site.includes('@buckinvoid.github.io'), 'agenda-kenmerk hoort gelijk te blijven, anders komen afspraken dubbel');
    assert.strictEqual(site.split('\n').length, html.split('\n').length);
    assert.deepStrictEqual(fs.readdirSync(path.join(ROOT, '_worker_site')).sort(), ['icon.png', 'index.html', 'og.jpg']);
    for (const bad of [undefined, '', 'hhd.test', 'https://hhd.test/pad', 'http://hhd.test', 'https://hhd.test"x']) assert.throws(() => build(bad));
  });
  await test('instellingen: slot vóór de bestanden, geen extra adressen, zelfde bron als index.html', () => {
    const cfg = fs.readFileSync(path.join(ROOT, 'cloudflare', 'wrangler.jsonc'), 'utf8');
    assert(/"run_worker_first": true/.test(cfg) && /"preview_urls": false/.test(cfg));
    assert(cfg.includes(`"FEED_URL": "${html.match(/const DATA_URL="([^"]+)"/)[1]}"`), 'FEED_URL wijkt af van DATA_URL');
  });

  await test('oude adressen: open, dicht en onbekend worden herkend', async () => {
    const answers = { '/open': [200, '{"ok":true}'], '/dicht': [200, '{"ok":false,"error":"geen toegang"}'], '/stuk': [200, '<h1>Fout</h1>'], '/weg': [404, ''], '/er': [200, 'x'], '/storing': [500, ''] };
    const srv = http.createServer((q, s) => { const [code, body] = answers[q.url]; s.writeHead(code); s.end(body); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const at = (p) => `http://127.0.0.1:${srv.address().port}${p}`, lines = [], log = (l) => lines.push(l);
    try {
      const open = await oldDoors({ feed: at('/open'), site: at('/er'), repo: at('/er') });
      assert.deepStrictEqual(open, { bron: 'open', site: 'open', repo: 'open' });
      assert.strictEqual(report(open, log), false); assert(lines.every((l) => l.startsWith('::notice::Nog open')), 'tijdens de overstap alleen opmerkingen');
      const half = await oldDoors({ feed: at('/stuk'), site: at('/storing'), repo: at('/weg') });
      assert.deepStrictEqual(half, { bron: 'onbekend', site: 'onbekend', repo: 'dicht' });
      lines.length = 0; assert.strictEqual(report(half, log), false); assert.strictEqual(lines.filter((l) => l.startsWith('::warning::')).length, 2);
      const shut = await oldDoors({ feed: at('/dicht'), site: at('/weg'), repo: at('/weg') });
      assert.strictEqual(report(shut, log), true);
    } finally { srv.close(); }
  });

  const [url, other, dicht, leeg, streng] = await Promise.all([
    worker({ SITE_PASSWORD: PASSWORD, FEED_KEY: KEY }),
    worker({ SITE_PASSWORD: 'een heel ander wachtwoord', FEED_KEY: KEY }),
    worker({ FEED_KEY: KEY }),
    worker({ SITE_PASSWORD: '   ', FEED_KEY: KEY }),
    worker({ SITE_PASSWORD: PASSWORD, FEED_KEY: KEY }, 3)
  ]);

  await test('zonder wachtwoord: alleen inlogscherm en plaatjes, verder niets', async () => {
    const r = await get(url + '/'), t = await r.text();
    assert.strictEqual(r.status, 200);
    assert(t.includes('action="/login"') && !t.includes('FALLBACK') && !t.includes('Airsoften'));
    assert.strictEqual(r.headers.get('cache-control'), 'no-store');
    assert(/noindex/.test(r.headers.get('x-robots-tag')));
    assert(t.includes(`content="${url}/og.jpg"`), 'linkvoorvertoning');
    for (const p of ['/index.html', '/index', '//', '/INDEX.HTML', '/%69ndex.html', '/robots.txt', '/og.jpg/../index.html', '/x']) {
      const x = await get(url + p), b = await x.text();
      assert(!b.includes('FALLBACK') && !b.includes('Airsoften'), p + ' lekt het dashboard');
    }
    assert.strictEqual((await get(url + '/api/data')).status, 401);
    for (const p of ['/og.jpg', '/icon.png']) assert.strictEqual((await get(url + p)).status, 200, p);
    assert.strictEqual((await fetch(url + '/', { method: 'POST' })).status, 405);
  });

  let cookie;
  await test('fout wachtwoord blijft buiten, goed wachtwoord geeft een veilige cookie voor 400 dagen', async () => {
    for (const p of ['', 'fout', PASSWORD.toUpperCase()]) {
      const r = await login(url, p); assert.strictEqual(r.status, 401, p); assert(!r.headers.get('set-cookie'));
      assert((await r.text()).includes('Dat wachtwoord klopt niet'));
    }
    assert.strictEqual((await fetch(url + '/login', { method: 'POST', body: 'rommel' })).status, 401);
    assert.strictEqual((await login(url, 'x'.repeat(5000))).status, 413, 'te groot formulier');
    // Zonder opgegeven grootte (in stukken verstuurd) geldt dezelfde grens.
    const stukken = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('password=' + 'x'.repeat(5000))); c.close(); } });
    const r413 = await fetch(url + '/login', { method: 'POST', redirect: 'manual', duplex: 'half', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: stukken });
    assert.strictEqual(r413.status, 413, 'te groot formulier zonder opgegeven grootte');
    const klein = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(String(new URLSearchParams({ password: PASSWORD })))); c.close(); } });
    assert.strictEqual((await fetch(url + '/login', { method: 'POST', redirect: 'manual', duplex: 'half', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: klein })).status, 303, 'in stukken verstuurd met het goede wachtwoord');
    const r = await login(url, ` ${PASSWORD} `); // spatie erbij door plakken
    assert.strictEqual(r.status, 303);
    const c = r.headers.get('set-cookie');
    for (const part of ['Path=/', 'Max-Age=34560000', 'Secure', 'HttpOnly', 'SameSite=Lax']) assert(c.includes(part), part);
    assert(!c.includes('zeven'));
    cookie = cookieOf(r);
  });

  await test('met cookie: dashboard en gegevens, sleutel en bronadres blijven verborgen', async () => {
    const r = await get(url + '/', cookie), t = await r.text();
    assert(t.includes('FALLBACK'));
    assert.strictEqual(r.headers.get('last-modified'), BUILT);
    assert.strictEqual(r.headers.get('cache-control'), 'private, no-cache');
    assert(!r.headers.get('set-cookie'), 'verse cookie hoeft niet vernieuwd');
    const same = await get(url + '/', cookie, { headers: { 'if-none-match': r.headers.get('etag') } });
    assert.strictEqual(same.status, 304);
    const d = await get(url + '/api/data', cookie), j = await d.text();
    assert.strictEqual(JSON.parse(j).events[0].dag, 'Uit de bron');
    assert(!j.includes(KEY) && !t.includes(KEY));
    feedMode = 'html';
    assert.strictEqual((await get(url + '/api/data', cookie)).status, 502, 'fout bij Google');
    feedMode = 'ok';
  });

  await test('cookie: nagemaakt, verlopen of van een ander wachtwoord werkt niet; een oude wordt vernieuwd', async () => {
    const [exp, sig] = cookie.split('=')[1].split('.');
    const crypto = require('crypto');
    const make = (e, pw = PASSWORD) => `__Host-hhd=${e}.${crypto.createHmac('sha256', KEY).update(`cookie\n${e}\n${pw}`).digest('hex')}`;
    const now = Math.floor(Date.now() / 1000), opened = async (c, u = url) => (await (await get(u + '/', c)).text()).includes('FALLBACK');
    assert(await opened(make(exp)), 'controle op de test zelf');
    for (const c of [`__Host-hhd=${+exp + 1}.${sig}`, `__Host-hhd=${exp}.${'0'.repeat(64)}`, `__Host-hhd=${exp}.`, make(now - 1), make(exp, 'anders'), 'x' + cookie]) assert(!(await opened(c)), c);
    assert(!(await opened(cookie, other)), 'na een wachtwoordwissel hoort de oude cookie ongeldig te zijn');
    const r = await get(url + '/', 'a=b; ' + make(now + 300 * 86400));
    assert(cookieOf(r).startsWith('__Host-hhd='), 'oude cookie hoort vernieuwd te worden');
  });

  await test('dicht als het wachtwoord niet is ingesteld', async () => {
    for (const p of ['/', '/index.html', '/api/data', '/og.jpg']) assert.strictEqual((await get(dicht + p)).status, 503, p);
    assert.strictEqual((await login(dicht, '')).status, 503);
    assert.strictEqual((await login(leeg, '')).status, 503, 'alleen spaties is geen wachtwoord');
  });
  await test('veel raden wordt afgeremd, ook met daarna het goede wachtwoord', async () => {
    const codes = []; for (let i = 0; i < 5; i++) codes.push((await login(streng, 'fout')).status);
    assert.deepStrictEqual(codes, [401, 401, 401, 429, 429]);
    assert.strictEqual((await login(streng, PASSWORD)).status, 429);
    // Eén IPv6-aansluiting kan steeds een ander adres kiezen; binnen hetzelfde blok telt dat als één bezoeker.
    const from = async (ip) => (await fetch(streng + '/login', { method: 'POST', redirect: 'manual', headers: { 'cf-connecting-ip': ip }, body: new URLSearchParams({ password: 'fout' }) })).status;
    const six = []; for (const ip of ['2001:db8:0:7::1', '2001:db8::7:a:b:c:d', '2001:0db8:0000:0007:ffff::', '2001:db8:0:7:1:2:3:4', '2001:db8:0:8::1', '192.0.2.1']) six.push(await from(ip));
    assert.deepStrictEqual(six, [401, 401, 401, 429, 401, 401]);
  });

  await test('controle na het live zetten: slaagt bij een goed slot, faalt bij een verkeerd wachtwoord', async () => {
    const run = (pw) => new Promise((res) => { const p = spawn(process.execPath, [path.join(ROOT, 'cloudflare', 'check.js'), url], { env: { ...process.env, HHD_PASSWORD: pw } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', (code) => res({ code, o })); });
    const good = await run(PASSWORD); assert.strictEqual(good.code, 0, good.o); assert(!good.o.includes('::warning::'), good.o);
    assert.strictEqual((await run('fout')).code, 1);
  });

  const browser = await chromium.launch();
  try {
    await test('in de browser: inloggen, live gegevens, onthouden, en na een verlopen login terug naar het inlogscherm', async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage(); const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
      await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await ctx.route(/drive\.google\.com/, (r) => r.fulfill({ contentType: 'text/html', body: '<p>speler</p>' }));
      await page.goto(url);
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-licht.png' });
      await page.fill('#p', 'fout'); await page.click('#go');
      assert(/klopt niet/.test(await page.textContent('[role=alert]')));
      await page.fill('#p', PASSWORD); await page.click('#show');
      assert.strictEqual(await page.getAttribute('#p', 'type'), 'text');
      await page.click('#go');
      const live = () => page.waitForFunction(() => /^Live/.test((document.getElementById('h-status') || {}).textContent || ''), null, { timeout: 15000 });
      await live();
      assert(/Uit de bron/.test(await page.textContent('#list')));
      // De browser laadt alleen wat mag: de speler van Google wel, vreemde code en vreemde adressen niet.
      await page.evaluate(() => document.getElementById('vcard').scrollIntoView());
      await page.frameLocator('#videos iframe').getByText('speler').waitFor();
      assert.deepStrictEqual(errors, []);
      assert.deepStrictEqual(await page.evaluate(async () => {
        const s = document.createElement('script'); s.textContent = 'window.vreemd=1'; document.body.append(s);
        return [window.vreemd === 1, await fetch('https://example.com/').then(() => true, () => false)];
      }), [false, false]);
      assert(errors.length >= 2 && errors.every((e) => /Content Security Policy/.test(e)), errors.join('\n')); errors.length = 0;
      const again = await ctx.newPage(); await again.goto(url);
      assert(await again.$('#list'), 'tweede bezoek hoort geen wachtwoord te vragen'); await again.close();
      assert(await page.evaluate(() => localStorage.getItem('hhd-laatste-stand')));
      await ctx.clearCookies();
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForSelector('#p', { timeout: 10000 });
      assert.strictEqual(await page.evaluate(() => localStorage.getItem('hhd-laatste-stand')), null, 'bewaarde gegevens horen weg te zijn');
      assert.deepStrictEqual(errors, []);
      if (process.env.SHOT) { await page.emulateMedia({ colorScheme: 'dark' }); await page.fill('#p', 'fout'); await page.click('#go'); await page.screenshot({ path: process.env.SHOT + '-donker.png' }); }
      await ctx.close();
    });
  } finally { await browser.close(); }
})().catch((e) => { failed++; results.push('FOUT ' + (e && e.stack || e)); }).finally(() => {
  stopAll(); feed.close();
  fs.rmSync(path.join(ROOT, '_worker_site'), { recursive: true, force: true });
  console.log(results.join('\n')); console.log(`\n${results.length - failed} geslaagd, ${failed} mislukt`);
  process.exit(failed ? 1 : 0);
});
