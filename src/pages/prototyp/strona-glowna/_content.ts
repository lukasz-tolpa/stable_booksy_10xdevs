import { SIGN_IN_ROUTE } from "@/lib/auth/roles";
import { signupDoorLabel, signupRoute } from "@/lib/auth/signup-doors";
import { CONTACT_EMAIL, PRODUCT_NAME } from "@/lib/brand";
import { DAY_MOMENTS, type DayShot } from "@/lib/landing/day";
import dayShots from "@/lib/landing/day-shots.json";
import type { UserRole } from "@/types";

/**
 * Treść i dane SEO strony głównej getona.horse — jedyne źródło słów dla wszystkich wariantów
 * prototypu (`_VariantA|B|C.astro`). Prototyp idzie do kosza, ten plik po werdykcie trafia
 * do produkcji: wariant może sekcję pominąć albo skrócić, ale nie pisze własnych tekstów.
 *
 * Skąd są fakty:
 * - funkcje i reguły — z kodu, migracji i testów (stan gałęzi `main` z 2026-12-03),
 * - cena, operator i kontakt — z odpowiedzi właściciela produktu i ze strony devtosky.com,
 * - czego nie potwierdza ani repozytorium, ani właściciel, stoi jako widoczny znacznik
 *   `[DO POTWIERDZENIA: …]` (funkcja `todo`); listę zwraca `openQuestions()`.
 *
 * Słownictwo: tytuł, opis, H1, nagłówki sekcji i pytania FAQ mówią słowami z wyszukiwarki
 * („stajnia”, „szkółka jeździecka”, „aplikacja”). Opisy funkcji trzymają się GLOSSARY.md
 * („ośrodek”, „zapis”, „limit miejsc”, „przydział konia”). To szerszy wyjątek niż ten
 * zapisany dziś w GLOSSARY.md (tytuł, opis, fraza pod hasłem) — do przyjęcia razem z werdyktem.
 *
 * Opinii, ocen, liczb klientów i logotypów nie ma, bo nie ma prawdziwych — sekcja „dowody” nie istnieje.
 */

// ── Adres i znaczniki luk ────────────────────────────────────────────────────

/** Domena produkcyjna: z niej powstają adres kanoniczny, Open Graph i JSON-LD strony głównej. */
export const SITE_URL = "https://getona.horse";

/** Początek widocznego znacznika luki; cały znacznik to `[DO POTWIERDZENIA: czego brakuje]`. */
export const OPEN_QUESTION_MARK = "[DO POTWIERDZENIA";

/** Znacznik faktu, którego nie ma w repozytorium ani w odpowiedziach właściciela. */
export function todo(what: string): string {
  return `${OPEN_QUESTION_MARK}: ${what}]`;
}

// ── Cena i operator (odpowiedzi właściciela) ─────────────────────────────────

/** Cena dla ośrodka: 100 zł brutto miesięcznie, pierwsze 3 miesiące bezpłatnie. */
export const PRICE = {
  amount: 100,
  currency: "PLN",
  vatIncluded: true,
  trialMonths: 3,
} as const;

const PRICE_LABEL = `${String(PRICE.amount)} zł`;
const TRIAL_LABEL = `Pierwsze ${String(PRICE.trialMonths)} miesiące bezpłatnie`;

/** Jeździec nic nie płaci za konto — abonament opłaca ośrodek (odpowiedź właściciela z 2026-12-05). Etykieta bez
    kropki stoi w cenniku obok okresu próbnego, zdanie z kropką — w tekście. Bez „konta jeźdźca”: konto jest jedno
    na osobę (ADR-0007). */
const RIDER_ACCOUNT_LABEL = "Jeźdźcy nie płacą za konto";
export const RIDER_ACCOUNT_NOTE = `${RIDER_ACCOUNT_LABEL}.`;

/** Kto prowadzi serwis. Nazwa, adres strony, e-mail i telefon — ze strony devtosky.com. NIP-u i adresu siedziby
    strona nie pokazuje (decyzja właściciela). */
export const OPERATOR = {
  name: "Dev to Sky",
  url: "https://devtosky.com/",
  email: CONTACT_EMAIL,
  phone: { label: "+48 503 525 003", href: "tel:+48503525003" },
} as const;

// ── Linki ────────────────────────────────────────────────────────────────────

export interface SiteLink {
  label: string;
  /** Docelowy adres linku. */
  href: string;
  /**
   * `true` — tej podstrony jeszcze nie ma. Link jest oznaczany jako planowany, a dopóki
   * podstrona nie powstanie, prowadzi do `fallback` (kotwicy na stronie głównej), jeśli jest.
   */
  planned?: boolean;
  fallback?: string;
  /** Link poza getona.horse. */
  external?: boolean;
}

/** Identyfikatory sekcji: z nich powstają kotwice nawigacji i atrybuty `id`. */
export const SECTIONS = {
  about: "o-aplikacji",
  problem: "problem",
  features: "funkcje",
  guarantees: "reguly",
  how: "jak-to-dziala",
  audiences: "dla-kogo",
  pricing: "cennik",
  start: "jak-zaczac",
  faq: "faq",
} as const;

export type SectionKey = keyof typeof SECTIONS;

const anchor = (section: SectionKey): string => `#${SECTIONS[section]}`;

/** Identyfikator `<main>` — cel linku „Przejdź do treści”. */
export const MAIN_ID = "tresc";

/** Krótkie nazwy sekcji: spis treści strony i skróty w stopce (nagłówki sekcji są na to za długie). */
export const SECTION_LABELS = {
  about: "Czym jest",
  problem: "Problem",
  features: "Funkcje",
  guarantees: "Reguły",
  how: "Jak to działa",
  audiences: "Dla kogo",
  pricing: "Cennik",
  start: "Jak zacząć",
  faq: "FAQ",
} as const satisfies Record<SectionKey, string>;

/** Spis treści strony (wariant z długimi sekcjami). */
export const TOC = { heading: "Na tej stronie" } as const;

/** Identyfikatory kart sekcji „Dla kogo” — cele kotwic z nawigacji i stopki. */
const AUDIENCE_IDS = {
  stable: "dla-osrodkow",
  instructor: "dla-instruktorow",
  rider: "dla-jezdzcow",
  boarder: "dla-pensjonariuszy",
} as const;

/** Wejścia do aplikacji — te same adresy i etykiety co na dzisiejszej stronie głównej. */
export const CTA = {
  /** Jedyne główne wezwanie strony: wejście „Załóż ośrodek” (#174). */
  primary: { label: signupDoorLabel("stable"), href: signupRoute("stable") },
  /** Drugie, ciche wejście dla każdej osoby: „Załóż konto”. */
  rider: { label: signupDoorLabel("account"), href: signupRoute("account") },
  signIn: { label: "Zaloguj się", href: SIGN_IN_ROUTE },
} as const satisfies Record<string, SiteLink>;

/** Zalogowany widzi w pasku „Mój panel” zamiast „Zaloguj się” — adres to strona startowa konta (`homeRouteOf`). */
export const PANEL_LABEL = "Mój panel";

/** Podstrony, których jeszcze nie ma (odpowiedź właściciela: wszystkie są planowane). */
export const PLANNED = {
  forStables: { label: "Dla ośrodków", href: "/dla-osrodkow", planned: true, fallback: `#${AUDIENCE_IDS.stable}` },
  forRiders: { label: "Dla jeźdźców", href: "/dla-jezdzcow", planned: true, fallback: `#${AUDIENCE_IDS.rider}` },
  guide: { label: "Poradnik", href: "/poradnik", planned: true },
  contact: { label: "Kontakt", href: "/kontakt", planned: true },
  terms: { label: "Regulamin", href: "/regulamin", planned: true },
  privacy: { label: "Polityka prywatności", href: "/polityka-prywatnosci", planned: true },
} as const satisfies Record<string, SiteLink>;

