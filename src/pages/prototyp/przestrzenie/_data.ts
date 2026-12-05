// PROTOTYP — do wyrzucenia (gałąź `prototype/przestrzenie-konta`).
// Pytanie: jak osoba z jednym kontem (ADR-0007) przechodzi między przestrzenią do jazd a przestrzenią do uczenia?
// Dane na sztywno: osoby, przestrzenie, zakładki, zapisy i powiadomienia. Dzień prototypu: sobota 5 grudnia 2026.
// Osoby, ośrodki i konie jak w `supabase/seed.sql`; koń Wicher i Zofia Mazur są tylko tutaj.

export const PROTO_ROUTE = "/prototyp/przestrzenie";

export type SpaceKey = "jezdze" | "ucze" | "osrodek";

export type ScreenKey =
  | "start"
  | "zapisy"
  | "konie"
  | "place"
  | "miesiac"
  | "sloty"
  | "przyjecia"
  | "grafik"
  | "podsumowanie"
  | "panel"
  | "o-grafik"
  | "o-zapisy"
  | "o-przyjecia"
  | "o-konie"
  | "instruktorzy"
  | "statystyki"
  | "powiadomienia"
  | "konto"
  | "przestan"
  | "o-osrodku"
  | "dzis";

/** Ekran każdej przestrzeni; ekrany spoza mapy (powiadomienia, konto, „Dziś”) są wspólne i stoją w ramie bieżącej. */
const SCREEN_SPACE: Partial<Record<ScreenKey, SpaceKey>> = {
  start: "jezdze",
  zapisy: "jezdze",
  konie: "jezdze",
  place: "jezdze",
  miesiac: "jezdze",
  sloty: "ucze",
  przyjecia: "ucze",
  grafik: "ucze",
  podsumowanie: "ucze",
  "o-osrodku": "ucze",
  panel: "osrodek",
  "o-grafik": "osrodek",
  "o-zapisy": "osrodek",
  "o-przyjecia": "osrodek",
  "o-konie": "osrodek",
  instruktorzy: "osrodek",
  statystyki: "osrodek",
};

const SCREENS: readonly ScreenKey[] = [
  ...(Object.keys(SCREEN_SPACE) as ScreenKey[]),
  "powiadomienia",
  "konto",
  "przestan",
  "dzis",
];

export function isScreen(value: string | null): value is ScreenKey {
  return SCREENS.some((screen) => screen === value);
}

export function isSpace(value: string | null): value is SpaceKey {
  return value === "jezdze" || value === "ucze" || value === "osrodek";
}

export function spaceOfScreen(screen: ScreenKey): SpaceKey | null {
  return SCREEN_SPACE[screen] ?? null;
}

/** Robocze nazwy przestrzeni (notatka z sesji źródłowej) — prototyp ich nie zmienia. */
export const SPACE_LABEL: Record<SpaceKey, string> = { jezdze: "Jeżdżę", ucze: "Uczę", osrodek: "Ośrodek" };

/** Tytuł drzwi na ekranie „Dziś” (wariant C) — w tonie haseł połów strony głównej. */
export const SPACE_MOTTO: Record<SpaceKey, string> = {
  jezdze: "Jeżdżę konno.",
  ucze: "Uczę jazdy.",
  osrodek: "Prowadzę ośrodek.",
};

export const SPACE_HOME: Record<SpaceKey, ScreenKey> = { jezdze: "start", ucze: "sloty", osrodek: "panel" };

export type IconKey =
  | "home"
  | "bookings"
  | "horse"
  | "places"
  | "month"
  | "slots"
  | "pending"
  | "schedule"
  | "panel"
  | "stable-bookings"
  | "instructors"
  | "stats";

export interface Tab {
  screen: ScreenKey;
  /** Podpis w pasku na telefonie. */
  short: string;
  /** Pełna nazwa sekcji — tytuł strony i nazwa linku. */
  full: string;
  icon: IconKey;
  badge: number | null;
}

