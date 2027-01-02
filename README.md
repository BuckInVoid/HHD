# HHD

Dashboard van de vriendengroep: alle edities sinds 2018, wie organiseerde, wat we deden en wat er komt.

- Live: <https://buckinvoid.github.io/HHD/>
- Bron van alle gegevens: de Google Doc "Overzicht evenementen". Het dashboard toont alleen; wijzigen doe je in de doc.

## Hoe het werkt

```
             Google Doc (privé)
          tab Gegevens: 4 tabellen
                       │
                       ▼
        Apps Script web-app  (apps-script/Code.gs)
         - geeft de tabellen als JSON
         - vult elke 10 minuten de tab Overzicht in de doc
                       │
          ┌────────────┴─────────────┐
          ▼                          ▼
 GitHub Pages (open)        Cloudflare Worker (achter wachtwoord, zie cloudflare/)
 index.html haalt de        cloudflare/worker.js toont het inlogscherm en
 JSON rechtstreeks op       haalt de JSON op met een sleutel
```

Het dashboard is één statische pagina zonder server. Lukt het ophalen niet, dan toont de pagina de laatst opgehaalde stand uit de browser, en anders de ingebakken stand (`FALLBACK` in `dashboard/ts/10-gegevens.ts`).

## Wat staat waar

| Pad | Wat |
|---|---|
| `dashboard/` | Het dashboard in losse bestanden: opmaak, tekeningen en script (TypeScript), met [uitleg](dashboard/README.md) |
| `index.html` | Hetzelfde samengevoegd tot één pagina; die gaat live. Niet met de hand wijzigen |
| `icon.png`, `og.jpg`, `robots.txt` | Pictogram, plaatje voor de linkvoorvertoning, zoekmachines weren |
| `apps-script/src/` | Het script dat in script.google.com draait, in losse bestanden per onderwerp (TypeScript) |
| `apps-script/Code.gs` | Dezelfde code samengevoegd tot één bestand om te plakken. Niet met de hand wijzigen |
| `apps-script/` (overig) | [Installatie-uitleg](apps-script/README.md), tests en `build.js` dat `Code.gs` maakt |
| `cloudflare/` | Het wachtwoordslot, met [uitleg](cloudflare/README.md) |
| `scripts/zonder-typen.js` | Haalt de typen uit het TypeScript; gebruikt bij het maken van `index.html` en `Code.gs` |
| `tests/` | Tests die het dashboard en het slot in een echte browser draaien |
| `.github/workflows/ci.yml` | Controles bij het label `controle`, en live zetten met Run workflow op `main` |

## Wijzigen en live zetten

1. Maak een branch en een pull request. Zet het label `controle` erop als hij af is: dan draaien de controles.
2. Start na de merge **Actions → Controles en publiceren → Run workflow** op `main`. Het dashboard gaat alleen live als alle controles groen zijn. Is het wachtwoordslot aangezet, dan gaat die versie mee.
3. **Dashboard gewijzigd?** Werk in `dashboard/` en voer `npm run build:dashboard` uit; dat maakt `index.html` opnieuw. De controles falen als die twee niet gelijk lopen.
4. **Uitzondering: het Apps Script.** Dat gaat niet vanzelf live. Wijzig de bestanden in `apps-script/src/`, hoog `SCRIPT_BUILD` op (in `00-instellingen.ts`) en voer `npm run build:script` uit. Plak daarna `apps-script/Code.gs` in script.google.com en maak een nieuwe versie van de implementatie. De controles falen als `Code.gs` niet gelijk loopt met `src/`. Zie [apps-script/README.md](apps-script/README.md).

Terugdraaien: de PR terugdraaien in GitHub (**Revert**), mergen en Run workflow starten.

## Lokaal draaien

Nodig: Node.js 22.13 of nieuwer.

```
npm ci                               # pakketten, versies uit package-lock.json
npx playwright install chromium      # eenmalig: de browser voor de tests
npm test                             # alle tests
npm run lint                         # codecontrole
npm run check:types                  # typecontrole van dashboard en Apps Script
```

Losse onderdelen: `npm run test:script`, `npm run test:dashboard`, `npm run test:slot`. Het dashboard zelf bekijk je door `index.html` in een browser te openen.

## Afspraken

- De Google Doc is de enige bron en blijft privé. In deze repo komen geen wachtwoorden of sleutels; die staan als secret in GitHub en als scripteigenschap in het Apps Script.
- Dezelfde waarde staat op een paar plekken (zoals het adres van het Apps Script). De tests bewaken dat ze gelijk blijven.
- Tekst uit de doc is onbetrouwbaar: het dashboard controleert hem en toont hem alleen als platte tekst, nooit als HTML.
- Commentaar en teksten zijn Nederlands.
