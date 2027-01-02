// Data uit het document is onbetrouwbare tekst: hier gecontroleerd en opgeschoond, daarna alleen via textContent getoond.
function cleanEvents(raw: unknown): Editie[] {
  const out: Editie[] = [],
    seen = new Set<number>();
  if (!Array.isArray(raw)) return out;
  raw.forEach((r: unknown, i) => {
    const bad = (why: string) => console.warn(`HHD: editie-rij ${i} overgeslagen (${why})`, r);
    if (!isObj(r)) return bad('geen object');
    if (typeof r.n !== 'number' || !Number.isInteger(r.n) || r.n < 1) return bad('ongeldig nummer');
    if (seen.has(r.n)) return bad('dubbel nummer');
    if (typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return bad('ongeldige datum');
    const d = new Date(r.date + 'T12:00:00Z');
    if (isNaN(+d) || d.toISOString().slice(0, 10) !== r.date) return bad('ongeldige datum');
    if (!Array.isArray(r.orgs)) return bad('organisatoren ontbreken');
    const raw = str(r.type),
      known = TYPES.find(([t]) => t.toLowerCase() === raw.toLowerCase()),
      type = known ? known[0] : raw || 'Mix';
    seen.add(r.n);
    out.push({
      n: r.n,
      d,
      orgs: r.orgs.map(str).filter(Boolean),
      dag: str(r.dag),
      avond: str(r.avond),
      type,
      tk: known ? known[0] : 'Mix',
    });
  });
  return out.sort((a, b) => a.n - b.n);
}
// Video's: alleen bestanden op Google Drive. Uit de link komt alleen het id; het adres van de speler maken we zelf.
function cleanVideos(raw: unknown): Video[] {
  const out: Video[] = [];
  if (!Array.isArray(raw)) return out;
  raw.forEach((r: unknown) => {
    const m =
      isObj(r) &&
      /^https:\/\/drive\.google\.com\/(?:file\/d\/|(?:open|uc)\?(?:[^#]*&)?id=)([\w-]{10,})(?=[/?&#]|$)/.exec(str(r.url));
    if (m && !out.some((v) => v.id === m[1]!)) out.push({ id: m[1]!, title: str(r.title) || 'Video' });
  });
  return out;
}
function cleanPlanned(raw: unknown): Gepland[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r: unknown): r is Ruw & { n: number; orgs: unknown[] } => isObj(r) && typeof r.n === 'number' && Number.isFinite(r.n) && Array.isArray(r.orgs))
    .map((r) => ({ n: r.n, when: str(r.when), orgs: r.orgs.map(str).filter(Boolean), thema: str(r.thema), status: str(r.status) }))
    .sort((a, b) => a.n - b.n);
}
