# Bronbestanden van het dashboard

`../index.html` wordt uit deze bestanden gemaakt met `npm run build:dashboard`. Wijzig hier, niet in `index.html`. De pagina blijft één bestand: zo werkt hij ook door hem gewoon te openen, en laadt een telefoon nooit een mix van oude en nieuwe delen.

`pagina.html` is het geraamte. Een regel als `<!-- invoegen: css/kop.css -->` wordt vervangen door dat bestand.

| Pad | Wat |
|---|---|
| `css/` | Opmaak per onderdeel van de pagina |
| `tekeningen/` | De getekende gebouwen, heuvels, het logo en de rivier |
| `js/10-gegevens.js` | Adres van de bron en de laatst bekende stand (`FALLBACK`) |
| `js/20-soorten.js`, `25-hulp.js` | Kleuren en iconen per soort, kleine hulpfuncties |
| `js/30-controleren.js` | Controleert alles wat uit de doc komt. Niets komt ongecontroleerd op de pagina |
| `js/40-tijdlijnen.js` t/m `js/74-weetjes.js` | De onderdelen van de pagina, elk in een eigen bestand |
| `js/75-tekenen.js` | `render()`: tekent alles opnieuw uit gecontroleerde gegevens |
| `js/80-verversen.js` | Start: laatst bekende stand tonen, live gegevens ophalen, nieuwe versie herkennen |

De bestanden in `js/` worden op volgorde van naam achter elkaar gezet en delen hun namen; vandaar de nummers.
