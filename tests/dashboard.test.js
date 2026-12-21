// Controles voor het dashboard (index.html). Uitvoeren: node tests/dashboard.test.js
// Draait de pagina in een echte browser (Playwright/Chromium) met nagebootste antwoorden van het Apps Script,
// zodat de test niet afhangt van de echte Google Doc.
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');

const FILE = path.join(__dirname, '..', 'index.html');
const URL = 'file://' + FILE;
const html = fs.readFileSync(FILE, 'utf8');
const results = [];
let failed = 0;

async function test(name, fn) {
  try { await fn(); results.push('ok   ' + name); }
  catch (e) { failed++; results.push('FOUT ' + name + '\n     ' + String(e && e.message || e).split('\n').join('\n     ')); }
}

// Een nep-antwoord van het Apps Script in het afgesproken formaat (version 1).
function live(events, planned) {
  return JSON.stringify({ ok: true, version: 1, events, planned, warnings: [], docModified: '2026-12-20T10:00:00Z' });
}
const EV = [
  { n: 1, date: '2018-11-10', orgs: ['Youp', 'Renée'], dag: 'Airsoften', avond: 'Eten', type: 'Sportief' },
  { n: 2, date: '2019-02-16', orgs: ['Dick', 'Rach'], dag: '', avond: 'Feestje', type: 'Feest' },
  { n: 3, date: '2019-04-21', orgs: ['Anne', 'Deann'], dag: 'Klimpark', avond: '', type: 'Uitje' }
];

async function open(browser, { width = 1440, height = 900, scheme = 'light', reply } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Lettertypen van Google zijn niet nodig voor de test.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.route(/script\.google\.com/, r => reply ? reply(r) : r.abort());
  await page.goto(URL);
  // Wachten tot de pagina klaar is met ophalen: status toont live of de terugval.
  await page.waitForFunction(() => /^Live|niet bereikbaar/.test(document.getElementById('h-status').textContent), null, { timeout: 15000 });
  return { page, errors };
}

