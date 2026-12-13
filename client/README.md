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

Klient používá sjednané API `GET /api/reservations?date=YYYY-MM-DD` a `POST /api/reservations`. Tělo POST obsahuje `{date,start,end,lanes}`; server vrací rezervaci včetně `id`. Časy jsou řetězce `HH:MM` a pole drah obsahuje čísla 1–4. Při HTTP 409 klient znovu načte denní dostupnost a upozorní na obsazený termín. Před odesláním také průběžně kontroluje překryv vybraných drah a termínu.

## Testy a produkční build

Spouštějte z kořene repozitáře:

```sh
npm --prefix client test
npm --prefix client run build
npm --prefix client run test:e2e
```

Testy nepoužívají veřejnou síť. Jednotkové testy ověřují půlhodinové časy a délky, výpočet obsazenosti v klientském formuláři, tvar POSTu, potvrzení a zpracování 409. Integrační E2E spustí skutečnou Angular vývojovou aplikaci i server API na náhodných lokálních portech s dočasnou SQLite databází; ověří servírování klientské stránky, přístup k API přes vývojovou proxy, rezervaci více drah, konflikt 409, obnovení dostupnosti a následnou rezervaci volné dráhy přes klientský ReservationWorkflow. Odeslání rezervace v tomto testu volá workflow přímo, nikoli formulář přes DOM. Nejde tedy o automatizaci formuláře v prohlížeči: runner nemá dostupný Chromium/Firefox ani Playwright/Puppeteer. Testy používají pouze localhost, bez veřejné sítě. E2E vyžaduje Node.js s podporou node:sqlite (Node.js 22.13+).

## Ověření v tomto tasku

Ověřeno v tomto worktree (Node.js v24.22.3, npm 11.19.1):

- `npm --prefix client test` — úspěch, 4 testy prošly.
- `npm --prefix client run build` — úspěch, produkční Angular build vytvořen v `client/dist/bowling-client`.
- `npm --prefix client run test:e2e` — úspěch, 1 integrační/e2e scénář prošel; skutečný klient i server komunikovaly přes vývojovou API proxy.

Závislosti byly připraveny task runnerem; všechny tři uvedené kontroly byly spuštěny lokálně bez veřejné sítě.
