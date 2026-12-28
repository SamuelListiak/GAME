# Expedícia
## Overview
Od kúpy dielov cez tankovanie a objavenie chodníka až po odmenu za čas.
## Player Fantasy
Zvládnuť svah vo vlastnoručne postavenom aute a istiť kamaráta.
## Detailed Design
Voľná jazda, výber cieľa bez presunu, objav štartu, meraný výstup cez postupné body, vrchol. Pri státí R zmení vodiča na chodca. Hák sa prenáša ručne. V zakázanej oblasti ho nemožno pripojiť. G pri vlastnej ceduli. Nový rám uvoľní diely pred dielňu, použitý diel má vždy jediné miesto. Prvý výjazd vyžaduje uloženie.
## Formulas
Výplata je bronzová suma krát 1, 1.25 alebo 1.5 podľa času. Pri zlepšení rozdiel, inak štvrtina bronzu. Trh v intervale 80 až 120 percent. Z 5000 po sade za 4300 ostáva 700.
## Edge Cases
Odpojenie uvoľní parcelu a lano. Pri nulovom zostatku musí byť dostupná brigáda a odťah. Posledná hora vyžaduje dve autá s 4×4.
## Dependencies
Spoločná geometria, fyzikálny krok, serverová identita, jedinečné diely, lokálny render.
## Tuning Knobs
Časy, odmeny, ceny a výkon patria do remaster/shared/config.js.
## Visual/Audio Requirements
Samostatné skupiny dielov a kolies, dva body nárazníkov, priehľadný náhľad, zozadu čitateľné emblémy, viditeľné stopy kolies.
## UI Requirements
Slovenské prihlasovanie, notebook, mapa, cieľ, čas, prevod, teplota, palivo a ovládanie lana.
## Acceptance Criteria
Pri vstupe na štart začne čas. Bez bodov nevzniká odmena. Pri opätovnom prihlásení sa obnovia diely aj peniaze. Pri výmene slotov sa nezvýši počet dielov. Pri sólo výstupe na 12. horu nevzniká odmena.