(async () => {
  // ---- Statische controles op de broncode ---------------------------------
  await test('DATA_URL wijst naar een Apps Script web-app (/exec)', () => {
    const m = html.match(/const DATA_URL="([^"]*)"/);
    assert(m, 'DATA_URL niet gevonden');
    assert(/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(m[1]), 'onverwachte DATA_URL: ' + m[1]);
  });
  await test('geen innerHTML/outerHTML/insertAdjacentHTML/document.write (tekst uit de doc alleen via textContent)', () => {
    const bad = html.match(/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write\(/g);
    assert(!bad, 'gevonden: ' + (bad || []).join(', '));
  });
  await test('niemand doorgestreept of als vertrokken gemarkeerd', () => {
    assert(!/line-through/.test(html), 'line-through gevonden');
    assert(!/class="gone"|\.gone\b|\bGONE\b/.test(html), 'gone-markering gevonden');
  });
  await test('link-preview: og:image bestaat in de repo', () => {
    const m = html.match(/property="og:image" content="[^"]*\/([^"/]+)"/);
    assert(m, 'og:image ontbreekt');
    assert(fs.existsSync(path.join(__dirname, '..', m[1])), m[1] + ' ontbreekt');
  });

  await test('icoon bestaat en wordt mee gepubliceerd', () => {
    assert(/rel="icon"[^>]*href="icon\.png"/.test(html) && /rel="apple-touch-icon" href="icon\.png"/.test(html), 'verwijzing ontbreekt');
    assert(fs.existsSync(path.join(__dirname, '..', 'icon.png')), 'icon.png ontbreekt');
    const ci = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'ci.yml'), 'utf8');
    assert(/cp [^\n]*icon\.png[^\n]*_site/.test(ci), 'icon.png wordt niet gepubliceerd');
  });

  const browser = await chromium.launch();
  try {
    // ---- Zonder live gegevens: de ingebakken stand -----------------------
    await test('laatst bekende stand: laadt zonder fouten, alle edities, hero en tegels', async () => {
      const { page, errors } = await open(browser);
      assert.deepStrictEqual(errors, []);
      const r = await page.evaluate(() => ({
        rows: document.querySelectorAll('#list .ev:not(.next)').length,
        tiles: document.getElementById('t-ed').textContent,
        status: document.getElementById('h-status').textContent
      }));
      const n = (html.match(/^\[\d+,"\d{4}-\d{2}-\d{2}"/gm) || []).length;
      assert(n > 0, 'geen edities in FALLBACK gevonden');
      assert.strictEqual(r.rows, n, 'aantal rijen');
      assert.strictEqual(r.tiles, String(n), 'tegel edities');
      assert(/niet bereikbaar/.test(r.status), 'status: ' + r.status);
      await page.close();
    });

    // ---- Met nagebootste live gegevens -----------------------------------
    await test('live gegevens worden getoond en vervangen de ingebakken stand', async () => {
      const { page, errors } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, [{ n: 4, when: '22 mei 2099', orgs: ['Bas'], thema: 'Test', status: 'Gepland' }]) }) });
      assert.deepStrictEqual(errors, []);
      const r = await page.evaluate(() => ({
        rows: document.querySelectorAll('#list .ev:not(.next)').length,
        planned: document.querySelectorAll('#list .ev.next').length,
        status: document.getElementById('h-status').textContent,
        hero: document.getElementById('hero').hidden
      }));
      assert.strictEqual(r.rows, 3);
      assert.strictEqual(r.planned, 1);
      assert(/^Live/.test(r.status), 'status: ' + r.status);
      assert.strictEqual(r.hero, false, 'hero hoort zichtbaar te zijn');
      await page.close();
    });

    await test('tekst uit de doc wordt nooit als code uitgevoerd', async () => {
      const evil = '<img src=x onerror="window.__xss=1">';
      const ev = [{ ...EV[0], orgs: [evil, 'Anne'], dag: evil, avond: '<script>window.__xss=2</script>' }, EV[1], EV[2]];
      const { page, errors } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(ev, [{ n: 4, when: evil, orgs: [evil], thema: evil, status: evil }]) }) });
      assert.deepStrictEqual(errors, []);
      const r = await page.evaluate(() => ({ xss: window.__xss, imgs: document.querySelectorAll('main img').length, text: document.body.innerText.includes('<img src=x') }));
      assert.strictEqual(r.xss, undefined, 'code uitgevoerd');
      assert.strictEqual(r.imgs, 0, 'img-element aangemaakt');
      assert(r.text, 'tekst hoort letterlijk zichtbaar te zijn');
      await page.close();
    });

    await test('fout van het script: terugval op de laatst bekende stand', async () => {
      const { page, errors } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'test' }) }) });
      assert.deepStrictEqual(errors, []);
      const status = await page.textContent('#h-status');
      assert(/niet bereikbaar/.test(status), 'status: ' + status);
      await page.close();
    });

    await test('geen geplande edities: hero verborgen', async () => {
      const { page } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, []) }) });
      const shown = await page.evaluate(() => getComputedStyle(document.getElementById('hero')).display !== 'none');
      assert.strictEqual(shown, false);
      await page.close();
    });

    await test('veel geplande edities: hero noemt er twee plus een aantal, lijst toont ze allemaal', async () => {
      const pl = [22, 23, 24, 25, 26, 27, 28, 29, 30, 31].map((n, i) => ({ n, when: i ? '' : '22 mei 2099', orgs: ['Anne', 'Bas'], thema: '', status: 'Gepland' }));
      const { page, errors } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, pl) }) });
      assert.deepStrictEqual(errors, []);
      const r = await page.evaluate(() => ({ after: document.querySelectorAll('#hero-after>div').length, more: document.getElementById('hero-after').textContent, rows: document.querySelectorAll('#list .ev.next').length }));
      assert.strictEqual(r.after, 3, 'regels onder de hero');
      assert(/nog 7 geplande edities/.test(r.more), r.more);
      assert.strictEqual(r.rows, 10);
      await page.close();
    });

    await test('foto-links: camera-icoon alleen bij een geldige Drive-map, andere links genegeerd', async () => {
      const ev = [{ ...EV[0], photos: 'https://drive.google.com/drive/folders/1N_P2gtCSFvDHBMXli2DClcDoWM5nHwnS' },
        { ...EV[1], photos: 'javascript:window.__xss=1' }, { ...EV[2], photos: 'https://evil.example/drive/folders/1234567890' }];
      const { page, errors } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(ev, []) }) });
      assert.deepStrictEqual(errors, []);
      const r = await page.evaluate(() => ({ links: [...document.querySelectorAll('#list a.ph')].map(a => [a.closest('.ev').id, a.getAttribute('href'), a.target, a.rel]),
        note: !document.getElementById('ph-note').hidden }));
      assert.deepStrictEqual(r.links, [['ed-1', 'https://drive.google.com/drive/folders/1N_P2gtCSFvDHBMXli2DClcDoWM5nHwnS', '_blank', 'noopener noreferrer']]);
      assert(r.note, 'uitleg bij het icoon ontbreekt');
      await page.close();
    });

    await test('typografie en mobiele tabel: uitjes vet, organisatoren cursief, datum op één regel', async () => {
      for (const width of [390, 1440]) {
        const { page } = await open(browser, { width });
        const r = await page.evaluate(() => { const ev = document.getElementById('ed-1'), f = ev.querySelector('.f:not(.empty)'), w = ev.querySelector('.who'), d = ev.querySelector('.d'),
          lh = parseFloat(getComputedStyle(d).lineHeight) || 20;
          return { bold: +getComputedStyle(f).fontWeight >= 600, italic: getComputedStyle(w).fontStyle === 'italic', whoBold: +getComputedStyle(w).fontWeight >= 600,
            dateOneLine: d.getBoundingClientRect().height < lh * 1.5, rows: getComputedStyle(document.getElementById('list')).borderTopWidth !== '0px' };
        });
        assert(r.bold, `${width}px: uitje niet vet`);
        assert(r.italic && !r.whoBold, `${width}px: organisatoren niet cursief/normaal`);
        assert(r.dateOneLine, `${width}px: datum loopt over twee regels`);
        assert(r.rows, `${width}px: lijst is geen tabel met rand`);
        await page.close();
      }
    });

    await test('visueel: jaartallen als tussenkop, kleurstip per lid, icoon per soort, patroon in hero', async () => {
      const { page, errors } = await open(browser, { width: 390 });
      assert.deepStrictEqual(errors, []);
      const r = await page.evaluate(() => {
        const yrs = [...document.querySelectorAll('#list .yr h3')].map(h => h.textContent);
        const ev1 = document.getElementById('ed-1');
        const dots = [...document.querySelectorAll('.orgbtn .ini')];
        return { yrs, listDots: ev1.querySelectorAll('.ini').length, who: ev1.querySelector('.who').textContent, dots: dots.length,
          dotsHidden: dots.every(i => i.getAttribute('aria-hidden') === 'true' && i.textContent === ''), colors: new Set(dots.map(d => d.style.background)).size,
          icon: !!ev1.querySelector('.t svg.ti'), fIcons: document.querySelectorAll('.fbtn svg.ti').length,
          pattern: getComputedStyle(document.getElementById('hero'), '::after').backgroundImage.includes('radial-gradient') };
      });
      assert.strictEqual(r.yrs[0], '2018');
      assert(r.yrs.includes('2019') && r.yrs[r.yrs.length - 1] === 'Gepland', 'jaartallen: ' + r.yrs.join(','));
      assert.strictEqual(new Set(r.yrs).size, r.yrs.length, 'jaartal dubbel');
      assert.strictEqual(r.listDots, 0, 'geen stipjes in de lijst (rustiger)');
      assert.strictEqual(r.who, 'Organisatoren: Youp + Renée');
      assert(r.dots > 0 && r.dotsHidden, 'stipjes bij organisatoren ontbreken of zijn niet verborgen');
      assert.strictEqual(r.colors, r.dots, 'twee leden met dezelfde kleur');
      assert(r.icon, 'geen icoon in soort'); assert.strictEqual(r.fIcons, 5);
      assert(r.pattern, 'geen patroon in hero');
      await page.close();
    });

    await test('mobiel: echte tabel met kop, één regel per kolom-start, iconen in tijdlijn', async () => {
      const { page } = await open(browser, { width: 390 });
      const r = await page.evaluate(() => {
        const hdr = document.querySelector('#list .hdr'), ev = document.getElementById('ed-1');
        const top = (sel) => ev.querySelector(sel).getBoundingClientRect().top;
        return { hdr: getComputedStyle(hdr).display !== 'none', sameRow: Math.abs(top('.n') - top('.d')) < 4 && Math.abs(top('.n') - top('.who')) < 4 && Math.abs(top('.n') - top('.f')) < 4,
          noYear: ev.querySelector('.d .y') && getComputedStyle(ev.querySelector('.d .y')).display === 'none',
          tIcon: getComputedStyle(ev.querySelector('.t .tx')).position === 'absolute' && !!ev.querySelector('.t svg'),
          tlIcons: document.querySelectorAll('#timeline g g path').length > 0 };
      });
      assert(r.hdr, 'geen tabelkop op mobiel');
      assert(r.sameRow, 'nummer, datum, organisatoren en uitje staan niet op één regel');
      assert(r.noYear, 'jaartal staat dubbel (tussenkop en datum)');
      assert(r.tIcon, 'soort niet als icoon op mobiel');
      assert(r.tlIcons, 'geen iconen in de tijdlijn');
      await page.close();
    });

    await test('mobiel: camera-icoon valt niet over nummer of datum, geplande edities blijven compact', async () => {
      const ph = 'https://drive.google.com/drive/folders/1N_P2gtCSFvDHBMXli2DClcDoWM5nHwnS';
      const ev = [{ ...EV[0], photos: ph }, { ...EV[1], n: 28, date: '2019-02-28', photos: ph }];
      const pl = [{ n: 32, when: 'Jaarwisseling 2098/2099', orgs: ['Anne', 'Bas'], thema: '', status: 'Gepland' }, { n: 33, when: '', orgs: ['Anne', 'Bas'], thema: '', status: 'Gepland' }];
      for (const width of [320, 360, 390, 430, 800, 1440]) {
        const { page } = await open(browser, { width, reply: r => r.fulfill({ contentType: 'application/json', body: live(ev, pl) }) });
        const r = await page.evaluate(() => {
          const box = n => { const g = document.createRange(); g.selectNodeContents(n); return g.getBoundingClientRect(); };
          const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          return { over: [...document.querySelectorAll('.ev .ph')].filter(a => { const row = a.closest('.ev'), i = a.querySelector('svg').getBoundingClientRect(), no = document.createRange();
            no.selectNode(a.previousSibling); return hit(i, box(row.querySelector('.d'))) || hit(i, no.getBoundingClientRect()); }).length,
            icons: document.querySelectorAll('.ev .ph').length, heights: [...document.querySelectorAll('.ev.next')].map(e => e.getBoundingClientRect().height),
            texts: [...document.querySelectorAll('.ev.next .d')].map(d => d.innerText) };
        });
        assert.strictEqual(r.icons, 2); assert.strictEqual(r.over, 0, `${width}px: icoon overlapt nummer of datum`);
        assert(r.heights.every(h => h <= 65), `${width}px: geplande rij te hoog: ${r.heights}`);
        assert(r.texts[0].includes(width < 680 ? '31 dec 2098' : 'Jaarwisseling 2098/2099'), r.texts[0]);
        assert(r.texts[1].includes('n.t.b.'), r.texts[1]);
        await page.close();
      }
    });

    await test('hero: onbekend thema wordt niet naast de datum getoond', async () => {
      const { page } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, [{ n: 4, when: '22 mei 2099', orgs: ['Bas'], thema: 'Nog niet bekend', status: 'Gepland' }]) }) });
      assert.strictEqual(await page.textContent('#hero-meta'), '22 mei 2099');
      await page.close();
    });

    await test('laatste live stand blijft bewaard als het script daarna niet bereikbaar is', async () => {
      let up = true;
      const ph = 'https://drive.google.com/drive/folders/1N_P2gtCSFvDHBMXli2DClcDoWM5nHwnS';
      const { page, errors } = await open(browser, { reply: r => up ? r.fulfill({ contentType: 'application/json', body: live([{ ...EV[0], photos: ph }, EV[1], EV[2]], []) }) : r.abort() });
      up = false;
      const reload = async () => { await page.reload(); await page.waitForFunction(() => /niet bereikbaar/.test(document.getElementById('h-status').textContent)); return page.locator('#list .ev:not(.next)').count(); };
      assert.strictEqual(await reload(), 3, 'bewaarde stand niet getoond');
      assert.strictEqual(await page.locator('.ph').count(), 1, 'foto-icoon weg');
      await page.evaluate(() => localStorage.setItem('hhd-laatste-stand', '{"at":1,"events":"kapot"}'));
      assert(await reload() > 3, 'kapotte opslag hoort terug te vallen op de ingebakken stand');
      assert.deepStrictEqual(errors, []);
      await page.close();
    });

    await test('nieuwe fotomap verschijnt zonder herladen', async () => {
      let ev = EV;
      const { page } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(ev, []) }) });
      assert.strictEqual(await page.locator('.ph').count(), 0);
      ev = [{ ...EV[0], photos: 'https://drive.google.com/drive/folders/1N_P2gtCSFvDHBMXli2DClcDoWM5nHwnS' }, EV[1], EV[2]];
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForSelector('.ph', { timeout: 3000 });
      await page.close();
    });

    await test('filter op soort toont alleen die soort', async () => {
      const { page } = await open(browser);
      await page.click('[data-type="Feest"]');
      const types = await page.$$eval('#list .ev:not(.next) .t', els => els.map(e => e.textContent));
      assert(types.length > 0, 'geen rijen');
      assert(types.every(t => t === 'Feest'), 'gevonden: ' + types.join(', '));
      await page.close();
    });

    await test('breed scherm: tijdlijn links naast de kop, klik op een stip toont de rij', async () => {
      const { page } = await open(browser, { width: 1440 });
      const r = await page.evaluate(() => { const a = document.querySelector('.rail').getBoundingClientRect(), h = document.querySelector('header').getBoundingClientRect();
        return { left: a.right <= h.left, top: Math.abs(a.top - h.top) < 40, dots: document.querySelectorAll('#vtimeline .ed').length }; });
      assert(r.left && r.top, 'tijdlijn staat niet links naast de kop');
      const lay = await page.evaluate(() => { const m = document.querySelector('main').getBoundingClientRect(), l = document.querySelector('.layout').getBoundingClientRect(),
        a = document.querySelector('.rail').getBoundingClientRect(), p = document.querySelector('header p');
        return { spare: m.bottom - l.bottom, beside: a.bottom >= l.top, lines: Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)) }; });
      assert(lay.spare <= 60, `${Math.round(lay.spare)}px lege ruimte onderaan`);
      assert(lay.beside, 'tijdlijn loopt niet door naast de lijst');
      assert.strictEqual(lay.lines, 1, 'tekst onder de titel staat niet op één regel');
      const st = await page.evaluate(() => { const p = document.querySelector('header .hline p').getBoundingClientRect(), s = document.getElementById('h-status').getBoundingClientRect(),
        h = document.querySelector('header').getBoundingClientRect();
        return { same: Math.abs(s.top - p.top) < 8 && s.height > 0, right: Math.abs(s.right - h.right) < 2 }; });
      assert(st.same, 'status staat niet op dezelfde regel als de ondertitel');
      assert(st.right, 'status staat niet rechts uitgelijnd');
      assert(r.dots > 0, 'geen stippen');
      await page.click('#vtimeline .ed:last-of-type circle', { force: true });
      await page.waitForSelector('.ev.flash', { timeout: 3000 });
      await page.close();
    });

    // ---- Opmaak op verschillende schermen ---------------------------------
    for (const [w, scheme] of [[360, 'light'], [390, 'dark'], [800, 'light'], [1280, 'light'], [1440, 'dark'], [1920, 'light']]) {
      await test(`geen horizontale scroll en geen fouten op ${w}px (${scheme})`, async () => {
        const { page, errors } = await open(browser, { width: w, scheme });
        assert.deepStrictEqual(errors, []);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert(over <= 0, `${over}px te breed`);
        await page.close();
      });
    }
  } finally {
    await browser.close();
  }

  console.log(results.join('\n'));
  console.log(failed ? `\n${failed} test(s) mislukt` : `\n${results.length} tests geslaagd`);
  process.exit(failed ? 1 : 0);
})();
