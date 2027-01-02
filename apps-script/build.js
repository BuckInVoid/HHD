// Maakt apps-script/Code.gs uit de losse bestanden in apps-script/src/, op volgorde van bestandsnaam en zonder de typen: Google draait alleen JavaScript.
// Uitvoeren: npm run build:script (of node apps-script/build.js; er zijn geen pakketten voor nodig). Alleen controleren of Code.gs bij is: node apps-script/build.js --check
// Code.gs is het bestand dat in script.google.com wordt geplakt. Wijzig het niet met de hand: pas src/ aan en maak het opnieuw.
'use strict';
const fs = require('fs');
const path = require('path');
const { zonderTypen } = require('../scripts/zonder-typen');

const SRC = path.join(__dirname, 'src');
const OUT = path.join(__dirname, 'Code.gs');

function bundle() {
  const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts')).sort();
  if (!files.length) throw new Error('geen .ts-bestanden in apps-script/src/');
  return zonderTypen(files.map((f) => {
    const text = fs.readFileSync(path.join(SRC, f), 'utf8');
    if (!text.endsWith('\n')) throw new Error(`src/${f} moet eindigen op een regeleinde`);
    return text;
  }).join(''));
}

module.exports = { bundle, OUT };
if (require.main === module) {
  try {
    const text = bundle();
    if (process.argv.includes('--check')) {
      if (!fs.readFileSync(OUT).equals(Buffer.from(text, 'utf8'))) throw new Error('Code.gs loopt niet gelijk met apps-script/src/. Voer uit: npm run build:script');
      console.log('ok   Code.gs is gelijk aan apps-script/src/');
    } else {
      fs.writeFileSync(OUT, text);
      console.log('klaar: ' + path.relative(process.cwd(), OUT));
    }
  } catch (e) { console.error('FOUT: ' + e.message); process.exit(1); }
}
