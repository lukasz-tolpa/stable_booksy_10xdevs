// PROTOTYP — treść podstron „Regulamin” i „Polityka prywatności”; fakty z ../_content.ts, GLOSSARY.md i PRD.
// To szkielety dokumentów, nie teksty prawne: każda luka jest widocznym znacznikiem `todo(...)`.
import { OPERATOR, PRICING, FAQ, todo } from "../_content";
import { PRODUCT_NAME } from "@/lib/brand";

/** Element treści rozdziału: akapit, podtytuł (H3) albo lista. */
export type Block = { p: string } | { h3: string } | { ul: readonly string[] };

export interface Section {
  id: string;
  title: string;
  blocks: readonly Block[];
}

export interface LegalDoc {
  title: string;
  description: string;
  heading: string;
  label: string;
  lead: string;
  toc: { label: string; href: string }[];
  tocLabel: string;
  sections: readonly Section[];
}

const LEGAL_LABEL = "Dokumenty";
const LEGAL_TOC_LABEL = "Spis treści";
const LEGAL_LEAD = todo("treść prawna do przygotowania przez prawnika — poniżej tylko fakty o usłudze");

const faqAnswer = (id: string): string => {
  const item = FAQ.items.find((q) => q.id === id);
  if (!item) throw new Error(id);
  return item.answer;
};

const operatorLines = [
  `Nazwa: ${OPERATOR.name} (${OPERATOR.url}).`,
  `E-mail: ${OPERATOR.email}.`,
  `Telefon: ${OPERATOR.phone.label}.`,
] as const;

// ── Regulamin ────────────────────────────────────────────────────────────────

const termsIds = {
  operator: "uslugodawca",
  definitions: "definicje",
  accounts: "konta-i-role",
  bookings: "zapisy",
  fees: "oplaty",
  other: "reklamacje-i-zmiany",
  effective: "wejscie-w-zycie",
} as const;

