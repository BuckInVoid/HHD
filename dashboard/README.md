# Bronbestanden van het dashboard

`../index.html` wordt uit deze bestanden gemaakt met `npm run build:dashboard`. Wijzig hier, niet in `index.html`. De pagina blijft één bestand: zo werkt hij ook door hem gewoon te openen, en laadt een telefoon nooit een mix van oude en nieuwe delen.

`pagina.html` is het geraamte. Een regel als `<!-- invoegen: css/kop.css -->` wordt vervangen door dat bestand.

| Pad | Wat |
|---|---|
| `css/` | Opmaak per onderdeel van de pagina |
| `tekeningen/` | De getekende gebouwen, heuvels, het logo en de rivier |
| `typen.d.ts` | Vormen van de gegevens en alle id's op de pagina. Alleen voor de typecontrole |
| `ts/10-gegevens.ts` | Adres van de bron en de laatst bekende stand (`FALLBACK`) |
| `ts/20-soorten.ts`, `25-hulp.ts` | Kleuren en iconen per soort, kleine hulpfuncties |
| `ts/30-controleren.ts` | Controleert alles wat uit de doc komt. Niets komt ongecontroleerd op de pagina |
| `ts/40-tijdlijnen.ts` t/m `ts/74-weetjes.ts` | De onderdelen van de pagina, elk in een eigen bestand |
| `ts/75-tekenen.ts` | `render()`: tekent alles opnieuw uit gecontroleerde gegevens |
| `ts/80-verversen.ts` | Start: laatst bekende stand tonen, live gegevens ophalen, nieuwe versie herkennen |

De bestanden in `ts/` worden op volgorde van naam achter elkaar gezet en delen hun namen; vandaar de nummers.

## TypeScript

- `npm run check:types` vindt typefouten. Het bouwen zelf haalt de typen alleen weg en controleert niets.
- Gegevens van buiten zijn `unknown` tot `ts/30-controleren.ts` ze heeft gecontroleerd; daarna hebben ze een vaste vorm (`Editie`, `Gepland`, `Video`).
- Een nieuw `id` in `pagina.html` zet je ook in `PaginaDelen` in `typen.d.ts`.