export type Tone = "ok" | "bad" | "off" | "info";

export interface Note {
  space: SpaceKey;
  tone: Tone;
  title: string;
  /** Kogo dotyczy: ośrodkowi — jeździec, jeźdźcowi — ośrodek. */
  who: string;
  slot: string;
  at: string;
  unread: boolean;
  reason?: string;
}

export interface Ride {
  wd: string;
  n: string;
  m: string;
  phrase: string;
  time: string;
  stable: string;
  instructor: string;
  horse: string | null;
  waiting: boolean;
}

export interface Slot {
  time: string;
  place: string;
  taken: number;
  seats: number;
  training: boolean;
  riders: { name: string; horse: string | null }[];
}

export interface Pending {
  rider: string;
  when: string;
  place: string;
  training: boolean;
}

/** Wiersz „Twoje ośrodki” (wariant C): kim osoba jest w ośrodku. */
export interface Place {
  stable: string;
  city: string;
  lines: string[];
  canStop: boolean;
}

export interface Persona {
  key: string;
  name: string;
  first: string;
  email: string;
  spaces: SpaceKey[];
  /** Ośrodek pod nazwą przestrzeni — ten, w którym uczy albo który prowadzi. */
  sub: Partial<Record<SpaceKey, string>>;
  teaches: { stable: string; instructor: string; arranges: boolean; owner: string } | null;
  owns: string | null;
  horses: string[];
  rides: Ride[];
  slotDay: { title: string; slots: Slot[] } | null;
  pending: Pending[];
  notes: Note[];
  places: Place[];
  /** Konto, które przestało uczyć — zdanie na „Starcie” zamiast ekranu „Konto nieaktywne”. */
  formerNote: string | null;
}

const POD_DEBEM = "Stadnina Pod Dębem";
const NAD_RZEKA = "Stajnia Nad Rzeką";
const SUNDAY = "niedziela, 6 grudnia";

const ANNA: Persona = {
  key: "anna",
  name: "Anna Kowalska",
  first: "Anna",
  email: "anna.kowalska@example.com",
  spaces: ["jezdze"],
  sub: {},
  teaches: null,
  owns: null,
  horses: [],
  rides: [
    {
      wd: "nd",
      n: "6",
      m: "gru",
      phrase: `Jutro, ${SUNDAY}`,
      time: "11:00",
      stable: POD_DEBEM,
      instructor: "Joanna Wrona",
      horse: null,
      waiting: false,
    },
    {
      wd: "śr",
      n: "9",
      m: "gru",
      phrase: "Środa, 9 grudnia",
      time: "17:00",
      stable: POD_DEBEM,
      instructor: "Karol Jasny",
      horse: null,
      waiting: true,
    },
  ],
  slotDay: null,
  pending: [],
  notes: [
    {
      space: "jezdze",
      tone: "ok",
      title: "Ośrodek przyjął Twój zapis",
      who: POD_DEBEM,
      slot: `${SUNDAY}, 11:00 · Joanna Wrona`,
      at: "dziś, 9:12",
      unread: true,
    },
    {
      space: "jezdze",
      tone: "bad",
      title: "Ośrodek odrzucił Twój zapis",
      who: POD_DEBEM,
      slot: "środa, 2 grudnia, 17:00 · Karol Jasny",
      at: "30.11.2026, 18:40",
      unread: false,
      reason: "Brak miejsc",
    },
  ],
  places: [{ stable: POD_DEBEM, city: "Kraków", lines: ["Jeździsz: 2 nadchodzące zapisy"], canStop: false }],
  formerNote: null,
};

