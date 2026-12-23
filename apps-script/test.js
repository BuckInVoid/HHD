// Node-test voor Code.gs. Uitvoeren: node apps-script/test.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// ---- Stubs voor Google-services ------------------------------------------
function makeTable(grid) {
  return {
    getNumRows: () => grid.length,
    getRow: (r) => ({
      getNumCells: () => grid[r].length,
      getCell: (c) => ({ getText: () => grid[r][c] })
    })
  };
}
function makeBody(grids) { return { getTables: () => grids.map(makeTable) }; }
function makeTab(grids, children, title) {
  return {
    getTitle: () => title || '',
    asDocumentTab: () => ({ getBody: () => makeBody(grids) }),
    getChildTabs: () => children || []
  };
}

// Schrijfbare body voor de overzichtstab: legt de geschreven inhoud vast.
function makeWritableBody(initialGrids) {
  const body = {
    readCount: 0,
    clears: 0,
    children: [],
    getTables() {
      body.readCount++;
      return (initialGrids || []).map(makeTable);
    },
    clear() { body.clears++; body.children = [{ kind: 'p', text: '', leftover: true }]; },
    getNumChildren: () => body.children.length,
    getChild: (i) => {
      const ch = body.children[i];
      return { removeFromParent: () => { body.children.splice(body.children.indexOf(ch), 1); } };
    },
    appendParagraph(text) {
      const ch = { kind: 'p', text, heading: 'NORMAL', italic: null };
      body.children.push(ch);
      const p = {
        setHeading(h) { ch.heading = h; return p; },
        editAsText: () => ({ setItalic(v) { ch.italic = v; return this; }, setBold() { return this; } })
      };
      return p;
    },
    appendListItem(text) {
      const ch = { kind: 'li', text };
      body.children.push(ch);
      const li = {
        setGlyphType(g) { ch.glyph = g; return li; },
        editAsText: () => ({ setItalic() { return this; }, setBold() { return this; } })
      };
      return li;
    },
    appendTable(rows) {
      const ch = { kind: 'table', rows: rows.map((r) => r.slice()), bold: rows.map((r) => r.map(() => null)) };
      body.children.push(ch);
      return {
        getRow: (r) => ({ getCell: (c) => ({ editAsText: () => ({ setBold(v) { ch.bold[r][c] = v; return this; } }) }) })
      };
    }
  };
  return body;
}
function makeWritableTab(title, body, children) {
  return { getTitle: () => title, asDocumentTab: () => ({ getBody: () => body }), getChildTabs: () => children || [] };
}

let currentDoc = null;
const propStore = {};
const triggers = [];
const lockState = { free: true, taken: 0, released: 0 };
let opened = [];
const cacheStore = {};
let photoFolders = [];
let driveFail = false;
let rootAccess = 'PRIVATE';
const driveCalls = [];
const sandbox = {
  console,
  DocumentApp: { openById: (id) => { opened.push(id); if (!currentDoc) throw new Error('nope'); return currentDoc; } },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (s) => ({ body: s, mime: null, setMimeType(m) { this.mime = m; return this; } })
  },
  CacheService: { getScriptCache: () => ({ get: (k) => cacheStore[k] || null, put: (k, v) => { cacheStore[k] = v; } }) },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: (k) => (k in propStore ? propStore[k] : null),
    setProperty: (k, v) => { propStore[k] = String(v); },
    deleteProperty: (k) => { delete propStore[k]; }
  }) },
  DriveApp: {
    getFileById: () => { throw new Error('mag niet aangeroepen worden'); },
    Access: { ANYONE: 'ANYONE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', PRIVATE: 'PRIVATE', DOMAIN: 'DOMAIN' },
    getFolderById: (id) => {
      driveCalls.push(id);
      if (driveFail) throw new Error('geen toegang');
      const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
      const item = (trashed) => ({ isTrashed: () => !!trashed });
      const list = photoFolders.map((f) => ({
        getName: () => f.name, getId: () => f.id,
        isTrashed: () => !!f.trashed,
        getDateCreated: () => new Date(f.created || 0),
        getSharingAccess: () => f.access || 'PRIVATE',
        getFiles: () => iter(Array.from({ length: f.files || 0 }, () => item(f.filesTrashed))),
        getFolders: () => iter(Array.from({ length: f.subs || 0 }, () => item(false)))
      }));
      return { getSharingAccess: () => rootAccess, getFolders: () => iter(list) };
    }
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    computeDigest: (alg, str) => Array.from(require('crypto').createHash(alg).update(str, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
    formatDate: () => '19|12|2026|14:05'
  },
  Session: { getScriptTimeZone: () => 'Europe/Amsterdam' },
  LockService: { getScriptLock: () => ({ tryLock: () => { lockState.taken++; return lockState.free; }, releaseLock: () => { lockState.released++; } }) },
  ScriptApp: {
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: (t) => { triggers.splice(triggers.indexOf(t), 1); },
    newTrigger: (fn) => ({ timeBased: () => {
      const mk = (key) => (v) => ({ create: () => { const t = { getHandlerFunction: () => fn, [key]: v }; triggers.push(t); return t; } });
      return { everyMinutes: mk('minutes'), after: mk('after') };
    } })
  }
};
sandbox.DocumentApp.ParagraphHeading = { HEADING1: 'HEADING1', HEADING2: 'HEADING2', NORMAL: 'NORMAL' };
sandbox.DocumentApp.GlyphType = { BULLET: 'BULLET' };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'), sandbox, { filename: 'Code.gs' });
const G = sandbox;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; }
}
const plain = (x) => JSON.parse(JSON.stringify(x)); // vm-objecten → gewone objecten

// ---- parseDate -------------------------------------------------------------
test('parseDate: Nederlandse notaties', () => {
  const cases = {
    '10 nov 2018': '2018-11-10',
    '10 november 2018': '2018-11-10',
    '1 mrt 2020': '2020-03-01',
    '1 maart 2020': '2020-03-01',
    '3 okt 2026': '2026-10-03',
    '3 okt. 2026': '2026-10-03',
    '21-4-2019': '2019-04-21',
    '21/04/2019': '2019-04-21',
    '2019-04-21': '2019-04-21',
    '  7 Sept 2021 ': '2021-09-07',
    '7 sep 2021': '2021-09-07',
    '15 mei 2022': '2022-05-15',
    'za 10 nov 2018': '2018-11-10',
    '29 feb 2020': '2020-02-29',
    '31 december 2019': '2019-12-31',
    '5 jan 2023': '2023-01-05', '5 feb 2023': '2023-02-05', '5 apr 2023': '2023-04-05',
    '5 jun 2023': '2023-06-05', '5 jul 2023': '2023-07-05', '5 aug 2023': '2023-08-05',
    '5 dec 2023': '2023-12-05', '5 juli 2023': '2023-07-05', '5 augustus 2023': '2023-08-05'
  };
  for (const [inp, exp] of Object.entries(cases)) assert.strictEqual(G.parseDate(inp), exp, inp);
});
test('parseDate: ongeldig → null', () => {
  for (const s of ['xx', '', '–', '29 feb 2019', '31-4-2020', '10 foo 2018', 'nov 2018', '2019-13-01', null])
    assert.strictEqual(G.parseDate(s), null, String(s));
});

// ---- splitOrgs -------------------------------------------------------------
test('splitOrgs', () => {
  assert.deepStrictEqual(plain(G.splitOrgs('Youp, Renee')), ['Youp', 'Renee']);
  assert.deepStrictEqual(plain(G.splitOrgs('Jno, Bruno, Bibi')), ['Jno', 'Bruno', 'Bibi']);
  assert.deepStrictEqual(plain(G.splitOrgs('Dick en Bruno')), ['Dick', 'Bruno']);
  assert.deepStrictEqual(plain(G.splitOrgs('Dick & Bruno+Bibi')), ['Dick', 'Bruno', 'Bibi']);
  assert.deepStrictEqual(plain(G.splitOrgs(' Youp , , Renee ,')), ['Youp', 'Renee']);
  assert.deepStrictEqual(plain(G.splitOrgs('Renee')), ['Renee']); // "en" in naam niet splitsen
  assert.deepStrictEqual(plain(G.splitOrgs('–')), []);
  assert.deepStrictEqual(plain(G.splitOrgs('')), []);
});

// ---- tableToRecords --------------------------------------------------------
const EVENTS = [
  ['#', 'Datum', 'Organisatoren', 'Overdag', '\u2019s Avonds', 'Type'],
  ['2', '1 mrt 2020', 'Jno, Bruno, Bibi', '', '–', 'Cultureel'],
  ['1', '10 nov 2018', 'Youp, Renee', 'Airsoften', 'Eten bij Nijssen', 'Sportief'],
  ['', '', '', '', '', ''],
  ['7', 'xx', 'A', '', '', ''],
  ['abc', '1 jan 2020', 'A', '', '', '']
];
const PLANNED = [
  ['#', 'Wanneer', 'Organisatoren', 'Thema', 'Status'],
  ['22', 'Jaarwisseling 2026/2027', 'Dick, Bruno', 'Nieuwjaarseditie', 'Gepland'],
  ['23', 'Voorjaar 2027', 'Youp', '', '']
];