export const TERMS: LegalDoc = {
  title: `Regulamin aplikacji dla stajni | ${PRODUCT_NAME}`,
  description: `Regulamin ${PRODUCT_NAME}: usługodawca, definicje, konta i role, zapisy na jazdy konne oraz opłaty. Dokument roboczy: luki prawne oznaczono do uzupełnienia.`,
  heading: `Regulamin: zasady korzystania z ${PRODUCT_NAME}.`,
  label: LEGAL_LABEL,
  lead: `${LEGAL_LEAD}. Obowiązuje od: ${todo("data wejścia w życie")}.`,
  tocLabel: LEGAL_TOC_LABEL,
  toc: [
    { label: "Usługodawca", href: `#${termsIds.operator}` },
    { label: "Definicje", href: `#${termsIds.definitions}` },
    { label: "Konta i role", href: `#${termsIds.accounts}` },
    { label: "Zapisy", href: `#${termsIds.bookings}` },
    { label: "Opłaty", href: `#${termsIds.fees}` },
    { label: "Reklamacje i zmiany", href: `#${termsIds.other}` },
    { label: "Wejście w życie", href: `#${termsIds.effective}` },
  ],
  sections: [
    {
      id: termsIds.operator,
      title: "1. Usługodawca i kontakt",
      blocks: [
        { p: `Serwisem ${PRODUCT_NAME} prowadzi:` },
        { ul: operatorLines },
        { p: `Forma prawna i numer rejestrowy usługodawcy: ${todo("forma prawna i numer w rejestrze")}.` },
      ],
    },
    {
      id: termsIds.definitions,
      title: "2. Definicje",
      blocks: [
        { p: "Użyte w regulaminie pojęcia oznaczają:" },
        {
          ul: [
            "Ośrodek: stadnina, w której pracują instruktorzy; jeden z nich jest jej właścicielem.",
            "Właściciel: instruktor, który ma w ośrodku wszystkie uprawnienia; każdy ośrodek ma dokładnie jednego właściciela.",
            "Instruktor: osoba z kontem prowadząca jazdy w ośrodku. Instruktorem zostaje się przez przyjęcie zaproszenia właściciela.",
            "Jeździec: osoba z kontem, która zapisuje się na jazdy w ośrodkach. Jeźdźcem może być każda osoba z kontem, także instruktor.",
            "Pensjonariusz: jeździec, który ma w ośrodku co najmniej jednego konia pensjonatowego.",
            "Koń ośrodka: koń należący do ośrodka, przydzielany jeźdźcom do jazd.",
            "Koń pensjonatowy: prywatny koń pensjonariusza, który stoi w ośrodku.",
            "Plac: nazwane miejsce jazd w ośrodku, np. hala, duży plac, lonżownik.",
            "Grafik: dzień ułożony przez ośrodek, czyli godziny pracy, konie, instruktorzy i limity miejsc; jeźdźcy widzą go po zapisaniu.",
            "Slot: jedna godzina jednego instruktora w danym dniu, na jednym placu, z własnym limitem miejsc.",
            "Limit miejsc: liczba jeźdźców, których instruktor przyjmie w jednym slocie.",
            "Zapis: chęć jazdy jednego jeźdźca w jednym slocie. Zapis jest oczekujący, aktywny, odrzucony, odwołany albo wygasły.",
            "Jazda: aktywny zapis, którego termin już minął.",
            "Rozliczenie: kwota, którą jeździec jest winien ośrodkowi za jeden miesiąc kalendarzowy.",
          ],
        },
        { p: `Definicje prawne i ich zgodność z przepisami: ${todo("weryfikacja prawna definicji")}.` },
      ],
    },
    {
      id: termsIds.accounts,
      title: "3. Konta i role",
      blocks: [
        {
          p: "Dostęp do aplikacji wymaga konta; jedna osoba ma jedno konto. Rejestracja odbywa się adresem e-mail i hasłem, przez jedno z dwóch wejść: „Załóż konto” dla każdej osoby albo „Załóż ośrodek” dla tego, kto prowadzi ośrodek. Niezalogowany użytkownik, który trafia na zasób wymagający dostępu, jest kierowany do logowania lub rejestracji.",
        },
        { h3: "Prowadzenie ośrodka" },
        {
          p: "Ośrodek zakłada jego właściciel przez wejście „Załóż ośrodek”, podając imię i nazwisko, e-mail i hasło, a potem nazwę ośrodka i miejscowość. Właściciel zarządza wyłącznie własnym ośrodkiem. Ustawia godziny pracy, konie i instruktorów pracujących w danym dniu oraz limity miejsc, widzi zapisy, przydziela do nich konie i może je odwołać.",
        },
        { h3: "Uczenie jazdy" },
        {
          p: "Instruktorem ośrodka zostaje osoba, która przyjmie zaproszenie właściciela wystawione na adres e-mail jej konta; konto jest powiązane z najwyżej jednym instruktorem naraz. Nazwą instruktora jest imię i nazwisko z konta. Instruktor widzi swoje sloty z zapisanymi jeźdźcami i przydziela im konie.",
        },
        { h3: "Jazdy" },
        {
          p: "Jeździec przegląda listę ośrodków, zapisuje się na wolne miejsce u wybranego instruktora o konkretnej godzinie i może odwołać własny zapis. Pensjonariusz widzi dodatkowo zajętość placów ośrodka; jeździec rekreacyjny jej nie widzi.",
        },
        {
          p: `Usunięcie konta, zawieszenie konta i zasady korzystania z niego: ${todo("zasady usunięcia i zawieszenia konta")}.`,
        },
      ],
    },
    {
      id: termsIds.bookings,
      title: "4. Zapisy na jazdy",
      blocks: [
        {
          p: "Do zapisu dostępny jest tylko slot, który mieści się w godzinach pracy ośrodka tego dnia, dotyczy instruktora pracującego tego dnia i ma mniej aktywnych zapisów niż wynosi jego limit miejsc. Jeździec ma w jednym ośrodku najwyżej jeden oczekujący albo aktywny zapis na daną godzinę.",
        },
        {
          p: "Nowy zapis jest oczekujący i nie zajmuje miejsca w slocie. O przyjęciu decyduje ośrodek: zapis zmienia się wtedy w aktywny i zajmuje miejsce, a przyjęcie ponad limit miejsc jest odmawiane. Odrzucenie zapisu zawsze ma powód, który widzi jeździec. Zapis oczekujący, o którym ośrodek nie zdecyduje do terminu slotu, wygasa.",
        },
        {
          p: `Zapis może odwołać przed terminem jeździec albo ośrodek. ${faqAnswer("odwolanie-jazdy")}`,
        },
        { p: faqAnswer("przyjecie-zapisu") },
        {
          p: "Konia do zapisu przydziela ośrodek albo instruktor, gdy zapis jest na jego slot; zapis może pozostać bez konia.",
        },
        { p: `Zasady dotyczące nieobecności i spóźnień jeźdźców: ${todo("czy regulamin ma je określać")}.` },
      ],
    },
    {
      id: termsIds.fees,
      title: "5. Opłaty",
      blocks: [
        {
          p: `Cena za korzystanie z ${PRODUCT_NAME} wynosi ${PRICING.plan.price} ${PRICING.plan.period} ${PRICING.plan.unit}. ${PRICING.plan.trial}.`,
        },
        { p: `${PRICING.plan.openHeading}:` },
        { ul: PRICING.plan.open },
        {
          p: "Rozliczenia jeźdźców z ośrodkiem w aplikacji są wyliczeniem kwoty za miesiąc; opłacenie rozliczenia nie jest w aplikacji śledzone.",
        },
        { p: `Sposób płatności, fakturowanie i zwroty: ${todo("sposób płatności, fakturowanie i zwroty")}.` },
      ],
    },
    {
      id: termsIds.other,
      title: "6. Reklamacje, odpowiedzialność, zmiany regulaminu i prawo właściwe",
      blocks: [
        { h3: "Reklamacje" },
        { p: todo("tryb i termin składania oraz rozpatrywania reklamacji") },
        { h3: "Odpowiedzialność" },
        { p: todo("zakres i ograniczenia odpowiedzialności usługodawcy") },
        { h3: "Zmiany regulaminu" },
        { p: todo("tryb zmiany regulaminu i powiadamiania użytkowników") },
        { h3: "Prawo właściwe i spory" },
        { p: todo("prawo właściwe i sąd właściwy") },
      ],
    },
    {
      id: termsIds.effective,
      title: "7. Wejście w życie",
      blocks: [{ p: `Regulamin obowiązuje od: ${todo("data wejścia w życie")}.` }],
    },
  ],
};

