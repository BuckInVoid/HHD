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

// DEEL=1/2 draait de helft van de tests, DEEL=2/2 de andere helft; samen precies alles. Zonder DEEL draait alles.
const [DEEL, DELEN] = (process.env.DEEL || '1/1').split('/').map(Number);
assert(DELEN >= 1 && DEEL >= 1 && DEEL <= DELEN, 'DEEL moet eruitzien als 1/2');
let nummer = 0;

async function test(name, fn) {
  if (nummer++ % DELEN !== DEEL - 1) return;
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

const VANDAAG = new Date(Date.parse((html.match(/^\[\d+,"\d{4}-\d{2}-\d{2}"/gm) || []).map(x => x.split('"')[1]).sort().pop() + 'T12:00:00') + 864e5);
async function open(browser, { width = 1440, height = 900, scheme = 'light', reply } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Lettertypen van Google zijn niet nodig voor de test.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.route(/script\.google\.com/, r => reply ? reply(r) : r.abort());
  // Vaste datum: de dag na de laatste editie in de ingebakken stand. Anders valt een test om zodra een geplande datum voorbij is.
  await page.clock.setFixedTime(VANDAAG);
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
  await test('elk id in typen.d.ts staat op de pagina, met het juiste soort element', () => {
    const typen = fs.readFileSync(path.join(__dirname, '..', 'dashboard', 'typen.d.ts'), 'utf8');
    const delen = [...typen.match(/interface PaginaDelen \{([^}]*)\}/)[1].matchAll(/^ {2}'?([\w-]+)'?: (\w+);/gm)];
    assert(delen.length > 30, 'PaginaDelen niet gelezen');
    const soort = { button: 'HTMLButtonElement', details: 'HTMLDetailsElement', canvas: 'HTMLCanvasElement', svg: 'SVGSVGElement', g: 'SVGGElement' };
    const fout = delen.filter(([, id, type]) => {
      const tag = (html.match(new RegExp(`<(\\w+)[^>]* id="${id}"`)) || [])[1];
      return !tag || (soort[tag] || 'HTMLElement') !== type;
    }).map(([, id]) => id);
    assert(!fout.length, 'ontbreekt of ander element: ' + fout.join(', '));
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
    await test('sfeer: vuurwerk alleen als de volgende editie rond de jaarwisseling valt; stil bij minder beweging', async () => {
      const Y = new Date().getFullYear() + 1;
      for (const [when, ny] of [[`31 december ${Y}`, true], [`22 mei ${Y}`, false]]) {
        const { page, errors } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, [{ n: 4, when, orgs: ['Bas'], thema: '', status: 'Gepland' }]) }) });
        assert.deepStrictEqual(errors, []);
        assert.strictEqual(await page.evaluate(() => document.getElementById('hero').classList.contains('ny')), ny, when);
        // De banner volgt het seizoen van die editie; rond de jaarwisseling geen seizoen
        assert.deepStrictEqual(await page.evaluate(() => [...document.getElementById('hero').classList].filter(c => c.startsWith('s-'))), ny ? [] : ['s-lente'], when);
        assert.deepStrictEqual(await page.evaluate(() => Array.from({ length: 12 }, (_, m) => seizoen(new Date(Date.UTC(2027, m, 15))))),
          ['winter', 'winter', 'lente', 'lente', 'lente', 'zomer', 'zomer', 'zomer', 'herfst', 'herfst', 'herfst', 'winter']);
        await page.waitForTimeout(1500);
        assert.strictEqual(await page.evaluate(() => fwP.length > 0), ny, 'vuurwerk bij openen: ' + when);
        assert.strictEqual(await page.textContent('#end-t'), 'Tot editie 4!');
        // Skyline van Maastricht: elke verwijzing naar een gebouw bestaat, en het logo blijft leesbaar als tekst
        assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('use')].map(u => u.getAttribute('href')).filter(h => !document.querySelector(h))), []);
        assert.strictEqual((await page.textContent('header h1 .sr')).trim(), 'HHD');
        // Eén figuurtje op de brug per organisator (6 in deze gegevens)
        assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#crew > g').length), 6);
        // Onderaan is de achtergrond water (voor doorveren op een telefoon), bovenaan de gewone kleur
        const onder = () => page.evaluate(() => document.body.classList.contains('onder'));
        assert.strictEqual(await onder(), false);
        await page.evaluate(() => scrollTo(0, 99999));
        await page.waitForFunction(() => document.body.classList.contains('onder'));
        // Geen vaste laag achter de pagina, en de achtergrond stopt precies waar de pagina stopt: daaronder is alleen water
        assert.deepStrictEqual(await page.evaluate(() => {
          const sky = document.querySelector('.sky'), r = e => Math.round(e.getBoundingClientRect().bottom);
          return [[sky, ...sky.querySelectorAll('*')].filter(e => getComputedStyle(e).position === 'fixed').length,
            r(sky) - r(document.documentElement), r(sky) - r(document.querySelector('footer.end')), Math.max(0, r(sky.firstElementChild) - r(sky))];
        }), [0, 0, 0, 0]);
        await page.evaluate(() => scrollTo(0, 0));
        await page.waitForFunction(() => !document.body.classList.contains('onder'));
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.strictEqual(await page.evaluate(() => document.getAnimations().length), 0, 'beweging ondanks voorkeur');
        assert.strictEqual(await page.evaluate(() => { fwP = []; fwLaunch(100, 40); return fwP.length; }), 0, 'vuurwerk ondanks voorkeur');
        await page.close();
      }
    });
    await test('onderaan: Powered by met het logo van de maker, rechts in de hoek en binnen beeld', async () => {
      const { page } = await open(browser, { width: 320, height: 700 });
      try {
        const m = await page.evaluate(() => {
          const r = (s) => document.querySelector(s).getBoundingClientRect(), end = r('footer.end'), logo = r('.maker img');
          return { gat: r('.maker').top - r('#end-t').bottom, onder: end.bottom - logo.bottom, links: logo.left, rechts: innerWidth - logo.right, hoog: logo.height };
        });
        assert.strictEqual((await page.textContent('.maker')).trim(), 'Powered by');
        assert.strictEqual(await page.getAttribute('.maker img', 'alt'), 'Bucks Software');
        assert(await page.evaluate(() => document.querySelector('.maker img').naturalWidth > 0), 'logo laadt niet');
        assert(m.gat >= 0 && m.onder >= 0 && m.links >= 0 && m.rechts >= 0 && m.rechts <= 32 && m.hoog > 40 && m.hoog < 60, JSON.stringify(m));
      } finally { await page.close(); }
    });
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

    await test('veel geplande edities: hero toont ze naast elkaar in één rij, lijst toont ze allemaal', async () => {
      const pl = [22, 23, 24, 25, 26, 27, 28, 29, 30, 31].map((n, i) => ({ n, when: i ? '' : '22 mei 2099', orgs: ['Anne', 'Bas'], thema: '', status: 'Gepland' }));
      const { page, errors } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, pl) }) });
      assert.deepStrictEqual(errors, []);
      const r = await page.evaluate(() => ({ after: document.querySelectorAll('#hero-after .nx').length, tops: new Set([...document.querySelectorAll('#hero-after .nx')].map(x => Math.round(x.getBoundingClientRect().top))).size, high: document.getElementById('hero-after').offsetHeight, rows: document.querySelectorAll('#list .ev.next').length }));
      assert.strictEqual(r.after, 9, 'edities na de eerstvolgende');
      assert.strictEqual(r.tops, 1, 'edities staan niet op één rij');
      assert(r.high < 90, `strook te hoog: ${r.high}px`);
      assert.strictEqual(r.rows, 10);
      await page.close();
    });

    await test('geen foto-links meer, ook niet als een oud script ze nog meestuurt', async () => {
      const ev = EV.map(e => ({ ...e, photos: 'https://drive.google.com/drive/folders/1N_P2gtCSFvDHBMXli2DClcDoWM5nHwnS' }));
      const { page, errors } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(ev, []) }) });
      assert.strictEqual(await page.locator('#list .ev:not(.next)').count(), EV.length);
      assert.strictEqual(await page.locator('.ph, a[href*="drive.google"]').count(), 0);
      assert(!/drive\.google\.com\/drive|camera-icoon|fotomap/i.test(html), 'resten van de fotokoppeling in index.html');
      assert.deepStrictEqual(errors, []);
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

    await test('visueel: jaartallen als tussenkop, kleurstip per lid, icoon per soort, heuvels in hero', async () => {
      const { page, errors } = await open(browser, { width: 390 });
      assert.deepStrictEqual(errors, []);
      const r = await page.evaluate(() => {
        const yrs = [...document.querySelectorAll('#list .yr h3')].map(h => h.textContent);
        const ev1 = document.getElementById('ed-1');
        const dots = [...document.querySelectorAll('.orgbtn .ini')];
        return { yrs, listDots: ev1.querySelectorAll('.ini').length, who: ev1.querySelector('.who').textContent, dots: dots.length,
          dotsHidden: dots.every(i => i.getAttribute('aria-hidden') === 'true' && i.textContent === ''), colors: new Set(dots.map(d => d.style.background)).size,
          icon: !!ev1.querySelector('.t svg.ti'), fIcons: document.querySelectorAll('.fbtn svg.ti').length,
          pattern: document.querySelectorAll('#hero .hl').length === 3 && !!document.querySelector('#hero .town use') };
      });
      assert.deepStrictEqual(r.yrs, ['Gepland', '2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018']);
      assert.strictEqual(new Set(r.yrs).size, r.yrs.length, 'jaartal dubbel');
      assert.strictEqual(r.listDots, 0, 'geen stipjes in de lijst (rustiger)');
      assert.strictEqual(r.who, 'Organisatoren: Youp + Renée');
      assert(r.dots > 0 && r.dotsHidden, 'stipjes bij organisatoren ontbreken of zijn niet verborgen');
      assert.strictEqual(r.colors, r.dots, 'twee leden met dezelfde kleur');
      assert(r.icon, 'geen icoon in soort'); assert.strictEqual(r.fIcons, 5);
      assert(r.pattern, 'geen heuvels in hero');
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

    await test('mobiel: geplande edities blijven compact', async () => {
      const pl = [{ n: 32, when: 'Jaarwisseling 2098/2099', orgs: ['Anne', 'Bas'], thema: '', status: 'Gepland' }, { n: 33, when: '', orgs: ['Anne', 'Bas'], thema: '', status: 'Gepland' }];
      for (const width of [320, 360, 390, 430, 800, 1440]) {
        const { page } = await open(browser, { width, reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, pl) }) });
        const r = await page.evaluate(() => ({ heights: [...document.querySelectorAll('.ev.next')].map(e => e.getBoundingClientRect().height),
          texts: [...document.querySelectorAll('.ev.next .d')].map(d => d.innerText) }));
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
      const { page, errors } = await open(browser, { reply: r => up ? r.fulfill({ contentType: 'application/json', body: live(EV, []) }) : r.abort() });
      up = false;
      const reload = async () => { await page.reload(); await page.waitForFunction(() => /niet bereikbaar/.test(document.getElementById('h-status').textContent)); return page.locator('#list .ev:not(.next)').count(); };
      assert.strictEqual(await reload(), 3, 'bewaarde stand niet getoond');
      await page.evaluate(() => localStorage.setItem('hhd-laatste-stand', '{"at":1,"events":"kapot"}'));
      assert(await reload() > 3, 'kapotte opslag hoort terug te vallen op de ingebakken stand');
      assert.deepStrictEqual(errors, []);
      await page.close();
    });

    await test('raster maand x jaar: elke editie in het juiste vakje, tik toont de rij', async () => {
      const ev = [...EV, { n: 4, date: '2019-04-27', orgs: ['Bas'], dag: 'x', avond: '', type: 'Mix' }];
      const pl = [{ n: 5, when: 'mei 2019', orgs: ['Luc'], thema: '', status: 'Gepland' }, { n: 6, when: '1 mei 2199', orgs: ['Luc'], thema: '', status: 'Gepland' }, { n: 7, when: '', orgs: ['Luc'], thema: '', status: 'Gepland' }];
      const { page, errors } = await open(browser, { width: 390, reply: r => r.fulfill({ contentType: 'application/json', body: live(ev, pl) }) });
      const r = await page.evaluate(() => { const k = [...document.getElementById('ym').children].slice(13), o = {};
        for (let i = 0; i < k.length; i += 13) for (let m = 0; m < 12; m++) { const b = [...k[i + 1 + m].querySelectorAll('button')].map(x => x.textContent + (x.className === 'pl' ? 'p' : '')); if (b.length) o[k[i].textContent + '-' + (m + 1)] = b.join(','); }
        return { o, rows: k.length / 13 }; });
      assert.deepStrictEqual(r, { o: { '2018-11': '1', '2019-2': '2', '2019-4': '3,4', '2019-5': '5p' }, rows: 2 });
      await page.click('#ym button.pl');
      assert.strictEqual(await page.getAttribute('.ev.flash', 'id'), 'ed-5');
      assert.deepStrictEqual(errors, []);
      await page.close();
    });

    await test('filter op naam: uitleg in beeld op mobiel, "Alles" wist ook de naam', async () => {
      const { page } = await open(browser, { width: 390 });
      await page.click('.fold:has(#orgs) summary');
      await page.click('[data-org="Renée"]');
      await page.waitForFunction(() => { const r = document.getElementById('person').getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }, null, { timeout: 4000 });
      assert.strictEqual(await page.textContent('#person'), 'Renée: 4 keer, samen met Youp, Stenzo, Anne en Deann. Komt eraan: editie 28.');
      assert.strictEqual(await page.getAttribute('[data-type=""]', 'aria-pressed'), 'false');
      await page.click('[data-type=""]');
      assert.strictEqual(await page.isVisible('#person'), false);
      assert.strictEqual(await page.locator('#list .ev:not(.next)').count(), await page.locator('#ym button:not(.pl)').count());
      await page.close();
    });

    await test('weetjes: mediaan, duo\'s, rondes en jubileum kloppen; geen ranglijst', async () => {
      const { page } = await open(browser);
      const t = await page.innerText('#facts');
      for (const x of ['16 van de 22 edities waren op zaterdag', 'rond de 119 dagen', '26 verschillende duo\'s', 'worden het er 39', 'Ronde 2 was rond bij editie 14', 'ronde 3 rond bij editie 23', 'Editie 25 is een jubileumeditie', 'Op 10 november 2028 bestaat HHD 10 jaar']) assert(t.includes(x), 'ontbreekt: ' + x);
      assert(!/vaakst:/.test(t), 'ranglijst gevonden');
      assert.strictEqual(await page.locator('.jub').count(), 1);
      await page.close();
    });

    await test('terugblik: alleen op de dag zelf, anders weg', async () => {
      const { page } = await open(browser);
      const at = async d => { await page.clock.setFixedTime(new Date(d + 'T12:00:00')); return page.evaluate(() => { renderHero(); const a = document.getElementById('ago'); return a.hidden ? null : a.innerText.replace(/\s+/g, ' '); }); };
      assert.strictEqual(await at('2026-12-22'), 'Vandaag, 7 jaar geleden: editie 5 · Stopmotion, bubbelvoetbal');
      for (const d of ['2026-12-21', '2026-12-23', '2026-12-24', '2027-01-01', '2026-08-20']) assert.strictEqual(await at(d), null, d);
      assert(/^Vandaag, 3 jaar geleden: editie 13/.test(await at('2026-12-31')), 'oudjaarsdag');
      assert.strictEqual(await at('2018-11-10'), null, 'de dag van de editie zelf is geen terugblik');
      const dagen = await page.evaluate(() => new Set(EV.map(e => e.d.toISOString().slice(5, 10))).size);
      let n = 0; for (let i = 0; i < 365; i++) if (await at(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10))) n++;
      assert.strictEqual(n, dagen, 'dagen met terugblik');
      await page.close();
    });

    await test('agenda: geldig bestand met de juiste dagen, geen knop zonder exacte datum', async () => {
      const read = async when => { const { page } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, [{ n: 4, when, orgs: ['Renée', 'Bas'], thema: '', status: 'Gepland' }]) }) });
        if (!await page.isVisible('#hero-cal')) { await page.close(); return null; }
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#hero-cal')]);
        const t = fs.readFileSync(await dl.path(), 'utf8'); await page.close(); return { name: dl.suggestedFilename(), t }; };
      const a = await read('Jaarwisseling 2098/2099');
      assert.strictEqual(a.name, 'hhd-editie-4.ics');
      assert(a.t.includes('DTSTART;VALUE=DATE:20981231\r\nDTEND;VALUE=DATE:20990101\r\nSUMMARY:HHD editie 4 · Renée + Bas\r\n'), a.t);
      assert(a.t.split('\r\n').every(l => Buffer.byteLength(l) <= 75) && !/[^\r]\n/.test(a.t), 'regels niet volgens de norm');
      assert((await read('22-24 mei 2099')).t.includes('DTSTART;VALUE=DATE:20990522\r\nDTEND;VALUE=DATE:20990525'), 'meerdere dagen');
      assert.strictEqual(await read('mei 2099'), null);
      assert.strictEqual(await read(''), null);
    });

    await test('grafieken: op mobiel ingeklapt en te openen, op desktop altijd open', async () => {
      const m = await open(browser, { width: 390 });
      const st = p => p.evaluate(() => [...document.querySelectorAll('.fold')].map(f => f.open));
      assert.deepStrictEqual(await st(m.page), [false, true, false, false]);
      await m.page.click('#hcard summary');
      await m.page.waitForFunction(() => { const s = document.getElementById('timeline'), w = s.getAttribute('viewBox').split(' ')[2]; return s.clientWidth > 0 && Math.abs(w - s.clientWidth) < 2; }, null, { timeout: 3000 });
      await m.page.close();
      const d = await open(browser, { width: 1280 });
      assert.deepStrictEqual(await st(d.page), [true, true, true, true]);
      await d.page.close();
    });

    await test('lijst: agenda-icoon werkt bij een vaste datum, anders geen knop', async () => {
      const pl = [{ n: 4, when: '22 mei 2099', orgs: ['Bas'], thema: '', status: 'Gepland' }, { n: 5, when: '23 mei 2099', orgs: ['Luc'], thema: '', status: 'Gepland' }, { n: 6, when: '', orgs: ['Anne'], thema: '', status: 'Gepland' }, { n: 7, when: '1 mei 2020', orgs: ['Anne'], thema: '', status: 'Gepland' }];
      for (const width of [390, 1440]) {
        const { page, errors } = await open(browser, { width, reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, pl) }) });
        assert.deepStrictEqual(await page.$$eval('.ev.next .t', t => t.map(x => x.tagName)), ['BUTTON', 'BUTTON', 'SPAN']);
        assert.strictEqual(await page.locator('#ed-7:not(.next) button').count(), 0, 'voorbije editie hoort geen agendaknop te hebben');
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#ed-5 button.t')]);
        assert.strictEqual(dl.suggestedFilename(), 'hhd-editie-5.ics');
        assert(fs.readFileSync(await dl.path(), 'utf8').includes('DTSTART;VALUE=DATE:20990523'));
        assert.deepStrictEqual(errors, []);
        await page.close();
      }
    });

    await test('banner: agenda-icoon bij de edities daarna, alleen met een vaste datum', async () => {
      const pl = [{ n: 4, when: '22 mei 2099', orgs: ['Bas'], thema: '', status: 'Gepland' }, { n: 5, when: '23 mei 2099', orgs: ['Rach', 'Bradley'], thema: '', status: 'Gepland' }, { n: 6, when: '', orgs: ['Anne'], thema: '', status: 'Gepland' }];
      const { page, errors } = await open(browser, { width: 390, reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, pl) }) });
      assert.deepStrictEqual(await page.$$eval('#hero-after .cal2', b => b.map(x => x.getAttribute('aria-label'))), ['Zet editie 5 in je agenda']);
      const h = await page.evaluate(() => document.getElementById('hero-after').offsetHeight);
      assert(h < 60, `strook te hoog op mobiel: ${h}px`);
      assert.strictEqual(await page.locator('.nx:visible').count(), 1, 'rest hoort dicht te beginnen');
      await page.click('.more');
      const ov = await page.evaluate(() => { const b = [...document.querySelectorAll('#hero-strip>*')].map(x => x.getBoundingClientRect()); return [b[1].right <= document.getElementById('hero-strip').getBoundingClientRect().right + 1, b[2].top >= b[0].bottom, b[0].width > 200]; });
      assert.deepStrictEqual(ov, [true, true, true], 'eerste rij klopt niet na uitklappen');
      await page.evaluate(() => renderHero());
      assert.strictEqual(await page.locator('.nx:visible').count(), 2, 'uitklappen of verversen');
      assert.strictEqual(await page.getAttribute('.more', 'aria-expanded'), 'true');
      await page.click('#hero-after .nx:last-child .go');
      assert.strictEqual(await page.getAttribute('.ev.flash', 'id'), 'ed-6', 'tik hoort de rij te tonen');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#hero-after .cal2')]);
      const t = fs.readFileSync(await dl.path(), 'utf8');
      assert(t.includes('DTSTART;VALUE=DATE:20990523') && t.includes('SUMMARY:HHD editie 5 · Rach + Bradley'), t);
      assert.deepStrictEqual(errors, []);
      await page.close();
    });

    await test('agenda op Android: opent Google Agenda ingevuld, bestand blijft als tweede keuze', async () => {
      const ua = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
      const ctx = await browser.newContext({ userAgent: ua, viewport: { width: 390, height: 800 } });
      await ctx.route(/script\.google\.com|fonts\./, r => r.abort());
      await ctx.route(/calendar\.google\.com/, r => r.fulfill({ contentType: 'text/html', body: 'agenda' }));
      const page = await ctx.newPage(); let downloads = 0; page.on('download', () => downloads++);
      await page.goto(URL);
      await page.evaluate(() => { PLANNED = [{ n: 40, when: '22-24 mei 2099', orgs: ['Renée', 'Bas'], thema: '', status: 'Gepland' }, { n: 41, when: '1 juni 2099', orgs: ['Luc'], thema: '', status: 'Gepland' }]; renderHero(); renderList(); });
      for (const [knop, n, dates, tekst] of [['#hero-cal', 40, '20990522/20990525', 'HHD editie 40 · Renée + Bas'], ['#hero-after .cal2', 41, '20990601/20990602', 'HHD editie 41 · Luc'], ['#ed-41 button.t', 41, '20990601/20990602', 'HHD editie 41 · Luc']]) {
        const [pop] = await Promise.all([page.waitForEvent('popup'), page.click(knop)]);
        await pop.waitForURL(/calendar\.google/);
        const u = new globalThis.URL(pop.url()), q = k => u.searchParams.get(k);
        assert.strictEqual(u.origin + u.pathname, 'https://calendar.google.com/calendar/render');
        assert.deepStrictEqual([q('action'), q('dates'), q('text')], ['TEMPLATE', dates, tekst]);
        await pop.close();
        assert.strictEqual(downloads, 0, 'er hoort niets vanzelf te downloaden');
        assert.strictEqual(await page.locator('.calnote').count(), 1);
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.calnote .dl')]);
        assert.strictEqual(dl.suggestedFilename(), `hhd-editie-${n}.ics`);
        assert.strictEqual(await page.locator('.calnote').count(), 0); downloads = 0;
      }
      await ctx.close();
    });

    await test('weetjes: op desktop onderaan rechts, op smaller scherm onder de lijst, nooit dubbel', async () => {
      const { page } = await open(browser, { width: 1440 });
      const waar = () => page.evaluate(() => { const f = document.querySelectorAll('#factcard'), c = f[0]; return [f.length, c.parentElement.className, c.previousElementSibling.querySelector('h2').textContent]; });
      assert.deepStrictEqual(await waar(), [1, 'colR', 'Wie organiseerde wanneer']);
      for (const width of [1279, 390]) { await page.setViewportSize({ width, height: 900 }); await page.waitForFunction(() => document.querySelector('.colL #factcard')); assert.deepStrictEqual(await waar(), [1, 'colL', 'Alle edities']); }
      await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForFunction(() => document.querySelector('.colR #factcard'));
      await page.close();
    });

    await test('agenda als app op het beginscherm: knop zichtbaar, opent het deelmenu', async () => {
      const page = await browser.newPage();
      await page.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: true }); navigator.canShare = () => true; navigator.share = async d => { window.__gedeeld = d.files[0].name; }; });
      await page.route(/script\.google\.com|fonts\./, r => r.abort());
      await page.goto(URL);
      await page.evaluate(() => { PLANNED = [{ n: 40, when: '22 mei 2099', orgs: ['Bas'], thema: '', status: 'Gepland' }]; renderHero(); });
      await page.click('#hero-cal');
      assert.strictEqual(await page.evaluate(() => window.__gedeeld), 'hhd-editie-40.ics');
      await page.close();
    });

    await test('oude versie in beeld: herlaadt één keer naar de nieuwe, zonder lus', async () => {
      for (const stuck of [false, true]) {
        const page = await browser.newPage(); let loads = 0;
        const oud = 'Mon, 21 Dec 2026 10:00:00 GMT', nieuw = 'Tue, 22 Dec 2026 10:00:00 GMT';
        await page.route(/script\.google\.com|fonts\./, r => r.abort());
        await page.route('https://hhd.test/**', r => { const q = r.request(), nav = q.isNavigationRequest(); if (nav) loads++;
          return r.fulfill({ contentType: 'text/html', headers: { 'last-modified': nav && (loads === 1 || stuck) ? oud : nieuw }, body: q.method() === 'HEAD' ? '' : html }); });
        await page.goto('https://hhd.test/HHD/').catch(() => {});
        await page.waitForTimeout(1500);
        assert.strictEqual(loads, 2, `geladen: ${loads} keer (stuck=${stuck})`);
        await page.close();
      }
    });

    await test('jaren in- en uitklappen: eerst alles open, per jaar te sluiten, treffers nooit verborgen', async () => {
      const { page, errors } = await open(browser, { width: 390 });
      const vis = () => page.locator('#list .ev:visible').count(), all = await page.locator('#list .ev').count();
      const head = g => page.locator('#list .yr button', { hasText: g });
      assert.strictEqual(await vis(), all, 'bij openen hoort alles zichtbaar te zijn');
      await head('2019').click();
      assert.strictEqual(await vis(), all - 4);
      assert.strictEqual(await head('2019').textContent(), '20194 edities');
      assert.strictEqual(await head('2019').getAttribute('aria-expanded'), 'false');
      await head('Gepland').click();
      assert.strictEqual(await vis(), all - 13);
      await page.evaluate(() => renderList());
      assert.strictEqual(await vis(), all - 13, 'verversen hoort de keuze te bewaren');
      await page.click('#ym button >> nth=1');
      assert(await page.isVisible('#ed-2'), 'doorklikken hoort het jaar te openen');
      assert.strictEqual(await vis(), all - 9);
      await page.click('[data-type="Sportief"]');
      assert.strictEqual(await vis(), 6, 'filter toont alle treffers');
      await page.click('[data-type=""]');
      await head('2018').focus(); await page.keyboard.press('Enter');
      assert.strictEqual(await vis(), all - 1);
      await page.keyboard.press('Enter');
      assert.strictEqual(await vis(), all);
      assert.deepStrictEqual(errors, []);
      await page.close();
    });

    await test('volgorde: gepland oplopend bovenaan, daaronder geweest van nieuw naar oud', async () => {
      for (const width of [390, 1440]) {
        const { page } = await open(browser, { width });
        await page.clock.setFixedTime(new Date('2027-05-22T23:00:00')); await page.evaluate(() => tick());
        const nrs = () => page.$$eval('#list .ev', e => e.map(x => +x.id.slice(3)));
        const down = n => Array.from({ length: n }, (_, i) => n - i);
        assert.deepStrictEqual(await nrs(), [23, 24, 25, 26, 27, 28, 29, 30, 31, ...down(22)]);
        // Dag na de datum: editie 23 schuift vanzelf door, zonder herladen.
        await page.clock.setFixedTime(new Date('2027-05-23T00:05:00')); await page.evaluate(() => tick());
        assert.deepStrictEqual(await nrs(), [24, 25, 26, 27, 28, 29, 30, 31, ...down(23)]);
        assert.strictEqual(await page.locator('#ed-23.next').count(), 0);
        assert(/22 mei/.test(await page.textContent('#ed-23')), await page.textContent('#ed-23'));
        assert(/editie 23 nog aan te vullen/.test(await page.textContent('#count')), await page.textContent('#count'));
        assert(/24/.test(await page.textContent('#hero-kicker')), 'hero hoort de volgende editie te tonen');
        await page.close();
      }
    });

    await test('voorbij: meerdaagse editie pas na de laatste dag, maand pas na die maand, aangevuld document wint', async () => {
      const pl = [{ n: 4, when: '22-24 mei 2027', orgs: ['Bas'], thema: '', status: 'Gepland' }, { n: 5, when: 'mei 2027', orgs: ['Luc'], thema: '', status: 'Gepland' }, { n: 6, when: '', orgs: ['Anne'], thema: '', status: 'Gepland' }];
      let ev = EV;
      const { page, errors } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(ev, pl) }) });
      const at = async d => { await page.clock.setFixedTime(new Date(d + 'T12:00:00')); await page.evaluate(() => tick()); return page.$$eval('#list .ev.next', e => e.map(x => +x.id.slice(3))); };
      assert.deepStrictEqual(await at('2027-05-24'), [4, 5, 6]);
      assert.deepStrictEqual(await at('2027-05-25'), [5, 6]);
      assert.deepStrictEqual(await at('2027-06-01'), [6]);
      ev = [...EV, { n: 4, date: '2027-05-22', orgs: ['Bas'], dag: 'Kanoën', avond: '', type: 'Sportief' }];
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForFunction(() => /Kanoën/.test(document.getElementById('ed-4').textContent), null, { timeout: 3000 });
      assert.strictEqual(await page.locator('[id="ed-4"]').count(), 1, 'editie dubbel');
      assert.deepStrictEqual(errors, []);
      await page.close();
    });

    await test('alle jaren tegelijk in- en uitklappen', async () => {
      const { page, errors } = await open(browser, { width: 390 });
      const vis = () => page.locator('#list .ev:visible').count(), all = await vis(), b = page.locator('#foldall');
      assert.strictEqual(await b.textContent(), 'Alles inklappen');
      await page.locator('#list .yr button').first().click(); // één jaar dicht: de knop klapt de rest ook in
      await b.click();
      assert.strictEqual(await vis(), 0);
      assert.strictEqual(await b.textContent(), 'Alles uitklappen');
      await page.locator('#list .yr button').first().click();
      assert.strictEqual(await b.textContent(), 'Alles inklappen');
      await b.click(); await b.click();
      assert.strictEqual(await vis(), all);
      assert.deepStrictEqual(errors, []);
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

    await test('video: open bij het laden, speler laadt uitgesteld, blijft staan bij verversen, stopt bij dichtklappen en komt terug', async () => {
      const id = 'TESTVIDEO_12345-x';
      for (const width of [390, 1440]) {
        const videos = [{ title: 'De clip', url: `https://drive.google.com/file/d/${id}/view?usp=sharing` }, { title: 'Kwaad', url: 'javascript:alert(1)' },
          { title: 'Nep', url: 'https://drive.google.com.evil.nl/file/d/abcdefghijkl/view' }, { title: 'Dubbel', url: `https://drive.google.com/open?id=${id}` }];
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        const errors = [], drive = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
        await page.route(/^https:\/\/drive\.google\.com/, r => { drive.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: 'speler' }); });
        await page.route(/script\.google\.com/, r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...JSON.parse(live(EV, [])), videos }) }));
        await page.goto(URL);
        await page.waitForSelector('#vcard:not([hidden])');
        assert.strictEqual(await page.evaluate(() => document.getElementById('vcard').open), true, 'staat dicht');
        // De testpagina is kort, dus de speler is altijd dichtbij; daarom alleen controleren dat uitgesteld laden aan staat.
        assert.strictEqual(await page.getAttribute('#videos iframe', 'loading'), 'lazy');
        await page.evaluate(() => document.getElementById('vcard').scrollIntoView());
        for (let i = 0; i < 50 && !drive.length; i++) await page.waitForTimeout(100);
        assert.deepStrictEqual(drive, [`https://drive.google.com/file/d/${id}/preview`]);
        assert.deepStrictEqual(await page.$$eval('#videos iframe', f => f.map(x => x.src)), [`https://drive.google.com/file/d/${id}/preview`]);
        await page.evaluate(() => { document.querySelector('#videos iframe').dataset.zelfde = '1'; document.dispatchEvent(new Event('visibilitychange')); });
        await page.waitForTimeout(400);
        assert.strictEqual(await page.getAttribute('#videos iframe', 'data-zelfde'), '1', 'speler is vervangen bij verversen');
        await page.click('#vcard summary');
        await page.waitForFunction(() => !document.querySelector('#videos iframe'));
        await page.click('#vcard summary');
        await page.waitForSelector('#videos iframe');
        assert.deepStrictEqual(errors, []);
        await page.close();
      }
    });
    await test('video: zonder video in de gegevens is het blok weg', async () => {
      const { page } = await open(browser, { reply: r => r.fulfill({ contentType: 'application/json', body: live(EV, []) }) });
      assert.strictEqual(await page.isVisible('#vcard'), false);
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