test('tableToRecords events: voorbeeldrijen, sortering, lege cellen, warnings', () => {
  const res = plain(G.tableToRecords(EVENTS, 'events'));
  assert.deepStrictEqual(res.records, [
    { n: 1, date: '2018-11-10', orgs: ['Youp', 'Renee'], dag: 'Airsoften', avond: 'Eten bij Nijssen', type: 'Sportief' },
    { n: 2, date: '2020-03-01', orgs: ['Jno', 'Bruno', 'Bibi'], dag: '', avond: '', type: 'Cultureel' }
  ]);
  assert.strictEqual(res.warnings.length, 2);
  assert.ok(res.warnings[0].includes("Rij 4 in Alle evenementen: datum 'xx' niet herkend"), res.warnings[0]);
  assert.ok(res.warnings[1].includes("nummer 'abc'"), res.warnings[1]);
});
test('tableToRecords planned: status leeg = Gepland', () => {
  const res = plain(G.tableToRecords(PLANNED, 'planned'));
  assert.deepStrictEqual(res.records, [
    { n: 22, when: 'Jaarwisseling 2026/2027', orgs: ['Dick', 'Bruno'], thema: 'Nieuwjaarseditie', status: 'Gepland' },
    { n: 23, when: 'Voorjaar 2027', orgs: ['Youp'], thema: '', status: 'Gepland' }
  ]);
  assert.deepStrictEqual(res.warnings, []);
});
test('tableToRecords: verschoven kolommen via kopnamen', () => {
  const g = [
    ['Type', "'S AVONDS", ' Datum ', '#', 'Overdag', 'Organisatoren'],
    ['Sportief', 'Eten bij Nijssen', '10 nov 2018', '1', 'Airsoften', 'Youp, Renee']
  ];
  const res = plain(G.tableToRecords(g, 'events'));
  assert.deepStrictEqual(res.records[0],
    { n: 1, date: '2018-11-10', orgs: ['Youp', 'Renee'], dag: 'Airsoften', avond: 'Eten bij Nijssen', type: 'Sportief' });
});
test('tableToRecords: andere tabellen worden niet herkend', () => {
  assert.strictEqual(G.tableToRecords([['Edities', '21', 'Jaren', '8'], ['Leden', '10', 'Steden', '5']], 'events'), null);
  assert.strictEqual(G.tableToRecords([['#', 'Naam', 'Aantal']], 'events'), null);
  assert.strictEqual(G.tableToRecords(PLANNED, 'events'), null);
  assert.strictEqual(G.tableToRecords(EVENTS, 'planned'), null);
  assert.strictEqual(G.tableToRecords([], 'events'), null);
});
test('tableToRecords: korte rij en dubbel nummer', () => {
  const g = [EVENTS[0], ['1', '10 nov 2018', 'Youp'], ['1', '11 nov 2018', 'Renee', '', '', '']];
  const res = plain(G.tableToRecords(g, 'events'));
  assert.strictEqual(res.records.length, 2);
  assert.strictEqual(res.records[0].type, '');
  assert.ok(res.warnings.some((w) => w.includes('dubbel')));
});

// ---- extractFromGrids ------------------------------------------------------
test('extractFromGrids: kiest juiste tabellen tussen andere', () => {
  const kern = [['Edities', '21', 'Jaren', '8'], ['Leden', '10', 'Steden', '5']];
  const rang = [['#', 'Naam', 'Aantal'], ['1', 'Youp', '5']];
  const res = plain(G.extractFromGrids([kern, PLANNED, rang, EVENTS]));
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.events.length, 2);
  assert.strictEqual(res.planned.length, 2);
});
test('extractFromGrids: geen events-tabel → fout', () => {
  const res = plain(G.extractFromGrids([PLANNED]));
  assert.strictEqual(res.ok, false);
  assert.ok(res.error.includes('Alle evenementen'));
});
test('extractFromGrids: geen planned-tabel → warning, lege lijst', () => {
  const res = plain(G.extractFromGrids([EVENTS]));
  assert.strictEqual(res.ok, true);
  assert.deepStrictEqual(res.planned, []);
  assert.ok(res.warnings.some((w) => w.includes('Geplande edities')));
});

// ---- doGet end-to-end met stubs -------------------------------------------
test('doGet: tabs + child tabs, contract, alleen tabeldata', () => {
  const kern = [['Edities', '21', 'Jaren', '8']];
  currentDoc = {
    getTabs: () => [makeTab([kern, EVENTS], [makeTab([PLANNED])]), makeTab([])],
    getBody: () => { throw new Error('getBody niet verwacht bij tabs'); }
  };
  const out = G.doGet({});
  assert.strictEqual(out.mime, 'application/json');
  const j = JSON.parse(out.body);
  assert.deepStrictEqual(Object.keys(j), ['ok', 'version', 'generated', 'docModified', 'events', 'planned', 'warnings', 'build']);
  assert.strictEqual(j.build, G.SCRIPT_BUILD);
  assert.strictEqual(j.ok, true);
  assert.strictEqual(j.version, 1);
  assert.ok(!isNaN(Date.parse(j.generated)));
  assert.strictEqual(j.docModified, null);
  assert.strictEqual(j.events[0].n, 1);
  assert.strictEqual(j.planned[0].n, 22);
  assert.strictEqual(opened[opened.length - 1], '1LFWarRifjg8zQ3d9AHoHcw9mGuT-SrhRXeVSyZ5_j94');
  // tweede aanroep komt uit cache (zelfde body)
  const before = opened.length;
  assert.strictEqual(G.doGet({}).body, out.body);
  assert.strictEqual(opened.length, before);
});
test('doGet: fallback naar getBody zonder Tabs-API, en foutpad', () => {
  for (const k of Object.keys(cacheStore)) delete cacheStore[k];
  currentDoc = { getBody: () => makeBody([EVENTS, PLANNED]) };
  let j = JSON.parse(G.doGet({}).body);
  assert.strictEqual(j.ok, true);
  assert.strictEqual(j.events.length, 2);

  for (const k of Object.keys(cacheStore)) delete cacheStore[k];
  currentDoc = null;
  j = JSON.parse(G.doGet({}).body);
  assert.deepStrictEqual(Object.keys(j), ['ok', 'error']);
  assert.strictEqual(j.ok, false);
});

// ---- Toegang: sleutel en open weg -------------------------------------------
test('doPost: alleen met de juiste sleutel, dicht zonder ingestelde sleutel', () => {
  for (const k of Object.keys(cacheStore)) delete cacheStore[k];
  currentDoc = { getBody: () => makeBody([EVENTS, PLANNED]) };
  const post = (contents) => JSON.parse(G.doPost({ postData: { contents } }).body);
  const refused = { ok: false, error: 'geen toegang' };
  const before = opened.length;
  for (const c of ['{"key":""}', '{"key":"undefined"}', '{"key":"null"}', '{}']) assert.deepStrictEqual(post(c), refused, 'zonder FEED_KEY: ' + c);
  propStore.FEED_KEY = 'geheim-123 ';
  for (const c of ['{"key":"fout"}', '{"key":""}', '{"key":["geheim-123"]}', '{}', 'null', 'geen json', '']) assert.deepStrictEqual(post(c), refused, c);
  assert.deepStrictEqual(JSON.parse(G.doPost(undefined).body), refused);
  assert.deepStrictEqual(JSON.parse(G.doPost({}).body), refused);
  assert.strictEqual(opened.length, before, 'zonder sleutel hoort de doc niet geopend te worden');
  const j = post('{"key":"geheim-123"}');
  assert.strictEqual(j.ok, true);
  assert.strictEqual(j.events.length, 2);
  delete propStore.FEED_KEY;
});
test('doGet: open tot OPEN_LINK op "nee" staat, ook als het antwoord nog in de cache zit', () => {
  assert.strictEqual(JSON.parse(G.doGet({}).body).ok, true);
  propStore.OPEN_LINK = ' Nee ';
  propStore.FEED_KEY = 'x';
  assert.deepStrictEqual(JSON.parse(G.doGet({}).body), { ok: false, error: 'geen toegang' });
  assert.strictEqual(JSON.parse(G.doPost({ postData: { contents: '{"key":"x"}' } }).body).ok, true, 'met sleutel hoort open te blijven');
  propStore.OPEN_LINK = 'ja';
  assert.strictEqual(JSON.parse(G.doGet({}).body).ok, true);
  delete propStore.OPEN_LINK; delete propStore.FEED_KEY;
});