// ── SEO ──────────────────────────────────────────────────────────────────────

/**
 * Tytuł do ~60 znaków (fraza + marka), opis 140–160 znaków. Mapa fraz jest przy treści,
 * żeby zmiana tekstu i zmiana celu szły razem; wolumenów nie znamy i nie podajemy.
 */
export const SEO = {
  title: `Aplikacja dla stajni: zapisy na jazdy konne | ${PRODUCT_NAME}`,
  description: `Aplikacja dla stajni i szkółek jeździeckich: zapisy na jazdy konne online, grafik jazd, przydział koni i rozliczenia. ${PRICE_LABEL} miesięcznie, 3 miesiące bezpłatnie.`,
  phrases: {
    main: "zapisy na jazdy konne online",
    category: "aplikacja dla stajni",
    secondary: [
      "grafik jazd konnych",
      "system zapisów na jazdy konne",
      "aplikacja do zarządzania stajnią",
      "program dla szkółki jeździeckiej",
      "przydział koni",
      "rozliczanie jazd konnych",
      "pensjonat dla koni",
    ],
  },
} as const;

// ── Nawigacja ────────────────────────────────────────────────────────────────

export interface NavItem extends SiteLink {
  /** Sekcja, do której prowadzi pozycja; wariant bez tej sekcji pomija pozycję. */
  section: SectionKey;
}

/**
 * Pasek: logo prowadzi do „/”, potem pozycje, „Zaloguj się” i jedno wezwanie (`CTA.primary`).
 * Sekcje strony głównej są kotwicami; „Dla ośrodków” i „Dla jeźdźców” prowadzą na podstrony
 * odbiorców (w wariancie D — na jego podstrony, w A–C — do sekcji odbiorców przez `fallback`).
 */
export const NAV = {
  home: { label: PRODUCT_NAME, href: "/" },
  /** Pierwszy element strony dla klawiatury: przeskok nad paskiem do `<main>`. */
  skip: { label: "Przejdź do treści", href: `#${MAIN_ID}` },
  label: "Główna nawigacja",
  menuLabel: "Menu",
  items: [
    { label: "Funkcje", href: anchor("features"), section: "features" },
    { label: "Jak to działa", href: anchor("how"), section: "how" },
    { label: "Cennik", href: anchor("pricing"), section: "pricing" },
    { label: "FAQ", href: anchor("faq"), section: "faq" },
    { ...PLANNED.forStables, section: "audiences" },
    { ...PLANNED.forRiders, section: "audiences" },
  ] satisfies NavItem[],
  signIn: CTA.signIn,
  cta: CTA.primary,
} as const;

// ── Zrzuty ekranu ────────────────────────────────────────────────────────────

/**
 * Zrzut z sekcji „Jeden dzień” — plik, wymiary i opis ma jedno źródło: `day.ts` z manifestem
 * skryptu `npm run shots:day`. Zrzuty powstały przed wprowadzeniem przyjmowania zapisów;
 * przed produkcją trzeba je odświeżyć.
 */
function shot(name: keyof typeof dayShots): DayShot {
  const found = DAY_MOMENTS.find((moment) => moment.shot?.desktop.src === dayShots[name].desktop.src)?.shot;
  if (!found) throw new Error(`Brak zrzutu „${name}” w DAY_MOMENTS.`);
  return found;
}

/** Zrzut z telefonu nie wyższy niż 1,25 szerokości to jedna karta, nie ekran (8:00 „Aktywne”, 10:15 „Nadchodzące”):
    na każdej szerokości stoi sama na papierze — okno przeglądarki wokół niskiej karty rozpadało się na pasek
    z kropkami i osobną kartę. */
export const isCard = (shot: DayShot): boolean => shot.phone.height / shot.phone.width <= 1.25;

// ── Hero ─────────────────────────────────────────────────────────────────────

export const HERO = {
  eyebrow: "Dla stajni, szkółek i ośrodków jeździeckich",
  /** Jedyne H1 strony: nazywa kategorię produktu słowami z wyszukiwarki. */
  h1: "Aplikacja dla stajni: zapisy na jazdy konne online i grafik jazd",
  /** Slogan stoi pod H1 jako podtytuł, nie jako nagłówek. */
  slogan: "Bez telefonów, bez zeszytu, bez dubli.",
  lead: "Układasz grafik dnia i limity miejsc u instruktorów. Jeźdźcy sami zapisują się na wolne miejsca, a Ty przyjmujesz zapisy, przydzielasz konie i na koniec miesiąca masz gotowe rozliczenia.",
  cta: CTA.primary,
  /** Drugi, cichy krok dla tych, którzy chcą najpierw zobaczyć produkt. */
  secondary: { label: "Zobacz, jak to działa", href: anchor("how") } satisfies SiteLink,
  priceNote: `${PRICE_LABEL} brutto miesięcznie. ${TRIAL_LABEL}.`,
  rider: { lead: "Jeździsz konno?", link: CTA.rider },
  signIn: { lead: "Masz już konto?", link: CTA.signIn },
  /** Podgląd produktu: grafik dnia w panelu ośrodka i wolne miejsca widziane przez jeźdźca. */
  preview: { stable: shot("grafik"), rider: shot("sloty") },
} as const;

// ── Czym jest getona.horse ───────────────────────────────────────────────────

export const ABOUT = {
  heading: `Czym jest ${PRODUCT_NAME}`,
  paragraphs: [
    `${PRODUCT_NAME} to aplikacja internetowa do zapisów na jazdy konne i układania grafiku jazd. Ośrodek ustawia na każdy dzień godziny pracy, konie, instruktorów i limit miejsc; jeździec widzi wolne miejsca i zapisuje się sam; ośrodek przyjmuje zapis i przydziela konia.`,
    "Stajnia, szkółka jeździecka, klub czy stadnina — na tej stronie każde takie miejsce nazywamy ośrodkiem. Podstawą grafiku jest slot: jedna pełna godzina jednego instruktora, z własnym limitem miejsc.",
    `To nie jest program do wszystkiego w stajni. ${PRODUCT_NAME} nie prowadzi kart zdrowia koni, karnetów ani płatności online — robi jedną rzecz: porządkuje zapisy, grafik i miesięczne rozliczenie jazd.`,
  ],
} as const;

// ── Problem ──────────────────────────────────────────────────────────────────

export const PROBLEM = {
  heading: "Grafik jazd w zeszycie, zapisy przez telefon",
  intro:
    "Małe ośrodki prowadzą grafik ręcznie: w zeszycie, w arkuszu, na grupie w komunikatorze. Osoba, która układa dzień, sama pilnuje, który koń jest o danej godzinie wolny i czy zapisy się nie zderzają.",
  pains: [
    "Telefon dzwoni w trakcie jazdy, a wiadomość o odwołaniu przychodzi w nocy.",
    "Jeździec nie wie, czy jest wolne miejsce, dopóki ktoś mu nie odpisze.",
    "Dwie osoby dostają tego samego konia na tę samą godzinę.",
    "Na koniec miesiąca liczysz jazdy z zeszytu, żeby wiedzieć, kto ile jest winien.",
  ],
  closing: `Grafik jazd to nie zwykły kalendarz: miejsc nie może być więcej niż koni, a koń nie pójdzie pod dwóch jeźdźców naraz. Tego właśnie pilnuje ${PRODUCT_NAME}.`,
} as const;

// ── Funkcje ──────────────────────────────────────────────────────────────────

