# Rezervace bowlingu – klient

Responzivní česká aplikace Angularu pro čtyři bowlingové dráhy. Termíny začínají po půlhodinách od 13:00 do 21:30, délka je od 30 minut po půlhodinových krocích a končí nejpozději ve 22:00. Lze zvolit více drah najednou (například dráhy 1–3 od 15:00 na 3 hodiny).

## Společné spuštění

Požadován je Node.js 22.13 nebo novější. V prvním terminálu spusťte API z kořene repozitáře:

```sh
cd server
npm install
npm start
```

Server naslouchá na `http://localhost:3000`. V druhém terminálu z kořene repozitáře spusťte klienta:

```sh
cd client
npm install
npm start
```

Otevřete adresu vypsanou Angular CLI (standardně `http://localhost:4200`). Vývojový proxy `client/proxy.conf.json` předává `/api` na server na portu 3000. Při nasazení musí klient i API sdílet stejný origin nebo musí být odpovídajícím způsobem nakonfigurováno přesměrování `/api`.

## API a dostupnost

Klient používá sjednané API `GET /api/reservations?date=YYYY-MM-DD` a `POST /api/reservations`. Tělo POST obsahuje `{date,start,end,lanes}`; server vrací rezervaci včetně `id`. Časy jsou řetězce `HH:MM` a pole drah obsahuje čísla 1–4. Při změně dne klient ignoruje opožděné odpovědi starších GET požadavků, takže nemohou přepsat aktuální dostupnost. Během načítání se formulář zamkne; při chybě GET je dostupnost označena jako neověřená, žádná dráha se netváří jako volná a rezervaci nelze odeslat. Rezervace je povolena až po úspěšném načtení aktuálního dne a klient průběžně kontroluje překryv vybraných drah a termínu. Během POST se zamknou datum i ostatní ovládací prvky; duplicitní odeslání je blokováno až do dokončení požadavku. Při HTTP 409 klient znovu načte denní dostupnost a upozorní na obsazený termín.

## Testy a produkční build

Spouštějte z kořene repozitáře:

```sh
npm --prefix client test
npm --prefix client run build
npm --prefix client run test:e2e
```

Testy nepoužívají veřejnou síť. Automatické testy ověřují půlhodinové časy a délky, výpočet obsazenosti, ochranu před opožděným GET, neznámou dostupnost po chybě GET, blokování opakovaného POST/formuláře, tvar POSTu, potvrzení a zpracování 409. `test:e2e` spustí Angular dev server a skutečné API se dočasnou SQLite databází. Přes proxy ověří rezervaci více drah, konflikt 409, obnovení dostupnosti a další rezervaci volné dráhy. Rezervace se posílá přes `ReservationWorkflow`, nikoli přes formulář v DOM; browser/DOM test formuláře není součástí tohoto projektu. Testy používají pouze localhost; E2E vyžaduje Node.js 22.13+ (`node:sqlite`).

## Rozsah ověření

`test:e2e` je lokální API/proxy integrační test: ověřuje Angular dev server, proxy a serverové rezervace včetně konfliktu 409 a obnovení dostupnosti. Neovládá formulář v DOM a není browser/DOM test. Automatické workflow testy pokrývají závody GET, POST pending state a chybu načtení; žádný DOM test se tím nepředstírá.
