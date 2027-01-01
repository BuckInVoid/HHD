// Zijn de oude, open adressen dicht? Het slot helpt pas echt als dat zo is.
// Uitvoeren: npm run check:dicht (exitcode 0 = alles dicht). Draait ook na elke keer live zetten (ci.yml), maar houdt daar niets tegen.
'use strict';
const fs = require('fs');
const path = require('path');

const FEED = fs.readFileSync(path.join(__dirname, 'wrangler.jsonc'), 'utf8').match(/"FEED_URL": "([^"]+)"/)[1];
const get = (url) => fetch(url, { signal: AbortSignal.timeout(20000) });
// 404 = weg; 200 = nog te zien; de rest zegt niets zeker.
const visible = async (url) => { const { status } = await get(url); return status === 404 ? 'dicht' : status === 200 ? 'open' : 'onbekend'; };

const DOORS = {
  bron: { what: 'gegevens zonder sleutel bij het Apps Script', fix: 'zet scripteigenschap OPEN_LINK op nee' },
  site: { what: 'oude dashboard op GitHub Pages', fix: 'maak de repo privé' },
  repo: { what: 'repo op GitHub', fix: 'maak de repo privé' }
};

/** Geeft {bron, site, repo}, elk 'open', 'dicht' of 'onbekend'. Vraagt alles zonder inloggegevens op, zoals een buitenstaander. */
async function oldDoors({ feed = FEED, site = 'https://buckinvoid.github.io/HHD/', repo = 'https://github.com/BuckInVoid/HHD' } = {}) {
  const checks = {
    bron: async () => { const j = await (await get(feed)).json(); return j.ok === true ? 'open' : j.error === 'geen toegang' ? 'dicht' : 'onbekend'; },
    site: () => visible(site),
    repo: () => visible(repo)
  };
  const states = await Promise.all(Object.values(checks).map((f) => f().catch(() => 'onbekend')));
  return Object.fromEntries(Object.keys(checks).map((k, i) => [k, states[i]]));
}

/** Toont de stand. Zolang de repo openbaar is, is de overstap nog bezig: dan een opmerking, daarna een waarschuwing. Geeft true als alles dicht is. */
function report(states, log = console.log) {
  const level = states.repo === 'dicht' ? 'warning' : 'notice';
  for (const [k, { what, fix }] of Object.entries(DOORS)) {
    if (states[k] === 'dicht') log(`ok   dicht: ${what}`);
    else if (states[k] === 'open') log(`::${level}::Nog open: ${what}. Zo gaat het dicht: ${fix}.`);
    else log(`::${level}::Niet te controleren: ${what}.`);
  }
  return Object.values(states).every((s) => s === 'dicht');
}

module.exports = { oldDoors, report };
if (require.main === module) oldDoors().then((s) => { process.exitCode = report(s) ? 0 : 1; });
