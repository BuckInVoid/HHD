# Bronbestanden van het Apps Script

`../Code.gs` wordt uit deze bestanden gemaakt met `npm run build:script`, op volgorde van bestandsnaam. Wijzig hier, niet in `Code.gs`.

| Bestand | Wat |
|---|---|
| `00-instellingen.gs` | Vaste waarden: doc, cache, versie (`SCRIPT_BUILD`), kolomnamen |
| `10-webapp.gs` | Ingang van de web-app (`doGet`, `doPost`) en het samenstellen van het antwoord |
| `20-doc-lezen.gs` | Tabellen uit de doc halen |
| `30-tabellen.gs` | Tabellen controleren en omzetten: datums, namen, tabel Leden |
| `40-overzicht-berekenen.gs` | Cijfers en weetjes voor de tab Overzicht |
| `50-overzicht-schrijven.gs` | Tab Overzicht schrijven en de tijdtrigger (`updateOverview`, `installTrigger`) |