// ---- Overzicht: echte voorbeelddata --------------------------------------
const RAW = `1 2018-11-10 Youp,Renee
2 2019-02-16 Dick,Rach
3 2019-04-21 Anne,Deann
4 2019-07-27 Bradley,Sten
5 2019-12-22 Novita,Bas,Luc
6 2020-03-14 Thom,Jno
7 2021-11-06 Bradley,Novita
8 2022-02-12 Youp,Anne
9 2022-07-09 Sten,Robin
10 2022-11-19 Bas,Rach
11 2023-05-21 Thom,Dick
12 2023-10-21 Deann,Luc
13 2023-12-31 Anne,Renee
14 2024-03-30 Jno,Bruno,Bibi
15 2024-07-27 Youp,Novita
16 2025-01-11 Deann,Renee
17 2025-05-10 Fleur,Thom
18 2025-09-20 Anne,Luc
19 2025-12-31 Sten,Anouk
20 2026-04-04 Bas,Bibi
21 2026-10-03 Jno,Yazzy`;
const REAL_EVENTS = RAW.split('\n').map((l) => {
  const [n, date, orgs] = l.split(' ');
  return { n: +n, date, orgs: orgs.split(','), dag: '', avond: '', type: '' };
});
const REAL_PLANNED = [
  { n: 22, when: '', orgs: ['Dick', 'Bruno'], thema: '', status: 'Gepland' },
  { n: 23, when: '', orgs: ['Rach', 'Bradley'], thema: '', status: 'Gepland' }
];
// Brontabellen in doc-vorm (zoals de groep ze in tab Gegevens invult)
const MONTHS_NL = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const REAL_EVENTS_GRID = [EVENTS[0]].concat(REAL_EVENTS.map((e) => {
  const [y, m, d] = e.date.split('-');
  return [String(e.n), (+d) + ' ' + MONTHS_NL[+m - 1] + ' ' + y, e.orgs.join(', '), '', '', ''];
}));
const REAL_PLANNED_GRID = [PLANNED[0], ['22', 'Voorjaar 2027', 'Dick, Bruno', '', ''], ['23', 'Zomer 2027', 'Rach, Bradley', '', '']];

test('computeOverview: kerncijfers', () => {
  const ov = plain(G.computeOverview(REAL_EVENTS, REAL_PLANNED));
  assert.strictEqual(ov.editions, 21);
  assert.strictEqual(ov.organizers, 19);
  assert.strictEqual(ov.years, 8);
  assert.strictEqual(ov.longestGap.days, 602);
  assert.strictEqual(ov.longestGap.fromLabel, '14 mrt 2020');
  assert.strictEqual(ov.longestGap.toLabel, '6 nov 2021');
});
test('computeOverview: langste pauze op datum, niet op nummer', () => {
  const ev = [
    { n: 1, date: '2020-01-01', orgs: ['A'] },
    { n: 3, date: '2020-01-11', orgs: ['B'] },
    { n: 2, date: '2020-03-01', orgs: ['C'] }
  ];
  const ov = plain(G.computeOverview(ev, []));
  assert.strictEqual(ov.longestGap.days, 50);
  assert.strictEqual(ov.longestGap.from, '2020-01-11');
  assert.strictEqual(ov.longestGap.to, '2020-03-01');
});
test('computeOverview: wie is aan de beurt', () => {
  const ov = plain(G.computeOverview(REAL_EVENTS, REAL_PLANNED));
  assert.deepStrictEqual(ov.turn[0], { name: 'Bradley', lastN: 7, lastDate: '2021-11-06', lastLabel: 'nov 2021', ago: 14, planned: [23] });
  assert.strictEqual(ov.turn.length, 19);
  for (let i = 1; i < ov.turn.length; i++) {
    const a = ov.turn[i - 1], b = ov.turn[i];
    assert.ok(a.ago > b.ago || (a.ago === b.ago && a.name < b.name), a.name + ' / ' + b.name);
  }
  const yazzy = ov.turn[ov.turn.length - 1];
  assert.strictEqual(yazzy.ago, 0);
  // Jno en Yazzy allebei editie 21 → alfabetisch
  assert.deepStrictEqual(ov.turn.slice(-2).map((t) => t.name), ['Jno', 'Yazzy']);
  assert.deepStrictEqual(ov.turn.find((t) => t.name === 'Dick').planned, [22]);
  assert.deepStrictEqual(ov.turn.find((t) => t.name === 'Anne').planned, []);
});
test('computeOverview: wie organiseerde hoe vaak', () => {
  const ov = plain(G.computeOverview(REAL_EVENTS, REAL_PLANNED));
  assert.strictEqual(ov.frequency.total, 44);
  assert.strictEqual(ov.frequency.averageLabel, '2,3');
  assert.deepStrictEqual(ov.frequency.rows[0], { name: 'Anne', count: 4, editions: [3, 8, 13, 18] });
  const rows = ov.frequency.rows;
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].count >= rows[i].count);
  // Gelijk aantal (3) → eerste editie oplopend: Youp/Renee (1) vóór Deann (3) vóór Bas/Luc/Novita (5)
  const threes = rows.filter((r) => r.count === 3).map((r) => r.name);
  assert.deepStrictEqual(threes.slice(0, 3), ['Youp', 'Renee', 'Deann']);
});
test('computeOverview: edities per jaar (ook 0-jaren)', () => {
  const ov = plain(G.computeOverview(REAL_EVENTS, REAL_PLANNED));
  assert.deepStrictEqual(ov.perYear.map((y) => y.year + ':' + y.count).join(' '),
    '2018:1 2019:4 2020:1 2021:1 2022:3 2023:3 2024:2 2025:4 2026:2');
  const gap = plain(G.computeOverview([{ n: 1, date: '2018-01-01', orgs: ['A'] }, { n: 2, date: '2021-01-01', orgs: ['B'] }], []));
  assert.deepStrictEqual(gap.perYear, [{ year: 2018, count: 1 }, { year: 2019, count: 0 }, { year: 2020, count: 0 }, { year: 2021, count: 1 }]);
});
test('computeOverview: weetjes', () => {
  const facts = plain(G.computeOverview(REAL_EVENTS, REAL_PLANNED)).facts;
  const all = facts.join('\n');
  assert.ok(all.includes('Snelste opvolging: 64 dagen tussen editie 2 en 3.'), all);
  assert.ok(all.includes('Gemiddeld 144 dagen tussen twee edities.'), all);
  assert.ok(all.includes('16 keer op zaterdag, 4 keer op zondag, 1 keer op woensdag'), all);
  assert.ok(all.includes('Oud en nieuw gevierd bij edities 13 en 19.'), all);
  assert.ok(all.includes('Edities 5 en 14 hadden drie organisatoren.'), all);
  assert.ok(all.includes('Nieuwste organisatoren: Bruno (2024), Bibi (2024), Fleur (2025), Anouk (2025) en Yazzy (2026).'), all);
  assert.ok(!/vertrok|gastheer/i.test(all));
});
test('computeOverview: enkelvoud', () => {
  const ev = [
    { n: 1, date: '2023-12-31', orgs: ['A', 'B', 'C'] },
    { n: 2, date: '2024-01-01', orgs: ['A'] }
  ];
  const all = plain(G.computeOverview(ev, [])).facts.join('\n');
  assert.ok(all.includes('Snelste opvolging: 1 dag tussen editie 1 en 2.'), all);
  assert.ok(all.includes('Gemiddeld 1 dag tussen'), all);
  assert.ok(all.includes('1 keer op maandag, 1 keer op zondag'), all); // gelijk → ma..zo
  assert.ok(all.includes('Oud en nieuw gevierd bij editie 1.'), all);
  assert.ok(all.includes('Editie 1 had drie organisatoren.'), all);
});
test('computeOverview + blocks: 0 en 1 editie crashen niet', () => {
  const zero = plain(G.computeOverview([], []));
  assert.strictEqual(zero.editions, 0);
  assert.strictEqual(zero.longestGap, null);
  assert.deepStrictEqual(zero.facts, []);
  assert.strictEqual(zero.frequency.averageLabel, '0,0');
  const b0 = plain(G.buildOverviewBlocks(G.computeOverview([], []), '1 jan 2027, 10:00'));
  assert.deepStrictEqual(b0[3].rows, [['0', '0', '0', '–'], ['edities', 'organisatoren', 'jaar', 'dagen langste pauze']]);
  assert.strictEqual(b0[b0.length - 1].type, 'p');

  const one = plain(G.computeOverview([REAL_EVENTS[0]], REAL_PLANNED));
  assert.strictEqual(one.editions, 1);
  assert.strictEqual(one.years, 0);
  assert.strictEqual(one.longestGap, null);
  assert.deepStrictEqual(one.perYear, [{ year: 2018, count: 1 }]);
  const b1 = plain(G.buildOverviewBlocks(G.computeOverview([REAL_EVENTS[0]], []), new Date(2027, 0, 2, 9, 5)));
  assert.ok(b1[1].text.startsWith('Automatisch bijgewerkt op 2 jan 2027, 09:05 uit tab Gegevens.'));
  assert.strictEqual(b1[3].rows[1][0], 'editie');
  assert.strictEqual(G.computeOverview(null, null).editions, 0);
});
test('buildOverviewBlocks: structuur en inhoud', () => {
  const b = plain(G.buildOverviewBlocks(G.computeOverview(REAL_EVENTS, REAL_PLANNED), '19 dec 2026, 14:05'));
  assert.deepStrictEqual(b.filter((x) => x.type === 'h1' || x.type === 'h2').map((x) => x.text),
    ['Overzicht', 'Kerncijfers', 'Wie is aan de beurt', 'Wie organiseerde hoe vaak', 'Edities per jaar', 'Weetjes']);
  assert.strictEqual(b[1].type, 'italic');
  assert.strictEqual(b[1].text, 'Automatisch bijgewerkt op 19 dec 2026, 14:05 uit tab Gegevens. Niet handmatig aanpassen: wijzigingen hier worden overschreven.');
  const tables = b.filter((x) => x.type === 'table');
  assert.strictEqual(tables.length, 4);
  assert.ok(tables.every((t) => t.header === true));
  assert.deepStrictEqual(tables[0].rows, [['21', '19', '8', '602'], ['edities', 'organisatoren', 'jaar', 'dagen langste pauze: 14 mrt 2020 tot 6 nov 2021']]);
  assert.deepStrictEqual(tables[1].rows[0], ['Organisator', 'Laatste keer', 'Edities geleden', 'Gepland']);
  assert.deepStrictEqual(tables[1].rows[1], ['Bradley', 'Editie 7 (nov 2021)', '14', '23']);
  assert.strictEqual(tables[1].rows.length, 20);
  assert.ok(b.some((x) => x.type === 'p' && x.text === '44 organisatiebeurten verdeeld over 19 organisatoren, gemiddeld 2,3 per persoon.'));
  assert.deepStrictEqual(tables[2].rows[0], ['Organisator', 'Aantal keer', 'Edities']);
  assert.deepStrictEqual(tables[2].rows[1], ['Anne', '4', '3, 8, 13, 18']);
  assert.deepStrictEqual(tables[3].rows[0], ['Jaar', 'Edities', '']);
  assert.deepStrictEqual(tables[3].rows[2], ['2019', '4', '\u2587\u2587\u2587\u2587']);
  assert.ok(tables.every((t) => t.rows.every((r) => r.every((c) => typeof c === 'string'))));
  const bullets = b.filter((x) => x.type === 'bullet');
  assert.strictEqual(bullets.length, 6);
});

