# DESIGN.md — getona.horse

System wizualny przeniesiony z marki „Horse to go" (eksport OpenDesign,
`horseToGo-FrontEnd-Tailwind/prototype/brand-spec.md` + `css/app.css`).
Zastępuje w całości dotychczasowy ciemny motyw startera. Jest źródłem prawdy
dla prototypów OpenDesign i dla implementacji w Astro + Tailwind 4 + shadcn/ui.

## 1. Kierunek

Equestrian, spokojny, prowadzony marką. Natura, zaufanie, powietrze. Jasny
motyw jako jedyny (bez dark mode). Leśna zieleń jako kolor marki, kasztan
(maść konia) jako jeden akcent na ekran, dużo bieli.

Wyjątki od jasnego motywu są dwa, oba na stronie głównej (§6) i oba na
`--primary-strong`: połowa ośrodka z białym tekstem oraz stopka z logo pełnym.
Żaden inny ekran nie ma ciemnego tła sekcji i nie jest to tryb ciemny.

## 2. Kolory (OKLch)

```css
--bg: oklch(98% 0.008 150); /* mglista zieleń-biel, tło strony */
--surface: oklch(100% 0 0); /* karty */
--surface-2: oklch(96.5% 0.012 155); /* sekcje, pola formularzy */
--surface-3: oklch(93.5% 0.016 158); /* zajęty slot, wiersz nieaktywny */
--fg: oklch(24% 0.03 160); /* tekst główny */
--muted: oklch(50% 0.02 160); /* tekst pomocniczy */
--faint: oklch(64% 0.018 160); /* podpowiedzi, placeholder */
--border: oklch(90% 0.012 155);
--border-2: oklch(85% 0.014 155);

--primary: oklch(45% 0.1 162); /* leśna zieleń marki: CTA, linki, aktywne */
--primary-strong: oklch(38% 0.1 162); /* hover, logo */
--primary-soft: oklch(95% 0.025 160); /* tło badge „Ośrodek", aktywna zakładka */
--primary-tint: oklch(90% 0.04 160);

--accent: oklch(56% 0.11 52); /* kasztan: max 1–2 użycia na ekran, WYPEŁNIENIA */
--accent-soft: oklch(94% 0.03 60); /* tło badge „Jeździec", „Twój zapis" */
--accent-ink: oklch(48% 0.12 52); /* TEKST kasztanowy: --accent na --accent-soft to 4,0:1 */
--accent-on-dark: oklch(80% 0.1 60); /* jasny kasztan: TYLKO „.horse" w logo na --primary-strong, 4,88:1 */

--success: oklch(58% 0.13 150);
--success-soft: oklch(94% 0.04 150); /* banner „Zapisano na jazdę." */
--success-ink: oklch(42% 0.11 150); /* tekst na --success-soft */
--warn: oklch(70% 0.13 75);
--warn-soft: oklch(95% 0.05 80);
--warn-ink: oklch(45% 0.1 70); /* tekst stanu awarii */
--danger: oklch(56% 0.18 25); /* obrys i pasek bannera */
--danger-soft: oklch(56% 0.18 25 / 0.1);
--danger-ink: oklch(42% 0.16 25); /* TEKST błędu, „Odwołaj" (ghost) */
```

Role: **Ośrodek** = `--primary-strong` na `--primary-soft`. **Jeździec** = `--accent-ink`
na `--accent-soft`. Badge roli w topbarze.

Warianty `-ink` to jedyne dopuszczone kolory **tekstu** na miękkich tłach — pełne
`--accent` / `--danger` / `--warn` zostają dla wypełnień, obrysów i pasków bannera.
`--faint` służy wyłącznie do placeholderów i wyłączonych kontrolek (3,2:1 na `--bg`);
tekst pomocniczy idzie na `--muted`.

