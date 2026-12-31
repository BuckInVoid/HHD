# HHD achter één wachtwoord (Cloudflare Workers)

Bezoekers vullen één keer het wachtwoord van de groep in. Een cookie onthoudt het toestel, tot 400 dagen na het laatste bezoek. Gratis: 100.000 verzoeken per dag.

| Bestand | Wat |
|---|---|
| `worker.js` | Het slot: inloggen, cookie en het ophalen van de gegevens |
| `inlogscherm.js` | De pagina die iemand zonder wachtwoord ziet |
| `wrangler.jsonc` | Instellingen van de Worker |
| `build.js` | Maakt de site uit `index.html`; alleen de adressen veranderen |
| `check.js` | Controle na elke keer live zetten: dicht zonder wachtwoord, open mét |
| `oude-deuren.js` | Controle of de oude, open adressen dicht zijn: `npm run check:dicht` |

Lokaal testen: `npm ci`, daarna `npm run test:slot`.

## Aanzetten

Zolang de repo-variabele `HHD_URL` leeg is, gebeurt er niets op Cloudflare. In GitHub onder **Settings → Secrets and variables → Actions**:

| Soort | Naam | Waarde |
|---|---|---|
| Secret | `CLOUDFLARE_API_TOKEN` | API-token, sjabloon "Edit Cloudflare Workers" |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | Account-ID uit Cloudflare |
| Secret | `HHD_PASSWORD` | Het wachtwoord van de groep, minstens 12 tekens |
| Secret | `HHD_FEED_KEY` | Willekeurige sleutel, minstens 32 tekens. Dezelfde als `FEED_KEY` in het Apps Script |
| Variable | `HHD_URL` | `https://hhd.<subdomein>.workers.dev`. **Als laatste invullen: dit is de schakelaar** |

Daarna **Actions → Controles en publiceren → Run workflow** op `main`. Doe dat na elke merge opnieuw; een merge zelf zet niets live.

In het Apps Script (**Projectinstellingen → Scripteigenschappen**):

| Naam | Waarde |
|---|---|
| `FEED_KEY` | Gelijk aan `HHD_FEED_KEY` |
| `OPEN_LINK` | Weglaten zolang het oude dashboard moet werken. `nee` = de oude open data-URL is dicht |

## Beheer

- **Wachtwoord wijzigen:** `HHD_PASSWORD` aanpassen en **Run workflow**. Iedereen moet het nieuwe één keer invullen.
- **Code.gs gewijzigd:** `SCRIPT_BUILD` ophogen, plakken, opslaan, **Nieuwe versie**. De controle na het live zetten waarschuwt als het Apps Script een andere versie draait dan de repo.
- **Terugdraaien:** de PR terugdraaien in GitHub (**Revert**), mergen en Run workflow starten. Sneller: Cloudflare → Workers & Pages → `hhd` → **Deployments** → oudere versie → **Rollback**.
- **Uitzetten:** `HHD_URL` leegmaken stopt nieuwe versies. De site zelf verdwijnt pas als je de Worker in Cloudflare verwijdert.
- **Is alles dicht?** `npm run check:dicht` vraagt het oude dashboard, de repo en de open data-URL op als buitenstaander. De controle draait ook na elke keer live zetten en meldt wat nog open is.
- **Repo privé:** GitHub Pages stopt dan (GitHub Free) en de pipeline slaat die stap vanzelf over. Doe dit pas als het nieuwe adres werkt.