// ---- updateOverview / installTrigger met stubs ------------------------------
function resetOverviewState() {
  for (const k of Object.keys(propStore)) delete propStore[k];
  for (const k of Object.keys(cacheStore)) delete cacheStore[k];
  lockState.free = true; lockState.taken = 0; lockState.released = 0;
}
test('updateOverview: schrijft tab Overzicht, slaat die over als bron, tweede run ongewijzigd', () => {
  resetOverviewState();
  // De overzichtstab bevat al een tabel met events-kop maar foute data: mag nooit gelezen worden.
  const bogus = [EVENTS[0], ['1', '1 jan 1999', 'Fout', '', '', '']];
  const ovBody = makeWritableBody([bogus]);
  currentDoc = {
    getTabs: () => [makeTab([REAL_EVENTS_GRID, REAL_PLANNED_GRID], [], 'Gegevens'), makeWritableTab(' overzicht ', ovBody)],
    getBody: () => { throw new Error('getBody niet verwacht'); }
  };
  assert.strictEqual(G.updateOverview(), 'bijgewerkt');
  assert.strictEqual(ovBody.readCount, 0, 'overzichtstab gelezen als bron');
  assert.strictEqual(ovBody.clears, 1);
  assert.ok(!ovBody.children.some((c) => c.leftover), 'lege restparagraaf niet verwijderd');
  assert.strictEqual(ovBody.children[0].text, 'Overzicht');
  assert.strictEqual(ovBody.children[0].heading, 'HEADING1');
  assert.strictEqual(ovBody.children[1].italic, true);
  assert.ok(ovBody.children[1].text.includes('19 dec 2026, 14:05'));
  const t0 = plain(ovBody.children.find((c) => c.kind === 'table'));
  assert.deepStrictEqual(t0.rows[0], ['21', '19', '8', '602']);
  assert.deepStrictEqual(t0.bold[0], [true, true, true, true]);
  assert.deepStrictEqual(t0.bold[1], [false, false, false, false]);
  assert.ok(ovBody.children.filter((c) => c.kind === 'li').every((c) => c.glyph === 'BULLET'));
  assert.ok(/^[0-9a-f]{64}$/.test(propStore.OVERVIEW_HASH));
  assert.strictEqual(lockState.released, 1);

  // Tweede run met dezelfde data → niets schrijven.
  assert.strictEqual(G.updateOverview(), 'ongewijzigd');
  assert.strictEqual(ovBody.clears, 1);
  assert.strictEqual(lockState.released, 2);

  // doGet negeert de overzichtstab ook.
  const j = JSON.parse(G.doGet({}).body);
  assert.strictEqual(j.events.length, 21);
  assert.strictEqual(ovBody.readCount, 0);
});
test('updateOverview: overzichtstab als subtab wordt ook gevonden', () => {
  resetOverviewState();
  const ovBody = makeWritableBody([]);
  currentDoc = { getTabs: () => [makeTab([REAL_EVENTS_GRID], [makeWritableTab('Overzicht', ovBody)], 'Gegevens')] };
  assert.strictEqual(G.updateOverview(), 'bijgewerkt');
  assert.strictEqual(ovBody.clears, 1);
  assert.strictEqual(ovBody.readCount, 0);
});
test('updateOverview: ontbrekende tab → fout, geen hash', () => {
  resetOverviewState();
  currentDoc = { getTabs: () => [makeTab([REAL_EVENTS_GRID, REAL_PLANNED_GRID], [], 'Gegevens')] };
  assert.throws(() => G.updateOverview(), /Tab "Overzicht" niet gevonden/);
  assert.strictEqual(propStore.OVERVIEW_HASH, undefined);
  assert.strictEqual(lockState.released, 1);
});
test('updateOverview: brontabel weg → fout, geen hash; lock bezet → overgeslagen', () => {
  resetOverviewState();
  const ovBody = makeWritableBody([]);
  currentDoc = { getTabs: () => [makeTab([REAL_PLANNED_GRID], [], 'Gegevens'), makeWritableTab('Overzicht', ovBody)] };
  assert.throws(() => G.updateOverview(), /Alle evenementen/);
  assert.strictEqual(propStore.OVERVIEW_HASH, undefined);
  assert.strictEqual(ovBody.clears, 0);
  lockState.free = false;
  assert.strictEqual(G.updateOverview(), 'overgeslagen');
  lockState.free = true;
});
test('installTrigger: vervangt trigger, forceert update', () => {
  resetOverviewState();
  const ovBody = makeWritableBody([]);
  currentDoc = { getTabs: () => [makeTab([REAL_EVENTS_GRID, REAL_PLANNED_GRID], [], 'Gegevens'), makeWritableTab('Overzicht', ovBody)] };
  const other = { getHandlerFunction: () => 'iets anders' };
  triggers.push(other, { getHandlerFunction: () => 'updateOverview' });
  assert.strictEqual(G.updateOverview(), 'bijgewerkt');
  assert.strictEqual(G.installTrigger(), 'bijgewerkt'); // ondanks gelijke hash: geforceerd
  assert.strictEqual(ovBody.clears, 2);
  assert.strictEqual(triggers.length, 2);
  assert.ok(triggers.includes(other));
  const t = triggers.find((x) => x.getHandlerFunction() === 'updateOverview');
  assert.strictEqual(t.minutes, 10);
  G.installTrigger();
  assert.strictEqual(triggers.filter((x) => x.getHandlerFunction() === 'updateOverview').length, 1);
});
test('foto-links: alleen mappen "Editie N" met inhoud, nummer telt, gecachet, fout = geen links', () => {
  for (const k of Object.keys(cacheStore)) delete cacheStore[k];
  photoFolders = [
    { name: 'Editie 01 · 10 nov 2018', id: 'A1', files: 3 },
    { name: 'editie 2', id: 'B2', files: 0 },
    { name: '2023-10-21 · Editie 12', id: 'C3', files: 1 },
    { name: 'Losse foto\'s', id: 'D4', files: 5 },
    { name: 'Editie 123', id: 'E5', files: 1 }
  ];
  const map = G.getPhotoLinks_();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(map)), {
    1: 'https://drive.google.com/drive/folders/A1',
    12: 'https://drive.google.com/drive/folders/C3',
    123: 'https://drive.google.com/drive/folders/E5'
  });
  const calls = driveCalls.length;
  G.getPhotoLinks_();
  assert.strictEqual(driveCalls.length, calls, 'tweede keer uit cache');
  for (const k of Object.keys(cacheStore)) delete cacheStore[k];
  driveFail = true;
  assert.deepStrictEqual(JSON.parse(JSON.stringify(G.getPhotoLinks_())), {});
  driveFail = false;
  propStore.PHOTOS_FOLDER_ID = '';
  assert.deepStrictEqual(JSON.parse(JSON.stringify(G.getPhotoLinks_())), {});
  delete propStore.PHOTOS_FOLDER_ID;
  for (const k of Object.keys(cacheStore)) delete cacheStore[k];
  // doGet zet de link bij de juiste editie
  currentDoc = { getTabs: () => [makeTab([EVENTS, PLANNED])], getBody: () => null };
  const j = JSON.parse(G.doGet({}).body);
  assert.strictEqual(j.events.find((e) => e.n === 1).photos, 'https://drive.google.com/drive/folders/A1');
  assert.ok(j.events.filter((e) => e.n !== 1).every((e) => !('photos' in e)));
  assert.ok(j.planned.every((p) => !('photos' in p)));
  photoFolders = [];
  for (const k of Object.keys(cacheStore)) delete cacheStore[k];
});

