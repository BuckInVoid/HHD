// Status in de kop
const setStatus = (t: string) => {
  $('h-status').textContent = t;
};
let shownStand = FALLBACK_STAND;
const fallbackStatus = (extra?: string) => `Laatst bekende stand (${shownStand}).` + (extra ? ' ' + extra : '');

// Laatste live antwoord, bewaard op dit toestel. Wordt bij het openen direct getoond en opnieuw gecontroleerd als elke andere invoer.
const LAST_KEY = 'hhd-laatste-stand';
const saveLast = (j: Ruw) => {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ at: Date.now(), events: j.events, planned: j.planned, videos: j.videos }));
  } catch {
    /* geen opslag: dan de ingebakken stand */
  }
};
/** Controleert ruwe gegevens. Een geplande editie die al bij de gehouden edities staat, telt niet meer mee. */
function cleanAll(raw: Ruw): Gegevens {
  const events = cleanEvents(raw.events),
    done = new Set(events.map((e) => e.n));
  return { events, planned: cleanPlanned(raw.planned).filter((p) => !done.has(p.n)), videos: cleanVideos(raw.videos) };
}
function readLast(): (Gegevens & { stand: string }) | null {
  try {
    const s: unknown = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null');
    if (!isObj(s) || typeof s.at !== 'number') return null;
    const at = new Date(s.at),
      data = cleanAll(s);
    if (!data.events.length || isNaN(+at)) return null;
    return {
      ...data,
      stand: `${at.getDate()} ${MND[at.getMonth()]} ${at.getFullYear()}, ${at.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}`,
    };
  } catch {
    return null;
  }
}
const dataKey = (x: Gegevens) => JSON.stringify([x.events.map((e) => [e.n, +e.d, e.orgs, e.dag, e.avond, e.type]), x.planned]);

async function loadLive() {
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT);
  try {
    // Eenvoudige GET zonder eigen headers: geen CORS-preflight, die Apps Script niet ondersteunt.
    const r = await fetch(DATA_URL, { cache: 'no-store', signal: ctl.signal });
    // Achter het wachtwoord (DATA_URL op de eigen site): login verlopen of wachtwoord gewijzigd. Bewaarde gegevens weg en terug naar het inlogscherm.
    if (r.status === 401 && DATA_URL.startsWith('/')) {
      try {
        localStorage.removeItem(LAST_KEY);
      } catch {
        /* geen opslag */
      }
      location.reload();
    }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j: unknown = await r.json();
    if (!isObj(j) || j.ok !== true || j.version !== 1)
      throw new Error('bron meldt fout: ' + (isObj(j) && typeof j.error === 'string' ? j.error : 'onbekend'));
    if (Array.isArray(j.warnings) && j.warnings.length) console.warn('HHD: meldingen van het overzichtsdocument', j.warnings);
    const data = cleanAll(j);
    if (!data.events.length) throw new Error('geen geldige edities');
    saveLast(j);
    return { ...data, docModified: j.docModified };
  } finally {
    clearTimeout(timer);
  }
}

// Eerst direct de laatst bekende stand, daarna live gegevens zodra die binnen zijn.
const start = (DATA_URL && readLast()) || { ...cleanAll(FALLBACK), stand: FALLBACK_STAND };
shownStand = start.stand;
render(start.events, start.planned);
setVideos(start.videos);
if (!DATA_URL) setStatus(fallbackStatus());
else {
  setStatus(fallbackStatus('Live gegevens worden opgehaald…'));
  // Ververst elke minuut en bij terugkeren naar het tabblad; tekent alleen opnieuw als de gegevens veranderd zijn.
  let lastKey = dataKey(start),
    liveOnce = false,
    busy = false;
  const refresh = () => {
    if (busy || document.hidden) return;
    busy = true;
    loadLive()
      .then((live) => {
        const key = dataKey(live);
        if (key !== lastKey) {
          render(live.events, live.planned);
          lastKey = key;
        }
        setVideos(live.videos);
        liveOnce = true;
        const hm = new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
        const dm = typeof live.docModified === 'string' ? new Date(live.docModified) : null;
        setStatus(
          `Live uit het overzichtsdocument, bijgewerkt om ${hm}.` +
            (dm && !isNaN(+dm)
              ? ` Document laatst gewijzigd op ${dm.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' })}.`
              : ''),
        );
      })
      .catch((err) => {
        console.warn('HHD: live gegevens niet beschikbaar.', err);
        if (!liveOnce) setStatus(fallbackStatus('Live gegevens niet bereikbaar.'));
      })
      .finally(() => {
        busy = false;
      });
  };
  refresh();
  setInterval(refresh, REFRESH_MS);
  document.addEventListener('visibilitychange', refresh);
}

// Nieuwe versie van de pagina online? Dan herladen, bij het openen en bij terugkeer. Anders blijft een telefoon soms lang een oude versie tonen.
async function checkVersion() {
  if (document.hidden || !location.protocol.startsWith('http')) return;
  try {
    const r = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }),
      lm = r.ok && r.headers.get('last-modified'),
      t = Date.parse(lm || '');
    if (!lm || !(t > Date.parse(document.lastModified) + 1000) || sessionStorage.getItem('hhd-versie') === lm) return;
    sessionStorage.setItem('hhd-versie', lm); // hooguit één keer per versie, dus nooit een lus
    await fetch(location.pathname, { cache: 'reload' });
    location.reload();
  } catch {
    /* geen verbinding of opslag: volgende keer */
  }
}
// Onderaan is de paginakleur water, zodat doorveren op een telefoon geen lichte rand toont.
new IntersectionObserver(([e]) => document.body.classList.toggle('onder', e!.isIntersecting)).observe(document.querySelector('footer.end')!);
checkVersion();
document.addEventListener('visibilitychange', checkVersion);
