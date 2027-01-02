// Eenmalig: soortfilters, legenda, resize en export (gebruiken altijd de actuele gegevens).
(() => {
  const f = $('filters');
  ([['Alles', ''], ...TYPES.map(([t]) => [t, t])] as [string, Soort | ''][]).forEach(([l, t]) =>
    f.append(
      el(
        'button',
        {
          class: 'fbtn',
          type: 'button',
          'data-type': t,
          onclick() {
            state.type = t || null;
            if (!t) state.org = null;
            renderList();
          },
        },
        ...(t ? [typeIcon(t)] : []),
        l,
      ),
    ),
  );
  f.append(
    el(
      'button',
      {
        class: 'fbtn',
        type: 'button',
        id: 'clear-org',
        onclick() {
          state.org = null;
          renderList();
        },
      },
      'Organisatorfilter wissen',
    ),
  );
  TYPES.forEach(([t]) =>
    (['legend', 'legend2'] as const).forEach((id) =>
      $(id).append(
        el(
          'span',
          {},
          el(
            'i',
            { class: 'dot ico', style: `background:${TC[t]}` },
            (() => {
              const v = svg('svg', { viewBox: '0 0 12 12', width: 10, height: 10, 'aria-hidden': 'true' });
              v.append(iconG(t, 6, 6, 12));
              return v;
            })(),
          ),
          t,
        ),
      ),
    ),
  );
})();
// Telefoon: alleen "Wanneer" staat open, de rest klapt open na een tik. Breed scherm: alles open.
{
  const wide = matchMedia('(min-width:900px)'),
    folds = [...document.querySelectorAll<HTMLDetailsElement>('.fold')];
  const set = () =>
    folds.forEach((f) => {
      f.open = wide.matches || 'open' in f.dataset;
      f.querySelector('summary')!.tabIndex = wide.matches ? -1 : 0;
    });
  set();
  wide.addEventListener('change', set);
  $('hcard').addEventListener('toggle', () => drawTimeline());
}
// Weetjes: met twee kolommen onderaan rechts, waar ruimte over is; anders direct onder de lijst. Video altijd als laatste.
{
  const two = matchMedia('(min-width:1280px)'),
    put = () => {
      document.querySelector(two.matches ? '.colR' : '.colL')!.append($('factcard'));
      $('vcard').parentElement!.append($('vcard'));
    };
  put();
  two.addEventListener('change', put);
}
addEventListener('resize', () => {
  drawTimeline();
  drawVTimeline();
});
addEventListener('claude:export', (e) =>
  e.detail.setRows(
    '#list',
    EV.map((x) => ({
      '#': String(x.n),
      Datum: fmt(x.d),
      Organisatoren: x.orgs.join(', '),
      Overdag: x.dag,
      "'s Avonds": x.avond,
      Soort: x.type,
    })),
  ),
);
