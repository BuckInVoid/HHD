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
function makeTab(grids, children) {
  return {
    asDocumentTab: () => ({ getBody: () => makeBody(grids) }),
    getChildTabs: () => children || []
  };
}

let currentDoc = null;
let opened = [];
const cacheStore = {};
const sandbox = {
  console,
  DocumentApp: { openById: (id) => { opened.push(id); if (!currentDoc) throw new Error('nope'); return currentDoc; } },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (s) => ({ body: s, mime: null, setMimeType(m) { this.mime = m; return this; } })
  },
  CacheService: { getScriptCache: () => ({ get: (k) => cacheStore[k] || null, put: (k, v) => { cacheStore[k] = v; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
  DriveApp: { getFileById: () => { throw new Error('mag niet aangeroepen worden'); } }
};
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
  assert.deepStrictEqual(Object.keys(j), ['ok', 'version', 'generated', 'docModified', 'events', 'planned', 'warnings']);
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

console.log('\n' + passed + ' tests geslaagd' + (process.exitCode ? ', er zijn FOUTEN' : ''));
