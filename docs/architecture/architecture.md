# Ridgeline • architektúra 1
Rozhranie HTML a Three.js číta pohyb a profil. Simulácia používa metrické súradnice a pevný krok Rapier. Zdieľaná matematika terénu beží aj bez prehliadača. Server vlastní autentifikáciu, parcely, inventár, meranie a trh. Klient posiela akcie. Stav profilu sa ukladá v samostatnej SQLite databáze. Statický server sprístupňuje iba klienta, spoločné moduly a povolené knižnice.
## Tok
Štart → načítanie modelov → prihlásenie → profil → zostava → vstup → fyzika → obraz. Server odovzdáva zmenené profily a pozície ostatným hráčom oddelene. Kritické overenia sú trajektória, jedinečnosť dielov, dvojica na poslednej hore a prechod medzi chunkmi.
