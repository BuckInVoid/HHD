# Bronbestanden van het Apps Script

`../Code.gs` wordt uit deze bestanden gemaakt met `npm run build:script`, op volgorde van bestandsnaam. Wijzig hier, niet in `Code.gs`.

| Bestand | Wat |
|---|---|
| `00-instellingen.gs` | Vaste waarden: doc, fotomap, cache, versie (`SCRIPT_BUILD`), kolomnamen |
| `10-webapp.gs` | Ingang van de web-app (`doGet`, `doPost`) en het samenstellen van het antwoord |
| `15-fotolinks.gs` | Per editie de link naar de fotomap, uit de cache |
| `20-doc-lezen.gs` | Tabellen uit de doc halen |
| `30-tabellen.gs` | Tabellen controleren en omzetten: datums, namen, tabel Leden |
| `40-overzicht-berekenen.gs` | Cijfers en weetjes voor de tab Overzicht |
| `50-overzicht-schrijven.gs` | Tab Overzicht schrijven en de tijdtrigger (`updateOverview`, `installTrigger`) |
| `60-fotos-sorteren.gs` | Eenmalig: WhatsApp-export in editiemappen zetten (`sortPhotos`, `renameFolders`) |
| `70-fotos-voorselectie.gs` | Eenmalig: vermoedelijke memes en screenshots apart (`markSuspects`, `returnChecked`) |
| `80-fotocontrole.gs` | Eenmalig: voorbeelden maken en gevoelige foto's weghalen (`makePreviews`, `movePrivate`) |
| `90-fotos-markeren.gs` | Eenmalig: foto's labelen en terugzetten (`markPhotos`, `unmarkPhotos`, `returnPrivate`) |

De bestanden 00 t/m 50 zijn de koppeling tussen doc en dashboard. De bestanden 60 t/m 90 zijn hulpmiddelen voor het opruimen van de foto's; ze worden alleen met de hand gestart vanuit de editor.
