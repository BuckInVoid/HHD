// Weetjes: alleen wat de gegevens kunnen dragen. Elke functie geeft nul of meer zinnen terug.

/** Hoe vaak iemand gemiddeld organiseerde. */
function factAverage() {
  const facts: string[] = [];
  const slots = [...byOrg.values()].reduce((s, v) => s + v.length, 0);
  if (byOrg.size)
    facts.push(
      `${slots} organisatiebeurt${slots === 1 ? '' : 'en'} in totaal, gemiddeld ${(slots / byOrg.size).toFixed(1).replace('.', ',')} per persoon.`,
    );
  return facts;
}

/** De vaste dag van de week, als er één duidelijk wint. */
function factWeekday() {
  const facts: string[] = [];
  const wd = [...count(EV, (e) => e.d.getUTCDay())].sort((a, b) => b[1] - a[1]);
  if (EV.length > 2 && wd[0]![1] > 1 && (!wd[1] || wd[1][1] < wd[0]![1]))
    facts.push(
      wd[0]![1] === EV.length
        ? `Alle edities waren op ${DAG[wd[0]![0]]}.`
        : `${wd[0]![1]} van de ${EV.length} edities waren op ${DAG[wd[0]![0]]}.`,
    );
  return facts;
}

/** Tijd tussen twee edities. */
function factGaps({ minGap, medGap }: Periode) {
  const facts: string[] = [];
  if (minGap) {
    facts.push(`Snelste opvolging: ${minGap.d} dagen, tussen editie ${minGap.a.n} en ${minGap.b.n}.`);
    facts.push(`Meestal zit er rond de ${medGap} dagen tussen twee edities (de helft korter, de helft langer).`);
  }
  return facts;
}

/** Bij wie we het vaakst waren ("bij Dick"), als er één duidelijk wint. */
function factHost() {
  const facts: string[] = [];
  const hosts = new Map<string, number[]>();
  EV.forEach((e) => {
    const names = new Set([...(e.dag + ' ' + e.avond).matchAll(/(?:^|[^\p{L}])[Bb]ij\s+(\p{Lu}[\p{L}'’-]*)/gu)].map((m) => m[1]!));
    names.forEach((h) => {
      if (!hosts.has(h)) hosts.set(h, []);
      hosts.get(h)!.push(e.n);
    });
  });
  const host = [...hosts].sort((a, b) => b[1].length - a[1].length)[0];
  if (host && host[1].length >= 2 && [...hosts.values()].filter((v) => v.length === host[1].length).length === 1)
    facts.push(`Vaakst gastheer: ${host[0]}, in editie ${lijst(host[1])}.`);
  return facts;
}

/** Edities op oudjaarsdag. */
function factNewYear() {
  const facts: string[] = [];
  const nye = EV.filter((e) => e.d.getUTCMonth() === 11 && e.d.getUTCDate() === 31).map((e) => e.n);
  if (nye.length)
    facts.push(
      nye.length > 1
        ? `Oud en nieuw was ${nye.length} keer een editie: ${lijst(nye)}.`
        : `Oud en nieuw was één keer een editie: ${nye[0]}.`,
    );
  return facts;
}

/** Edities met drie organisatoren. */
function factTrio() {
  const facts: string[] = [];
  const trio = EV.filter((e) => e.orgs.length === 3).map((e) => e.n);
  if (trio.length)
    facts.push(trio.length > 1 ? `Edities met drie organisatoren: ${lijst(trio)}.` : `Editie met drie organisatoren: ${trio[0]}.`);
  return facts;
}

/** Duo's: bij drie organisatoren tellen alle combinaties. */
function factDuos() {
  const facts: string[] = [];
  const duos = (list: (Editie | Gepland)[]) => {
    const m = new Map<string, number>();
    list.forEach((e) => {
      const o = [...new Set(e.orgs)].sort();
      o.forEach((a, i) => o.slice(i + 1).forEach((b) => m.set(a + '+' + b, (m.get(a + '+' + b) || 0) + 1)));
    });
    return m;
  };
  const dn = duos(EV),
    dp = duos([...EV, ...PLANNED]),
    uniek = (m: Map<string, number>) => [...m.values()].every((v) => v === 1);
  if (dn.size > 1)
    facts.push(
      `${dn.size} verschillende duo's organiseerden samen` +
        (uniek(dn)
          ? `, geen enkel duo twee keer.` +
            (dp.size > dn.size && uniek(dp) ? ` Met de planning erbij worden het er ${dp.size}, nog steeds zonder herhaling.` : '')
          : '.'),
    );
  return facts;
}

/** Rondes: de groep van het begin = iedereen tot de eerste editie met een bekende organisator. Alleen melden dat een ronde rond is, nooit wie nog moet. */
function factRounds() {
  const facts: string[] = [];
  const start = new Set<string>();
  for (const e of EV) {
    if (e.orgs.some((o) => start.has(o))) break;
    e.orgs.forEach((o) => start.add(o));
  }
  const rond = (list: (Editie | Gepland)[]) => {
    const c = new Map([...start].map((o) => [o, 0])),
      at: number[] = [];
    list.forEach((e) => {
      e.orgs.forEach((o) => {
        if (c.has(o)) c.set(o, c.get(o)! + 1);
      });
      while (Math.min(...c.values()) > at.length) at.push(e.n);
    });
    return at;
  };
  if (start.size > 3) {
    const a = rond(EV),
      b = rond([...EV, ...PLANNED]),
      k = a.length;
    if (k > 1)
      facts.push(
        `Ronde ${k} was rond bij editie ${a[k - 1]}: alle ${start.size} organisatoren van het begin waren toen ${k} keer geweest.` +
          (b.length > k ? ` Volgens de planning is ronde ${k + 1} rond bij editie ${b[k]}.` : ''),
      );
  }
  return facts;
}

/** Jubilea: eerstvolgende 25-tal dat gepland staat en het eerstvolgende lustrum. */
function factJubilees({ d0 }: Periode) {
  const facts: string[] = [];
  const j = PLANNED.find((p) => p.n % 25 === 0);
  if (j) facts.push(`Editie ${j.n} is een jubileumeditie` + (j.orgs.length ? `, van ${lijst(j.orgs)}.` : '.'));
  const now = new Date(),
    t = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let k = 5;
  const op = () => Date.UTC(d0.getUTCFullYear() + k, d0.getUTCMonth(), d0.getUTCDate());
  while (op() < t) k += 5;
  facts.push(
    op() === t
      ? `Vandaag bestaat HHD ${k} jaar!`
      : `Op ${d0.getUTCDate()} ${MAAND[d0.getUTCMonth()]} ${d0.getUTCFullYear() + k} bestaat HHD ${k} jaar.`,
  );
  return facts;
}

const FACTS: ((p: Periode) => string[])[] = [factAverage, factWeekday, factGaps, factHost, factNewYear, factTrio, factDuos, factRounds, factJubilees];
function drawFacts(period: Periode) {
  $('facts').replaceChildren(...FACTS.flatMap((f) => f(period)).map((t) => el('li', {}, t)));
}