test('foto-links: losse nummers, prullenbak, openbaar gedeeld, dubbele mappen, laatst bekende lijst', () => {
  const clear = () => { for (const k of Object.keys(cacheStore)) delete cacheStore[k]; };
  clear();
  photoFolders = [
    { name: 'Editie 1a', id: 'X1', files: 1 },
    { name: 'Editie 3 · 2019', id: 'T3', files: 1, trashed: true },
    { name: 'Editie 4', id: 'P4', files: 1, access: 'ANYONE_WITH_LINK' },
    { name: 'Editie 5', id: 'Q5', files: 2, filesTrashed: true },
    { name: 'Editie 6', id: 'S6', subs: 1 },
    { name: 'Editie 07 kopie', id: 'Z7', files: 1, created: 2000 },
    { name: 'Editie 07 · 2020', id: 'Y7', files: 1, created: 1000 },
    { name: 'Editie 8-9', id: 'R8', files: 1 }
  ];
  const map = JSON.parse(JSON.stringify(G.getPhotoLinks_()));
  assert.deepStrictEqual(map, {
    6: 'https://drive.google.com/drive/folders/S6',
    7: 'https://drive.google.com/drive/folders/Y7',
    8: 'https://drive.google.com/drive/folders/R8'
  });
  // openbare hoofdmap = geen links
  clear(); rootAccess = 'ANYONE';
  assert.deepStrictEqual(JSON.parse(JSON.stringify(G.getPhotoLinks_())), {});
  rootAccess = 'PRIVATE';
  // fout na een goede run: laatst bekende lijst
  clear(); G.refreshPhotoLinks_();
  delete cacheStore['hhd-photos-1qb-QG2-y5EjWiS0fv9PqkWIbVK7VURw3'];
  driveFail = true;
  assert.strictEqual(G.getPhotoLinks_()[6], 'https://drive.google.com/drive/folders/S6');
  driveFail = false;
  // updateOverview ververst de fotolijst, ook als de doc niet te openen is
  clear();
  const savedDoc = currentDoc; currentDoc = null;
  assert.throws(() => G.updateOverview());
  currentDoc = savedDoc;
  assert.ok(cacheStore['hhd-photos-1qb-QG2-y5EjWiS0fv9PqkWIbVK7VURw3'], 'cache gevuld door trigger');
  photoFolders = []; clear();
});

test('appsscript.json: scopes', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, 'appsscript.json'), 'utf8'));
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/documents'));
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/script.scriptapp'));
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/drive'), 'nodig voor de fotomappen en sortPhotos');
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/script.external_request'), 'nodig voor makePreviews');
  assert.deepStrictEqual(m.dependencies.enabledAdvancedServices, [{ userSymbol: 'Drive', serviceId: 'drive', version: 'v3' }]);
});

// ---- Leden ------------------------------------------------------------------
test('Leden: schrijfwijzen worden officiële naam, accenten en hoofdletters automatisch', () => {
  const LEDEN = [['Naam', 'Ook geschreven als'], ['Renée', 'Robin, René'], ['Stenzo', 'Sten'], ['Youp', ''], ['Jno', ''], ['Bruno', ''], ['Bibi', ''], ['Dick', '']];
  const res = plain(G.extractFromGrids([LEDEN, EVENTS, PLANNED]));
  assert.strictEqual(res.ok, true);
  const e1 = res.events.find(e => e.n === 1);
  assert.deepStrictEqual(e1.orgs, ['Youp', 'Renée']); // "Renee" zonder accent
  const g = plain(G.extractFromGrids([LEDEN, [EVENTS[0], ['9', '9 jul 2022', 'sten, ROBIN', '', '', 'Uitje']], PLANNED]));
  assert.deepStrictEqual(g.events[0].orgs, ['Stenzo', 'Renée']);
  // "Bruno" in planned bekend, onbekende naam geeft melding maar blijft staan
  const u = plain(G.extractFromGrids([LEDEN, [EVENTS[0], ['3', '1 jan 2020', 'Zoe, Dick', '', '', 'Mix']], PLANNED]));
  assert.deepStrictEqual(u.events[0].orgs, ['Zoe', 'Dick']);
  assert.ok(u.warnings.some(w => /'Zoe' staat niet in Leden \(editie 3\)/.test(w)));
  assert.ok(u.warnings.some(w => /'Youp'/.test(w)) === false);
});
test('Leden: zonder tabel geen omzetting en geen meldingen; dubbele alias gemeld', () => {
  const res = plain(G.extractFromGrids([EVENTS, PLANNED]));
  assert.deepStrictEqual(res.events.find(e => e.n === 1).orgs, ['Youp', 'Renee']);
  assert.ok(!res.warnings.some(w => /Leden/.test(w)));
  const m = plain(G.membersFromGrid([['Naam', 'Ook geschreven als'], ['A', 'X'], ['B', 'x']]));
  assert.strictEqual(m.map.x, 'A');
  assert.strictEqual(m.warnings.length, 1);
  const o = plain(G.membersFromGrid([['Naam', 'Ook geschreven als'], ['A', 'B; Q'], ['B', '']]));
  assert.strictEqual(o.map.b, 'B'); // officiële naam wint van alias
  assert.strictEqual(o.map.q, 'A');
  const LD = [['Naam', 'Ook geschreven als'], ['Renée', 'René']];
  const d = plain(G.extractFromGrids([LD, [EVENTS[0], ['4', '1 jan 2020', 'Renee, René, ?', '', '', 'Mix']], PLANNED]));
  assert.deepStrictEqual(d.events[0].orgs, ['Renée', '?']);
  assert.ok(!d.warnings.some(w => /'\?'/.test(w)));
  assert.strictEqual(G.membersFromGrid([['Organisator', 'Aantal keer']]), null);
});

// ---- sortPhotos: zuivere delen ---------------------------------------------
test('mediaDateFromName: iPhone en Android, alleen foto/video/gif', () => {
  assert.strictEqual(G.mediaDateFromName('00013251-PHOTO-2024-03-30-19-14-19.jpg'), '2024-03-30');
  assert.strictEqual(G.mediaDateFromName('00000042-VIDEO-2019-02-16-10-00-00.mp4'), '2019-02-16');
  assert.strictEqual(G.mediaDateFromName('00000043-GIF-2019-02-16-10-00-00.mp4'), '2019-02-16');
  assert.strictEqual(G.mediaDateFromName('IMG-20221109-WA0012.jpg'), '2022-11-09');
  assert.strictEqual(G.mediaDateFromName('VID-20221109-WA0003.mp4'), '2022-11-09');
  assert.strictEqual(G.mediaDateFromName('00022043-STICKER-2026-12-19-12-12-38.webp'), null);
  assert.strictEqual(G.mediaDateFromName('00001-AUDIO-2019-02-16-10-00-00.opus'), null);
  assert.strictEqual(G.mediaDateFromName('_chat.txt'), null);
  assert.strictEqual(G.mediaDateFromName('00013251-PHOTO-2024-02-30-19-14-19.jpg'), null);
});
test('sortTarget: dag ervoor t/m 2 maanden erna, volgende editie kapt af', () => {
  const ev = [{ n: 13, date: '2023-12-31' }, { n: 14, date: '2024-03-30' }, { n: 15, date: '2024-04-20' }];
  const at = (iso) => plain(G.sortTarget(iso, ev));
  assert.strictEqual(at('2023-12-29'), null);
  assert.deepStrictEqual(at('2023-12-30'), { n: 13 });
  assert.deepStrictEqual(at('2024-02-29'), { n: 13 }); // 31 dec + 2 maanden = laatste dag van februari
  assert.strictEqual(at('2024-03-01'), null);
  assert.deepStrictEqual(at('2024-04-03'), { n: 14 });
  assert.deepStrictEqual(at('2024-04-18'), { n: 14 });
  assert.deepStrictEqual(at('2024-04-19'), { n: 15 }); // dag voor de volgende editie
  assert.deepStrictEqual(at('2024-06-20'), { n: 15 });
  assert.strictEqual(at('2024-06-21'), null);
});
test('sortTarget: carnaval en Nieuwjaar in een eigen map, behalve als dat de editie zelf is', () => {
  const ev = [{ n: 7, date: '2021-11-06' }, { n: 13, date: '2023-12-31' }, { n: 16, date: '2025-01-11' }];
  const at = (iso) => plain(G.sortTarget(iso, ev));
  assert.deepStrictEqual(at('2021-12-30'), { n: 7 });
  assert.deepStrictEqual(at('2021-12-31'), { name: 'Nieuwjaar 2022' });
  assert.deepStrictEqual(at('2022-01-02'), { name: 'Nieuwjaar 2022' });
  assert.deepStrictEqual(at('2022-01-03'), { n: 7 });
  assert.deepStrictEqual(at('2024-01-02'), { n: 13 });
  // Carnavalszondag: 23-2-2020, 27-2-2022, 11-2-2024, 2-3-2025, 15-2-2026.
  for (const sunday of ['2020-02-23', '2022-02-27', '2024-02-11', '2025-03-02', '2026-02-15']) {
    assert.strictEqual(G.carnivalSunday_(Number(sunday.slice(0, 4))), G.isoToDayNumber_(sunday));
  }
  assert.deepStrictEqual(at('2025-02-27'), { n: 16 });
  assert.deepStrictEqual(at('2025-02-28'), { name: 'Carnaval 2025' });
  assert.deepStrictEqual(at('2025-03-05'), { name: 'Carnaval 2025' });
  assert.deepStrictEqual(at('2025-03-06'), { n: 16 });
  assert.deepStrictEqual(plain(G.sortTarget('2025-03-02', [{ n: 1, date: '2025-03-01' }])), { n: 1 });
});

