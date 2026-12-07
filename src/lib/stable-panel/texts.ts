import type { PluralForms } from "@/lib/format";

/**
 * Teksty panelu ośrodka (`/osrodek`, spec #83). Nagłówek „Panel ośrodka” jest kontraktem e2e
 * (logowanie w `e2e/auth.setup.ts` na nim czeka) — nie zmieniać.
 */
export const PANEL_TEXTS = {
  heading: "Panel ośrodka",
  stableFailure: "Nie udało się wczytać danych ośrodka.",
  today: "Dziś",
  tomorrow: "Jutro",
  week: {
    heading: "Najbliższe 7 dni",
    scheduled: "ułożony",
    unscheduled: "brak grafiku",
    arrange: "Ułóż",
    /** `3 zapisy na 6 miejsc`. */
    on: "na",
    /** `zajęte w 50%` — zapisy wobec miejsc; nie „obłożenie grafiku” (GLOSSARY). */
    bookedPercent: "zajęte w",
    /** `2 bez konia`. */
    withoutHorse: "bez konia",
    /** `6 dni bez grafiku`. */
    withoutSchedule: "bez grafiku",
    failure: "Nie udało się wczytać najbliższych dni.",
  },
  lastMonth: {
    heading: "Ostatnie 30 dni",
    fullStats: "Pełne statystyki",
    empty: "W ostatnich 30 dniach nie było jazd ani wystawionych miejsc.",
    rideHours: "Godziny jazd",
    occupancy: "Obłożenie grafiku",
    occupancyNote: "miejsc, na których była jazda",
    cancellations: "Odwołania",
    cancellationsNote: "jeźdźców i ośrodka",
    topHorse: "Najbardziej obciążony koń",
    noHorseRides: "brak jazd z koniem",
    none: "—",
    failure: "Nie udało się wczytać liczb z ostatnich 30 dni.",
  },
  side: {
    heading: "Ośrodek",
    schedule: "Grafik",
    bookings: "Zapisy",
    /** Zapisy oczekujące ośrodka (#124) — strona `/osrodek/zapisy-do-przyjecia`. */
    pendingBookings: "Zapisy do przyjęcia",
    horses: "Konie",
    /** Konie pensjonatowe i pobyty (#114) — strona `/osrodek/pensjonariusze`. */
    boarders: "Pensjonariusze",
    places: "Place",
    /** Zajętość placów (#116) — strona `/osrodek/zajetosc-placow`. */
    placeOccupancy: "Zajętość placów",
    instructors: "Instruktorzy",
    monthSummary: "Podsumowanie miesiąca",
    settlements: "Rozliczenia",
    stats: "Statystyki",
    tomorrowScheduled: "jutro: ułożony",
    tomorrowUnscheduled: "jutro: brak grafiku",
    anyPeriod: "dowolny okres",
    anyDay: "dowolny dzień",
    /** Przy „Rozliczeniach”, gdy ośrodek nie ma stawki (zamiast sumy miesiąca). */
    setRate: "Ustaw stawkę",
    /** Rozliczenia ze stawkami, ale koń pensjonatowy bez opłaty za pensjonat — suma miesiąca czeka na nią. */
    setBoardingFee: "Ustaw opłatę za pensjonat",
    /** `dziś: 3` — zapisy dziś. */
    todayPrefix: "dziś:",
    failure: "Nie udało się wczytać liczb przy sekcjach ośrodka.",
  },
  retry: "Odśwież stronę za chwilę.",
} as const;

export const SEAT_FORMS: PluralForms = { one: "miejsce", few: "miejsca", many: "miejsc" };
export const DAY_FORMS: PluralForms = { one: "dzień", few: "dni", many: "dni" };
export const ACTIVE_FORMS: PluralForms = { one: "aktywny", few: "aktywne", many: "aktywnych" };
/** Instruktorzy: `2 aktywni`, nie „2 aktywne” jak konie i place. */
export const ACTIVE_PERSON_FORMS: PluralForms = { one: "aktywny", few: "aktywni", many: "aktywnych" };
export const BOARDING_HORSE_FORMS: PluralForms = {
  one: "koń pensjonatowy",
  few: "konie pensjonatowe",
  many: "koni pensjonatowych",
};