export interface Feature {
  id: string;
  /** Nagłówek funkcji — pełna fraza, czytelna i jako H2, i jako H3. */
  title: string;
  /** Jedno–dwa zdania do kart i skrótów. */
  summary: string;
  /** Krótkie punkty do wariantu z siatką funkcji. */
  points: readonly string[];
  /** Akapity do wariantu z długimi sekcjami. */
  body: readonly string[];
  /** Funkcja pokazywana także w najkrótszym wariancie. */
  core: boolean;
  /** Ekran, na którym tę funkcję widać; `null` — zrzutu jeszcze nie ma. */
  shot: DayShot | null;
}

export const FEATURES = {
  heading: "Co potrafi aplikacja: grafik jazd, zapisy online, konie i rozliczenia",
  /** Słowo przed tytułem wiersza w podpisie pod zrzutem kroku dnia („Funkcja: Grafik jazd na każdy dzień”). */
  linkLabel: "Funkcja",
  intro: `Sześć rzeczy, które ${PRODUCT_NAME} robi dla ośrodka jeździeckiego — od grafiku dnia po rozliczenie miesiąca.`,
  items: [
    {
      id: "grafik-jazd",
      title: "Grafik jazd na każdy dzień",
      summary:
        "Ustawiasz godziny pracy, konie i instruktorów pracujących danego dnia oraz limit miejsc każdego instruktora w każdej godzinie.",
      points: [
        "Arkusz limitów miejsc: wiersz na godzinę, kolumna na instruktora.",
        "Skróty „wszędzie 1”, „wszędzie 2” i „wszędzie 3” ustawiają instruktorowi cały dzień jednym kliknięciem.",
        "Kilka placów? Każda jazda ma swój — na przykład halę albo duży plac.",
        "Nowy dzień otwiera się jako szkic z ostatnio ułożonego dnia.",
      ],
      body: [
        "Grafik układa się dzień po dniu. Na każdy dzień wybierasz godziny pracy, zaznaczasz konie i instruktorów, którzy tego dnia pracują, i wpisujesz limit miejsc: ilu jeźdźców przyjmie dany instruktor o danej godzinie. Zero oznacza, że o tej godzinie nie prowadzi jazdy.",
        "Obok limitów stoi licznik „Koni zajętych”, który na bieżąco pokazuje, czy miejsc nie jest więcej niż koni. Grafiku, w którym na jedną godzinę wystawiono więcej miejsc rekreacyjnych niż koni pracujących tego dnia, nie da się zapisać.",
        "Nowy dzień otwiera się jako szkic: godziny, konie, instruktorzy i place są podpowiedziane z ostatnio ułożonego dnia, a limity miejsc wpisujesz od nowa. Dopóki nie zapiszesz grafiku, jeźdźcy niczego nie widzą. Grafik może układać także instruktor, któremu właściciel nada takie uprawnienie.",
      ],
      core: true,
      shot: shot("grafik"),
    },
    {
      id: "zapisy-online",
      title: "Zapisy na jazdy konne online",
      summary: "Jeździec widzi wolne miejsca u instruktorów i zapisuje się sam. Ty decydujesz, kogo przyjąć.",
      points: [
        "Jeździec widzi godzinę, instruktora, plac i liczbę wolnych miejsc — nigdy nazwiska innych jeźdźców.",
        "Każdy zapis czeka na Twoje przyjęcie; odrzucasz zawsze z powodem.",
        "Gdy miejsca u instruktora w danej godzinie się skończą, pozostałe czekające zapisy są odrzucane same, z powodem „Brak miejsc”.",
        "Jeździec odwołuje zapis sam, do chwili rozpoczęcia jazdy.",
      ],
      body: [
        "Jeździec zakłada konto, wybiera ośrodek z katalogu i dzień, a potem widzi listę wolnych miejsc: godzinę, instruktora, plac i to, ile miejsc zostało. Nie widzi, kto jeszcze jest zapisany. Klika „Zapisz się” — bez telefonu — i od razu widzi, że zapis czeka na przyjęcie przez ośrodek.",
        "Zapis nie zajmuje miejsca od razu. Trafia do Ciebie jako zapis do przyjęcia: widzisz jeźdźca, wolne miejsca i to, ilu innych czeka na ten sam slot. Przyjmujesz albo odrzucasz, podając powód, który jeździec zobaczy. Przyjąć ponad limit miejsc się nie da, a gdy miejsca w slocie się skończą, pozostałe czekające zapisy są odrzucane automatycznie. Na zapełniony slot zapisać się nie można — listy rezerwowej nie ma.",
        "O każdej decyzji jeździec dostaje powiadomienie w aplikacji, a Ty — o każdym nowym zapisie i o odwołaniu przyjętego zapisu. Jeździec może odwołać swój zapis sam, do chwili rozpoczęcia jazdy; po odwołaniu przyjętego zapisu miejsce od razu wraca do grafiku. Przyjęty zapis możesz też odwołać Ty, przed rozpoczęciem jazdy.",
      ],
      core: true,
      shot: shot("sloty"),
    },
    {
      id: "przydzial-koni",
      title: "Przydział koni bez dubli",
      summary:
        "Do przyjętego zapisu na jazdę rekreacyjną wskazujesz konia spośród tych, które pracują danego dnia. Jeden koń to jeden jeździec w godzinie.",
      points: [
        "Konia, który ma już jeźdźca o danej godzinie, nie da się przydzielić drugi raz.",
        "Zapis bez konia jest wyróżniony na liście dnia i policzony w panelu ośrodka.",
        "Konia przydziela też instruktor z własnym kontem — przy zapisach na swoje jazdy.",
        "Jeździec widzi swojego konia na stronie „Moje zapisy”.",
      ],
      body: [
        "Na liście zapisów dnia każdy przyjęty zapis ma pole „Koń”. Przy jeździe rekreacyjnej wybierasz spośród koni, które tego dnia pracują według grafiku; koń, który ma już jeźdźca o tej godzinie, nie jest dostępny. Jeden koń nie trafi więc do dwóch osób naraz — także wtedy, gdy jazdy prowadzą różni instruktorzy.",
        "Zapisy, które jeszcze nie mają konia, są oznaczone „bez konia”, a panel ośrodka pokazuje, ile ich jest w każdym z najbliższych dni. Konia może przydzielić właściciel albo instruktor z własnym kontem — ten drugi przy zapisach na swoje jazdy. Jeździec widzi przydzielonego konia przy swoim zapisie; przyjęty zapis bez konia ma do tego czasu informację „Koń zostanie przydzielony”.",
      ],
      core: true,
      shot: shot("zapisy-dnia"),
    },
    {
      id: "rozliczenia",
      title: "Rozliczenia jazd na koniec miesiąca",
      summary:
        "Aplikacja liczy każdemu jeźdźcowi miesiąc: jazdy razy stawka, plus koszty dodatkowe. Gotowe zestawienie pobierasz jako PDF.",
      points: [
        "Dwie stawki ośrodka — rekreacyjna i treningowa — oraz stawki indywidualne.",
        "Koszty dodatkowe z nazwą i kwotą, na przykład wyjazd na zawody.",
        "PDF z listą jazd: data, godzina, instruktor, koń.",
        "To zestawienie, nie faktura — płatności aplikacja nie śledzi.",
      ],
      body: [
        "Ustawiasz stawkę za jedną jazdę — osobno rekreacyjną i treningową — a w razie potrzeby stawkę indywidualną dla wybranego jeźdźca. Na stronie „Rozliczenia” każdy jeździec, który miał w miesiącu jazdę albo koszt dodatkowy, ma kartę: liczba jazd razy stawka, koszty dodatkowe i kwota „Do zapłaty”. Kwoty pojawiają się po ustawieniu stawki ośrodka. Jazdą jest każdy przyjęty, nieodwołany zapis, którego godzina minęła.",
        "Do rozliczenia jeźdźca dopiszesz koszt dodatkowy z własną nazwą i kwotą — na przykład wyjazd na zawody. Zmiana stawki nie przelicza minionych miesięcy.",
        "Rozliczenie pobierasz jako plik PDF: nazwa ośrodka, jeździec, lista jazd z datą, godziną, instruktorem i koniem oraz kwota do zapłaty. To zestawienie dla jeźdźca, nie faktura. Rozliczenia widzi tylko właściciel ośrodka; aplikacja nie przyjmuje płatności i nie zaznacza, kto już zapłacił.",
      ],
      core: false,
      shot: null,
    },
    {
      id: "pensjonat-dla-koni",
      title: "Pensjonat dla koni i jazdy na własnych koniach",
      summary: "Konie pensjonatowe, miesięczna opłata za pensjonat i sloty treningowe tylko dla pensjonariuszy.",
      points: [
        "Koń pensjonatowy jest przypisany do konta swojego właściciela.",
        "Opłata za pensjonat wchodzi do rozliczenia w każdym miesiącu pobytu konia.",
        "Sloty treningowe nie zużywają koni ośrodka.",
        "Pensjonariusz widzi zajętość placów, zanim wyjedzie na jazdę.",
      ],
      body: [
        "Jeśli w Twojej stajni stoją prywatne konie, dodajesz je jako konie pensjonatowe: imię konia, adres e-mail konta jego właściciela i dzień przyjazdu. Właściciel konia jest odtąd w ośrodku pensjonariuszem. Każdemu koniowi ustawiasz miesięczną opłatę za pensjonat. Wchodzi ona w całości do rozliczenia pensjonariusza w każdym miesiącu pobytu, także w miesiącu przyjazdu i wyjazdu.",
        "Dla pensjonariuszy wystawiasz w grafiku sloty treningowe. Zapisują się na nie tylko oni, na własnych koniach, więc takie jazdy nie zabierają koni ośrodka. W miesiącach pobytu konia pensjonariusz zapisuje się wyłącznie na sloty treningowe, a jego jazdy są liczone po stawce treningowej.",
        "Pensjonariusz widzi swoje konie, ich pobyty i opłatę za pensjonat, a także zajętość placów w dniach pobytu swojego konia: ile miejsc jest zajętych na każdym placu w każdej godzinie, z instruktorem i rodzajem slotu — bez nazwisk jeźdźców i bez koni. Pobyt konia może zakończyć ośrodek albo sam pensjonariusz.",
      ],
      core: false,
      shot: null,
    },
    {
      id: "statystyki",
      title: "Statystyki: obłożenie grafiku i obciążenie koni",
      summary:
        "Jazdy, godziny jazd, obłożenie grafiku i odwołania w dowolnym okresie — oraz to, ile pracował każdy koń.",
      points: [
        "Okres wybierasz sam: od dnia do dnia.",
        "Obciążenie każdego konia: liczba jazd i godziny jazd.",
        "Jeźdźcy od najaktywniejszego, z liczbą jazd i odwołań.",
        "Podsumowanie miesiąca z listą jazd każdego jeźdźca.",
      ],
      body: [
        "Strona „Statystyki” pokazuje wybrany okres w czterech liczbach: jazdy, godziny jazd, obłożenie grafiku i odwołania. Obłożenie grafiku to udział wystawionych miejsc, na których odbyła się jazda.",
        "Osobna tabela pokazuje obciążenie koni: ile jazd i ile godzin miał każdy koń, także ten, który stał w grafiku i nie pracował. Jest też tabela jeźdźców — od najaktywniejszego — z liczbą jazd, godzin i odwołań.",
        "W panelu ośrodka masz skrót z ostatnich 30 dni i najbliższe 7 dni: który dzień ma już grafik, ile miejsc jest zajętych i ile zapisów nie ma jeszcze konia.",
      ],
      core: false,
      shot: shot("statystyki"),
    },
  ] satisfies Feature[],
} as const;

