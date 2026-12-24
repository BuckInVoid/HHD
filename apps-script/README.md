# Doc → dashboard (Google Apps Script)

Dit script leest twee tabellen uit de Google Doc **"Overzicht evenementen"** en geeft ze als data aan het dashboard (`index.html`). De doc is de enige bron: wat in de tabellen staat, verschijnt binnen ongeveer 15 seconden op het dashboard (na verversen van de pagina).

Daarnaast houdt het script in de doc zelf een **overzicht** bij (kerncijfers, wie is aan de beurt, ranglijst, edities per jaar, weetjes).

## Tab Gegevens en tab Overzicht

- **Tab "Gegevens"**: hier bewerkt de groep de twee brontabellen *Alle evenementen* en *Geplande edities*. Dit is de enige plek om iets te veranderen.
- **Tab "Overzicht"**: wordt door het script gevuld. **Niet handmatig aanpassen**: alles in deze tab wordt bij de volgende wijziging in Gegevens overschreven. Het script leest deze tab nooit als bron.
- De tab moet precies **Overzicht** heten. Het script maakt zelf geen tabs aan; ontbreekt de tab, dan staat er een foutmelding bij **Uitvoeringen** in de editor.
- Elke 10 minuten kijkt het script of de brontabellen veranderd zijn. Alleen dan wordt het overzicht opnieuw geschreven. Een wijziging staat er dus binnen ongeveer 10 minuten.

## Tabel Leden (namen op één plek)

- In tab Gegevens staat een tabel **Leden** met de kolommen **Naam** en **Ook geschreven als**.
- Het script zet elke schrijfwijze bij Organisatoren om naar de officiële naam uit kolom Naam. Dat gebeurt in het dashboard en in tab Overzicht. Verschillen in alleen hoofdletters of accenten (Renee, Reneé, RENÉE) herkent het zelf. Andere varianten, zoals René met een letter minder, zet je bij *Ook geschreven als*, gescheiden door komma's.
- **Naam veranderen:** pas hem aan in Leden en zet de oude naam bij *Ook geschreven als*.
- **Nieuw lid:** voeg een rij toe.
- Staat een organisator niet in Leden, dan blijft de naam staan zoals hij is getypt. Het script meldt dat in `warnings` (zie Testen).
- Namen in vrije tekst, zoals "bij Renée" bij Overdag of 's Avonds, worden niet omgezet.

## Wat is openbaar en wat niet?

- **De doc blijft privé.** Het delen van de doc verandert niet.
- Het script draait onder jouw account en geeft **alleen** de inhoud van de tabellen *Alle evenementen* en *Geplande edities* terug. Andere tekst, de tab *Overzicht* en de tab *Grafieken* worden niet meegestuurd.
- **Wie de web-app-URL heeft, kan die twee tabellen lezen.** Het dashboard gebruikt die URL, dus iedereen die het dashboard kan openen, kan ze ook zien. Zet in die twee tabellen dus niets wat niet openbaar mag.
- **Dichtzetten kan.** Met scripteigenschap `FEED_KEY` geeft het script de gegevens ook aan het afgeschermde dashboard. Staat `OPEN_LINK` op `nee`, dan werkt alleen die weg nog. Zie [cloudflare/README.md](../cloudflare/README.md).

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
   - Het script vraagt toegang tot **Google Docs**. Google noemt dat "documenten bekijken, bewerken, maken en verwijderen". Het script werkt alleen met deze ene doc en schrijft uitsluitend in de tab *Overzicht*.