// ---- sortPhotos: met nagebootste Drive ---------------------------------------
function sortFixture(eventRows) {
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const queries = [];
  const mkFolder = (id, name, files, subs) => {
    const f = {
      id, files: [], subs: subs || [],
      getId: () => id, getName: () => name, setName: (v) => { name = v; f.renames = (f.renames || 0) + 1; }, isTrashed: () => false, getDateCreated: () => new Date(0),
      getSharingAccess: () => 'PRIVATE',
      getFolders: () => iter(f.subs),
      getFiles: () => iter(f.files.slice()),
      searchFiles: (q) => { queries.push(q); return iter(f.files.slice()); },
      createFolder: (name2) => { const c = mkFolder('NEW ' + name2, name2); f.subs.push(c); return c; }
    };
    (files || []).forEach((name2, k) => f.files.push({
      name: name2, getName: () => name2, getId: () => id + '/' + k, isTrashed: () => false,
      moveTo(dest) { const cur = this.parent; cur.files.splice(cur.files.indexOf(this), 1); dest.files.push(this); this.parent = dest; this.moves = (this.moves || 0) + 1; },
      parent: f
    }));
    return f;
  };
  const byId = {};
  const reg = (f) => { byId[f.id] = f; return f; };
  const fx = { queries, byId, mkFolder, reg };
  fx.getFolderById = (id) => { if (!byId[id]) throw new Error('niet gevonden'); return byId[id]; };
  currentDoc = { getBody: () => makeBody([eventRows, PLANNED]) };
  return fx;
}
const names = (f) => f.files.map((x) => x.name).sort();
test('sortPhotos: verplaatst alleen foto/video op datum, iPhone en Android, uit map en submap', () => {
  const fx = sortFixture(EVENTS);
  const ev = G.extractFromGrids([EVENTS, PLANNED]).events;
  const e1 = ev[0], iso = e1.date, compact = iso.replace(/-/g, '');
  const other = iso.slice(0, 4) + '-07-15'; // zelfde jaar, buiten elke periode
  assert.strictEqual(G.sortTarget(other, ev), null, 'testdatum buiten elke periode');
  const sub = fx.reg(fx.mkFolder('SUB', 'WhatsApp Chat', [
    '00000001-PHOTO-' + iso + '-19-14-19.jpg', 'IMG-' + compact + '-WA0012.jpg', '00000002-STICKER-' + iso + '-10-00-00.webp',
    '00000003-PHOTO-' + other + '-10-00-00.jpg', '00000005-PHOTO-2025-03-03-10-00-00.jpg', '00000006-PHOTO-2025-03-04-10-00-00.jpg', '_chat.txt'
  ]));
  const exp = fx.reg(fx.mkFolder('EXP', 'HHD Export', ['00000004-VIDEO-' + iso + '-23-00-00.mp4'], [sub]));
  const dest = fx.reg(fx.mkFolder('ED', 'Editie ' + (e1.n < 10 ? '0' : '') + e1.n + ' \u00b7 test', []));
  fx.reg(fx.mkFolder('PHOTOS', "HHD foto's", [], [dest]));
  const saved = { get: G.DriveApp.getFolderById, p: propStore.PHOTOS_FOLDER_ID, e: propStore.EXPORT_FOLDER_ID };
  G.DriveApp.getFolderById = fx.getFolderById;
  propStore.PHOTOS_FOLDER_ID = 'PHOTOS'; propStore.EXPORT_FOLDER_ID = 'EXP';
  try {
    lockState.free = true;
    const out = G.sortPhotos();
    assert.ok(/^5 bestanden verplaatst\. Carnaval 2025: 2 \| Editie /.test(out) && /Klaar\.$/.test(out), out);
    assert.deepStrictEqual(names(dest), ['00000001-PHOTO-' + iso + '-19-14-19.jpg', '00000004-VIDEO-' + iso + '-23-00-00.mp4', 'IMG-' + compact + '-WA0012.jpg']);
    assert.deepStrictEqual(names(sub), ['00000002-STICKER-' + iso + '-10-00-00.webp', '00000003-PHOTO-' + other + '-10-00-00.jpg', '_chat.txt']);
    const carnival = fx.byId.PHOTOS.subs.filter((f) => f.getName() === '2025-03-02 · Carnaval 2025');
    assert.strictEqual(carnival.length, 1, 'map maar één keer aangemaakt');
    assert.strictEqual(carnival[0].files.length, 2);
    assert.ok(fx.queries.every((q) => q === 'trashed = false'));
    assert.strictEqual(triggers.filter((t) => t.getHandlerFunction() === 'sortPhotos').length, 0);
    assert.ok(/^0 bestanden verplaatst\. Klaar\.$/.test(G.sortPhotos()), 'tweede keer niets meer');
    // Fotomap binnen de exportmap: wat al in een editiemap staat, wordt niet meegeteld of opnieuw verplaatst.
    exp.subs.push(fx.byId.PHOTOS);
    assert.ok(/^0 bestanden verplaatst\. Klaar\.$/.test(G.sortPhotos()));
    assert.ok(dest.files.every((x) => x.moves === 1));
    // Geen editiemap: melden, niets verplaatsen. Zelfde map voor export en foto's: fout.
    fx.byId.PHOTOS.subs.length = 0; exp.subs.pop();
    exp.files.push({ name: 'IMG-' + compact + '-WA0099.jpg', getName() { return this.name; }, getId: () => 'x', moveTo() { throw new Error('mag niet'); } });
    assert.ok(/^0 bestanden verplaatst\. Editie \d+: 1 bestanden gevonden, maar geen map/.test(G.sortPhotos()));
    propStore.EXPORT_FOLDER_ID = 'PHOTOS';
    assert.throws(() => G.sortPhotos(), /dezelfde map/);
  } finally {
    G.DriveApp.getFolderById = saved.get;
    for (const [k, v] of [['PHOTOS_FOLDER_ID', saved.p], ['EXPORT_FOLDER_ID', saved.e]]) { if (v === undefined) delete propStore[k]; else propStore[k] = v; }
    currentDoc = null;
    for (const k of Object.keys(cacheStore)) delete cacheStore[k];
  }
});

test('mapnamen: datum vooraan, oude datum weg, eigen tekst blijft, nummer blijft herkenbaar', () => {
  assert.strictEqual(G.editionFolderName_('Editie 06 · 14 mrt 2020', '2020-03-14'), '2020-03-14 · Editie 06');
  assert.strictEqual(G.editionFolderName_('2020-03-14 · Editie 06', '2020-03-14'), '2020-03-14 · Editie 06');
  assert.strictEqual(G.editionFolderName_('Editie 6 · Bowlen', '2020-03-14'), '2020-03-14 · Editie 06 · Bowlen');
  assert.strictEqual(G.editionFolderName_('Editie 24', undefined), 'Editie 24');
  assert.strictEqual(G.editionNumber_('2020-03-14 · Editie 06'), 6);
  assert.strictEqual(G.editionNumber_('Editie 06 · 14 mrt 2020'), 6);
  assert.strictEqual(G.editionNumber_('2025-03-02 · Carnaval 2025'), 0);
  assert.strictEqual(G.editionNumber_('Editie 1a'), 0);
  assert.strictEqual(G.specialFolderName_('Carnaval 2026'), '2026-02-15 · Carnaval 2026');
  assert.strictEqual(G.specialFolderName_('2025-01-01 · Nieuwjaar 2025'), '2025-01-01 · Nieuwjaar 2025');
  assert.strictEqual(G.specialFolderName_('Vakantie 2025'), null);
  assert.deepStrictEqual(plain(G.editionDates_({
    events: [{ n: 21, date: '2026-10-03' }],
    planned: [{ n: 22, when: 'Jaarwisseling 2026/2027' }, { n: 23, when: '22 mei 2027' }, { n: 24, when: '' }]
  })), { 21: '2026-10-03', 22: '2026-12-31', 23: '2027-05-22' });
});
test('renameFolders: hernoemt een keer, laat andere mappen met rust', () => {
  const fx = sortFixture(EVENTS);
  const e1 = G.extractFromGrids([EVENTS, PLANNED]).events[0];
  const subs = ['Editie 0' + e1.n + ' · 1 jan 2001', 'Carnaval 2025', 'Nieuwjaar 2020', 'Overig'].map((n, i) => fx.mkFolder('F' + i, n));
  fx.reg(fx.mkFolder('PHOTOS', "HHD foto's", [], subs));
  const saved = { get: G.DriveApp.getFolderById, p: propStore.PHOTOS_FOLDER_ID };
  G.DriveApp.getFolderById = fx.getFolderById;
  propStore.PHOTOS_FOLDER_ID = 'PHOTOS';
  try {
    assert.strictEqual(G.renameFolders(), '3 van de 3 mappen hernoemd.');
    assert.deepStrictEqual(subs.map((f) => f.getName()), [e1.date + ' · Editie 0' + e1.n, '2025-03-02 · Carnaval 2025', '2020-01-01 · Nieuwjaar 2020', 'Overig']);
    assert.strictEqual(G.renameFolders(), '0 van de 3 mappen hernoemd.');
    assert.strictEqual(G.namedFolder_('PHOTOS', 'Carnaval 2025'), subs[1], 'bestaande map met datum wordt hergebruikt');
  } finally {
    G.DriveApp.getFolderById = saved.get;
    if (saved.p === undefined) delete propStore.PHOTOS_FOLDER_ID; else propStore.PHOTOS_FOLDER_ID = saved.p;
    currentDoc = null;
    for (const k of Object.keys(cacheStore)) delete cacheStore[k];
  }
});