/** Wiersz „Funkcje”, który opisuje ekran ze zrzutu kroku dnia: zrzut w kroku jest linkiem do tego wiersza, a godzina
    przy wierszu — linkiem z powrotem do kroku. Zwykle to wiersz z tym samym zrzutem; „Moje zapisy” (10:15, jeździec
    odwołuje swój zapis) opisuje wiersz zapisów online. */
export const featureFor = (screen: DayShot | null) => {
  if (screen === null) return undefined;
  const same = (other: DayShot | null) => other?.phone.src === screen.phone.src;
  const id = same(shot("moje-zapisy")) ? "zapisy-online" : null;
  return FEATURES.items.find((feature) => (id === null ? same(feature.shot) : feature.id === id));
};

/** Wiersz funkcji strony: `id` wiersza i `retells` — id wiersza „Funkcje” strony głównej, który opowiada (bez
    `retells` wiersz jest tym samym wierszem co na stronie głównej). */
export interface FeatureRow {
  id: string;
  retells?: string;
}

/** Zrzut w kroku dnia prowadzi do wiersza funkcji, który opisuje ten ekran, a podpis pod zrzutem nazywa ten wiersz:
    do wiersza na tej samej stronie, gdy strona go ma (`rows`), a do „Funkcji” strony głównej tylko wtedy, gdy nie ma.
    Domyślnie wiersze strony głównej. */
export const featureLink = (screen: DayShot | null, rows: readonly FeatureRow[] = FEATURES.items) => {
  const feature = featureFor(screen);
  if (!feature) return {};
  const local = rows.find((row) => (row.retells ?? row.id) === feature.id);
  return {
    href: local ? `#${local.id}` : `/#${feature.id}`,
    label: `${FEATURES.linkLabel}: ${feature.title}`,
  };
};

// ── Reguły, których pilnuje aplikacja ────────────────────────────────────────

export const GUARANTEES = {
  heading: `Czego ${PRODUCT_NAME} pilnuje za Ciebie`,
  intro: "Reguły, które w zeszycie trzeba pamiętać, tutaj są wpisane w aplikację.",
  items: [
    {
      title: "Miejsc nie więcej niż koni",
      text: "Suma limitów miejsc jazd rekreacyjnych w jednej godzinie nie przekroczy liczby koni, które tego dnia pracują. Takiego grafiku nie da się zapisać.",
    },
    {
      title: "Jeden koń, jeden jeździec",
      text: "Koń ma najwyżej jednego jeźdźca w danej godzinie — także gdy jazdy prowadzą różni instruktorzy.",
    },
    {
      title: "Nikt ponad limit miejsc",
      text: "Zapisu ponad limit miejsc nie da się przyjąć — nawet gdy kilka zapisów jest przyjmowanych w tej samej chwili.",
    },
    {
      title: "Grafik nie gubi przyjętych zapisów",
      text: "Zmiany grafiku, która zostawiłaby przyjęte zapisy bez godziny, instruktora albo konia, nie da się zapisać. Aplikacja mówi, co blokuje zmianę.",
    },
    {
      title: "Jeden zapis na godzinę",
      text: "Jeździec ma w ośrodku najwyżej jeden zapis na daną godzinę, więc nie zajmie dwóch miejsc naraz.",
    },
    {
      title: "Jeździec nie widzi innych jeźdźców",
      text: "Jeździec zna liczbę wolnych miejsc i własne zapisy — nigdy tego, kto jeszcze jedzie.",
    },
  ],
} as const;

