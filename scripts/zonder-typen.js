// Maakt van TypeScript gewoon JavaScript, met wat Node zelf meebrengt (22.13 of nieuwer); er zijn geen pakketten voor nodig.
// Gebruikt door dashboard/build.js en apps-script/build.js. Typefouten vindt dit niet, dat doet npm run check:types.
'use strict';
const { stripTypeScriptTypes } = require('module');

/** Node zet spaties op de plek van elk type. Die gaan hier weg, zodat de code regel voor regel gelijk blijft aan de bron. */
function zonderTypen(ts) {
  const js = stripTypeScriptTypes(ts);
  if (js.length !== ts.length) throw new Error('typen weghalen verschoof de code');
  return js.replace(/\s+/g, (gap, at) => {
    const was = ts.slice(at, at + gap.length);
    if (was === gap) return gap;
    if (gap.includes('\n')) return gap.replace(/[^\S\n]+\n/g, '\n');
    const plakt = /[\w$]/.test(js[at - 1] || '') && /[\w$]/.test(js[at + gap.length] || '');
    return /\s$/.test(was) || js[at - 1] === '=' || plakt ? ' ' : '';
  });
}

module.exports = { zonderTypen };