test('looksLikeScreenshot: cameraformaten blijven, schermen, uitsneden en kleine plaatjes niet', () => {
  for (const [w, h] of [[1536, 2048], [2048, 1536], [899, 1599], [1152, 2048], [768, 1024], [0, 0]]) assert.strictEqual(G.looksLikeScreenshot(w, h), false, w + 'x' + h);
  for (const [w, h] of [[720, 1600], [946, 2048], [1582, 1582], [512, 389], [750, 1334], [1071, 1908], [1365, 2048]]) assert.strictEqual(G.looksLikeScreenshot(w, h), true, w + 'x' + h);
});
test('pickSuspects: gifs altijd, reeksen en video nooit, eigen bestanden met rust', () => {
  const f = (name, width, height) => ({ id: name, name, width, height });
  const series = (day, n) => Array.from({ length: n }, (_, i) => f('0000010' + i + '-PHOTO-' + day + '-12-0' + i + '-00.jpg', 720, 1600));
  const picked = (files) => plain(G.pickSuspects(files)).map((x) => x.id);
  assert.deepStrictEqual(picked(series('2024-03-30', 5)), []);
  assert.strictEqual(picked(series('2024-03-30', 4)).length, 4);
  assert.deepStrictEqual(picked([
    f('00000001-GIF-2024-03-30-10-00-00.mp4', 0, 0), f('00000002-VIDEO-2024-03-30-11-00-00.mp4', 0, 0), f('groepsfoto.jpg', 720, 1600),
    f('00000003-PHOTO-2024-03-30-13-00-00.jpg', 1536, 2048), f('00000004-PHOTO-2024-03-30-14-00-00.jpg', 720, 1600), f('IMG-20240330-WA0001.jpg', 500, 500)
  ]), ['00000001-GIF-2024-03-30-10-00-00.mp4', '00000004-PHOTO-2024-03-30-14-00-00.jpg', 'IMG-20240330-WA0001.jpg']);
});
test('markSuspects en returnChecked: apart zetten, hervatten en terugzetten', () => {
  const fx = sortFixture(EVENTS);
  const shot = '00000001-PHOTO-2025-03-02-10-00-00.jpg', gif = '00000002-GIF-2025-03-02-11-00-00.mp4', real = '00000003-PHOTO-2025-03-02-12-00-00.jpg';
  const album = fx.reg(fx.mkFolder('A', '2025-03-02 · Carnaval 2025', [shot, gif, real]));
  const other = fx.reg(fx.mkFolder('B', 'Overig', ['00000009-GIF-2025-03-02-11-00-00.mp4']));
  fx.reg(fx.mkFolder('PHOTOS', "HHD foto's", [], [album, other]));
  const all = album.files.concat(other.files);
  const saved = { get: G.DriveApp.getFolderById, p: propStore.PHOTOS_FOLDER_ID, budget: G.SORT_TIME_BUDGET_SECONDS };
  G.DriveApp.getFolderById = fx.getFolderById;
  G.DriveApp.getFileById = (id) => all.find((x) => x.getId() === id);
  propStore.PHOTOS_FOLDER_ID = 'PHOTOS';
  const pending = (h) => triggers.filter((t) => t.getHandlerFunction() === h).length;
  try {
    lockState.free = true;
    assert.throws(() => G.markSuspects(), /appsscript\.json/);
    // Twee pagina's, zodat ook het bladeren getest is.
    G.Drive = { Files: { list: (o) => {
      const id = /^'(\w+)' in parents/.exec(o.q)[1], i = Number(o.pageToken || 0), x = fx.byId[id].files[i];
      return { files: x ? [{ id: x.getId(), name: x.name, imageMediaMetadata: x.name === shot ? { width: 720, height: 1600 } : x.name === real ? { width: 1536, height: 2048 } : undefined }] : [], nextPageToken: i + 1 < fx.byId[id].files.length ? String(i + 1) : undefined };
    } } };
    G.SORT_TIME_BUDGET_SECONDS = -1;
    assert.ok(/^0 bestanden.*Nog niet klaar/.test(G.markSuspects()));
    assert.strictEqual(pending('markSuspects'), 1);
    G.SORT_TIME_BUDGET_SECONDS = saved.budget;
    assert.strictEqual(G.markSuspects(), '2 bestanden verplaatst. 2025-03-02 · Carnaval 2025: 2 | Klaar.');
    assert.strictEqual(pending('markSuspects'), 0);
    assert.deepStrictEqual(names(album), [real]);
    assert.strictEqual(album.subs.length, 1, 'submap maar één keer aangemaakt');
    const sub = album.subs[0];
    assert.strictEqual(sub.getName(), 'Te controleren');
    assert.deepStrictEqual(names(sub), [shot, gif]);
    assert.strictEqual(other.files.length, 1, 'andere mappen blijven met rust');
    let trashed = 0;
    sub.setTrashed = () => { trashed++; };
    assert.strictEqual(G.returnChecked(), '2 bestanden verplaatst. 2025-03-02 · Carnaval 2025: 2 | Klaar.');
    assert.deepStrictEqual(names(album), [shot, gif, real]);
    assert.strictEqual(trashed, 1);
  } finally {
    G.DriveApp.getFolderById = saved.get;
    delete G.DriveApp.getFileById; delete G.Drive;
    G.SORT_TIME_BUDGET_SECONDS = saved.budget;
    if (saved.p === undefined) delete propStore.PHOTOS_FOLDER_ID; else propStore.PHOTOS_FOLDER_ID = saved.p;
    currentDoc = null;
  }
});

