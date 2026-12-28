# Vyváženie expedícií • 27. 12. 2026

**Etapa 5 • Výpočty prešli, náročnosť medailí vyžaduje jazdy s ľuďmi.**

Zdrojmi sú návrh expedície v `design/gdd/expedition.md`, `remaster/shared/config.js`, terén v `remaster/shared/world.js` a serverové moduly `market.js`, `race.js`, `garage.js` a `ride.js`. Overenie cez `node remaster/tests/economy.test.js` prešlo v 13 z 13 prípadov. Testy medailí prechádzajú všetky aktuálne načítané trasy. V čase merania boli dostupné prvé tri. Čísla pre ďalšie hory predstavujú projekciu podľa nastavení.

## Peniaze a postup

Hráč začína s 5 000 $. Osem základných dielov má pevnú cenu spolu 4 300 $. Po nákupe zostáva 700 $, po tankovaní 600 $. Aj pri najvyššej cene navijaka 540 $ ostane po prvom tankovaní 60 $. Pri nulovom zostatku odťah vráti auto po zaznamenanej trase domov s aspoň 1 l. Jedna 12-sekundová brigáda prinesie 180 $, oprava stojí 75 $ a tankovanie 100 $. Ostane 5 $.

Prvý bronz vyplatí celý základ. Striebro znamená 125 % a zlato 150 %. Pri zlepšení z bronzu na zlato sa doplatí iba 50 %. Pri rovnakej alebo slabšej medaile získa účet 25 % základu, aj pri výmene rámu. Nálepka na každom ráme si drží jeho najlepší výsledok.

| Po hore | Bronzové odmeny spolu | Zostatok pri bronze | Pri striebre | Pri zlate |
|---|---:|---:|---:|---:|
| 1 | 800 | 1 400 | 1 600 | 1 800 |
| 3 | 3 200 | 3 600 | 4 400 | 5 200 |
| 6 | 10 700 | 10 800 | 13 475 | 16 150 |
| 9 | 27 400 | 27 200 | 34 050 | 40 900 |
| 11 | 48 400 | 48 000 | 60 100 | 72 200 |
| 12 | 78 400 | 77 900 | 97 500 | 117 100 |

Projekcia počíta s jedným tankovaním na každý úspešný prvý výstup. Nezahŕňa opravy, ďalšie rámy, príslušenstvo ani postupné nákupy. Kumulatívna bežná cena za triedy 2 až 5 je 3 000, 11 000, 29 000 a 59 000 $. Pri bronzoch sa po tretej hore dá kúpiť všetkých osem dielov 2. triedy. Po 11 bronzoch chýba na kompletnú 5. triedu 11 000 $. Pri opakovaní 11. hory prináša jeden výstup 3 000 $, po tankovaní 2 900 $. Štyri úspešné opakovania pokryjú rozdiel pred výdavkami na spoluprácu. Výbava 4×4 a ťažné lano stoja pri bežnej cene spolu 1 500 $ na auto. Priebežné vylepšovanie motora, pneumatík a podvozka má preto osobitný význam.

## Trh a ochrana postupu

Nákup zvýši faktor o 2,3 percentuálneho bodu. Každých 70 sekúnd sa odchýlka násobí 0,84 a pridá sa náhodná zmena do ±3,6 bodu. Bez ďalšieho dopytu a s neutrálnou zmenou sa odchýlka zníži na polovicu približne za 278 sekúnd. Test fixuje zdroj náhody striedavo na minimum, maximum a stred. Potvrdil hranice 80 až 120 %, návrat k základu aj odmietnutie starej ponuky.

Dva nálezy sú opravené a pokryté regresnými testami. Trh už neponúka ďalšiu triedu na maximálnom diele. Hráč s kompletným autom nezíska vyšší limit núdzových brigád iba vytvorením ďalšieho prázdneho rámu. Preskočenie zo štartu na vrchol bez kontrolných bodov peniaze neprinesie.

## Jazdy základného rámu

Každá jazda začala na začiatku chodníka po zostavení, uložení a zaplatení plnej nádrže. Skript viedol auto digitálnym riadením na druhom prevode cez `roadTick` a `race` pri 60 krokoch za sekundu. Výkon základného rámu bol 82 %. V priebehu výstupu neprebehla žiadna korekcia polohy, odťah ani použitie navijaka. Spotreba a čas nezahŕňajú cestu z mesta.

| Hora | Čas | Spotreba | Limit zlata pri meraní | Rezerva |
|---|---:|---:|---:|---:|
| Javorový vrch | 51,57 s | 1,84 l | 62 s | 10,43 s |
| Koreňový chrbát | 60,47 s | 2,06 l | 86 s | 25,53 s |
| Tri brody | 67,35 s | 2,33 l | 110 s | 42,65 s |

**Odporúčanie.** Overiť s hráčmi, či má byť zlatá medaila na neskorších tratiach taká zhovievavá. Na porovnávací test sa hodia limity 62, 71 a 78 sekúnd. Zachovávajú podobnú absolútnu rezervu oproti presnej simulovanej jazde. Limity v tejto správe sú návrh na testovanie. Po pridaní hôr 4 až 12 zopakovať testy aj s reálnou spotrebou, opotrebovaním a spoločným výstupom.

## Záverečné prejazdy

Po doplnení hôr 4 až 12 prešla fyzikálna simulácia aj s palivom, opotrebovaním a počasím. Na horách 4 a 5 dosiahla trieda 2 časy 87 a 108 s, trieda 3 na horách 6 a 7 dosiahla 129 a 159 s. Na horách 8 a 9 prešla trieda 4 za 161 a 189 s. Na horách 10 a 11 prešla trieda 5 za 199 a 225 s. Na Korune Karpát získali obaja jazdci zlato za 230,28 a 229,55 s. Na mostoch chýbalo naraz až 18 dosiek. Sólo pokus sa skončil pri prvom moste. Výsledky pochádzajú zo skriptovaného riadenia s presnou znalosťou trasy. Limity na ľudské prejazdy zostávajú na overenie.