// ── Jak to działa: jeden dzień ───────────────────────────────────────────────

export interface Moment {
  time: string;
  /** Czyj to krok; `null` to moment wspólny („Jazda.”). */
  role: UserRole | null;
  title: string;
  text: string | null;
  shot: DayShot | null;
}

/**
 * Nowa wersja osi „Jeden dzień” z `src/lib/landing/day.ts`: dochodzi krok przyjęcia zapisu
 * (zapis po kliknięciu jest oczekujący) i rozliczenia na koniec miesiąca.
 */
export const HOW = {
  heading: `Jak to działa: jeden dzień z ${PRODUCT_NAME}`,
  intro: "Ten sam dzień widziany przez ośrodek i przez jeźdźca — od ułożenia grafiku po rozliczenie miesiąca.",
  /** Spis momentów, który na telefonie otwiera rząd zegara (na komputerze ten spis to tarcza z godzinami). */
  index: { label: "Momenty dnia", open: "Pokaż wszystkie momenty dnia", night: "Teraz noc. Zamknij listę." },
  moments: [
    {
      time: "wczoraj, 19:00",
      role: "instructor",
      title: "Ośrodek układa grafik na jutro.",
      text: "Godziny pracy, konie, instruktorzy i limit miejsc w każdej godzinie. Licznik „Koni zajętych” pokazuje, czy miejsc na jazdy rekreacyjne nie jest więcej niż koni.",
      shot: shot("grafik"),
    },
    {
      time: "19:20",
      role: "rider",
      title: "Anna zapisuje się na 11:00.",
      text: "Wybiera ośrodek i dzień, widzi wolne miejsca u instruktorów i klika „Zapisz się”. Zapis czeka na przyjęcie przez ośrodek.",
      shot: null,
    },
    {
      time: "19:40",
      role: "instructor",
      title: "Ośrodek przyjmuje zapis.",
      text: "Zapis Anny pojawia się na stronie „Zapisy do przyjęcia”. Po przyjęciu miejsce jest zajęte, a Anna widzi przy 11:00 oznaczenie „Twój zapis”.",
      shot: shot("sloty"),
    },
    {
      time: "dziś, 08:00",
      role: "instructor",
      title: "Ośrodek przydziela konie.",
      text: "Na liście zapisów dnia przyjęte zapisy dostają konie — Anna dostaje Bellę. Ten sam koń nie trafi do dwóch osób w jednej godzinie.",
      shot: shot("zapisy-dnia"),
    },
    {
      time: "10:15",
      role: "rider",
      title: "Anna sprawdza swoje zapisy.",
      text: "Widzi godzinę, instruktorkę i konia: 11:00, Joanna Wrona, Bella. Gdyby coś wypadło, odwoła zapis sama, a miejsce wróci do grafiku.",
      shot: shot("moje-zapisy"),
    },
    { time: "11:00", role: null, title: "Jazda.", text: null, shot: null },
    {
      time: "koniec miesiąca",
      role: "instructor",
      title: "Ośrodek podsumowuje miesiąc.",
      text: "Statystyki pokazują obłożenie grafiku, godziny jazd i obciążenie każdego konia, a rozliczenia — ile jazd miał każdy jeździec i ile jest do zapłaty.",
      shot: shot("statystyki"),
    },
  ] satisfies Moment[],
} as const;

// ── Dla kogo ─────────────────────────────────────────────────────────────────

export interface Audience {
  id: string;
  title: string;
  text: string;
  /** Wejście do aplikacji dla tej roli, jeśli ma własną rejestrację. */
  cta?: SiteLink;
  /** Planowana podstrona z rozwinięciem. */
  more?: SiteLink;
  /** Moment dnia tej roli (`time` z `HOW.moments`): jego godzina stoi nad tytułem odbiorcy i prowadzi do sceny dnia. */
  moment?: string;
}

export const AUDIENCES = {
  heading: `Dla kogo jest ${PRODUCT_NAME}`,
  intro:
    "Każdy widzi tylko to, czego potrzebuje: jeździec zna liczbę wolnych miejsc, ale nie wie, kto jeszcze jest zapisany.",
  items: [
    {
      id: AUDIENCE_IDS.stable,
      title: "Dla właściciela stajni i ośrodka jeździeckiego",
      text: "Układasz grafik, przyjmujesz zapisy, przydzielasz konie i przygotowujesz rozliczenia. W panelu widzisz najbliższe 7 dni i ostatnie 30.",
      cta: CTA.primary,
      more: { ...PLANNED.forStables, label: "Więcej dla ośrodków" },
      moment: "wczoraj, 19:00",
    },
    {
      id: AUDIENCE_IDS.rider,
      title: "Dla jeźdźca",
      text: `Zakładasz jedno konto i zapisujesz się w każdym ośrodku, który korzysta z ${PRODUCT_NAME}. Widzisz wolne miejsca, stan swojego zapisu, przydzielonego konia i podsumowanie jazd w miesiącu.`,
      cta: CTA.rider,
      more: { ...PLANNED.forRiders, label: "Więcej dla jeźdźców" },
      moment: "19:20",
    },
    {
      id: AUDIENCE_IDS.instructor,
      title: "Dla instruktora jazdy konnej",
      text: "Zaproszenie od właściciela dostajesz e-mailem. Przyjmujesz je na swoje konto albo zakładasz konto z linku. Masz w nim swoje jazdy z listą jeźdźców i koni, zapisy do przyjęcia i podsumowanie miesiąca. Z uprawnieniem od właściciela układasz też grafik całego ośrodka.",
      moment: "11:00",
    },
    {
      id: AUDIENCE_IDS.boarder,
      title: "Dla pensjonariusza z własnym koniem",
      text: "Zapisujesz się na sloty treningowe na swoim koniu, widzisz zajętość placów i miesięczną opłatę za pensjonat.",
      moment: "koniec miesiąca",
    },
  ] satisfies Audience[],
} as const;

// ── Cennik ───────────────────────────────────────────────────────────────────

export const PRICING = {
  heading: `Cennik: ${PRICE_LABEL} miesięcznie za ośrodek`,
  intro: `Cena za jeden ośrodek. ${TRIAL_LABEL}. ${RIDER_ACCOUNT_NOTE}`,
  plan: {
    name: "Ośrodek",
    price: PRICE_LABEL,
    period: "miesięcznie, brutto",
    /** Pod liczbą w wariancie D: okres i jednostkę mówi już nagłówek cennika („miesięcznie za ośrodek”). */
    tax: "brutto",
    unit: "za jeden ośrodek",
    trial: TRIAL_LABEL,
    /** Pod okresem próbnym: jeźdźcy ośrodka za konto nie płacą. */
    riders: RIDER_ACCOUNT_LABEL,
    /** Co ośrodek robi w aplikacji — lista funkcji, nie obietnica limitów. */
    includesHeading: "W aplikacji",
    includes: [
      "Grafik dnia z limitami miejsc i placami",
      "Zapisy online z przyjmowaniem i odrzucaniem",
      "Przydział koni",
      "Rozliczenia miesięczne i PDF z rozliczeniem jeźdźca",
      "Konie pensjonatowe i sloty treningowe",
      "Statystyki i podsumowanie miesiąca",
      "Zaproszenia dla instruktorów",
    ],
    /** Warunki, których właściciel jeszcze nie potwierdził — widoczne, dopóki nie zostaną uzupełnione. */
    openHeading: "Warunki do potwierdzenia",
    open: [
      `Konta pensjonariuszy: ${todo("czy są bezpłatne")}`,
      `Konta instruktorów: ${todo("czy są bezpłatne")}`,
      `Liczba koni, instruktorów i jeźdźców: ${todo("czy cena od niej zależy")}`,
      `Po ${String(PRICE.trialMonths)} bezpłatnych miesiącach: ${todo("jak wygląda płatność i czy przy rejestracji podaje się kartę")}`,
    ],
    cta: CTA.primary,
  },
} as const;

