// Live bron: plak hier de URL van de Google Apps Script web-app (eindigt op /exec) die het overzichtsdocument uitleest.
// Leeg laten = de pagina toont alleen de laatst bekende stand hieronder (FALLBACK).
const DATA_URL="https://script.google.com/macros/s/AKfycbxWZDfSsoHDw8XLPSkV-s8-LmeQGf0uTCDNWxZ7tyehGH1Bc4MtGmtCa4klxsPQJkfhlw/exec";
const FETCH_TIMEOUT=8000;
const REFRESH_MS=60000; // elke minuut opnieuw ophalen

// Laatst bekende stand. Wordt getoond als DATA_URL leeg is of de live gegevens niet bereikbaar of ongeldig zijn.
// Het overzichtsdocument is de bron; werk deze lijst alleen bij als je de fallback wilt verversen.
const FALLBACK_STAND="1 jan 2027";
const FALLBACK={
events:([
[1,"2018-11-10",["Youp","Renée"],"Airsoften","Eten bij Nijssen","Sportief"],
[2,"2019-02-16",["Dick","Rach"],"Wipe-out","Eten bij Rekko","Sportief"],
[3,"2019-04-21",["Anne","Deann"],"Klimpark","Barbecue bij de ouders van Bradley","Sportief"],
[4,"2019-07-27",["Bradley","Stenzo"],"nummer opnemen, pijl en boog taggen","","Creatief"],
[5,"2019-12-22",["Novita","Bas","Luc"],"Stopmotion, bubbelvoetbal","Eten en drinken bij Renée","Creatief"],
[6,"2020-03-14",["Thom","Jno"],"Foto maken, bowlen","zuipen bij Dick","Mix"],
[7,"2021-11-06",["Bradley","Novita"],"Vlaai, verven, zwerkbal","expositie bij Dick","Mix"],
[8,"2022-02-12",["Youp","Anne"],"Thom History, stadstocht","Zuipen bij Renée","Uitje"],
[9,"2022-07-09",["Stenzo","Renée"],"kubben + bootje","","Uitje"],
[10,"2022-11-19",["Bas","Rach"],"Naaktschilderen, schapen","","Creatief"],
[11,"2023-05-21",["Thom","Dick"],"Gokken MVV, lunchen slavante en Pop on Top","","Uitje"],
[12,"2023-10-21",["Deann","Luc"],"Weekend België, dropping, yoga, curling","Karaoke","Uitje"],
[13,"2023-12-31",["Anne","Renée"],"murder dinner new year","Murder dinner en vuurwerk","Feest"],
[14,"2024-03-30",["Jno","Bruno","Bibi"],"Golfen, fotowedstrijd","Eten bij Basilica in een zaaltje, daarna brandslang en op stap","Mix"],
[15,"2024-07-27",["Youp","Novita"],"Mountainbiken, Eben emael en avondtocht.","","Sportief"],
[16,"2025-01-11",["Deann","Renée"],"CV-optocht België","","Feest"],
[17,"2025-05-10",["Fleur","Thom"],"Verjaardag Luc, Biercantus","muziekgieterij soul","Feest"],
[18,"2025-09-20",["Anne","Luc"],"Krav Maga, paaldansen, jeu de boules","","Sportief"],
[19,"2025-12-31",["Stenzo","Anouk"],"","NY Casino-editie bij Dick","Feest"],
[20,"2026-04-04",["Bas","Bibi"],"Survival","Pubcrawl in Heer","Sportief"],
[21,"2026-10-03",["Jno","Jazzy"],"Druiven plukken","Frikandellen","Uitje"],
[22,"2026-12-31",["Dick","Bruno"],"Wandeling, café Dick, rondleiding, lunch, Bemelen","Borrel, eten bij Patricia","Feest"]
] satisfies [number,string,string[],string,string,Soort][]).map(([n,date,orgs,dag,avond,type])=>({n,date,orgs,dag,avond,type})),
planned:[
{n:23,when:"22 mei 2027",orgs:["Rach","Bradley"],thema:"Nog niet bekend",status:"Gepland"},
{n:24,when:"",orgs:["Thom","Stenzo"],thema:"",status:"Gepland"},
{n:25,when:"",orgs:["Anouk","Youp","Jazzy"],thema:"",status:"Gepland"},
{n:26,when:"",orgs:["Anne","Bas"],thema:"",status:"Gepland"},
{n:27,when:"",orgs:["Bibi","Deann"],thema:"",status:"Gepland"},
{n:28,when:"",orgs:["Renée","Bradley","Bruno"],thema:"",status:"Gepland"},
{n:29,when:"",orgs:["Luc","Arne"],thema:"",status:"Gepland"},
{n:30,when:"",orgs:["Novita","Dick"],thema:"",status:"Gepland"},
{n:31,when:"",orgs:["Rach","Jno"],thema:"",status:"Gepland"}] satisfies Gepland[]};
