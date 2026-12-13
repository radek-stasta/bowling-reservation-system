# Rezervační server

Je potřeba Node.js 22.13 nebo novější. Server používá vestavěný SQLite a nemá externí závislosti ani nevyžaduje externí službu; po instalaci Node.js není potřeba instalovat žádné balíčky.

```sh
cd server
npm start
```

Server standardně naslouchá na portu 3000. Port lze změnit například pomocí `PORT=3001 npm start`. Databáze se vytváří v `server/data/reservations.sqlite`; jinou cestu lze nastavit proměnnou `RESERVATIONS_DB_PATH` (relativní cesta se vztahuje k pracovnímu adresáři procesu):

```sh
RESERVATIONS_DB_PATH=./data/moje-rezervace.sqlite PORT=3001 npm start
```

Adresář databáze se v případě potřeby vytvoří. Pro zachování dat musí být umístěn v trvalém, zapisovatelném úložišti. Souběžně běžící instance musí používat stejný soubor SQLite na souborovém systému podporujícím jeho zamykání.

## API

- `GET /api/reservations?date=2026-12-13` vrací pole rezervací daného dne.
- `POST /api/reservations` s JSON tělem `{"date":"2026-12-13","start":"15:00","end":"18:00","lanes":[1,2,3]}` vrací vytvořenou rezervaci včetně `id` se stavem 201. Chybný vstup vrací 400, kolize 409.

Datum musí být platné v gregoriánském kalendáři, časy jsou v místním čase herny ve formátu `HH:MM` a na půlhodinových hranicích od 13:00 do 22:00. Konec je výlučný a musí být alespoň o 30 minut později než začátek. Dráhy jsou jedinečná celá čísla 1 až 4. Rezervace na stejné dráze a datum se nesmějí časově překrývat; navazující intervaly jsou povolené.
