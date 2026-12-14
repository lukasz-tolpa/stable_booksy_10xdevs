# getona.horse

Zapisy na jazdy konne dla małych stadnin. Ośrodek układa grafik dnia — godziny pracy
i konie, które tego dnia pracują — a jeździec sam wybiera wolny slot i się zapisuje.
Bez telefonów, bez zeszytu, bez dubli.

**UAT** (środowisko testowe z danymi demo; produkcji projekt jeszcze nie ma): https://stable-booksy.tolpa-lukasz97.workers.dev

## Problem

Stadniny prowadzą grafik ręcznie, w zeszycie albo w arkuszu. Osoba układająca dzień musi
sama pilnować, który koń jest o danej godzinie wolny i czy zapisy się nie zderzają.
Przydział koni to nie jest zwykły kalendarz, tylko alokacja zasobu z ograniczeniami,
której Kalendarz Google ani Booksy nie pilnują. Stąd ta aplikacja.

## Konto i przestrzenie

Jedna osoba ma jedno konto. To, kim jest w ośrodku — jeźdźcem, instruktorem czy właścicielem —
wynika z jej zapisów i powiązań, nie z rodzaju konta. Konto ma przestrzenie:

| Przestrzeń  | Kto ją ma                               | Co w niej robi                                                                       |
| ----------- | --------------------------------------- | ------------------------------------------------------------------------------------ |
| **Jeżdżę**  | każde konto osoby                       | przegląda ośrodki, zapisuje się na miejsce u instruktora o danej godzinie i odwołuje |
| **Uczę**    | konto powiązane z aktywnym instruktorem | widzi swoje sloty z zapisanymi, przyjmuje zapisy, przydziela konie                   |
| **Ośrodek** | właściciel                              | prowadzi stado koni, układa grafik dnia, widzi listę zapisów na dzień, rozlicza      |

Konto z dwiema przestrzeniami przełącza się między nimi w górnym pasku i wraca do ostatnio używanej.

Rejestracja ma dwa wejścia: „Załóż konto” dla każdej osoby i „Załóż ośrodek” dla tego, kto prowadzi
ośrodek; formularz nie pyta o rodzaj konta, a rodzaj wynikający z wejścia zapisuje w profilu trigger bazy.
Instruktor nie rejestruje się osobno: zakłada zwykłe konto, a „Uczę” dostaje z zaproszenia właściciela.
Pośrednik (`src/middleware.ts`) pilnuje tras według przestrzeni konta (`src/lib/auth/account.ts`): spod adresu
przestrzeni, której konto nie ma, trafia na swoją stronę startową.

## Jak to działa

Najważniejsza reguła nie mieszka w kodzie aplikacji, tylko w bazie. Jeden slot to godzina
jednego instruktora w dniu grafiku z limitem miejsc, a limitu pilnuje trigger
`bookings_seat_limit`, który blokuje wiersz slotu na czas zapisu. Gdy kilku jeźdźców kliknie
ostatnie miejsce w tej samej chwili, przechodzi dokładnie tyle zapisów, ile było miejsc,
a pozostali dostają po polsku „W tym slocie nie ma już wolnych miejsc". Konia do zapisu
przydziela później ośrodek. Tak samo działają pozostałe gwarancje: zapis poza godzinami
pracy odrzuca trigger, a zmiana grafiku, która porzuciłaby istniejące zapisy, jest blokowana
z własnym kodem błędu.

Godziny pracy to zakres półotwarty: 10–16 oznacza sloty od 10:00 do 15:00.

Jeździec nigdy nie widzi, kto zajął miejsce. Zajętość przychodzi z funkcji
`get_slot_occupancy`, która zwraca wyłącznie (instruktor, godzina, liczba zapisów), bez
tożsamości.

## Stos