// ── Polityka prywatności ─────────────────────────────────────────────────────

const privacyIds = {
  controller: "administrator",
  data: "jakie-dane",
  purposes: "cele",
  recipients: "kto-widzi-dane",
  retention: "przechowywanie",
  rights: "prawa",
  cookies: "cookies",
  changes: "zmiany",
} as const;

export const PRIVACY: LegalDoc = {
  title: `Polityka prywatności | ${PRODUCT_NAME}`,
  description: `Polityka prywatności ${PRODUCT_NAME}: jakie dane przetwarza aplikacja do zapisów na jazdy konne, kto je widzi i jak działają pliki cookie. Dokument roboczy.`,
  heading: "Polityka prywatności: jakie dane i po co.",
  label: LEGAL_LABEL,
  lead: `${LEGAL_LEAD}. Obowiązuje od: ${todo("data wejścia w życie")}.`,
  tocLabel: LEGAL_TOC_LABEL,
  toc: [
    { label: "Administrator", href: `#${privacyIds.controller}` },
    { label: "Jakie dane", href: `#${privacyIds.data}` },
    { label: "Cele", href: `#${privacyIds.purposes}` },
    { label: "Kto widzi dane", href: `#${privacyIds.recipients}` },
    { label: "Przechowywanie", href: `#${privacyIds.retention}` },
    { label: "Twoje prawa", href: `#${privacyIds.rights}` },
    { label: "Pliki cookie", href: `#${privacyIds.cookies}` },
    { label: "Zmiany", href: `#${privacyIds.changes}` },
  ],
  sections: [
    {
      id: privacyIds.controller,
      title: "1. Administrator danych",
      blocks: [
        { p: `Serwis ${PRODUCT_NAME} prowadzi:` },
        { ul: operatorLines },
        {
          p: `Rola ${OPERATOR.name} wobec danych: ${todo("rola: administrator czy podmiot przetwarzający")}. Rola ośrodka, który prowadzi grafik i zapisy swoich jeźdźców: ${todo("rola ośrodka wobec danych jeźdźców")}.`,
        },
        { p: `Inspektor ochrony danych lub osoba kontaktowa: ${todo("czy wyznaczono inspektora ochrony danych")}.` },
      ],
    },
    {
      id: privacyIds.data,
      title: "2. Jakie dane przetwarzamy",
      blocks: [
        { p: "Zakres danych wynika z funkcji aplikacji. Obejmuje następujące kategorie:" },
        {
          ul: [
            "Dane konta: imię i nazwisko, adres e-mail i hasło; w koncie ośrodka także nazwa ośrodka i miejscowość.",
            "Zapisy na jazdy: slot, godzina, status zapisu (oczekujący, aktywny, odrzucony z powodem, odwołany, wygasły) oraz przydzielony koń.",
            "Konie: imię i opcjonalna notatka; w przypadku koni pensjonatowych także powiązanie konia z pensjonariuszem wskazanym po adresie e-mail jego konta oraz okres pobytu konia.",
            "Rozliczenia: jazdy jeźdźca w miesiącu, stawka, koszty dodatkowe i opłaty za pensjonat.",
            "Powiadomienia o zdarzeniach przy zapisach, widoczne po zalogowaniu.",
            "Zaproszenia instruktorów: adres e-mail zaproszonej osoby, który podaje właściciel ośrodka, także gdy ta osoba nie ma konta.",
            "Rejestr prób wysyłki e-maili z zaproszeniami: skrót adresu e-mail zaproszonej osoby (SHA-256), identyfikator ośrodka i czas próby. Samego adresu w rejestrze nie ma.",
          ],
        },
        {
          p: "Po usunięciu konta jeździec staje się zanonimizowany: jego jazdy zostają w statystykach ośrodka, ale bez powiązania z osobą.",
        },
        {
          p: "Po usunięciu konta instruktora jego imię i nazwisko zostaje w ośrodku przy ułożonych dniach grafiku i przy zapisach, bez powiązania z kontem i adresem e-mail.",
        },
        { p: `Dane techniczne (logi serwera, adresy IP): ${todo("jakie dane techniczne są zbierane")}.` },
      ],
    },
    {
      id: privacyIds.purposes,
      title: "3. Cele i podstawy prawne",
      blocks: [
        { p: "Dane są przetwarzane w celach wynikających z funkcji aplikacji:" },
        {
          ul: [
            "prowadzenie konta i uwierzytelnianie,",
            "obsługa zapisów na jazdy, grafiku i przydziału koni,",
            "rozliczenia miesięczne jeźdźców z ośrodkiem,",
            "statystyki i podsumowanie miesiąca w ośrodku,",
            "powiadomienia o zdarzeniach przy zapisach,",
            "wysłanie e-maila z zaproszeniem do prowadzenia jazd w ośrodku,",
            "ograniczenie nadużyć przy wysyłce zaproszeń: na podstawie rejestru prób aplikacja ogranicza liczbę e-maili na jeden adres i z jednego ośrodka.",
          ],
        },
        {
          p: "Gdy właściciel zaprasza instruktora, na podany przez niego adres wysyłamy e-mail z linkiem, pod którym można przyjąć zaproszenie. Wiadomość zawiera adres e-mail zaproszonej osoby, nazwę ośrodka oraz imię i nazwisko właściciela. Nie zawiera adresu e-mail właściciela, obrazków śledzących ani śledzenia kliknięć.",
        },
        { p: `Podstawy prawne dla każdego z celów: ${todo("podstawy prawne z art. 6 RODO dla każdego celu")}.` },
        { p: `Inne cele (kontakt, bezpieczeństwo, dochodzenie roszczeń): ${todo("czy i jakie inne cele")}.` },
      ],
    },
    {
      id: privacyIds.recipients,
      title: "4. Kto widzi dane",
      blocks: [
        { p: faqAnswer("dane-jezdzcow") },
        {
          p: "Instruktor widzi jeźdźców ze swoich slotów, a jeździec w podsumowaniu miesiąca widzi tylko siebie.",
        },
        {
          p: "Właściciel widzi adresy e-mail kont instruktorów swojego ośrodka, także nieaktywnych, i adresy, na które wystawił zaproszenia. Jeździec widzi imię i nazwisko instruktora, bez adresu e-mail.",
        },
        {
          p: "E-maile z zaproszeniami wysyła dostawca poczty Resend. W tym celu otrzymuje adres zaproszonej osoby i treść wiadomości, w tym nazwę ośrodka oraz imię i nazwisko właściciela.",
        },
        { p: `Umowa powierzenia z Resend: ${todo("umowa powierzenia przetwarzania danych z Resend")}.` },
        {
          p: `Pozostałe podmioty przetwarzające (hosting, baza danych i inne): ${todo("lista podmiotów przetwarzających i umowy powierzenia")}.`,
        },
        {
          p: `Przekazywanie danych poza Europejski Obszar Gospodarczy, także przez Resend: ${todo("czy dane są przekazywane poza EOG i na jakiej podstawie")}.`,
        },
      ],
    },
    {
      id: privacyIds.retention,
      title: "5. Jak długo przechowujemy dane",
      blocks: [
        {
          p: "Wpisy w rejestrze prób wysyłki zaproszeń zostają po usunięciu konta i ośrodka. Wpisy starsze niż 24 godziny usuwa następna próba wysyłki zaproszenia z dowolnego ośrodka; do tego czasu pozostają w rejestrze.",
        },
        {
          p: `Okresy przechowywania pozostałych danych: ${todo("okresy przechowywania dla każdej kategorii danych")}.`,
        },
      ],
    },
    {
      id: privacyIds.rights,
      title: "6. Twoje prawa",
      blocks: [
        { p: "Osobie, której dane dotyczą, przysługują następujące prawa:" },
        {
          ul: [
            "dostępu do danych,",
            "sprostowania danych,",
            "usunięcia danych,",
            "ograniczenia przetwarzania,",
            "przenoszenia danych,",
            "sprzeciwu wobec przetwarzania,",
            "wniesienia skargi do Prezesa Urzędu Ochrony Danych Osobowych (PUODO).",
          ],
        },
        { p: `Usunięcia konta nigdy się nie odmawia, także pensjonariuszowi, którego koń stoi w ośrodku.` },
        {
          p: `Sposób wykonania praw (kontakt: ${OPERATOR.email}): ${todo("weryfikacja prawna listy praw i trybu realizacji")}.`,
        },
      ],
    },
    {
      id: privacyIds.cookies,
      title: "7. Pliki cookie",
      blocks: [
        {
          p: `${PRODUCT_NAME} ustawia pliki cookie sesji logowania; obsługuje je uwierzytelnianie Supabase (biblioteka @supabase/ssr).`,
        },
        {
          p: `${PRODUCT_NAME} ustawia też cztery własne pliki cookie, niezbędne do działania konta i niedostępne dla skryptów na stronie (httpOnly):`,
        },
        {
          ul: [
            "„przestrzen” — zapamiętuje ostatnio używaną przestrzeń konta („Jeżdżę”, „Uczę” albo „Ośrodek”), żeby po zalogowaniu wrócić do niej; przechowywany przez rok, zostaje po wylogowaniu i nie zawiera danych osobowych,",
            "„odlaczono” — jednorazowy: po odłączeniu konta od instruktora przenosi nazwę instruktora i ośrodka do zdania na stronie startowej; przechowywany najwyżej 2 minuty i usuwany zaraz po wyświetleniu zdania,",
            "„zaproszenie_link” — jednorazowy: po wystawieniu zaproszenia instruktora przenosi na stronę „Instruktorzy” identyfikator zaproszenia, kod z jego linku i wynik wysyłki e-maila, żeby pokazać je właścicielowi; przechowywany najwyżej 2 minuty i usuwany przy wyświetleniu tej strony,",
            "„kon_pensjonatowy_formularz” — jednorazowy: gdy aplikacja odmówi dodania konia pensjonatowego, przenosi z powrotem na stronę „Pensjonariusze” wpisane pola formularza (imię konia, adres e-mail pensjonariusza i dzień przyjazdu), żeby właściciel nie wpisywał ich drugi raz; przechowywany najwyżej 2 minuty i usuwany przy wyświetleniu tej strony.",
          ],
        },
        { p: `Nazwy i czas życia plików cookie sesji logowania: ${todo("nazwy i czas życia plików cookie sesji")}.` },
        {
          p: `Narzędzia analityczne i inne pliki cookie: ${todo("czy używane są narzędzia analityczne i inne cookies")}.`,
        },
        { p: `Zgoda na pliki cookie i baner: ${todo("czy wymagany jest baner zgody")}.` },
      ],
    },
    {
      id: privacyIds.changes,
      title: "8. Zmiany polityki i data",
      blocks: [
        { p: `Polityka obowiązuje od: ${todo("data wejścia w życie")}.` },
        { p: `Tryb zmiany polityki i informowania o zmianach: ${todo("tryb zmian polityki")}.` },
      ],
    },
  ],
};
