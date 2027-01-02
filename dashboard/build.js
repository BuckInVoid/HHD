// Maakt index.html uit de losse bestanden in deze map. Uitvoeren: npm run build:dashboard (er zijn geen pakketten voor nodig).
// Alleen controleren of index.html bij is: node dashboard/build.js --check
// Wijzig index.html niet met de hand: pas de bestanden hier aan en maak het opnieuw.
'use strict';
const fs = require('fs');
const path = require('path');
const { zonderTypen } = require('../scripts/zonder-typen');

const OUT = path.join(__dirname, '..', 'index.html');

function read(file) {
  const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
  if (!text.endsWith('\n')) throw new Error(`dashboard/${file} moet eindigen op een regeleinde`);
  return text;
}

/** Vervangt elke regel <!-- invoegen: pad --> door dat bestand; "map/*.ts" is alles in die map, op volgorde van naam. Van TypeScript gaan de typen eraf. */
function bundle() {
  return read('pagina.html').replace(/^<!-- invoegen: (\S+) -->\n/gm, (_, ref) => {
    const [dir, ext] = ref.split('/*');
    if (!ext) return read(ref);
    const files = fs.readdirSync(path.join(__dirname, dir)).filter((f) => f.endsWith(ext)).sort();
    if (!files.length) throw new Error(`geen bestanden voor ${ref}`);
    const text = files.map((f) => read(`${dir}/${f}`)).join('');
    return ext === '.ts' ? zonderTypen(text) : text;
  });
}

module.exports = { bundle, OUT };
if (require.main === module) {
  try {
    const text = bundle();
    if (process.argv.includes('--check')) {
      if (!fs.readFileSync(OUT).equals(Buffer.from(text, 'utf8'))) throw new Error('index.html loopt niet gelijk met dashboard/. Voer uit: npm run build:dashboard');
      console.log('ok   index.html is gelijk aan dashboard/');
    } else {
      fs.writeFileSync(OUT, text);
      console.log('klaar: ' + path.relative(process.cwd(), OUT));
    }
  } catch (e) { console.error('FOUT: ' + e.message); process.exit(1); }
}