const JOANNA: Persona = {
  key: "joanna",
  name: "Joanna Wrona",
  first: "Joanna",
  email: "joanna.wrona@example.com",
  spaces: ["jezdze", "ucze"],
  sub: { ucze: POD_DEBEM },
  teaches: { stable: POD_DEBEM, instructor: "Joanna Wrona", arranges: true, owner: "Marek Dębowski" },
  owns: null,
  horses: ["Wicher"],
  rides: [
    {
      wd: "wt",
      n: "8",
      m: "gru",
      phrase: "Wtorek, 8 grudnia",
      time: "8:00",
      stable: POD_DEBEM,
      instructor: "Karol Jasny",
      horse: "Wicher",
      waiting: false,
    },
  ],
  slotDay: {
    title: SUNDAY,
    slots: [
      { time: "10:00", place: "Duży plac", taken: 0, seats: 2, training: false, riders: [] },
      {
        time: "11:00",
        place: "Duży plac",
        taken: 1,
        seats: 3,
        training: false,
        riders: [{ name: "Anna Kowalska", horse: null }],
      },
      {
        time: "12:00",
        place: "Duży plac",
        taken: 1,
        seats: 3,
        training: false,
        riders: [{ name: "Piotr Nowak", horse: "Kasztan" }],
      },
      {
        time: "16:00",
        place: "Duży plac",
        taken: 1,
        seats: 2,
        training: true,
        riders: [{ name: "Katarzyna Zając", horse: "Hrabia" }],
      },
    ],
  },
  pending: [
    { rider: "Zofia Mazur", when: `${SUNDAY}, 10:00`, place: "Duży plac", training: false },
    { rider: "Piotr Nowak", when: `${SUNDAY}, 11:00`, place: "Duży plac", training: false },
  ],
  notes: [
    {
      space: "ucze",
      tone: "info",
      title: "Nowy zapis czeka na przyjęcie",
      who: "Piotr Nowak",
      slot: `${SUNDAY}, 11:00`,
      at: "dziś, 10:41",
      unread: true,
    },
    {
      space: "ucze",
      tone: "info",
      title: "Nowy zapis czeka na przyjęcie",
      who: "Zofia Mazur",
      slot: `${SUNDAY}, 10:00`,
      at: "dziś, 8:05",
      unread: true,
    },
    {
      space: "jezdze",
      tone: "ok",
      title: "Ośrodek przyjął Twój zapis",
      who: POD_DEBEM,
      slot: "wtorek, 8 grudnia, 8:00 · Karol Jasny",
      at: "wczoraj, 19:20",
      unread: true,
    },
    {
      space: "ucze",
      tone: "info",
      title: "Jeździec odwołał zapis",
      who: "Anna Kowalska",
      slot: "sobota, 28 listopada, 11:00",
      at: "27.11.2026, 21:03",
      unread: false,
    },
    {
      space: "jezdze",
      tone: "off",
      title: "Twój zapis wygasł",
      who: POD_DEBEM,
      slot: "czwartek, 26 listopada, 7:00 · Karol Jasny",
      at: "26.11.2026, 7:00",
      unread: false,
    },
  ],
  places: [
    {
      stable: POD_DEBEM,
      city: "Kraków",
      lines: ["Uczysz jako Joanna Wrona i układasz grafik", "Pensjonat: Wicher", "Jeździsz: 1 nadchodzący zapis"],
      canStop: true,
    },
  ],
  formerNote: null,
};

const TOMASZ: Persona = {
  key: "tomasz",
  name: "Tomasz Lis",
  first: "Tomasz",
  email: "tomasz.lis@example.com",
  spaces: ["jezdze", "ucze"],
  sub: { ucze: NAD_RZEKA },
  teaches: { stable: NAD_RZEKA, instructor: "Tomasz Lis", arranges: false, owner: "Ewa Rzecka" },
  owns: null,
  horses: [],
  rides: [],
  slotDay: {
    title: SUNDAY,
    slots: [
      {
        time: "9:00",
        place: "Hala",
        taken: 2,
        seats: 3,
        training: false,
        riders: [
          { name: "Marek Dębowski", horse: "Grom" },
          { name: "Piotr Nowak", horse: null },
        ],
      },
      { time: "10:00", place: "Hala", taken: 0, seats: 2, training: false, riders: [] },
    ],
  },
  pending: [{ rider: "Anna Kowalska", when: `${SUNDAY}, 10:00`, place: "Hala", training: false }],
  notes: [
    {
      space: "ucze",
      tone: "info",
      title: "Nowy zapis czeka na przyjęcie",
      who: "Anna Kowalska",
      slot: `${SUNDAY}, 10:00`,
      at: "dziś, 7:58",
      unread: true,
    },
  ],
  places: [{ stable: NAD_RZEKA, city: "Wieliczka", lines: ["Uczysz jako Tomasz Lis"], canStop: true }],
  formerNote: null,
};

