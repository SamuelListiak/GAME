# Ridgeline • kontrola remastera 27. 12. 2026

Lokálna zostava sa spustila na Node.js 26.15.1. Prešlo 11 testovacích súborov cez `npm test` a 73 jednotlivých prípadov cez `node --test --test-isolation=none remaster/tests/*.test.js`. Žiadne preskočené prípady. Testy používajú oddelené profily.

| Etapa | Overenie |
|---|---|
| 1 | Súvislá cesta z mesta, zhodná geometria pod kolesami, uchopenie, prenesenie, napnutie a uvoľnenie lana, zákaz kotvenia. |
| 2 | Registrácia, prihlásenie, preteky dvoch registrácií, opätovné pridelenie parcely, limit ôsmich účtov súčasne. |
| 3 | Rapier, manuál, spätný chod, brzdy, zotrvačnosť, štyri kontakty, prehrievanie, kolízie so stromami, stenami dielne a autami. |
| 4 | Rozobratie troch GLB modelov na diely, oba úchyty navijaka, kolesá, nákup, lak, povinné uloženie, presuny dielov a paliva, prerušenie tankovania. |
| 5 | Odmeny, rozdiel medailí, opakovanie, ceny, servis, brigáda, návrat bez benzínu a odťah po vlastnej trase. |
| 6 | Dve WebSocket relácie nad pamäťovými prúdmi, verejný vzhľad, oddelený postup, párovanie, zánik spojenia a vypnutie kolízií. |
| 7 | Dvanásť prejazdov s automatizovaným ovládaním, sedem mostov, blokovanie sólo výstupu, pád a záchrana dvojice, vietor, úkryt a zber. |

## Prehliadač

`npm run test:browser` prešiel na Chromium so softvérovým WebGL a dočasnou SQLite. V okne 1200 × 800 prebehla registrácia, odmietnutie odjazdu bez uloženia, nákup, montáž, oba náhľady, potvrdenie zadného navijaka, uloženie, radenie, jazda, brzdenie, vystúpenie a nastavenie troch cieľov. V okne 390 × 844 sa po nesprávnom hesle podarilo prihlásiť správnym heslom a obnoviť zostatok 249 $. Cena navijaka sa mení. Overené prvky sa zmestili do okna. Test nezachytil výnimky stránky, chyby konzoly ani chybové odpovede HTTP.

[Snímka garáže](evidence/remaster/ride-garage.png) · [Zadný navijak](evidence/remaster/ride-rear.png) · [Výjazd](evidence/remaster/ride-drive.png) · [Mapa](evidence/remaster/ride-map.png)

`npm run test:scenery` používa samostatné pevné pohľady bez herného účtu. Po vizuálnej kontrole bola plochá voda na svahu nahradená pásom podľa koryta. Snímky zobrazujú skúšobné nálepky a vybavenie.

[Koreňový chrbát](evidence/remaster/ridge-peak-2.png) · [Tri brody](evidence/remaster/ridge-peak-3.png) · [Deväť zákrut](evidence/remaster/ridge-peak-9.png) · [Koruna Karpát](evidence/remaster/ridge-peak-12.png)

## Výkon

Pri `npm run profile` spracoval server osem áut počas 1 200 krokov. Medián bol 0,803 ms, 95. percentil 2,419 ms a 99. percentil 5,480 ms. Jeden krok prekročil rozpočet 16,67 ms. Vygenerované správy predstavovali priemerne 104 kB/s na hráča. Meranie pokrýva fyziku, okolie a kódovanie JSON. Čas prenosu po sieti, zápisy na disk a GPU sú mimo merania.

## Otvorené skúšky

Na bežnom hernom počítači zmerať snímky pri vystúpení, na hraniciach častí mapy a pri ôsmich vozidlách. Dvojica skutočných hráčov má ešte overiť čitateľnosť mostov a obtiažnosť pri sieťovom oneskorení. Automatické prejazdy začínajú pri chodníkoch. Stopy v blate sa obnovia pri opätovnom vytvorení časti terénu. Prihlásenie bolo overené aj v úzkom okne, jazda je navrhnutá pre klávesnicu a myš.

Pozri aj [opravu poslednej hory](bugs/BUG-0001.md), [bilanciu](../../design/balance/balance-check-economy-2026-12-27.md) a [kontrolu servera](../security/security-audit-2026-12-27.md).