// ── Jak zacząć ───────────────────────────────────────────────────────────────

export const START = {
  heading: `Jak zacząć z ${PRODUCT_NAME}`,
  steps: [
    {
      title: "Załóż ośrodek",
      text: "Podajesz imię i nazwisko, e-mail i hasło, a potem nazwę ośrodka i miejscowość.",
    },
    {
      title: "Dodaj konie i instruktorów",
      text: "Koń to imię i opcjonalna notatka. Instruktora zapraszasz adresem e-mail: wysyłamy mu link z zaproszeniem, a Ty możesz też przekazać go sam.",
    },
    {
      title: "Ułóż pierwszy dzień",
      text: "Godziny pracy, konie, instruktorzy i limity miejsc. Po zapisaniu grafiku dzień jest widoczny dla jeźdźców.",
    },
    {
      title: "Powiedz jeźdźcom o aplikacji",
      text: "Jeźdźcy zakładają konto i znajdują Twój ośrodek w katalogu po nazwie albo miejscowości.",
    },
  ],
  cta: CTA.primary,
} as const;

// ── FAQ ──────────────────────────────────────────────────────────────────────

export type FaqGroupId = "zapisy" | "grafik" | "rozliczenia" | "start";

export interface FaqItem {
  id: string;
  group: FaqGroupId;
  /** Pytanie tak, jak wpisałby je użytkownik; na stronie jest nagłówkiem H3. */
  question: string;
  /** Zwykły tekst, 2–4 zdania, zrozumiały bez reszty strony — ten sam trafia do JSON-LD. */
  answer: string;
  /** Zapytania z długiego ogona, w które celuje pytanie (do mapy fraz; nie są renderowane). */
  targets: readonly string[];
}

export const FAQ = {
  heading: `Najczęstsze pytania o ${PRODUCT_NAME}`,
  intro: "Odpowiedzi na pytania, które warto zadać przed założeniem konta.",
  /** Grupy tematyczne dla wariantu z FAQ pogrupowanym; tytuły grup nie są nagłówkami. */
  groups: [
    { id: "zapisy", title: "Zapisy na jazdy" },
    { id: "grafik", title: "Grafik i konie" },
    { id: "rozliczenia", title: "Rozliczenia i pensjonat" },
    { id: "start", title: "Cena, start i dane" },
  ] satisfies { id: FaqGroupId; title: string }[],
  items: [
    {
      id: "zapisy-online",
      group: "zapisy",
      question: "Czy jeźdźcy mogą sami zapisywać się na jazdy konne przez internet?",
      answer:
        "Tak. Jeździec zakłada konto, wybiera ośrodek i dzień, widzi wolne miejsca u instruktorów i klika „Zapisz się” — bez telefonu. Zapis czeka na przyjęcie przez ośrodek i dopiero po przyjęciu zajmuje miejsce. Grafik ośrodka jest widoczny po zalogowaniu.",
      targets: ["zapisy na jazdy konne online", "czy jeźdźcy mogą sami zapisywać się na jazdy", "jazda konna zapisy"],
    },
    {
      id: "przyjecie-zapisu",
      group: "zapisy",
      question: "Skąd jeździec wie, że stajnia przyjęła jego zapis na jazdę?",
      answer: `Jeździec dostaje w aplikacji powiadomienie „Ośrodek przyjął Twój zapis”, a przy tej godzinie w grafiku ośrodka widzi oznaczenie „Twój zapis” zamiast „Czekasz na przyjęcie”. Gdy ośrodek zapis odrzuci, jeździec widzi podany powód, a zapis, o którym ośrodek nie zdecyduje przed rozpoczęciem jazdy, wygasa. O zapisach ${PRODUCT_NAME} nie wysyła SMS-ów ani e-maili: powiadomienia są widoczne po zalogowaniu.`,
      targets: [
        "skąd wiem że stajnia potwierdziła mój zapis na jazdę",
        "potwierdzenie zapisu na jazdę konną",
        "aplikacja dla stajni powiadomienia sms",
      ],
    },
    {
      id: "odwolanie-jazdy",
      group: "zapisy",
      question: "Do kiedy jeździec może odwołać jazdę konną?",
      answer: `W ${PRODUCT_NAME} jeździec odwołuje swój zapis sam, do chwili rozpoczęcia jazdy, bez podawania powodu. Zwolnione miejsce od razu wraca do grafiku, a przydzielony koń jest znów wolny. Aplikacja nie ma wcześniejszego terminu odwołania ani opłat za późne odwołanie — jeśli regulamin Twojej stajni przewiduje na przykład 24 godziny, pilnujesz tego sam.`,
      targets: [
        "do kiedy można odwołać jazdę konną",
        "odwołanie jazdy konnej zasady",
        "regulamin jazd konnych odwołanie 24h",
      ],
    },
    {
      id: "przydzial-koni",
      group: "grafik",
      question: "Jak przydzielać konie jeźdźcom w szkółce jeździeckiej?",
      answer: `W ${PRODUCT_NAME} konia przydziela właściciel ośrodka albo instruktor z własnym kontem — ten drugi przy zapisach na swoje jazdy — do przyjętego zapisu, spośród koni pracujących danego dnia. Ten sam koń nie trafi do dwóch jeźdźców w jednej godzinie. Jeździec widzi przydzielonego konia przy swoim zapisie; sam konia nie wybiera — wyjątkiem jest pensjonariusz, który jeździ na własnym koniu.`,
      targets: [
        "jak przydzielać konie do jeźdźców",
        "przydział koni szkółka jeździecka",
        "program dla szkółki jeździeckiej",
      ],
    },
    {
      id: "zmiana-grafiku",
      group: "grafik",
      question: "Co się stanie z zapisami, gdy zmienię grafik jazd?",
      answer:
        "Przyjętych zapisów zmiana grafiku nie porzuci: jeśli skrócenie godzin, obniżenie limitu miejsc albo wypisanie instruktora lub konia zderza się z przyjętymi zapisami, aplikacja nie zapisze zmiany i pokaże, co ją blokuje. Zapisy, które dopiero czekają na przyjęcie, są odrzucane automatycznie z powodem „Ośrodek zmienił grafik”, gdy ich slot znika z grafiku, dostaje limit zero albo zmienia plac lub rodzaj; jeździec dostaje powiadomienie w aplikacji.",
      targets: ["zmiana grafiku jazd powiadomienie", "grafik jazd konnych program", "grafik stajni aplikacja"],
    },
    {
      id: "kalendarz-czy-aplikacja",
      group: "grafik",
      question: "Czym aplikacja dla stajni różni się od zwykłego kalendarza albo arkusza?",
      answer: `Kalendarz i arkusz pilnują godzin, ale nie koni. W ${PRODUCT_NAME} miejsc na jazdy rekreacyjne w jednej godzinie nie może być więcej niż koni pracujących tego dnia, koń nie dostanie dwóch jeźdźców naraz, a zapisu ponad limit miejsc nie da się przyjąć. Jeźdźcy zapisują się sami, a rozliczenie miesiąca liczy się samo — z jazd każdego jeźdźca.`,
      targets: [
        "aplikacja dla stajni",
        "aplikacja do zarządzania stajnią",
        "grafik jazd konnych excel",
        "program dla stajni czy kalendarz",
      ],
    },
    {
      id: "rozliczenie-miesiaca",
      group: "rozliczenia",
      question: "Jak rozliczać jazdy konne i pensjonat na koniec miesiąca?",
      answer: `W ${PRODUCT_NAME} ustawiasz stawkę za jazdę i miesięczną opłatę za pensjonat, a aplikacja liczy każdemu jeźdźcowi miesiąc: liczba jazd razy stawka, plus opłata za pensjonat i koszty dodatkowe. Wynik to kwota „Do zapłaty” i plik PDF z listą jazd, który pobierasz dla jeźdźca. To zestawienie, nie faktura — aplikacja nie przyjmuje płatności i nie zaznacza, kto już zapłacił.`,
      targets: ["rozliczanie jazd konnych program", "jak rozliczać jazdy konne i pensjonat", "zestawienie jazd pdf"],
    },
    {
      id: "pensjonat",
      group: "rozliczenia",
      question: `Czy ${PRODUCT_NAME} obsługuje pensjonat dla koni?`,
      answer:
        "Tak, w zakresie jazd i rozliczeń. Dodajesz konie pensjonatowe, ustawiasz miesięczną opłatę za pensjonat i wystawiasz sloty treningowe, na które pensjonariusze zapisują się na własnych koniach. Pensjonariusz widzi też zajętość placów. Aplikacja nie prowadzi natomiast kart zdrowia, zabiegów ani żywienia koni.",
      targets: [
        "program do pensjonatu dla koni",
        "pensjonat dla koni rozliczenia",
        "czy program dla stajni obsługuje pensjonat",
      ],
    },
    {
      id: "cena",
      group: "start",
      question: `Ile kosztuje ${PRODUCT_NAME}?`,
      answer: `Ośrodek płaci ${PRICE_LABEL} brutto miesięcznie, a pierwsze ${String(PRICE.trialMonths)} miesiące są bezpłatne. ${RIDER_ACCOUNT_NOTE} ${todo("czy instruktorzy płacą za konto, czy cena zależy od liczby koni i co dzieje się po bezpłatnych miesiącach")}`,
      targets: [
        "ile kosztuje program dla stajni",
        "aplikacja dla stajni cena",
        "darmowy okres próbny program dla stajni",
      ],
    },
    {
      id: "telefon",
      group: "start",
      question: "Czy trzeba instalować aplikację i czy działa na telefonie?",
      answer: `Nie trzeba niczego instalować. ${PRODUCT_NAME} działa w przeglądarce, na telefonie i na komputerze — wystarczy konto. Nie ma osobnej aplikacji w App Store ani w Google Play.`,
      targets: [
        "czy program dla stajni działa na telefonie",
        "czy trzeba instalować aplikację",
        "aplikacja jeździecka",
      ],
    },
    {
      id: "mala-stajnia",
      group: "start",
      question: `Czy ${PRODUCT_NAME} nadaje się dla małej stajni z kilkoma końmi?`,
      answer:
        "Tak. Na start wystarczy jeden koń i jeden instruktor, którym jest właściciel: zakładasz konto, dodajesz konie i układasz pierwszy dzień. Jedno ograniczenie warto znać od razu: każda jazda w grafiku to pełna godzina u jednego instruktora.",
      targets: ["program dla małej stajni", "czy program dla stajni nadaje się dla małej szkółki jeździeckiej"],
    },
    {
      id: "dane-jezdzcow",
      group: "start",
      question: `Kto widzi dane jeźdźców w ${PRODUCT_NAME}?`,
      answer:
        "Każdy widzi tylko to, czego potrzebuje. Jeździec zna liczbę wolnych miejsc, ale nie wie, kto jeszcze jest zapisany; ośrodek widzi imię i nazwisko swoich jeźdźców, a adres e-mail — przy zapisie czekającym na przyjęcie i przy pensjonariuszu; instruktor widzi wyłącznie zapisy na swoje sloty, a przy czekających na przyjęcie także e-mail jeźdźca. Ośrodek nie ma wglądu w zapisy, jeźdźców ani rozliczenia innych ośrodków. Przy rejestracji aplikacja prosi o imię i nazwisko, e-mail i hasło — numeru telefonu nie zbiera.",
      targets: ["czy dane klientów stajni są bezpieczne w aplikacji", "kto widzi dane jeźdźców"],
    },
  ] satisfies FaqItem[],
} as const;