const MAREK: Persona = {
  key: "marek",
  name: "Marek Dębowski",
  first: "Marek",
  email: "osrodek.debem@example.com",
  spaces: ["jezdze", "osrodek"],
  sub: { osrodek: POD_DEBEM },
  teaches: null,
  owns: POD_DEBEM,
  horses: [],
  rides: [
    {
      wd: "nd",
      n: "6",
      m: "gru",
      phrase: `Jutro, ${SUNDAY}`,
      time: "9:00",
      stable: NAD_RZEKA,
      instructor: "Tomasz Lis",
      horse: "Grom",
      waiting: false,
    },
  ],
  slotDay: null,
  pending: [
    { rider: "Zofia Mazur", when: `${SUNDAY}, 10:00 · Joanna Wrona`, place: "Duży plac", training: false },
    { rider: "Piotr Nowak", when: `${SUNDAY}, 11:00 · Joanna Wrona`, place: "Duży plac", training: false },
    { rider: "Anna Kowalska", when: "środa, 9 grudnia, 17:00 · Karol Jasny", place: "Duży plac", training: false },
  ],
  notes: [
    {
      space: "osrodek",
      tone: "info",
      title: "Nowy zapis czeka na przyjęcie",
      who: "Piotr Nowak",
      slot: `${SUNDAY}, 11:00 · Joanna Wrona`,
      at: "dziś, 10:41",
      unread: true,
    },
    {
      space: "osrodek",
      tone: "info",
      title: "Nowy zapis czeka na przyjęcie",
      who: "Zofia Mazur",
      slot: `${SUNDAY}, 10:00 · Joanna Wrona`,
      at: "dziś, 8:05",
      unread: true,
    },
    {
      space: "jezdze",
      tone: "ok",
      title: "Ośrodek przyjął Twój zapis",
      who: NAD_RZEKA,
      slot: `${SUNDAY}, 9:00 · Tomasz Lis`,
      at: "wczoraj, 16:12",
      unread: true,
    },
    {
      space: "osrodek",
      tone: "info",
      title: "Nowy zapis czeka na przyjęcie",
      who: "Anna Kowalska",
      slot: "środa, 9 grudnia, 17:00 · Karol Jasny",
      at: "wczoraj, 12:30",
      unread: false,
    },
  ],
  places: [
    { stable: POD_DEBEM, city: "Kraków", lines: ["Prowadzisz ten ośrodek"], canStop: false },
    { stable: NAD_RZEKA, city: "Wieliczka", lines: ["Jeździsz: 1 nadchodzący zapis"], canStop: false },
  ],
  formerNote: null,
};

export const PERSONAS: readonly Persona[] = [ANNA, JOANNA, TOMASZ, MAREK];

/** Skąd konto przestało uczyć: dezaktywacja instruktora przez właściciela albo odłączenie przez samą osobę. */
export type Former = "dezaktywacja" | "odlaczenie";

export function isFormer(value: string | null): value is Former {
  return value === "dezaktywacja" || value === "odlaczenie";
}

/**
 * Ta sama osoba po tym, jak konto przestało uczyć: zostaje sama przestrzeń do jazd, bez przełącznika — w miejscu
 * dawnego ekranu „Konto nieaktywne” jedno zdanie na „Starcie”. Właściciela to nie dotyczy (ADR-0007: nie da się go
 * dezaktywować ani odłączyć).
 */
