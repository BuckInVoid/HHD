# Bronbestanden van het Apps Script

`../Code.gs` wordt uit deze bestanden gemaakt met `npm run build:script`, op volgorde van bestandsnaam. Wijzig hier, niet in `Code.gs`.

De bestanden zijn TypeScript; Google draait JavaScript, dus in `Code.gs` staan geen typen. Een wijziging aan alleen typen verandert `Code.gs` niet en hoef je dus niet te plakken. Vormen van de gegevens: `../typen.d.ts`. Controleren: `npm run check:types`.

| Bestand | Wat |
|---|---|
| `00-instellingen.ts` | Vaste waarden: doc, cache, versie (`SCRIPT_BUILD`), kolomnamen |
| `10-webapp.ts` | Ingang van de web-app (`doGet`, `doPost`) en het samenstellen van het antwoord |
| `20-doc-lezen.ts` | Tabellen uit de doc halen |
| `30-tabellen.ts` | Tabellen controleren en omzetten: datums, namen, tabel Leden |
| `40-overzicht-berekenen.ts` | Cijfers en weetjes voor de tab Overzicht |
| `50-overzicht-schrijven.ts` | Tab Overzicht schrijven en de tijdtrigger (`updateOverview`, `installTrigger`) |