8. Kopieer de **Web-app-URL** (die eindigt op `/exec`).
9. **Eenmalig het automatische overzicht aanzetten.** Kies bovenaan in de editor bij de functiekeuze **installTrigger** en klik op **Uitvoeren**. Google kan opnieuw om autorisatie vragen (zeker als je het script al eerder had geïnstalleerd zonder het overzicht), nu ook voor het beheren van triggers, zodat het script kan draaien als je er niet bij bent. Sta dit toe. Het overzicht wordt direct één keer gevuld; daarna elke 10 minuten bijgewerkt als er iets veranderd is. Controleer onder **Triggers** (klokje links) dat er één trigger voor `updateOverview` staat.

   **Let op:** het script wist de tab "Overzicht" volledig en schrijft hem opnieuw. Zorg dat de brontabellen eerst in tab "Gegevens" staan voordat je installTrigger uitvoert. Gaat er toch iets mis: Bestand > Versiegeschiedenis. Faalt een run (bijvoorbeeld een hernoemde kolom of ontbrekende tab), dan stuurt Google je een foutmail.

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

Voor het aanpassen van de **doc** hoef je niets te doen. Dit is alleen nodig als de **code van het script** is gewijzigd:

> `Code.gs` wordt gemaakt uit de losse bestanden in [`src/`](src/README.md). Wijzig daar, voer `npm run build:script` uit en plak daarna de nieuwe `Code.gs` in de editor. Hoog bij elke wijziging `SCRIPT_BUILD` op.

1. **Implementeren → Implementaties beheren**.
2. Klik bij je web-app op het potlood (**Bewerken**).
3. Kies bij **Versie** de optie **Nieuwe versie** en klik op **Implementeren**.

Hoog bij een codewijziging ook `SCRIPT_BUILD` op. In het antwoord van de URL zie je achteraan bij `build` welke versie echt draait.

Zo blijft de URL gelijk. (De tijdtrigger voor het overzicht gebruikt altijd de laatst opgeslagen code; daarvoor is geen nieuwe versie nodig. Is `TRIGGER_MINUTES` gewijzigd, voer dan **installTrigger** opnieuw uit.) Kies **niet** opnieuw "Nieuwe implementatie", want dan krijg je een nieuwe URL en moet `index.html` ook worden aangepast.

## Regels voor de groep (bij het bewerken van de doc)

- **Alleen in tab Gegevens bewerken.** Tab *Overzicht* wordt automatisch overschreven.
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
- **Rechten (scopes):** voor de doc alleen `https://www.googleapis.com/auth/documents` (plus `script.scriptapp` voor de trigger, zie hieronder). De variant `documents.readonly` zou mooier zijn, maar `DocumentApp.openById` accepteert volgens de documentatie van Google alleen de volledige `documents`-scope. Wil je het toch proberen: zet `documents.readonly` in `appsscript.json`. Geeft de URL dan een autorisatiefout, zet de scope terug.
- **`docModified` is standaard `null`.** Wil je de wijzigingsdatum van de doc: zet `USE_DRIVE_MODIFIED = true`. Het recht `drive` staat al aan voor de foto's.
- **Rechten (scopes) voor de foto's:** `https://www.googleapis.com/auth/drive` (schrijven is nodig voor **sortPhotos**, dat bestanden verplaatst). Na het plakken van de nieuwe `appsscript.json` moet je één keer opnieuw autoriseren (voer bijvoorbeeld **installTrigger** uit) en een nieuwe versie implementeren. Tot dan faalt de trigger met een autorisatiefout. Let op: dit recht geeft het script toegang tot jouw hele Drive; het verplaatst alleen foto's en video's uit de exportmap naar de mappen in HHD foto's, en binnen die mappen van en naar **Te controleren**. De code geeft alleen mapnummers en maplinks door, nooit namen of inhoud van foto's.