export function afterTeaching(persona: Persona, former: Former): Persona {
  const teaching = persona.teaches;
  if (!teaching) return persona;
  const formerNote =
    former === "dezaktywacja"
      ? `${teaching.stable} dezaktywowała instruktora, z którym było powiązane Twoje konto (${teaching.instructor}). Konto działa dalej — do jazd${persona.horses.length > 0 ? " i pensjonatu" : ""}.`
      : `Konto nie jest już powiązane z instruktorem w ośrodku ${teaching.stable}. Instruktor ${teaching.instructor} zostaje tam bez konta. Do uczenia wraca się z nowego zaproszenia.`;
  return {
    ...persona,
    spaces: ["jezdze"],
    sub: {},
    teaches: null,
    slotDay: null,
    pending: [],
    notes: persona.notes.filter((note) => note.space === "jezdze"),
    places: persona.places.map((place) => ({
      ...place,
      lines: place.lines.filter((line) => !line.startsWith("Uczysz")),
      canStop: false,
    })),
    formerNote,
  };
}

export function tabsOf(persona: Persona, space: SpaceKey): Tab[] {
  if (space === "jezdze") {
    const boarder = persona.horses.length > 0;
    const upcoming = persona.rides.length;
    return [
      { screen: "start", short: "Start", full: "Start i ośrodki", icon: "home", badge: null },
      {
        screen: "zapisy",
        short: "Zapisy",
        full: "Moje zapisy",
        icon: "bookings",
        badge: upcoming > 0 ? upcoming : null,
      },
      ...(boarder
        ? ([
            { screen: "konie", short: "Konie", full: "Moje konie", icon: "horse", badge: null },
            { screen: "place", short: "Place", full: "Zajętość placów", icon: "places", badge: null },
          ] satisfies Tab[])
        : []),
      { screen: "miesiac", short: "Miesiąc", full: "Podsumowanie miesiąca", icon: "month", badge: null },
    ];
  }
  const waiting = persona.pending.length > 0 ? persona.pending.length : null;
  if (space === "ucze") {
    return [
      { screen: "sloty", short: "Sloty", full: "Moje sloty", icon: "slots", badge: null },
      { screen: "przyjecia", short: "Przyjęcia", full: "Zapisy do przyjęcia", icon: "pending", badge: waiting },
      ...(persona.teaches?.arranges
        ? ([{ screen: "grafik", short: "Grafik", full: "Grafik", icon: "schedule", badge: null }] satisfies Tab[])
        : []),
      { screen: "podsumowanie", short: "Miesiąc", full: "Podsumowanie miesiąca", icon: "month", badge: null },
    ];
  }
  return [
    { screen: "panel", short: "Panel", full: "Panel", icon: "panel", badge: null },
    { screen: "o-grafik", short: "Grafik", full: "Grafik", icon: "schedule", badge: null },
    { screen: "o-zapisy", short: "Zapisy", full: "Zapisy", icon: "stable-bookings", badge: null },
    { screen: "o-przyjecia", short: "Przyjęcia", full: "Zapisy do przyjęcia", icon: "pending", badge: waiting },
    { screen: "o-konie", short: "Konie", full: "Konie", icon: "horse", badge: null },
    { screen: "instruktorzy", short: "Instruktorzy", full: "Instruktorzy", icon: "instructors", badge: null },
    { screen: "statystyki", short: "Statystyki", full: "Statystyki", icon: "stats", badge: null },
  ];
}

export function unreadIn(persona: Persona, space: SpaceKey): number {
  return persona.notes.filter((note) => note.unread && note.space === space).length;
}

export function unreadAll(persona: Persona): number {
  return persona.notes.filter((note) => note.unread).length;
}

export function initialOf(persona: Persona): string {
  return persona.first.slice(0, 1).toUpperCase();
}

