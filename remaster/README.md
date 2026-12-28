# Ridgeline • Dvanásť vrcholov

Na spustenie z koreňa projektu použi Node.js s podporou `node:sqlite`. Overená verzia je 26.15.1. Po `npm ci` spusti `npm start` a otvor [lokálnu hru](http://127.0.0.1:3080/). Hra potrebuje WebGL 2, klávesnicu a myš.

## Prvý výjazd

1. Pri registrácii zadaj meno a heslo. V 3D náhľade si vyber rám Lipa 5D alebo Iskra GT zdarma. Ťahaním alebo šípkami model otočíš. Pri návrate použi rovnaké údaje. Začínaš pri ráme v jednej z ôsmich garáží.
2. Stlač **B** a kúp základnú sadu za 4 300 $. V Montáži vyber **Namontovať základné diely** a potom **Uložiť auto**. Ostane 700 $.
3. Ak si kúpiš navijak, klikni naň v Montáži, skontroluj priesvitný model na prednom alebo zadnom nárazníku a potvrď. Po zmene zostavy znovu ulož auto.
4. Zavri notebook, stlač **R** a na mape **M** vyber **Benzínka**. Štartovací liter stačí na cestu k pumpe. Zastav medzi stojanmi, stlač **F** a počkaj štyri sekundy. Plná nádrž stojí 100 $.
5. Na mape vyber **Javorový vrch**. Zo západnej pumpy vedie priama cesta na sever. Prejdi cez štartovú bránu a sleduj šípku k ďalšiemu bodu. Mapa si zapamätá chodník. Na prvé kopce sa hodí dvojka, v prudkom stúpaní jednotka.

## Ovládanie

Pešo sa pozeráš z vlastných očí. Klikni do voľného priestoru a rozhliadaj sa myšou aj hore a dole. Esc uvoľní kurzor. Funguje aj ťahanie myšou. Po nastúpení sa kamera presunie za auto.

| Kláves alebo gesto | Činnosť |
|---|---|
| W, S, A, D | Plyn, brzda, riadenie. Pešo pohyb podľa kamery. |
| Q, E | O prevod nižšie alebo vyššie. Z jednotky ideš cez neutrál do spiatočky. Aj pri cúvaní pridávaj cez W. |
| Medzera, R | Ručná brzda, po zastavení vystúpenie alebo nastúpenie. |
| Ťahanie myšou, koliesko, C | Otočenie kamery, priblíženie, návrat za auto. |
| B, G | Notebook v garáži, úprava mena na ceduli pri vchode. |
| F | Tankovanie v aute, zdvihnutie predmetu pešo v útulni. |
| M | Výber hory, najbližšej pumpy alebo vlastnej garáže. Cieľ zmení navigáciu. |
| I, K, X | Pritiahnuť lano, povoliť ho, odpojiť alebo odložiť predmet. |
| T | Spolupráca a prepínač kolízií. |
| H | Pomoc, bezplatný odťah alebo dostupný istiaci bod. Odťah do dielne ruší pokus. |

**Navijak.** Vystúp, pristúp k nárazníku a klikni na hák. S koncom lana prejdi ku stromu alebo vybranému balvanu a klikni na značku. Dosah je 28 m. Zákaz platí pre auto, postavu aj kotvu. Po pripnutí môžeš nastúpiť a pri jazde lano skracovať.

**Autá.** V notebooku pod Autá otvor 3D autosalón. Ďalšie rámy stoja 2 400 $ (Lipa), 2 800 $ (Iskra), 8 500 $ (Rys), 17 500 $ (Tatra) a 42 000 $ (Toro). Cena nezahŕňa diely. Pôvodné účty si ponechajú celú garáž.

**Garáž.** Vo Vzhľade vyber sprej a klikni na auto, kým ho držíš. V batohu sú uložené nálezy z útulní. Pri vytvorení nového rámu sa pôvodné diely objavia pred garážou. Pristúp k nim a použi B. Pri zmene auta sa nepoužité diely vrátia pôvodnému majiteľovi. Použité ostávajú na novom ráme. Nálepky patria konkrétnemu autu. Pri nedostatku peňazí otvor Servis a vezmi núdzovú brigádu.

**Koruna Karpát.** Pred štartom si obaja namontujte ťažné lano a výbavu 4×4. V autách sa priblížte na 15 m, cez T pošli pozvanie a partner ho cez T prijme. Štartom aj cieľom prejdite obaja. Na červených doskách nezastavujte. Krátky odstup okolo siedmich metrov pomáha prejsť pred prepadnutím dosiek. Pri prerušení istenia sa pokus ruší.

## Prevádzka a kontrola

- Server prijíma akcie cez WebSocket, simuluje jazdu pri 60 Hz a posiela stav pri 20 Hz. Klient vykresľuje scénu cez Three.js. Modely Sculta a zdroje sú v [client/models](client/models). Hodnoty ekonomiky, časov, sveta a fyziky sú v [shared/config.js](shared/config.js).
- Účty a postup sú v samostatnej databáze SQLite. Premenná `RIDGE_DB` umožňuje nastaviť inú cestu. Po opätovnom prihlásení sa obnoví profil v garáži. Rozbehnutá jazda a dočasné stopy v blate sa neukladajú.
- Predvolene počúva iba lokálne. Dva účty možno vyskúšať v dvoch oknách. Pre vzdialenú hru treba jednu trvalú inštanciu s HTTPS reverzným proxy, podporou WebSocket, presným `RIDGE_ORIGIN` vrátane https a bez koncového lomítka a trvalým úložiskom. Pozri [kontrolu servera](../production/security/security-audit-2026-12-27.md).
- `npm test` spúšťa testovacie súbory. `node --test --test-isolation=none remaster/tests/*.test.js` vypíše jednotlivé prípady. `npm run test:browser` overí ovládanie a prihlásenie v dočasnom prostredí. `npm run test:scenery` vykreslí štyri výhľady. `npm run profile` zmeria simuláciu ôsmich áut. [Výsledky](../production/qa/smoke-remaster-2026-12-27.md).