test('startPhotoCheck: lijst verplaatsen (alleen uit de fotomap) en voorbeelden in zips, met hervatten', () => {
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const fx = sortFixture(EVENTS);
  const album = fx.reg(fx.mkFolder('A', '2025-03-02 · Carnaval 2025', ['a.jpg', 'b.jpg', 'c.mp4', 'd.jpg']));
  const checkSub = fx.reg(fx.mkFolder('AC', 'Te controleren', ['e.jpg']));
  album.subs.push(checkSub);
  const root = fx.reg(fx.mkFolder('PHOTOS', "HHD foto's", [], [album]));
  const outside = fx.reg(fx.mkFolder('DOCS', 'Belasting', ['geheim.pdf']));
  const priv = fx.reg(fx.mkFolder(G.PRIVATE_FOLDER_ID, 'privé', ['verplaats-1.txt', 'notitie.txt']));
  checkSub.getParents = () => iter([album]); album.getParents = () => iter([root]); root.getParents = () => iter([]);
  outside.getParents = () => iter([]);
  const every = [album, checkSub, outside, priv].flatMap((f) => f.files);
  every.forEach((x) => { x.getParents = () => iter([x.parent]); });
  const list = priv.files[0];
  let listName = list.name;
  list.getName = () => listName; list.setName = (v) => { listName = v; };
  list.getBlob = () => ({ getDataAsString: () => 'A/1\nAC/0\nDOCS/0\nbestaatniet\n' });
  priv.getFoldersByName = (n) => iter(priv.subs.filter((f) => f.getName() === n));
  const zips = [], create = priv.createFolder;
  priv.createFolder = (n) => { const f = create(n); f.createFile = (z) => zips.push(z); return f; };
  const saved = { get: G.DriveApp.getFolderById, file: G.DriveApp.getFileById, p: propStore.PHOTOS_FOLDER_ID, size: G.PREVIEW_ZIP_BYTES, batch: G.PREVIEW_BATCH, budget: G.SORT_TIME_BUDGET_SECONDS };
  G.DriveApp.getFolderById = fx.getFolderById;
  G.DriveApp.getFileById = (id) => { const f = every.find((x) => x.getId() === id); if (!f) throw new Error('niet gevonden'); return f; };
  propStore.PHOTOS_FOLDER_ID = 'PHOTOS';
  const urls = [];
  G.ScriptApp.getOAuthToken = () => 'T';
  G.Utilities.newBlob = (data, type, name) => ({ data, name });
  G.Utilities.zip = (blobs, name) => ({ name, blobs });
  G.UrlFetchApp = { fetchAll: (rs) => rs.map((r) => {
    assert.strictEqual(r.headers.Authorization, 'Bearer T'); urls.push(r.url);
    return { getResponseCode: () => (/d\.jpg/.test(r.url) ? 404 : 200), getBlob: () => ({ setName(n) { this.name = n; return this; }, getBytes: () => [1, 2, 3] }) };
  }) };
  G.Drive = { Files: { list: (o) => ({ files: fx.byId[/^'([^']+)'/.exec(o.q)[1]].files.map((x) => ({ id: x.getId(), name: x.name, mimeType: 'image/jpeg', thumbnailLink: 'https://lh3/' + x.name + '=s220' })) }) } };
  const pending = (h) => triggers.filter((t) => t.getHandlerFunction() === h).length;
  try {
    lockState.free = true;
    G.PREVIEW_BATCH = 1; G.PREVIEW_ZIP_BYTES = 6;
    const out = G.startPhotoCheck();
    assert.ok(/^2 gevoelige bestanden naar de privémap verplaatst, 2 overgeslagen\. Voorbeelden klaargezet: 3, nog te doen: 0 van 3\. Klaar\.$/.test(out), out);
    assert.deepStrictEqual(names(priv), ['b.jpg', 'e.jpg', 'notitie.txt', 'verplaats-1.txt']);
    assert.strictEqual(listName, 'klaar-1.txt');
    assert.deepStrictEqual(names(outside), ['geheim.pdf'], 'buiten de fotomap blijft alles staan');
    assert.ok(urls.every((u) => /=s640$/.test(u)));
    assert.strictEqual(zips.length, 2);
    assert.deepStrictEqual(zips.flatMap((z) => JSON.parse(z.blobs[z.blobs.length - 1].data)).map((x) => [x.id, x.ok]), [['A/0', true], ['A/2', true], ['A/3', false]]);
    assert.strictEqual(pending('movePrivate'), 1);
    assert.strictEqual(pending('makePreviews'), 0);
    // Geen tijd: niets kwijt, plant zichzelf in, en gaat daarna verder vanaf de cursor.
    propStore.PREVIEW_CURSOR = 'A/0'; zips.length = 0; G.SORT_TIME_BUDGET_SECONDS = -1;
    assert.ok(/nog te doen: 2 van 3/.test(G.makePreviews()));
    assert.strictEqual(pending('makePreviews'), 1);
    G.SORT_TIME_BUDGET_SECONDS = saved.budget;
    assert.ok(/klaargezet: 2, nog te doen: 0/.test(G.makePreviews()));
    assert.strictEqual(pending('makePreviews'), 0);
    propStore.MOVE_PRIVATE_UNTIL = '1';
    G.movePrivate();
    assert.strictEqual(pending('movePrivate'), 0, 'stopt na 48 uur');
  } finally {
    G.DriveApp.getFolderById = saved.get; G.DriveApp.getFileById = saved.file;
    G.PREVIEW_ZIP_BYTES = saved.size; G.PREVIEW_BATCH = saved.batch; G.SORT_TIME_BUDGET_SECONDS = saved.budget;
    delete G.Drive; delete G.UrlFetchApp; delete propStore.PREVIEW_CURSOR; delete propStore.MOVE_PRIVATE_UNTIL;
    if (saved.p === undefined) delete propStore.PHOTOS_FOLDER_ID; else propStore.PHOTOS_FOLDER_ID = saved.p;
    currentDoc = null;
  }
});

test('markPhotos, unmarkPhotos en returnPrivate: labelen, hervatten, opruimen en terugzetten', () => {
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const fx = sortFixture(EVENTS);
  const n1 = '00000001-PHOTO-2025-03-02-10-00-00.jpg', n2 = '00000002-PHOTO-2025-03-02-11-00-00.jpg', n3 = '00000003-PHOTO-2025-03-02-12-00-00.jpg';
  const name = '2025-03-02 · Carnaval 2025';
  const album = fx.reg(fx.mkFolder('A', name, [n1, '[eigen] foto.jpg']));
  const sub = fx.reg(fx.mkFolder('AC', 'Te controleren', [n2]));
  album.subs.push(sub);
  const root = fx.reg(fx.mkFolder('PHOTOS', "HHD foto's", [], [album]));
  const outside = fx.reg(fx.mkFolder('DOCS', 'Belasting', ['geheim.pdf']));
  const priv = fx.reg(fx.mkFolder(G.PRIVATE_FOLDER_ID, 'privé', [n3, 'markeer-1.txt']));
  sub.getParents = () => iter([album]); album.getParents = () => iter([root]);
  [root, outside, priv].forEach((f) => { f.getParents = () => iter([]); });
  const every = [album, sub, outside, priv].flatMap((f) => f.files);
  every.forEach((x) => { x.getParents = () => iter([x.parent]); x.getName = () => x.name; x.setName = (v) => { x.name = v; }; });
  const list = every.find((x) => x.name === 'markeer-1.txt'), secret = every.find((x) => x.name === n3), ids = every.map((x) => x.getId());
  list.getBlob = () => ({ getDataAsString: () => [ids[0] + '\tKIND', ids[2] + '\tMEME', ids[3] + '\tMEME', secret.getId() + '\tNAAKT | ' + name, 'weg\tMEME', ''].join('\n') });
  priv.getFoldersByName = (n) => iter(priv.subs.filter((f) => f.getName() === n));
  const saved = { get: G.DriveApp.getFolderById, file: G.DriveApp.getFileById, p: propStore.PHOTOS_FOLDER_ID, budget: G.SORT_TIME_BUDGET_SECONDS };
  G.DriveApp.getFolderById = fx.getFolderById;
  G.DriveApp.getFileById = (id) => { const f = every.find((x) => x.getId() === id); if (!f) throw new Error('niet gevonden'); return f; };
  propStore.PHOTOS_FOLDER_ID = 'PHOTOS';
  const pending = () => triggers.filter((t) => t.getHandlerFunction() === 'markPhotos').length;
  try {
    lockState.free = true;
    G.SORT_TIME_BUDGET_SECONDS = -1;
    assert.ok(/^0 .*Nog 5 te doen/.test(G.markPhotos()));
    assert.strictEqual(pending(), 1);
    G.SORT_TIME_BUDGET_SECONDS = saved.budget;
    propStore.MARK_CURSOR = list.getId() + ':1';
    assert.strictEqual(G.markPhotos(), '2 bestanden gemarkeerd, 2 overgeslagen. Klaar.');
    assert.strictEqual(pending(), 0);
    assert.strictEqual(every[0].name, n1, 'hervat na de cursor');
    assert.strictEqual(list.name, 'klaar-markeer-1.txt');
    list.name = 'markeer-1.txt';
    assert.strictEqual(G.markPhotos(), '3 bestanden gemarkeerd, 2 overgeslagen. Klaar.');
    assert.strictEqual(every[0].name, '[KIND] ' + n1);
    assert.strictEqual(every[2].name, '[MEME] ' + n2, 'geen dubbel label');
    assert.strictEqual(secret.name, '[NAAKT | ' + name + '] ' + n3);
    assert.strictEqual(outside.files[0].name, 'geheim.pdf');
    assert.strictEqual(G.mediaDateFromName(every[0].name), '2025-03-02', 'datum blijft leesbaar');
    assert.ok(/^2 labels verwijderd\. /.test(G.unmarkPhotos()));
    assert.deepStrictEqual([every[0].name, every[1].name, every[2].name], [n1, '[eigen] foto.jpg', n2]);
    assert.ok(/aangemaakt/.test(G.returnPrivate()));
    secret.moveTo(priv.subs[0]);
    assert.strictEqual(G.returnPrivate(), '1 bestanden teruggezet, 0 blijven staan (map niet herkend).');
    assert.strictEqual(secret.parent, album);
    assert.strictEqual(secret.name, n3);
  } finally {
    G.DriveApp.getFolderById = saved.get; G.DriveApp.getFileById = saved.file; G.SORT_TIME_BUDGET_SECONDS = saved.budget;
    delete propStore.MARK_CURSOR;
    if (saved.p === undefined) delete propStore.PHOTOS_FOLDER_ID; else propStore.PHOTOS_FOLDER_ID = saved.p;
    currentDoc = null;
  }
});

console.log('\n' + passed + ' tests geslaagd' + (process.exitCode ? ', er zijn FOUTEN' : ''));