/** Adres w prototypie; `go` z `index.astro` dokłada wariant i osobę. */
export type Go = (screen: ScreenKey, space?: SpaceKey, extra?: Record<string, string>) => string;

export interface Variant {
  key: string;
  name: string;
  /** Odpowiedzi wariantu na pięć pytań z notatki — pokazuje je panel paska prototypu. */
  answers: [string, string, string, string, string];
}

export const QUESTIONS = [
  "Przełącznik na telefonie i komputerze",
  "Trzecia przestrzeń: Ośrodek",
  "Powiadomienia osoby po obu stronach",
  "Gdzie trafia po zalogowaniu",
  "„Przestań uczyć w tym ośrodku”",
] as const;

export const VARIANTS: readonly Variant[] = [
  {
    key: "A",
    name: "Przełącznik w pasku",
    answers: [
      "Dwa segmenty „Jeżdżę | Uczę” zawsze widoczne w górnym pasku — jedno dotknięcie. Telefon: segmenty na środku paska, zakładki przestrzeni u dołu ekranu. Komputer: segmenty obok znaku, zakładki przestrzeni w drugim rzędzie paska.",
      "Ośrodek zajmuje miejsce Uczę: konto jest powiązane z najwyżej jednym instruktorem, a właściciel jest instruktorem swojego ośrodka — segmentów nigdy nie ma trzech.",
      "Jeden dzwonek i jedna lista. Każda karta ma plakietkę przestrzeni, nad listą filtr „Wszystkie | Jeżdżę | Uczę”.",
      "Ostatnio używana przestrzeń (pamięta przeglądarka); za pierwszym razem Jeżdżę. Wejdź w Uczę, potem „Zaloguj” na pasku prototypu.",
      "Menu konta (inicjał) → „Konto” → karta „Uczysz” z przyciskiem i potwierdzeniem.",
    ],
  },
  {
    key: "B",
    name: "Kolumna i arkusz przestrzeni",
    answers: [
      "Komputer: boczna kolumna z obiema przestrzeniami jako grupami, bez górnego paska. Telefon: nazwa przestrzeni w górnym pasku jest przyciskiem („Uczę ▾”) — otwiera arkusz z przestrzeniami.",
      "Kolejna grupa w kolumnie i kolejna pozycja arkusza; u właściciela Ośrodek stoi tam, gdzie u instruktora Uczę.",
      "Osobno: powiadomienia są sekcją każdej przestrzeni, dzwonek pokazuje bieżącą. Nowe z drugiej przestrzeni — kropka na przycisku przestrzeni i liczba w arkuszu.",
      "Tam, gdzie coś czeka: są zapisy do przyjęcia → „Zapisy do przyjęcia” w Uczę (u właściciela w Ośrodku); inaczej Start w Jeżdżę.",
      "W przestrzeni Uczę: strona „O ośrodku” — pod nazwą ośrodka w kolumnie i w arkuszu; na dole „Przestań uczyć w tym ośrodku”.",
    ],
  },
  {
    key: "C",
    name: "Dziś: wspólny start",
    answers: [
      "Przez wspólny ekran „Dziś” z dwojgiem drzwi, jak połowy strony głównej. Z przestrzeni wraca się linkiem „‹ Dziś” w górnym pasku; w przestrzeni widać tylko jej zakładki. Telefon i komputer tak samo.",
      "Trzecie drzwi na „Dziś”; u właściciela drzwi „Prowadzę ośrodek.” zamiast „Uczę jazdy.”.",
      "Jeden dzwonek, lista podzielona na przestrzenie; na „Dziś” każde drzwi mają liczbę nowych.",
      "Na „Dziś” — skrót obu stron. Kto ma jedną stronę, trafia prosto do niej.",
      "„Konto” → „Twoje ośrodki”: kim jesteś w każdym ośrodku i co możesz tam zakończyć.",
    ],
  },
];
