# Remaster • kontrola lokálnej zostavy

Rozsahom je kontrola kódu a funkčných testov servera v priečinku remaster. Verejná služba nebola spustená.

- Server sprístupňuje súbory klienta, spoločné moduly, vybrané závislosti a fonty. Databáza, zdroje modelov a serverové skripty sú mimo povolených ciest. Import mapu v HTML povoľuje odtlačok obsahu v CSP. Vkladanie do cudzieho rámca a načítanie objektov sú zakázané.
- Predvolený server kontroluje lokálny Host a zhodu Origin. Verejná konfigurácia vyžaduje presnú HTTPS adresu. Spojenia majú limit správ, veľkosti správy, odosielaného radu a čakania na prihlásenie. Server obmedzuje súbeh prihlasovacích výpočtov aj počet pokusov.
- Heslo sa overuje cez Node scrypt s náhodnou soľou a timingSafeEqual. Server ukladá profil cez pripravené SQL príkazy. Meno účtu je po normalizácii jedinečné, súčasné prihlásenie rovnakého používateľa a deviata obsadená parcela sú odmietnuté. Načítaný profil sa overuje pred vstupom do hry.
- Účet dostáva vlastný inventár. Verejné snímky obsahujú vzhľad auta, vybavenie a herný stav vrátane paliva a opotrebovania. Iným hráčom sa neposiela zostatok, sklad, batoh ani údaje na prihlásenie. Pohyb, montáž, ceny, odmeny aj kontrolné body vyhodnocuje server.
- Testy pokrývajú obnovu, dvojitú registráciu, nesprávne heslo, obsadenosť, odmietnuté vstupy, súkromie profilu, neaktuálne ceny a vlastníctvo dielov. Kontrola `npm audit --omit=dev` pri tomto meraní hlásila nula známych zraniteľností v produkčných závislostiach.

## Pred verejným nasadením

Overiť nastavenie TLS a WSS na konkrétnom proxy. Pôvodný Node port ponechať privátny. Limit pokusov na serveri vychádza z adresy priameho spojenia. Za proxy sa môže uplatniť spoločne na všetkých hráčov, preto treba otestovať reálne prihlasovanie a nastaviť obmedzenia na vstupe. Vyskúšať obnovu zálohy SQLite a správanie pri zaplnení disku. Zabudovaná obnova zabudnutého hesla nie je dostupná. Kontrola neobsahovala verejný záťažový test ani audit infraštruktúry.
