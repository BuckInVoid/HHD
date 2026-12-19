# Doc → dashboard (Google Apps Script)

Dit script leest twee tabellen uit de Google Doc **"Overzicht evenementen"** en geeft ze als data aan het dashboard (`index.html`). De doc is de enige bron: wat in de tabellen staat, verschijnt binnen ongeveer 15 seconden op het dashboard (na verversen van de pagina).

## Wat is openbaar en wat niet?

- **De doc blijft privé.** Het delen van de doc verandert niet.
- Het script draait onder jouw account en geeft **alleen** de inhoud van de tabellen *Alle evenementen* en *Geplande edities* terug. Andere tekst, kerncijfers, ranglijsten en de tab *Grafieken* worden niet meegestuurd.
- **Wie de web-app-URL heeft, kan die twee tabellen lezen.** Het dashboard gebruikt die URL, dus iedereen die het dashboard kan openen, kan ze ook zien. Zet in die twee tabellen dus niets wat niet openbaar mag.

## Eenmalig installeren (ongeveer 10 minuten)

Doe dit met het Google-account dat **eigenaar** is van de doc (of in elk geval leesrechten heeft).

1. Ga naar <https://script.google.com> en klik op **Nieuw project**.
2. Geef het project een naam (linksboven op "Naamloos project" klikken), bijvoorbeeld `HHD dashboard-data`.
3. Klik links op **Code.gs**, verwijder alles wat er staat en plak de volledige inhoud van [`Code.gs`](Code.gs) uit deze map. Klik op het diskette-icoon (Opslaan).
4. Klik links op het tandwiel **Projectinstellingen** en zet een vinkje bij **"Manifestbestand 'appsscript.json' weergeven in editor"**.
5. Ga terug naar **Editor** (het `<>`-icoon). Klik op **appsscript.json**, vervang de inhoud door die van [`appsscript.json`](appsscript.json) en sla op.
6. Klik rechtsboven op **Implementeren → Nieuwe implementatie**.
   - Klik bij "Type selecteren" op het tandwiel en kies **Web-app**.
   - Beschrijving: bijvoorbeeld `v1`.
   - **Uitvoeren als:** *Ik (jouw e-mailadres)*.
   - **Wie heeft toegang:** *Iedereen*.
   - Klik op **Implementeren**.
7. Google vraagt om **toegang te autoriseren**. Kies je account. Krijg je de melding "Google heeft deze app niet geverifieerd", klik dan op **Geavanceerd → Ga naar HHD dashboard-data (onveilig)**. Dat is normaal voor eigen scripts. Klik daarna op **Toestaan**.
   - Het script vraagt alleen toegang tot **Google Docs**. Google noemt dat "documenten bekijken, bewerken, maken en verwijderen", maar het script leest alleen deze ene doc en schrijft niets.
8. Kopieer de **Web-app-URL** (die eindigt op `/exec`).

## Testen

Plak de URL in je browser. Je ziet dan tekst die begint met:

```
{"ok":true,"version":1,"generated":"...","docModified":null,"events":[{"n":1,"date":"2018-11-10",...
```

- Bij `"ok":false` staat in `"error"` wat er mis is (bijvoorbeeld dat een koprij is gewijzigd).
- Onder `"warnings"` staan rijen die niet gelezen konden worden, bijvoorbeeld een onbekende datum. Die rijen worden overgeslagen, de rest werkt gewoon. "Rij 3" betekent: de derde rij onder de koprij.

## URL in het dashboard zetten

Geef de `/exec`-URL door aan degene die het dashboard beheert. Die zet de URL in `index.html` bij `DATA_URL`. Dat hoeft maar één keer.

## Na een wijziging in de code: nieuwe versie, dezelfde URL

Voor het aanpassen van de **doc** hoef je niets te doen. Dit is alleen nodig als je **Code.gs** zelf wijzigt:

1. **Implementeren → Implementaties beheren**.
2. Klik bij je web-app op het potlood (**Bewerken**).
3. Kies bij **Versie** de optie **Nieuwe versie** en klik op **Implementeren**.

Zo blijft de URL gelijk. Kies **niet** opnieuw "Nieuwe implementatie", want dan krijg je een nieuwe URL en moet `index.html` ook worden aangepast.

## Regels voor de groep (bij het bewerken van de doc)

- **Koprijen en kolomnamen niet wijzigen.** Het script herkent de tabellen aan hun koprij:
  - *Alle evenementen*: `#` | `Datum` | `Organisatoren` | `Overdag` | `'s Avonds` | `Type`
  - *Geplande edities*: `#` | `Wanneer` | `Organisatoren` | `Thema` | `Status`
  Kolommen van plek wisselen mag wel. Hernoemen niet.
- **Nieuwe editie = een nieuwe rij** in de tabel, met een eigen nummer in de kolom `#`.
- **Editie gehouden?** Verwijder de rij uit *Geplande edities* en voeg hem toe aan *Alle evenementen*, met een echte datum.
- **Datum** schrijf je zo: `10 nov 2018`, `10 november 2018` of `21-4-2019`.
- **Organisatoren** scheid je met komma's: `Youp, Renee`. "en", "&" en "+" werken ook.
- Een lege cel of een streepje (`–`) betekent "niets ingevuld".
- Laat *Status* leeg, dan geldt **Gepland**.

## Voor beheerders

- `DOC_ID` staat bovenaan `Code.gs`. Je kunt het ook overschrijven via **Projectinstellingen → Scripteigenschappen** met de sleutel `DOC_ID`.
- `CACHE_SECONDS` (standaard 15) bepaalt hoe lang een antwoord wordt hergebruikt. Dat spaart quotum.
- **Rechten (scopes):** alleen `https://www.googleapis.com/auth/documents`. De variant `documents.readonly` zou mooier zijn, maar `DocumentApp.openById` accepteert volgens de documentatie van Google alleen de volledige `documents`-scope. Wil je het toch proberen: zet `documents.readonly` in `appsscript.json`. Geeft de URL dan een autorisatiefout, zet de scope terug.
- **`docModified` is altijd `null`.** De wijzigingsdatum van de doc ophalen vraagt een extra Drive-recht (`drive.readonly`). Dat staat bewust uit. Wil je het wel: zet `USE_DRIVE_MODIFIED = true` en voeg `https://www.googleapis.com/auth/drive.readonly` toe aan `oauthScopes`. Daarna opnieuw autoriseren en een nieuwe versie implementeren.
- Lokaal testen van de parsers: `node apps-script/test.js`.

## Goed om te weten

- Het doc-ID staat in `Code.gs` en dus in de publieke repo. Dat is geen lek zolang de doc privé blijft. Zet de doc nooit op "Iedereen met de link". Wil je het ID ook uit de repo houden, zet het dan als Script Property `DOC_ID` en maak de constante leeg.
- Gebruik je een Google Workspace-account (werk of school), dan kan de beheerder toegang "Iedereen" blokkeren. De URL geeft dan een inlogpagina en het dashboard toont de laatst bekende stand. Deploy in dat geval met een persoonlijk Google-account dat bewerkrechten op de doc heeft.
- Het dashboard haalt de gegevens elke minuut opnieuw op en zodra je terugkeert naar het tabblad. Een wijziging in de doc staat er dus binnen ongeveer een minuut.