- [Astro](https://astro.build/) 6 w trybie SSR, wyspy [React](https://react.dev/) 19 tylko
  tam, gdzie potrzebna jest interakcja
- [TypeScript](https://www.typescriptlang.org/) 5, [Tailwind CSS](https://tailwindcss.com/) 4,
  komponenty shadcn/ui
- [Supabase](https://supabase.com/) — uwierzytelnianie i Postgres z politykami dostępu na
  poziomie wierszy
- [Cloudflare Workers](https://workers.cloudflare.com/) — wdrożenie na brzegu sieci

Warstwa wizualna ma własny kontrakt: `DESIGN.md` w katalogu głównym. Aplikacja ma jeden,
jasny motyw — trybu ciemnego nie ma i nie należy go dodawać.

## Uruchomienie lokalne

Potrzebujesz Node 22.14.0 (zgodnie z `.nvmrc`) oraz Dockera, bo lokalna Supabase działa
w kontenerach.

```bash
npm install
npm run db:start            # wymaga Dockera; bez Studia, logów i innych nieużywanych usług
npx supabase db reset       # schemat z migracji + dane demo z seed.sql
```

`npx supabase start` uruchamia pełny zestaw, razem ze Studiem, i zajmuje około 1 GB pamięci więcej.

Skopiuj `.env.example` do `.dev.vars` i wpisz adres oraz klucz z `npx supabase status`.
Zostaw w nim `MAILPIT_URL=http://127.0.0.1:54324` (w starszym `.dev.vars` dopisz tę linię): e-maile
z zaproszeniami trafiają wtedy do lokalnej skrzynki Mailpit pod tym adresem. Szczegóły: [E-maile](#e-maile).
Sekrety czyta zbudowany worker ze snapshotu zrobionego przy `astro build`, nie ze
zmiennych procesu.

```bash
npm run dev                 # http://localhost:4321
```

**Rejestracja nie wymaga potwierdzania adresu e-mail.** Potwierdzenia są wyłączone
i lokalnie, i na UAT, więc konto zakłada się i loguje od razu.

### Konta demo

Te same konta działają lokalnie (po `npx supabase db reset`) i na UAT. Hasło dla wszystkich: `sekret123`

| Rola                  | Adres                         |
| --------------------- | ----------------------------- |
| Ośrodek               | `osrodek.debem@example.com`   |
| Ośrodek               | `osrodek.rzeka@example.com`   |
| Jeździec              | `anna.kowalska@example.com`   |
| Jeździec              | `piotr.nowak@example.com`     |
| Pensjonariusz         | `katarzyna.zajac@example.com` |
| Instruktor i jeździec | `joanna.wrona@example.com`    |
| Instruktor            | `karol.jasny@example.com`     |
| Instruktor            | `tomasz.lis@example.com`      |

Rejestracja jest otwarta i nie wymaga potwierdzania adresu, więc równie dobrze możesz
założyć własne konto albo własny ośrodek.

Lokalnie dane z seeda układają grafik na **jutro**, więc po dobie bez `db reset` ekran slotów
będzie pusty. Skrypty testowe wykrywają to i podpowiadają ponowne załadowanie.

Na UAT zestaw danych demo to seed i miniona historia z `supabase/demo/history.sql`. Ładuje go
`npm run db:uat -- --ref <ref projektu Supabase>` do bazy bez ośrodków, a daty zestawu liczą się
od dnia załadowania.

## Testy

Trzy warstwy, każda odpowiada na inne pytanie.

```bash
npm test                    # Vitest — czysta logika w src/lib/**
npm run test:db             # psql — gwarancje bazy: RLS, współbieżność, guardraile grafiku
npm run test:e2e            # Playwright — pełne ścieżki użytkownika w przeglądarce
```

Testy bazodanowe i przeglądarkowe wymagają działającego stacka i seeda załadowanego
**dzisiaj**. Suita przeglądarkowa buduje aplikację i uruchamia ją na podglądzie, więc
sprawdza to samo, co zobaczy użytkownik: formularze, przekierowania i ciasteczka sesji.

Dwa scenariusze niosą najwięcej: pełna pętla jeźdźca od katalogu przez zapis do odwołania
oraz odmowa przy slocie, który ktoś zajął w międzyczasie.

Strategia i wzorce dopisywania testów: `context/foundation/test-plan.md`.

## Dostępne polecenia

| Polecenie          | Co robi                                                |
| ------------------ | ------------------------------------------------------ |
| `npm run dev`      | Serwer deweloperski                                    |
| `npm run build`    | Budowanie produkcyjne                                  |
| `npm run preview`  | Podgląd zbudowanej wersji na runtime Cloudflare        |
| `npm run lint`     | ESLint z kontrolą typów                                |
| `npm run check`    | `astro check`                                          |
| `npm run format`   | Prettier                                               |
| `npm run db:types` | Regeneracja typów bazy (wymaga działającego stacka)    |
| `npm run db:uat`   | Zestaw danych demo na UAT (wymaga `npx supabase link`) |

## Struktura

```
src/pages/          trasy Astro; api/ to punkty końcowe formularzy
src/components/     Astro dla treści statycznej, ui/ dla bloków wspólnych,
                    wyspy React tylko tam, gdzie jest interakcja
src/lib/            logika domenowa: sloty, grafik, zapisy, błędy, sesja
src/middleware.ts   bramkowanie tras według roli
supabase/           migracje ze schematem i politykami, seed.sql, tests/
context/            dokumenty projektu (patrz niżej)
```

## Dokumenty projektu

| Plik                                   | Co zawiera                                                    |
| -------------------------------------- | ------------------------------------------------------------- |
| `context/foundation/prd.md`            | Wymagania produktowe, persony, kryteria sukcesu               |
| `context/foundation/roadmap.md`        | Kolejność prac w pionowych wycinkach                          |
| `context/foundation/tech-stack.md`     | Wybór stosu i uzasadnienie                                    |
| `context/foundation/infrastructure.md` | Środowiska i wdrożenie                                        |
| `context/foundation/test-plan.md`      | Strategia testów i wzorce ich dopisywania                     |
| `context/foundation/lessons.md`        | Reguły wyciągnięte z poprzednich zmian                        |
| `AGENTS.md`                            | Zasady pracy w repozytorium i wskaźniki do pozostałych plików |
| `CODING_STANDARDS.md`                  | Reguły stosowane przy przeglądzie kodu                        |
| `DESIGN.md`                            | System wizualny: tokeny, typografia, stany                    |

Historia zmian leży w `context/archive/`, po jednym folderze na wycinek, razem z planem
i przeglądem implementacji.

## SEO

- **Adres strony** — jeden: `site` w `astro.config.mjs`. Z niego powstają adres kanoniczny,
  podgląd linku (Open Graph), dane strukturalne (JSON-LD), mapa strony i linia `Sitemap:`
  w `robots.txt`. Po podpięciu domeny wystarczy zmienić `site`.
- **Mapa strony i `robots.txt`** — reguła „co trafia do mapy strony” (tylko strona główna)
  i treść `robots.txt` są w `src/lib/seo/robots.ts`, z testami obok. Tytuł, opis i dane
  strukturalne strony głównej: `src/lib/seo/home.ts`; znaczniki w `<head>` składa
  `src/layouts/Layout.astro`.
- **Obraz podglądu linku** — `public/og-image.png` (1200×630), pełne logo ze stopki na
  ciemnej zieleni. Po zmianie logo odśwież go zrzutem z działającej aplikacji
  (baza nie jest potrzebna) i zacommituj wynik:

  ```bash
  npx astro dev --port 4400
  SHOTS_BASE_URL=http://localhost:4400 npm run og-image
  ```

## E-maile

Aplikacja wysyła e-mailem zaproszenia instruktorów (`src/lib/mail`). Dostawcę wybierają opcjonalne sekrety serwera:

| Sekret           | Gdzie                        | Co robi                                                        |
| ---------------- | ---------------------------- | -------------------------------------------------------------- |
| `MAILPIT_URL`    | `.dev.vars`, lokalnie i w CI | Wiadomości trafiają do Mailpit, żadna nie wychodzi na zewnątrz |
| `RESEND_API_KEY` | sekret Workera, UAT          | Wiadomości wychodzą przez Resend do prawdziwych skrzynek       |

- **Bez obu sekretów** aplikacja nie wysyła, a właściciel dostaje link do przekazania.
- **Gdy ustawione są oba**, działa tylko Mailpit, także gdy nie odpowiada. Na UAT nie ustawiaj więc
  `MAILPIT_URL`, a lokalnie nie wpisuj `RESEND_API_KEY`: bez `MAILPIT_URL` wysłałby prawdziwe e-maile.
- **Domeny zastrzeżone** (`example.com`, `example.net`, `example.org`, `.test`, `.example`, `.invalid`,
  `.localhost`) Resend pomija: właściciel dostaje link. Mailpit przyjmuje wszystkie adresy.
- **Limity** pilnuje baza: 1 e-mail na adres na 5 minut, łącznie dla wszystkich ośrodków, i 20 e-maili na ośrodek
  w ciągu 24 godzin. Po przekroczeniu zaproszenie powstaje bez e-maila, a właściciel dostaje link.
- **Odmowa dostawcy**, także po wyczerpaniu limitu planu, nie kasuje zaproszenia. Właściciel widzi, że ma przekazać
  link sam, a w logu zostaje status odpowiedzi (`mail:send`).

Włączenie na UAT:

1. W Resend dodaj domenę `getona.horse` i ustaw w DNS podane rekordy SPF i DKIM. Nadawcą jest
   `zaproszenia@getona.horse`. Śledzenie otwarć i kliknięć zostaw wyłączone.
2. Utwórz klucz API z uprawnieniem tylko do wysyłki (`Sending access`).
3. Zapisz go jako sekret Workera; polecenie zapyta o wartość, więc klucz nie trafi do historii terminala:

   ```bash
   npx wrangler secret put RESEND_API_KEY
   ```

Wyłączenie: `npx wrangler secret delete RESEND_API_KEY`.

## Wdrożenie i CI

Gałąź `main` przyjmuje wyłącznie scalenia przez pull request, z trzema wymaganymi bramkami:
`ci` (lint, testy jednostkowe, kontrola typów, build), `db-tests` i `e2e`. UAT wdraża
Cloudflare Workers Builds z gałęzi `main`, nie GitHub Actions. Wdrożenie niesie tylko kod: migracje
trafiają na bazę UAT ręcznie, poleceniem `npx supabase db push`.

Szczegóły: `context/changes/deployment/deployment-plan.md`.

## Licencja

MIT