- **Rechten (scopes) voor het overzicht:** daarnaast `https://www.googleapis.com/auth/script.scriptapp`, nodig om de tijdtrigger aan te maken.
- **Interval aanpassen:** zet `TRIGGER_MINUTES` bovenaan `Code.gs` op 1, 5, 10, 15 of 30 (andere waarden staat Google niet toe) en voer **installTrigger** opnieuw uit. Elk uur: vervang in `installTrigger` `.everyMinutes(TRIGGER_MINUTES)` door `.everyHours(1)` en voer het opnieuw uit. `installTrigger` verwijdert eerst de oude trigger, er komt er dus nooit meer dan één.
- **Overzicht direct verversen:** voer **installTrigger** opnieuw uit (forceert een nieuwe versie), of **updateOverview** (doet alleen iets als de gegevens veranderd zijn).
- **Kosten/quotum:** gratis. Een consumentenaccount (gmail) heeft 90 minuten trigger-runtijd per dag. Een run duurt naar verwachting enkele seconden (meestal alleen lezen en vergelijken), dus elke 10 minuten (144 runs per dag) blijft naar verwachting ruim binnen dat quotum. *Aanname, niet gemeten:* kijk na een paar dagen bij **Uitvoeringen** hoe lang een run echt duurt. Elk uur is ook prima en kost nog minder.
- Lokaal testen: `npm run test:script` (of `node apps-script/test.js`; hiervoor zijn geen pakketten nodig).

## Goed om te weten

- Het doc-ID staat in `Code.gs` en dus in de publieke repo. Dat is geen lek zolang de doc privé blijft. Zet de doc nooit op "Iedereen met de link". Wil je het ID ook uit de repo houden, zet het dan als Script Property `DOC_ID` en maak de constante leeg.
- Gebruik je een Google Workspace-account (werk of school), dan kan de beheerder toegang "Iedereen" blokkeren. De URL geeft dan een inlogpagina en het dashboard toont de laatst bekende stand. Deploy in dat geval met een persoonlijk Google-account dat bewerkrechten op de doc heeft.
- Het dashboard haalt de gegevens elke minuut opnieuw op en zodra je terugkeert naar het tabblad. Een wijziging in de doc staat er dus binnen ongeveer een minuut.

## Foto's per editie

- Hoofdmap **HHD foto's** in Drive, met een submap per editie: `2021-11-06 · Editie 07`. Alleen het nummer na "Editie" telt (los geschreven: `Editie 1a` telt niet). Zonder datum vooraan werkt het ook.
- **Datum vooraan zetten:** voer **renameFolders** uit. Dat hernoemt de mappen van edities, carnaval en Nieuwjaar, zodat ze op volgorde staan. Draai het opnieuw als een geplande editie een datum krijgt.
- Het dashboard toont een camera-icoon bij een editie als die submap minstens één bestand of map bevat (niet in de prullenbak).
- **Afgeschermd houden.** Deel de hoofdmap met de groep (Bewerker), algemene toegang **Beperkt**. Staat de hoofdmap of een submap op "Iedereen met de link", dan laat het script die link bewust weg (hoofdmap open = geen enkele link).
- **Toegang loopt via de hoofdmap.** Elk camera-icoon opent de hoofdmap, nooit een submap. Een toegangsverzoek geldt daardoor altijd voor alle edities. De submap bepaalt alleen of het icoon er staat.
- Twee submappen voor dezelfde editie: de oudste wint.
- `updateOverview` ververst de lijst elke run (10 minuten). Nieuwe foto's of mappen zijn dus binnen ongeveer 10 minuten zichtbaar.
- Andere map gebruiken: Scripteigenschap `PHOTOS_FOLDER_ID`. Leeg laten = foto-links uit. Pas dan ook `PHOTOS_ROOT` in `index.html` aan.

## Foto's uit de WhatsApp-export sorteren (sortPhotos)