// ── Ilustracje ───────────────────────────────────────────────────────────────

/** Plik ilustracji w `public/prototyp/ilustracje/` (`<name>-<szerokość>.avif|webp`); wymiary największego pliku. */
export interface ArtFile {
  name: string;
  widths: readonly number[];
  width: number;
  height: number;
}

export interface Art extends ArtFile {
  /** Kadr na telefon (poniżej 640 px): mniej budynku, większe konie. */
  phone?: ArtFile;
  /** Moment dnia (`time` z `HOW.moments`), który ilustracja pokazuje: stoi w jego kroku sceny dnia, pod ekranem. */
  moment?: string;
}

/** Ilustracje: wycinane, kanciaste płaszczyzny w języku znaku konia (terakota, papier, tusz), bez tekstu. Pora dnia
    jest w samym obrazie — nocą światło w oknach boksów, rano długie cienie i łuna. Dekoracyjne: stoją obok tekstu,
    który mówi to samo. */
export const ART = {
  /** Stajnia nocą (cztery boksy, trzy konie, każdy inaczej, czwarty boks pusty) — zamknięcie strony głównej
      i stron dla odbiorców, stoi na linii stopki. Na stronie głównej też w scenie dnia pod 19:20 (Anna zapisuje się
      wieczorem z domu, a ośrodek śpi): ta sama stajnia z tego samego miejsca co o 8:00 i 10:15, więc dzień otwiera
      i zamyka ten sam obraz. Pod 19:20 na każdej szerokości bliski kadr (szczyt i dwa pierwsze boksy, konie
      w oknach), a cała oświetlona stajnia zostaje na zamknięcie. Na telefonie dwa pierwsze boksy. Rysunek kończy się na 2245 z 2400 px szerokości
      pliku — dalej tylko pole nocy. */
  night: {
    name: "stajnia-noc",
    widths: [800, 1600, 2400],
    width: 2400,
    height: 937,
    phone: { name: "stajnia-noc-tel", widths: [640, 1280], width: 1280, height: 781 },
    moment: "19:20",
  },
  /** Ośrodek rano: ta sama stajnia co nocą, z tego samego miejsca (widok z ukosa, dwuspadowy dach, cztery boksy
      w tej samej kolejności), w niskim porannym słońcu: łuna na szczycie, długie cienie w prawo — stajenny
      prowadzi Bellę wzdłuż boksów (w pierwszym otwarta górna połówka drzwi). W scenie dnia pod krokiem 08:00: koń przydzielony, koń wychodzi. Ten sam
      kadr co 10:15, więc dzień czyta się jak poklatkowe ujęcie jednego miejsca, a godzinę niesie światło. Budynek
      w leśnej zieleni pola nocy (nie w morskim modelu), Bella w jednej maści o każdej godzinie: kasztan, kremowa
      łata na zadzie, kremowa strzałka, ciemna grzywa i ogon. Na telefonie szczyt i dwa pierwsze boksy — postacie
      większe. */
  stable: {
    name: "osrodek-rano",
    widths: [640, 1280],
    width: 1280,
    height: 576,
    phone: { name: "osrodek-rano-tel", widths: [640, 1280], width: 1280, height: 842 },
    moment: "dziś, 08:00",
  },
  /** Przed jazdą, 10:15: przed tą samą stajnią (pierwszy boks pusty, Bella już wyszła) Anna stoi przy osiodłanej
      Belli i sprawdza w telefonie swoje zapisy. Spokojny koń bez smug — galop i smugi znaku należą tylko do
      kulminacji „11:00 Jazda.”. Kadr i skala jak o 8:00; słońce stoi wyżej: szczyt bledszy, cienie krótkie, pod
      nogami. */
  rider: {
    name: "jezdziec-przed-jazda",
    widths: [640, 1280],
    width: 1280,
    height: 576,
    phone: { name: "jezdziec-przed-jazda-tel", widths: [640, 1280], width: 1280, height: 842 },
    moment: "10:15",
  },
  /** Ludzie stajni za dnia przed tą samą zieloną stajnią, od lewej: właściciel z tabletem przy otwartym boksie, Anna
      z osiodłaną kasztanową klaczą, instruktorka przy płocie placu z uniesioną ręką — w kolejności wejść „Kim jesteś
      w ośrodku?” na stronie logowania. Bez nieba: tło wycięte do przezroczystości, scena stoi na kresce listy wejść.
      Powstała bez obrazów wzorcowych (Higgsfield Z Image), więc klacz nie ma kremowej łaty Belli, a twarze są bez
      rysów — do podmiany przy następnej partii ilustracji. Jeden kadr na każdą szerokość. */
  people: { name: "ludzie-stajni", widths: [640, 1280], width: 1280, height: 453 },
} as const satisfies Record<string, Art>;