`--accent-on-dark` istnieje wyłącznie dla końcówki „.horse" w logo pełnym na
`--primary-strong` (§4 „Logo"). Kontrast policzony z wartości sRGB po przycięciu
do gamutu: `rgb(238 174 123)` na `rgb(0 82 49)` daje **4,88:1** (próg 4,5:1);
biały wiersz „get on a" ma na tym tle 9,33:1. Token nie jest tekstem, tłem ani
obrysem niczego innego i nie stoi na jasnym tle.

## 3. Typografia

- Display (h1, h2, przyciski): **Plus Jakarta Sans** 700/800,
  `letter-spacing: -0.02em`, `line-height: 1.1`; h1 i h2 ekranów aplikacji — 800 i `-0.035em`, jak tytuły strony głównej.
- Logo stoi w tym samym kroju, ale ma własne wagi i odstępy (§4 „Logo"):
  800, a górny wiersz układu pełnego 600.
- Body: **Inter** 400/500/600, 16 px, `line-height: 1.55`.
- Dane (godziny, daty, zakres „10–14"): `ui-monospace`, `tabular-nums`.
- Eyebrow (mały nagłówek sekcji): mono 12 px, uppercase, `letter-spacing:
0.16em`, kolor `--primary`.
- Skala: h1 `clamp(30px, 4vw, 44px)`, h2 24–28 px, h3 18 px, tekst
  pomocniczy 13–14 px `--muted`.
- Fonty z Google Fonts (`preconnect` + jeden `<link>`), fallback `system-ui`.

## 4. Kształt i przestrzeń

- Promienie: karty 18 px (`--r-lg`), pola i przyciski drugorzędne 12 px,
  przyciski główne pigułka 999 px, badge 999 px.
- Bordery hairline 1 px `--border`; cień tylko na kartach interaktywnych
  (`--shadow-sm`) i overlayach.
- Kontener treści `max-width: 880px` (`container-narrow`), gutter 24 px;
  górny pasek landingu `max-width: 1200px` (połowy landingu sięgają krawędzi
  okna, §6).
- Topbar sticky 68 px, białe tło `--glass` z `backdrop-filter: blur(14px)`, hairline
  na dole. Po lewej logo (niżej), link do strony głównej. Gość ma po
  prawej cichy link „Zaloguj się" i jedyną wypełnioną pigułkę paska „Załóż
  konto" (`--primary`, biały tekst 600) — bez napisu o stanie sesji.
- Dolny pasek sekcji ośrodka (właściciel, poniżej 1000 px): przyklejony do dołu, tło `--glass`
  z rozmyciem, hairline na górze; pięć sekcji (ikona nad etykietą 11 px 600, `--muted`), bieżąca
  w `--primary-strong` z ikoną na pigułce `--primary-soft`. Od 1000 px jego rolę pełni boczna
  kolumna panelu.
- **Logo** to nazwa produktu „getona.horse" z żywego tekstu w kroju display —
  jeden komponent `src/components/Logo.astro`, jeden układ na dwóch tłach;
  pisownię trzyma `src/lib/brand.ts`. Bez pliku graficznego; ikoną zostaje
  biała głowa konia.
  - **Układ** — dwa wiersze wyrównane do lewej: „get on a" (600, 0,55 wysokości
    dolnego wiersza, naturalna interlinia kroju, `word-spacing: 0.18em`) nad
    „.horse" (800, `letter-spacing: -0.05em`, `line-height: 0.95`). Rozmiar
    (wysokość „.horse") ustawia miejsce użycia.
  - **Górny pasek** (jasne tło, każdy ekran): 28 px, poniżej 768 px 25 px;
    „get on a" w `--primary-strong`, „.horse" w `--accent` (4,84:1 na bieli).
    W pasku gościa (`nav--guest`), gdzie obok logo stoją dwa linki, odstęp
    maleje poniżej 768 px do 8 px; całość mieści się w jednym rzędzie od 320 px.
  - **Stopka strony głównej** (`--primary-strong`): `clamp(56px, 9vw, 88px)`;
    górny wiersz biały, dolny w `--accent-on-dark`.
  - W obu miejscach logo jest dla czytnika ekranu jednym obrazkiem o nazwie „getona.horse"
    (`role="img"` z `aria-label`), więc nazwa nie jest czytana w kawałkach;
    w pasku ta nazwa jest nazwą linku.
  - Logo **nie liczy się** do limitu użyć kasztanu na ekran (§7).
- Mobile-first 390 px: jedna kolumna, przyciski `btn-block`, siatka slotów
  zawija się.

## 5. Komponenty

| Komponent            | Wygląd                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Przycisk primary     | tło `--primary`, biały tekst, pigułka, `--shadow-sm`; hover `--primary-strong`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Przycisk ghost       | tło `--surface`, border `--border-2`; np. „Zapisz się" w slocie                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Przycisk accent      | tło `--accent`; wyłącznie jedno CTA na ekran (np. slot do rezerwacji po najechaniu, „Zapisz grafik")                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Karta                | `--surface`, border, 18 px, padding 22 px                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Pole formularza      | etykieta 13 px 600 nad polem, pole 12 px radius, tło `--surface`, focus ring `--primary` 2 px                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Chip wyboru          | konie i instruktorzy dnia w grafiku: pigułka 36 px z ikoną `+` / check i nazwą 500; zaznaczony tło `--primary` i biały tekst, niezaznaczony `--surface` z `--border-2`; pod chipem przezroczysty `checkbox` na całej powierzchni (nie `sr-only`)                                                                                                                                                                                                                                                                                                                                                             |
| Kalendarz slotów     | tabela godzina × instruktor dnia; pole slotu to przycisk min. 52 px z limitem słowami („2 miejsca”) i podpisem (plac, „treningowy”): rekreacyjny — tło `--primary-soft` i lewa krawędź 4 px `--primary`, treningowy — `--accent-soft` i `--accent`; godzina bez slotu — obrys przerywany `--border-2` i „+ Dodaj slot”; kolumna godzin przyklejona do lewej z nieprzezroczystym tłem; przy wielu instruktorach siatka przewija się w poziomie (`scroll-padding` trzyma pole z fokusem poza kolumną godzin); fokus: obrys 2 px `--primary` z odstępem, po zamknięciu okna wraca na pole, z którego je otwarto |
| Okno slotu           | natywny `<dialog>` wyśrodkowany, do 27 rem, tło przyciemnione; nagłówek: zakres godziny w mono i instruktor; limit miejsc − liczba + (min. 1), plac i rodzaj slotu jako pola wyboru w ramce (zaznaczone `--primary-soft` z obrysem `--primary`); stopka: „Gotowe” na `--primary`, „Anuluj” z obrysem, „Usuń slot” w `--danger-ink` po prawej; każda kontrolka min. 44 px z obrysem fokusu 2 px `--primary`; „−” przy limicie 1 jest `aria-disabled` (nie `disabled`), żeby nie gubić fokusu klawiatury                                                                                                       |
| Koni zajętych        | ostatnia kolumna kalendarza: „{suma} / {konie}” w mono `--muted`; pełna godzina — plakietka „komplet” na `--success-soft`; za mało koni — ikona i „za mało koni” w `--danger-ink`, wiersz na `--danger-soft`; stan nigdy nie jest tylko kolorem                                                                                                                                                                                                                                                                                                                                                              |
| Podsumowanie dnia    | nad „Zapisz grafik”: jedno zdanie 13 px `--muted` („4 godziny · 1 instruktor · 5 miejsc · 2 konie”), a gdy są godziny z za małą liczbą koni — pod nim ikona i „Za mało koni: 9:00, 11:00” w `--danger-ink` 600; bez takich godzin ostrzeżenia nie ma                                                                                                                                                                                                                                                                                                                                                         |
| Baner podpowiedzi    | informacja (np. szkic z ostatnio ułożonego dnia; zdanie na Starcie po dezaktywacji instruktora, `RiderNote kind="info"`): `--primary-soft`, tekst `--fg`, lewy pasek 3 px `--primary`, ikona info; nie w kolorach stanu awarii                                                                                                                                                                                                                                                                                                                                                                               |
| Nawigacja dniami     | pasek z „‹ Poprzedni", datą w mono na środku, „Następny ›" po prawej; linki w `--primary`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Slot wolny           | przycisk ghost z nazwą konia; hover tło `--primary-soft`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Slot zajęty          | ten sam kształt, tło `--surface-3`, tekst `--muted`, bez obrysu i cienia; renderowany jako `<span aria-disabled>`, **nigdy** `<button disabled>` — `e2e/booking-refusal.spec.ts` wymaga zera trafień dla `getByRole("button", { name: "<koń>" })`                                                                                                                                                                                                                                                                                                                                                            |
| Slot „Twój zapis"    | tło `--accent-soft`, tekst `--accent`, ikona check; tekst „Bella — Twój zapis"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Badge roli           | pigułka 12 px, patrz §2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Banner sukces / błąd | pełna szerokość kontenera, `--success-soft` lub `--danger` na 10 % z lewym paskiem 3 px                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Pusty stan           | jedno zdanie `--muted` w karcie, opcjonalny link w `--primary`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Stan awarii          | karta z `--warn-soft` i zdaniem po polsku                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## 6. Landing

Strona główna to jedno pytanie: kim jesteś. Dwie połowy ekranu zamiast hero,
bez zdjęć.

- **Układ.** Od 900 px połowy stoją obok siebie i razem z linią o logowaniu
  wypełniają wysokość okna pod górnym paskiem; poniżej jedna pod drugą,
  jeździec pierwszy. Tła sięgają krawędzi okna, treść każdej połowy ma
  `max-width: 520px` i dosuwa się do środka strony.
- **Połowa jeźdźca** (lewa): tło `--accent-soft`, tekst `--fg`, nagłówek
  „Jeżdżę konno." w `--accent-ink`, przycisk „Załóż konto" na
  `--accent` z białym tekstem.
- **Połowa ośrodka** (prawa): tło `--primary-strong`, biały tekst (wyjątek
  z §1), nagłówek „Prowadzę ośrodek.", przycisk „Załóż ośrodek" na
  `--surface` z tekstem `--fg`.
- **Nagłówki** obu połów wyglądają tak samo: 800, `clamp(44px, 5.8vw, 86px)`,
  `letter-spacing: -0.05em` — skala większa niż w §3, tylko tutaj. „Jeżdżę
  konno." to jedyne `h1` strony, „Prowadzę ośrodek." to `h2`.
- **Zdanie definiujące** stoi w zamknięciu „Jeden dzień”, pod jego
  nagłówkiem i nad przyciskami, na `--bg` — nie nad połowami, bo tam rozbijało
  pierwszy widok: „getona.horse to aplikacja do zapisów
  na jazdy konne: jeździec zapisuje się na wolne miejsce u instruktora, a ośrodek
  jeździecki układa grafik dnia i przydziela konie." Body Inter 17 px,
  `line-height: 1.5`, `--fg`, wyśrodkowane, `max-width: 760px`. Kontrast
  `--fg` na `--bg`: `rgb(18 36 26)` na `rgb(245 250 246)` = **15,38:1**.
- **Fraza pod hasłem** — jedna linia tuż pod nagłówkiem połowy (oba w
  `<hgroup>`, linia to `<p>`, nie nagłówek): „Zapisy na jazdy konne online" pod
  „Jeżdżę konno.", „System zapisów dla ośrodka jeździeckiego" pod „Prowadzę
  ośrodek.". Krój display 600, `clamp(19px, 1.7vw, 23px)`, `letter-spacing:
-0.01em`, w kolorze tekstu swojej połowy: `--fg` na `--accent-soft`
  (`rgb(18 36 26)` na `rgb(251 231 216)` = **13,55:1**) i biel na
  `--primary-strong` (`rgb(255 255 255)` na `rgb(0 82 49)` = **9,33:1**).
  Kontrast liczony jak w §2, z sRGB po przycięciu do gamutu. Zdanie i frazy są
  tekstem dla ludzi i wyszukiwarek (GLOSSARY.md, nota o słowach), te same dla
  gościa i zalogowanego; hasła połów się nie zmieniają.
- **W każdej połowie**: nagłówek z frazą, trzy zdania (18 px), ilustracja interfejsu,
  przycisk. Przyciski to pigułki 54 px, poniżej 560 px na całą szerokość.
  Przycisk prowadzi do rejestracji z zaznaczonym rodzajem konta.
- **Ilustracje interfejsu** to statyczne rysunki w białej karcie z
  `--shadow-md`: fragment listy slotów (godzina, instruktor, „2 z 3 wolne",
  „Zapisz się", „Twój zapis") i fragment arkusza limitów (kolumna „Koni
  zajętych" z plakietką „pełna"). Te same tokeny i proporcje co prawdziwe
  ekrany, ale bez `<button>` i tabel: `aria-hidden` plus jedno zdanie opisu
  dla czytników ekranu. Jedyny wyjątek to „Zapisz się" na liście slotów: link
  dla myszy i dotyku (`tabindex="-1"`, hover `--primary-soft`) — gość trafia
  na logowanie, zalogowany jeździec na listę ośrodków, ośrodek na swoje zapisy;
  profil bez roli dostaje sam rysunek. Obie rysują ten sam dzień z jednego źródła
  (`src/lib/landing/demo.ts`) regułami prawdziwych widoków, więc limity w
  arkuszu i na liście slotów zawsze się zgadzają.
- **Obrys fokusu**: `--primary-strong` na połowie jeźdźca, biały na połowie
  ośrodka (zielony zniknąłby na zielonym tle).
- **Pod połowami**, na `--bg`: „Masz już konto? Zaloguj się" (link
  `--primary`, podkreślony).
- **Zalogowany**: w połowie swojej roli „Mój panel" zamiast przycisku
  rejestracji, druga połowa bez przycisku, linia o logowaniu znika.
- **Kasztan** jest tu tłem całej połowy, więc limit dwóch użyć z §7 landingu
  nie dotyczy.
- **„Jeden dzień z getona.horse"** stoi pod połowami i linią o logowaniu, na
  `--bg`, w szerokości `container-page`. To oś czasu — uporządkowana lista
  sześciu momentów dnia. Moment to godzina (mono, `--muted`), rola, tytuł
  (`h3`, `clamp(24px, 2.8vw, 36px)`), jedno–dwa zdania (17 px, `--muted`) i
  zrzut ekranu. Nagłówek sekcji to `h2`, 800, `clamp(32px, 4vw, 52px)`. Treść
  co do słowa trzyma `src/lib/landing/day.ts`; komponent
  `src/components/landing/DayTimeline.astro` tylko ją rysuje.
  - **Rola** jest podpisana słowem („Ośrodek", „Jeździec") w pigułce w
    kolorach ról z §2 — kolor tylko powtarza napis.
  - **Od 900 px** pionowa linia 1 px `--border-2` biegnie pośrodku listy.
    Moment jeźdźca ma tekst po lewej, wyrównany do osi, i zrzut po prawej;
    moment ośrodka odwrotnie. Poniżej 900 px wszystko stoi jedno pod drugim:
    godzina, rola, tytuł, tekst, zrzut.
  - **„Jazda."** nie ma roli, tekstu ani zrzutu: tytuł 800,
    `clamp(60px, 10vw, 136px)`, `--primary`; od 900 px wyśrodkowany na osi,
    z własnym tłem, które przerywa linię.
  - **Ramka zrzutu**: pasek okna z trzema kropkami na `--surface`, obrys
    `--border-2`, `--r-lg`, `--shadow-md`. Zrzut zawsze wypełnia szerokość
    ramki; kadr ma wysokość najwyżej 0,75 szerokości (od 900 px) albo 1,3
    szerokości (poniżej), więc za wysoki zrzut jest ucinany od dołu, a niski
    stoi w całości. Boków nie przycinamy nigdy (dlatego `max-height` kadru,
    nie `object-fit: cover`). Poniżej 900 px ramka ma najwyżej 420 px.
  - **Dwie szerokości**: `<picture>` podaje od 900 px plik `-komputer`,
    poniżej `-telefon` (zrobiony w oknie 390 px, nie pomniejszony ekran z
    komputera). Obrazki mają `width`/`height`, `loading="lazy"` i `alt`
    mówiący, który to ekran i co na nim widać.
  - **Zrzuty tylko ze skryptu.** Pliki w `public/jeden-dzien/` powstają
    wyłącznie z `npm run shots:day` (§8), który odgrywa ten sam dzień na
    czystych danych demo — nigdy ręcznie, żeby obrazek nie przeczył tekstowi
    obok. Skrypt zapisuje też manifest `src/lib/landing/day-shots.json` (adres
    i wymiary każdego pliku), z którego strona bierze `src`, `width` i
    `height` — niczego nie poprawia się ręcznie.
  - **Zamknięcie**: `h2` „Jutro może tak wyglądać Twój dzień." i pod nim
    wyśrodkowane przyciski połów pod tymi samymi nazwami i adresami („Załóż
    konto" na `--accent`, „Załóż ośrodek" na `--primary-strong`, oba z białym
    tekstem). Zalogowany widzi jeden „Mój panel" prowadzący na stronę startową
    konta (`homeRouteOf` w `src/lib/auth/account.ts`). Oba nagłówki `h2` sekcji dzielą utility `landing-heading`.
  - Połowy, sekcja i zamknięcie są regionami nazwanymi swoimi nagłówkami
    (`aria-labelledby`), bo przyciski połów i zamknięcia nazywają się tak samo.
    Jedyne elementy z fokusem w sekcji to przyciski zamknięcia.
- **Stopka** stoi pod zamknięciem, poza `<main>`, jako `<footer>`: tło
  `--primary-strong` (ten sam token co połowa ośrodka) na całą szerokość okna,
  w `container-page` wyłącznie logo pełne (§4). Bez linków i noty o prawach.
  Widzi ją gość i zalogowany. To drugie i ostatnie ciemne tło w aplikacji (§1);
  inne ekrany stopki nie mają.
- Bez listy funkcji, FAQ, cennika, opinii, stopki z linkami — to MVP.

## 7. Zasady

- Język polski wszędzie. Ikony tylko lucide-react, tylko przy etykiecie.
- Akcent kasztanowy maks. 2 razy na ekran (poza landingiem, §6). Logo w górnym
  pasku i w stopce do tego limitu się nie wlicza (§4). Wyjątek: pola slotów
  treningowych w kalendarzu grafiku dnia (§5 „Kalendarz slotów”) — kasztan jest
  tam kolorem rodzaju slotu i powtarza się w każdym takim polu (spec #192).
- Bez animacji poza hover/focus (150 ms).
- Semantyka HTML zachowana: h1/h2, `<button>`, `<a>`, `<label for>`, `<ul><li>`.
  Testy E2E lokalizują elementy przez `getByRole` / `getByLabel`.
- Teksty przycisków, nagłówków i etykiet są kontraktem (lista w
  `context/foundation/test-plan.md` §6.3 i w `e2e/*.spec.ts`), nie zmieniamy ich.

## 8. Implementation notes

How the system above is wired into the code. Written for agents, hence English.

- **No dark mode.** The stable half and the footer of the landing page are dark _sections_ (§1, §6), not a theme. `global.css` carries no `.dark` block and no `@custom-variant dark`, and `Layout.astro` pins `<meta name="color-scheme" content="light">`.
- **Tokens live once**, in `src/styles/global.css`. `:root` holds the §2 names verbatim (`--surface`, `--muted`, `--primary`, `--accent`, …), so prototypes read 1:1 and `<style>` blocks use `var(--…)`. `@theme` carries typography and radii as literal values; `@theme inline` re-exports the palette as Tailwind utilities. `scripts/check-tokens.mjs` (part of `npm run lint`) rejects colour and font literals anywhere else; a new colour gets a token here.
- **E-mails are the exception to tokens.** Mail clients read neither CSS variables nor `oklch`, so an e-mail's content module carries `--primary`, `--fg` and `--muted` converted to sRGB hex as constants. Today that is only `src/lib/instructors/invitation-email.ts`. When one of these tokens changes in `global.css`, convert it again there by hand: `check-tokens.mjs` does not read `.ts` files, so nothing reports the difference.
- **Two name collisions with shadcn.** shadcn's `--muted` and `--accent` are _background_ colours; this document's are _text_ and _chestnut_. So `bg-muted` / `bg-accent` keep the shadcn meaning, helper text is `text-muted-foreground`, and chestnut is `bg-chestnut` / `bg-chestnut-soft` / `text-chestnut-ink`. A name from §2 is never mapped onto a shadcn utility.
- **Shared blocks** live in `src/components/ui/`: `Card`, `EmptyState`, `FailureState` (the account screens — sign-in, sign-up, confirm-email, set-up stable — use the homepage-style frame `src/pages/prototyp/strona-glowna/_AuthShell.astro`, and 404 the homepage 404), `RoleBadge`, `Tag` (row status pill — `odwołany`, `bez konia` as `warn`), `GhostButton` (§5 ghost button; `href` renders a link, otherwise a submit `<button>`), `DayNav`, `BarChart`, next to the shadcn components ("new-york" style, added with `npx shadcn@latest add [name]`).
- **Charts** are `BarChart.astro`: server-rendered HTML + CSS bars, no charting library and no client JavaScript, so it runs unchanged on workerd SSR. `orientation` is `vertical` for time series and `horizontal` for rankings. The series comes ready from the view model; the component computes only its axis scale. The drawing is `aria-hidden` and the same data sits in a `<details>` table ("Pokaż dane wykresu w tabeli"). Single series: `--primary` bars, a 2 px `--border-2` stub for zero, mono `--muted` labels, no chestnut.
- **Astro scoped styles stop at a child component's root.** `.foo h1` works when the markup sits in the page; to style a `<Card>` from outside, pass Tailwind utilities (`class="w-full max-w-[420px]"`) or wrap the slot content in your own element.
- **Account frame** (spec #162, prototype variant A): „Jeżdżę”, „Uczę” and the shared „Powiadomienia” render in `src/components/account/AccountLayout.astro` — top bar with the brand, the space switcher (only for an account with two spaces; the active segment carries the role colours of §2 through tokens: „Jeżdżę” `--accent-ink` on `--accent-soft`, „Uczę” `--primary-strong` on `--primary-soft`), the bell and the account menu; the tabs of the current space sit at the bottom edge on a phone and become the bar's second row from 900 px. Which space, switcher and tabs a page gets is answered by `src/lib/auth/account.ts`, never by the page. The frame has no account-kind pill. Pages whose body is shared with the owner's frame pass `narrow` (880 px column). The owner's frame is `Topbar.astro` + `StableTabBar.astro`, unchanged. The frame's `[open]` rule for the account menu lives in `src/components/rider/rider.css` (a lucide icon is outside Astro's style scope).
- **Chestnut today** (cap of two per screen, §7): the active „Jeżdżę” segment of the space switcher (two-space accounts only), the notification count on the bell, the own-booking slot pill and the "Zapisz grafik" button. Exception to the cap (spec #192, „treningowy — w kasztanowym”): every training slot cell of the schedule day calendar (`SlotCell` in `ScheduleDayForm.tsx`) is `bg-chestnut-soft` with a `border-chestnut` left edge — there chestnut is the colour of the slot kind, like a role colour, repeated on each such cell and always next to the word „treningowy”; it is not counted against the cap of two. The rider `RoleBadge` is no longer rendered (a person account has no pill). The landing page is exempt (§6): its rider half is chestnut throughout. The logo's ".horse" (`Logo.astro`, top bar and landing footer) does not count towards the cap; `--accent-on-dark` is used by the full logo only.
- **Space badges on „Powiadomienia”** (#166, prototype variant A; only for an account with more than one space): every notification carries its space as a pill in the role colours of §2 through tokens — „Jeżdżę” `--accent-ink` on `--accent-soft`, „Uczę” and „Ośrodek” `--primary-strong` on `--primary-soft` — and the filter „Wszystkie | Jeżdżę | Uczę” above the list is the `.rider-seg` nav of links with counts (in the owner's frame: plain pills in `powiadomienia.astro`). The „Jeżdżę” pill repeats on every card of that space, so it is counted as a role colour like the switcher segment, not against the cap of two.
- **Product name** is spelled once, in `src/lib/brand.ts`: the sentence "get on a" and the ending ".horse", from which both `LOGO_PARTS` and `PRODUCT_NAME` are derived; the logo, the default `<title>` in `Layout.astro` and `DAY_HEADING` read it from there.
- **Prototypes** in `context/changes/ui-redesign/design/*.html` are the geometry contract, not code to copy. They use container queries against a fake `.app` wrapper; the app has no such wrapper, so the same breakpoints are media queries.
- **Screenshots.** `scripts/shots.mjs` captures every screen at 390 px and 1440 px into `shots/` (gitignored) against a running preview; run `npm run db:demo` first so the statistics page has data. It sits outside `e2e/` so the suite never collects it. Accounts, the seed day, sign-in and page settling are shared with `shots-day.mjs` through `scripts/shots-lib.mjs`.
- **Landing screenshots.** `npm run shots:day` (`scripts/shots-day.mjs`) replays one day on the local stack — the stable opens the schedule, Anna sees her seeded 11:00 booking on the slot list, the stable assigns her a horse, Anna opens "Moje zapisy", the stable opens statistics — and after each step saves the relevant region, without the top bar, as WebP in two widths: `public/jeden-dzien/<grafik|sloty|zapisy-dnia|moje-zapisy|statystyki>-<komputer|telefon>.webp`, plus the manifest `src/lib/landing/day-shots.json` (address, width and height of every file; `src/lib/landing/day.ts` imports it, so file names, suffixes and the directory are spelled only in the script). Both are committed; `e2e/landing.spec.ts` checks declared against natural dimensions. It needs `npx supabase db reset && npm run db:demo` and a running preview (`SHOTS_BASE_URL`, default `:4173`). Before changing anything it checks that the preview answers and that the database is a clean seed with Anna's untouched 11:00 booking (active, no horse). Its only database write is the horse assignment, made through the UI as the stable; SQL is used for reading state only, and the seeded booking is neither deleted nor recreated. A second run without a reset sees the booking with a horse and stops with a message, writing nothing. On the phone shot the seat sheet is scrolled inside its container so the "Koni zajętych" column is fully in frame. Also outside `e2e/`.