1. Pak de WhatsApp-export uit op je pc en upload de uitgepakte map naar de Drive-map **HHD Export** (Gmail-account).
2. Kies in de editor **sortPhotos** en klik op **Uitvoeren**. Geef de gevraagde toestemming.
3. Het script leest de datum uit de bestandsnaam (`…-PHOTO-2024-03-30-…` of `IMG-20240330-WA….jpg`) en verplaatst foto's, video's en gifs zo:
   - **Editie:** van de dag ervoor tot en met 2 maanden erna (`SORT_MONTHS_AFTER`), of tot de volgende editie begint.
   - **Carnaval:** vrijdag tot en met Aswoensdag. **Nieuwjaar:** 31 december tot en met 2 januari, behalve als de jaarwisseling zelf een editie was. Deze gaan voor op de periode van een editie. De mappen worden vanzelf aangemaakt.
   - Al het andere blijft in de export.
4. Duurt het langer dan ruim 4 minuten, dan gaat het script na een minuut vanzelf verder. Bij **Uitvoeringen** (links) zie je per run hoeveel bestanden per map zijn verplaatst; de laatste run eindigt met "Klaar."
5. Nog eens draaien kan geen kwaad: wat al verplaatst is, staat niet meer in de export.

Loop de editiemappen zelf even door voordat je ze deelt: het script sorteert op datum, niet op inhoud.

## Memes en screenshots voorselecteren (markSuspects)

1. Plak `Code.gs` én `appsscript.json` (die zet de Drive-service aan, nodig om de afmetingen van foto's te lezen).
2. Voer **markSuspects** één keer uit. In elke editie-, carnaval- en nieuwjaarsmap komt een submap **Te controleren** met de verdachte bestanden. Er wordt niets verwijderd.
3. Loop die submappen na en verwijder zelf wat weg mag.
4. Voer daarna **returnChecked** uit: wat er nog staat, gaat terug naar de map erboven en de lege submap verdwijnt. Draai **markSuspects** daarna niet opnieuw.

Verdacht is: elke gif, en elke foto die niet het formaat van een telefooncamera heeft (4:3 of 16:9), klein is (korte kant onder 700 pixels) of precies een iPhone-scherm is (750 × 1334). Foto's in een reeks van 5 of meer binnen 2 minuten van elkaar blijven staan, net als video's. Het script kijkt niet naar de inhoud: een meme op cameraformaat mist het, en een bijgesneden echte foto zet het soms ten onrechte apart.

De submap erft de rechten van de map erboven. Kijk dus na voordat je de hoofdmap deelt.

## Alle foto's laten controleren (startPhotoCheck)

Voer **startPhotoCheck** één keer uit en geef de nieuwe toestemming (verbinding met een externe service: alleen om de verkleinde voorbeelden bij Google zelf op te halen). Het script:

- verplaatst bestanden die op een lijst `verplaats-….txt` in de privémap staan naar die privémap, buiten de gedeelde fotomap. Het kijkt 48 uur lang elke 10 minuten of er een nieuwe lijst is (**movePrivate**). Alleen bestanden uit de fotomap worden verplaatst, er wordt niets verwijderd;
- zet verkleinde voorbeelden van alle foto's en video's in zips in de privémap, in **Voorbeelden (tijdelijk)** (**makePreviews**). Die map mag na de controle weg.

`PRIVATE_FOLDER_ID` is de privémap. Deel die nooit.

## Foto's markeren om zelf te beoordelen (markPhotos)

1. In de privémap staat een lijst `markeer-….txt` met per regel een bestands-ID, een tab en een label.
2. Voer **markPhotos** één keer uit. Elk bestand op de lijst krijgt het label voor de naam, bijvoorbeeld `[KIND] 00000078-PHOTO-….jpg`. Er wordt niets verplaatst of verwijderd. Bij sorteren op naam staan gemarkeerde bestanden bij elkaar.
3. Beoordeel ze en verwijder zelf wat weg mag.
4. Voer daarna **unmarkPhotos** uit: de labels verdwijnen uit de fotomap.

In de privémap staat achter het label ook de map waar het bestand vandaan komt. Iets terugzetten: maak in de privémap de submap **Terugzetten** (of voer **returnPrivate** één keer uit, dan komt die er vanzelf), sleep de bestanden erin en voer **returnPrivate** uit.