// ── Zamknięcie ───────────────────────────────────────────────────────────────

export const CLOSING = {
  /** Nagłówek zamknięcia na każdej stronie: strona kończy się wieczorem, od którego zaczyna się jutro — tą samą
      godziną, którą otwiera hero (19:00, ośrodek układa grafik). Zdanie pod nim nie powtarza „dziś wieczorem”. */
  heading: "Jutro zaczyna się dziś wieczorem.",
  text: `Ułóż grafik, a jeźdźcy zapiszą się na wolne miejsca sami. ${TRIAL_LABEL}.`,
  cta: CTA.primary,
  rider: HERO.rider,
} as const;

// ── Stopka ───────────────────────────────────────────────────────────────────

export interface FooterColumn {
  title: string;
  links: readonly SiteLink[];
}

export const FOOTER = {
  /** Nazwa nawigacji stopki dla czytników ekranu. */
  navLabel: "Nawigacja w stopce",
  /** Jedno zdanie o marce — zdanie definiujące z dzisiejszej strony głównej. */
  brand: `${PRODUCT_NAME} to aplikacja do zapisów na jazdy konne: jeździec zapisuje się na wolne miejsce u instruktora, a ośrodek jeździecki układa grafik dnia i przydziela konie.`,
  columns: [
    {
      title: "Produkt",
      links: [
        { label: "Funkcje", href: anchor("features") },
        { label: "Jak to działa", href: anchor("how") },
        { label: "Cennik", href: anchor("pricing") },
        PLANNED.forStables,
        PLANNED.forRiders,
      ],
    },
    {
      title: "Pomoc",
      links: [{ label: "Najczęstsze pytania", href: anchor("faq") }, PLANNED.guide, PLANNED.contact, CTA.signIn],
    },
    {
      title: "Firma",
      links: [
        { label: OPERATOR.name, href: OPERATOR.url, external: true },
        { label: OPERATOR.email, href: `mailto:${OPERATOR.email}` },
        { label: OPERATOR.phone.label, href: OPERATOR.phone.href },
      ],
    },
    {
      title: "Prawne",
      links: [PLANNED.terms, PLANNED.privacy],
    },
  ] satisfies FooterColumn[],
  /** Kto prowadzi serwis, pod kolumnami: zdanie i link do strony operatora. */
  operator: {
    line: `${PRODUCT_NAME} to produkt ${OPERATOR.name}.`,
    link: { label: "devtosky.com", href: OPERATOR.url, external: true } satisfies SiteLink,
  },
  /** Profile społecznościowe: prawdziwych nie ma, więc stopka nie pokazuje tej części. */
  social: [] as readonly SiteLink[],
  /** Oznaczenie linków do podstron, których jeszcze nie ma. */
  plannedNote: "w przygotowaniu",
  copyright: (year: number): string => `© ${String(year)} ${OPERATOR.name}`,
} as const;

// ── Dane strukturalne ────────────────────────────────────────────────────────

/** Ikona 512 px z `public/` — logo organizacji. */
const LOGO_PATH = "/icon-512.png";

/**
 * Jeden graf: Organization + WebSite + WebApplication + FAQPage.
 * - FAQPage powstaje z tej samej tablicy, którą rysują warianty, więc jest zgodny 1:1 z widoczną treścią.
 * - `offers` niesie cenę podaną przez właściciela; ocen i opinii nie ma, bo nie ma prawdziwych.
 * - `sameAs` pojawi się razem z prawdziwymi profilami społecznościowymi.
 */
export function homeStructuredData(site: URL) {
  const home = new URL("/", site).href;
  const organization = { "@id": `${home}#organization` };
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        ...organization,
        name: PRODUCT_NAME,
        url: home,
        logo: new URL(LOGO_PATH, site).href,
        email: OPERATOR.email,
        telephone: OPERATOR.phone.label,
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          email: OPERATOR.email,
          telephone: OPERATOR.phone.label,
          availableLanguage: "pl",
        },
      },
      {
        "@type": "WebSite",
        "@id": `${home}#website`,
        name: PRODUCT_NAME,
        url: home,
        inLanguage: "pl-PL",
        publisher: organization,
      },
      {
        "@type": "WebApplication",
        "@id": `${home}#app`,
        name: PRODUCT_NAME,
        url: home,
        description: SEO.description,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        inLanguage: "pl-PL",
        featureList: FEATURES.items.map((feature) => feature.title),
        offers: {
          "@type": "Offer",
          price: PRICE.amount.toFixed(2),
          priceCurrency: PRICE.currency,
          description: `${HERO.priceNote} Cena za jeden ośrodek.`,
          priceSpecification: {
            "@type": "UnitPriceSpecification",
            price: PRICE.amount.toFixed(2),
            priceCurrency: PRICE.currency,
            unitCode: "MON",
            valueAddedTaxIncluded: PRICE.vatIncluded,
          },
        },
        publisher: organization,
        provider: { "@type": "Organization", name: OPERATOR.name, url: OPERATOR.url },
      },
      {
        "@type": "FAQPage",
        "@id": `${home}#faq`,
        inLanguage: "pl-PL",
        mainEntity: FAQ.items.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      },
    ],
  };
}

// ── Przegląd przed produkcją ─────────────────────────────────────────────────

/** Wszystkie teksty pliku — do wyszukania znaczników luk. */
function allStrings(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string") found.push(value);
  else if (Array.isArray(value)) for (const entry of value) allStrings(entry, found);
  else if (value && typeof value === "object") for (const entry of Object.values(value)) allStrings(entry, found);
  return found;
}

/** Znaczniki `[DO POTWIERDZENIA: …]`, które zostały w treści. Produkcja wymaga pustej listy. */
export function openQuestions(): string[] {
  const texts = allStrings([
    OPERATOR,
    PRICING,
    FAQ,
    FOOTER,
    HERO,
    ABOUT,
    PROBLEM,
    FEATURES,
    GUARANTEES,
    HOW,
    AUDIENCES,
  ]);
  const marks = texts.flatMap((text) => text.match(/\[DO POTWIERDZENIA[^\]]*\]/g) ?? []);
  return [...new Set(marks)];
}

/** Podstrony, do których strona linkuje, a których jeszcze nie ma. */
export function plannedPages(): SiteLink[] {
  return Object.values(PLANNED);
}
