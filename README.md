# Hrebeň

Kooperatívna horská jazda v Three.js pre stolný prehliadač s WebGL 2, klávesnicou a myšou. Node.js obsluhuje stránku aj fyziku hry. Po inštalácii netreba externé modely, písma ani zvukové služby.

## Spustenie

Použi Node.js 24 a npm. Pri prvej inštalácii spusti `npm ci`, potom `npm start`. Otvor [hru na tomto počítači](http://localhost:5173/). Port sa dá zmeniť cez premennú `PORT`. Priame otvorenie HTML z disku neposkytne herný server.

Predvolená miestnosť spája hráčov na rovnakej mape. Na spoločnú jazdu môže skupina použiť napríklad [miestnosť hreben](http://localhost:5173/?room=hreben). Predvolene sa pripájaš len na tomto počítači. Pre jazdu v dôveryhodnej lokálnej sieti spusti server cez `HOST=0.0.0.0 npm start`. Na ďalšom zariadení nahraď localhost adresou počítača so serverom. Jedna miestnosť má najviac osem hráčov. Názov miestnosti slúži na zoskupovanie a neposkytuje heslo ani overenie identity.

## Prvý výstup

1. Začínaš v predokolke so zaradenou jednotkou. Vystúp cez **R**. Stojan s výbavou je vpravo od cesty. Príď ku konkrétnemu predmetu, vezmi ho cez **E**, vráť sa k autu a pripevni ho cez **G**. Pre výmenu kolesa potrebuješ rezervu aj zdvihák. Zásoby na stojane sú pre každého hráča samostatné.
2. Cez **R** nastúp. Na prvú trasu stačí sériové auto s cestnými pneumatikami. Dve krátke blatisté miesta zaberajú na osi cesty spolu 24 m. Skús **W + F**, keď kolesá prešmykujú. Pred stúpaním naber rýchlosť a na ľade začni brzdiť skôr.
3. Dlhá jazda na jednotke nad 5 000 ot./min prehrieva motor. Nad 100 °C uvidíš paru, nad 112 °C motor stráca životnosť. Uvoľni plyn alebo preraď. Po zhasnutí zaraď **N** a stlač **E**. Pri poškodenej batérii alebo v hlbokej vode najprv odstráň príčinu.
4. Sleduj smerové tabule. Zelené značky vedú na pevnejšiu pravú obchádzku, ktorá sa znovu napojí na hlavnú trasu. Pomáha pri zosuvoch a vysokom stave vody. Na exponovaných úsekoch nie je možné kotviť.
5. Keď tvoje auto dorazí na vrchol, získaš 260 kreditov a voľbu jednej odmeny alebo opravy. Stav súčiastok sa prenáša do ďalšej expedície. Pád alebo zničený podvozok ukončí aktuálny výstup. Pri návrate do tábora stratíš vzdialenosť a náklad z jazdy. Získané úpravy zostávajú v miestnom profile prehliadača pod kľúčom `hreben1`.

## Ovládanie

| Kláves alebo gesto | Funkcia |
| --- | --- |
| W, W + F, S | Plyn, čiastočný plyn, brzda. Na spiatočke pridaj cez W. |
| A / D, medzerník | Riadenie, ručná brzda |
| Shift / Ctrl, Q, N | Vyšší alebo nižší stupeň, spojka, neutrál |
| Myš na páke | Potiahni páku do polohy v kulise a pusti. Poloautomat ponúka Low a High. |
| C, ťahanie myšou, koliesko | Vonkajšia kamera, kabína alebo filmový pohľad, rozhľad a vzdialenosť |
| L | Svetlá |
| R | Vystúp po zastavení alebo nastúp do najbližšieho voľného auta |
| WASD, Shift, myš alebo šípky | Chôdza, beh a rozhľad v prvej osobe |
| E | Zdvihni predmet, použi ho pri aute alebo v neutráli naštartuj po zhasnutí |
| G / X | Pripevni predmet na auto alebo ho polož na zem pre posádku |
| I | Diagnostika. Pešo si pri aute môžeš vybrať uložený predmet do ruky. |
| H / B | Vyšli alebo zruš SOS pre vlastné auto, pripoj alebo odpoj lano |
| F1, Esc | Ovládanie, menu a dielňa vo vlastnom aute pri štarte |

Kanister doplní až 45 percentuálnych bodov paliva. Náradie opraví najviac poškodenú súčiastku. Núdzová súprava pomôže motoru, chladiču alebo batérii. Rezerva vymení najhoršiu pneumatiku, ak je na aute zdvihák. Rovnaký postup funguje pri cudzom aute. Na odťah potrebuje záchranca popruh alebo navijak a druhé vozidlo musí vyslať SOS do vzdialenosti 21 m. Navijak sa môže zachytiť aj o vhodnú kotvu vpredu do 23 m. Vystúpením uvoľníš sedadlo pre iného hráča. Odpojením majiteľa jeho vozidlo zmizne a prípadný vodič vystúpi.

## Výber trasy a výbavy

Šesť regiónov sa strieda v poradí Vlčí priesmyk, Piesočné more, Čierna jedľina, Žulový hrebeň, Zatopené údolie a Jantárový les. Každý má vlastný profil cesty, vegetáciu, počasie a prekážky. Časovanie udalostí sa medzi jazdami mení.

Cestné pneumatiky stačia na úvod a ľahké blato. All-terrain zlepšujú záber na štrku, skalách a piesku. Bahenné MT sa rýchlejšie čistia a lepšie vytláčajú blato. Zimné pneumatiky pomáhajú brzdiť a zatáčať na ľade. Zakúpené sady sa dajú v dielni bezplatne meniť. Každá si pamätá svoje opotrebovanie a defekty. Dielňa ponúka aj silnejší motor, pruženie, uzávierku diferenciálu, prevodovku, navijak a terénne vozidlo 4×4.

Server priebežne vyhodnocuje celú posádku. Na extrémne blato musí mať každý vhodné MT, funkčný pohon a buď 4×4, alebo uzávierku s úpravou motora či prevodovky. Hlboký sneh vyžaduje zimnú výbavu celej skupiny. Hĺbku brodov ovplyvňujú aj možnosti odťahu a zrážky. Pri rizikových miestach ostáva dostupná obchádzka.

## Testy

- `npm test` overí mechaniku, kontakty, poškodenie, vodu, spoluprácu a geometriu kolies. Následne odjazdí šesť trás so štyrmi časovaniami udalostí. Každý pokus začína s čerstvým sériovým vozidlom. Na posledných troch trasách vodič sleduje pravú vetvu. Ďalšia séria preverí súvislý postup cez šesť regiónov s postupným vylepšovaním auta, pôvodnými pneumatikami a preneseným poškodením. Samostatný test sleduje použitie zásobníkov častíc počas 900 snímok sneženia a dažďa.
- `npm run test:network` spustí dočasný server na porte 5198 a najprv štyroch WebSocket klientov. Skontroluje oddelenie miestností, zmiešanú výbavu, SOS, lano, obsadenie vozidla, jazdu v požičanom aute a odpojenie. Následne osem klientov v jednej miestnosti overí potlačenie vozidla a ďalší hráč načíta už vyjazdené koľaje.
- `npm run test:browser` používa Playwright a pribalené Chromium pre Linux. Prvá časť vykresľuje po jednej snímke z každého regiónu, kontroluje ovládanie a pešie prenášanie kanistra. Druhá časť overuje priebežné vykresľovanie, radenie myšou a rozjazd. Snímky nájdeš v dočasnom priečinku vypísanom testom.
- `npm run format` zjednotí štýl zdrojových súborov.

## Technické hranice

Server počíta pohyb, kolízie, vybavenie a odťah v kroku 1/90 s a približne dvadsaťkrát za sekundu posiela stav miestnosti. Klient vyhladzuje polohy a krátko predpovedá pohyb. Zdieľaný svet beží ďalej, ak aspoň jeden člen skupiny nemá pauzu. Výpadok spojenia znamená návrat do tábora.

Fyzika pracuje so štyrmi kontaktmi kolies, výškovým poľom a zjednodušenými kolíznymi telesami. Prúdenie vody, zosuvy, prevrátenie a poškodenie karosérie sú aproximácie. Zvuky vznikajú syntézou cez Web Audio. Grafika používa procedurálne materiály, tiene, inštancovanie, úrovne detailu a obmedzené zásobníky častíc. Skutočná snímková frekvencia závisí od GPU, rozlíšenia a počtu áut v blízkosti.
