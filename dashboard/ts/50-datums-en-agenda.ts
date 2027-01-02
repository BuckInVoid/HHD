// Volgende editie: "Wanneer" is vrije tekst in de doc. Herkent een datum, oud en nieuw of een maand; anders alleen de tekst.
function parseWhen(t: string): Wanneer | null {
  t = (t || '').toLowerCase().trim();
  if (!t) return null;
  let m: RegExpMatchArray | null;
  const mk = (y: number, mo: number, d: number) => {
    const x = new Date(Date.UTC(y, mo, d));
    return x.getUTCMonth() === mo && x.getUTCDate() === d ? x : null;
  };
  if ((m = t.match(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/))) return { d: mk(+m[1]!, +m[2]! - 1, +m[3]!), exact: true };
  if ((m = t.match(/(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/)))
    return { d: mk(m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!, +m[2]! - 1, +m[1]!), exact: true };
  const mi = (s: string) => (s.startsWith('mrt') ? 2 : s.length < 3 ? -1 : MAAND.findIndex((x) => x.startsWith(s.slice(0, 3))));
  if ((m = t.match(/(?<!\d)(\d{1,2})(?:\s*(?:-|–|t\/m|tot|en)\s*\d{1,2})?\s+([a-z]+)\.?\s+(\d{4})/)) && mi(m[2]!) >= 0)
    return { d: mk(+m[3]!, mi(m[2]!), +m[1]!), exact: true };
  if (/jaarwisseling|oud\s*(en|&)\s*nieuw|oudjaar/.test(t) && (m = t.match(/\d{4}/))) return { d: mk(+m[0], 11, 31), exact: true };
  if (/nieuwjaar/.test(t) && (m = t.match(/\d{4}/))) return { d: mk(+m[0] - 1, 11, 31), exact: true };
  if ((m = t.match(/([a-z]+)\.?\s+(\d{4})/)) && mi(m[1]!) >= 0) return { d: mk(+m[2]!, mi(m[1]!), 1), exact: false };
  return null;
}
// Agenda-bestand (.ics) voor een geplande editie: hele dag, bij "22-24 mei 2027" meerdere dagen.
const icsDay = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');
function icsFor(p: Gepland, d: Date) {
  const esc = (t: string) => t.replace(/[\\;,]/g, '\\$&').replace(/\s+/g, ' ');
  // Regels mogen hooguit 75 bytes zijn; langere gaan verder op een regel die met een spatie begint.
  const fold = (l: string) => {
    let out = '',
      n = 0;
    for (const c of l) {
      const b = new TextEncoder().encode(c).length;
      if (n + b > 74) {
        out += '\r\n ';
        n = 1;
      }
      out += c;
      n += b;
    }
    return out;
  };
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HHD//Dashboard//NL',
    'BEGIN:VEVENT',
    `UID:hhd-editie-${p.n}@buckinvoid.github.io`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART;VALUE=DATE:${icsDay(d)}`,
    `DTEND;VALUE=DATE:${icsDay(calEnd(p, d))}`,
    'SUMMARY:' + esc(calTitle(p)),
    'DESCRIPTION:' + esc(CAL_NOTE),
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n');
}
// Google Agenda-link met dezelfde gegevens. Op Android opent die de app direct met de afspraak ingevuld (alleen "render" doet dat, "eventedit" niet).
const CAL_NOTE = 'Kijk op het dashboard of de datum nog klopt: https://buckinvoid.github.io/HHD/';
const calTitle = (p: Gepland) => `HHD editie ${p.n}` + (p.orgs.length ? ` · ${p.orgs.join(' + ')}` : '');
const calEnd = (p: Gepland, d: Date) => new Date(+d + (1 + extraDays(p, d)) * 864e5);
const googleCal = (p: Gepland, d: Date) =>
  'https://calendar.google.com/calendar/render?' +
  new URLSearchParams({
    action: 'TEMPLATE',
    text: calTitle(p),
    dates: `${icsDay(d)}/${icsDay(calEnd(p, d))}`,
    details: CAL_NOTE,
    crm: 'AVAILABLE',
  });
// Een website kan niet zien welke agenda-app iemand gebruikt, alleen of het een Android-toestel is.
const isAndroid = /Android/i.test(navigator.userAgent);
let calPick: Afspraak | null = null;
// Als app op het beginscherm van een iPhone doet een download vaak niets; daar openen we het deelmenu met het bestand.
const standalone = () => navigator.standalone === true || matchMedia('(display-mode:standalone)').matches;
function addToCal(x: Afspraak): void {
  if (!isAndroid) return void saveIcs(x);
  const a = el('a', { href: googleCal(x.p, x.d), target: '_blank', rel: 'noopener' });
  document.body.append(a);
  a.click();
  a.remove();
  document.querySelector('.calnote')?.remove();
  const note = el(
    'div',
    { class: 'calnote', role: 'status' },
    el('span', {}, 'Geen Google Agenda?'),
    el(
      'button',
      {
        class: 'dl',
        type: 'button',
        onclick() {
          note.remove();
          saveIcs(x);
        },
      },
      'Download bestand',
    ),
    el(
      'button',
      {
        type: 'button',
        'aria-label': 'Melding sluiten',
        onclick() {
          note.remove();
        },
      },
      '✕',
    ),
  );
  document.body.append(note);
}
async function saveIcs({ p, d }: Afspraak) {
  const name = `hhd-editie-${p.n}.ics`,
    file = new File([icsFor(p, d)], name, { type: 'text/calendar' });
  if (standalone() && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const u = URL.createObjectURL(file),
    a = el('a', { href: u, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 6e4);
}
$('hero-cal').addEventListener('click', () => {
  if (calPick) addToCal(calPick);
});
