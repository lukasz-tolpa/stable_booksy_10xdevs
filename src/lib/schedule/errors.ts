/**
 * Tłumaczenie kodów błędu bazy na komunikaty dla ośrodka.
 *
 * To jedyne miejsce, w którym aplikacja interpretuje guardraile z migracji — sama ich
 * nie powiela. Od #40 wszystkie odmowy zapisu grafiku podnosi baza: wyzwalacz z S-02
 * (SB001, SB002) i funkcja `public.save_schedule_day` (SB003–SB008, migracja
 * `20261113090000_schedule_day_instructors_and_seats.sql`; SB010, SB011 i nowe znaczenie
 * SB004 — `20261114090000_bookings_on_instructor_seats.sql`; place slotów SB030–SB032 —
 * `20261201090000_places.sql`, #113; rodzaj slotu SB048 — `20261202090000_training_slots.sql`, #115). Każdy kod to inna czynność
 * po stronie ośrodka.
 *
 * Grafik układa właściciel albo instruktor z uprawnieniem do układania grafiku (#79). Kto zapisuje,
 * mówi `ScheduleCaller` — trzeci argument `scheduleErrorMessage` i drugi `isScheduleRefusal`.
 * Instruktor dostaje komunikat właściciela, a przy odmowach z `OWNER_RESOLVABLE_CODES` także dopisek
 * o właścicielu (#80).
 */

import { INSUFFICIENT_PRIVILEGE } from "@/lib/db-errors";
import { BOOKING_FORMS, formatClockHour, pluralForm } from "@/lib/format";

/** Zmiana daty dnia, który ma aktywne zapisy (trigger z S-02). */
export const SCHEDULE_DATE_CONFLICT = "SB001";
/** Zawężenie godzin pod istniejącym zapisem (trigger z S-02). */
export const SCHEDULE_HOURS_CONFLICT = "SB002";
/**
 * Odpięcie konia przydzielonego do zapisu w tym dniu (dawniej FK `bookings_assigned_horse_fkey`, od #115 reguła
 * wyzwalacza `bookings_slot_rules`; odpięcie blokuje SB004). Konia ma tylko aktywny zapis, więc odwołane zapisy go
 * nie przypinają.
 */
export const FOREIGN_KEY_VIOLATION = "23503";

/** Koń spoza stadniny w zapisie dnia (dawniej `APP001` w aplikacji). */
export const HORSE_NOT_IN_STABLE = "SB003";
/** Wypisanie konia przydzielonego do aktywnego zapisu w tym dniu (od #41; dawniej: jakikolwiek zapis). */
export const HORSE_HAS_BOOKINGS = "SB004";
/** Instruktor spoza stadniny w zapisie dnia. */
export const INSTRUCTOR_NOT_IN_STABLE = "SB005";
/** Nieaktywny instruktor dodawany do dnia, w którym go wcześniej nie było. */
export const INSTRUCTOR_INACTIVE = "SB006";
/** Suma limitów miejsc w jednej godzinie przekracza liczbę koni dnia; DETAIL niesie godzinę. */
export const SEATS_EXCEED_HORSES = "SB007";
/** Grafik na dzień miniony (czas Europe/Warsaw). */
export const SCHEDULE_DAY_PAST = "SB008";
/** Limit miejsc poniżej liczby aktywnych zapisów w slocie; DETAIL niesie godzinę. */
export const SEATS_BELOW_BOOKINGS = "SB010";
/** Wypisanie z dnia instruktora, który ma w nim aktywne zapisy; DETAIL niesie ich liczbę. */
export const INSTRUCTOR_HAS_BOOKINGS = "SB011";
/** Plac spoza ośrodka przy slocie (#113). */
export const PLACE_NOT_IN_STABLE = "SB030";
/** Nieaktywny plac w dniu, który jeszcze go nie używa (#113). */
export const PLACE_INACTIVE = "SB031";
/** Zmiana placu slotu, który ma aktywne zapisy; DETAIL niesie godzinę i liczbę zapisów (#113). */
export const PLACE_CHANGE_HAS_BOOKINGS = "SB032";
/** Zmiana rodzaju slotu, który ma aktywne zapisy; DETAIL niesie godzinę i liczbę zapisów (#115). */
export const KIND_CHANGE_HAS_BOOKINGS = "SB048";
/**
 * Wywołujący nie może układać grafiku (`private.schedule_stable_id()` puste, migracja
 * `20261122090000_schedule_arranging.sql`). U instruktora to odebrane uprawnienie (albo dezaktywacja)
 * przy otwartym formularzu; u właściciela nie powinno się zdarzyć — awaria.
 */
export const SCHEDULE_PERMISSION_MISSING = INSUFFICIENT_PRIVILEGE;

/** Kto zapisuje grafik: właściciel czy instruktor z uprawnieniem do układania grafiku. */
export type ScheduleCaller = "owner" | "instructor";

const FALLBACK = "Nie udało się zapisać grafiku. Spróbuj ponownie.";

/**
 * Parametr adresu z kodem odmowy zapisu grafiku — endpoint zapisu dokłada go obok `?error=`, a formularz po nim
 * (nie po treści komunikatu) poznaje, której reguły odmowa dotyczy (`scheduleRefusalStands`).
 */
export const SCHEDULE_REFUSAL_PARAM = "odmowa";

/**
 * Dwie części zdania o SB007 — jedyne miejsce z tym brzmieniem. Składają się z nich oba komunikaty (z liczbami
 * z DETAIL i bez nich) i po nich `scheduleRefusalStands` poznaje odmowę „za mało koni”, gdy adres nie niesie kodu.
 */
const SEATS_SUM = "suma limitów miejsc";
const EXCEEDS_HORSES = "przekracza liczbę koni pracujących tego dnia";

/**
 * Odmowa dla instruktora, któremu odebrano uprawnienie do układania grafiku (albo konto) — przy zapisie
 * i na stronie grafiku, gdy uprawnienie zniknęło między middleware a odczytem.
 */
export const SCHEDULE_PERMISSION_LOST = "Nie masz już uprawnienia do układania grafiku";

/**
 * Dopisek dla instruktora przy odmowach, które rozwiązuje odwołanie zapisu albo zmiana przydziału
 * konia — obie czynności zostają przy właścicielu (#80).
 */
const OWNER_RESOLVES = "Odwołać zapis albo zmienić przydział konia może właściciel.";

/** Odmowy, które rozwiązuje odwołanie zapisu albo zmiana przydziału konia — przy nich instruktor dostaje dopisek. */
const OWNER_RESOLVABLE_CODES = new Set<string>([
  SCHEDULE_DATE_CONFLICT,
  SCHEDULE_HOURS_CONFLICT,
  FOREIGN_KEY_VIOLATION,
  HORSE_HAS_BOOKINGS,
  SEATS_BELOW_BOOKINGS,
  INSTRUCTOR_HAS_BOOKINGS,
  PLACE_CHANGE_HAS_BOOKINGS,
  KIND_CHANGE_HAS_BOOKINGS,
]);

const REFUSAL_CODES = new Set<string>([
  SCHEDULE_DATE_CONFLICT,
  SCHEDULE_HOURS_CONFLICT,
  FOREIGN_KEY_VIOLATION,
  HORSE_NOT_IN_STABLE,
  HORSE_HAS_BOOKINGS,
  INSTRUCTOR_NOT_IN_STABLE,
  INSTRUCTOR_INACTIVE,
  SEATS_EXCEED_HORSES,
  SCHEDULE_DAY_PAST,
  SEATS_BELOW_BOOKINGS,
  INSTRUCTOR_HAS_BOOKINGS,
  PLACE_NOT_IN_STABLE,
  PLACE_INACTIVE,
  PLACE_CHANGE_HAS_BOOKINGS,
  KIND_CHANGE_HAS_BOOKINGS,
]);

/** Czy kod to odmowa reguły grafiku (decyzja ośrodka), a nie awaria warta logu. */
export function isScheduleRefusal(code: string | undefined, caller: ScheduleCaller = "owner"): boolean {
  if (code === SCHEDULE_PERMISSION_MISSING) {
    return caller === "instructor";
  }
  return code !== undefined && REFUSAL_CODES.has(code);
}

/**
 * Liczby odmowy z pola DETAIL błędu bazy (PostgREST: `details`). Kontrakt z migracją
 * `20261116090000_structured_schedule_refusal_details.sql`: obiekt JSON z kluczami
 * `bookings` (SB001, SB002, SB011), `hour`/`seats`/`bookings` (SB010), `hour`/`seats`/`horses`
 * (SB007), `hour`/`bookings` (SB032, migracja `20261201090000_places.sql`; SB048, `20261202090000_training_slots.sql`). Treść komunikatu (`message`) może się zmieniać dowolnie — nie jest czytana.
 */
export interface RefusalDetail {
  hour?: number;
  seats?: number;
  bookings?: number;
  horses?: number;
}

const DETAIL_KEYS = ["hour", "seats", "bookings", "horses"] as const;

/** Odczyt DETAIL; pole spoza kontraktu (nie-JSON, nie-obiekt, nie-liczba) jest pomijane. */
export function parseRefusalDetail(detail: string | undefined): RefusalDetail {
  let parsed: unknown;
  try {
    parsed = detail ? JSON.parse(detail) : null;
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {};
  }

  const result: RefusalDetail = {};
  for (const key of DETAIL_KEYS) {
    const value: unknown = (parsed as Record<string, unknown>)[key];
    if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
      result[key] = value;
    }
  }
  return result;
}

/** Polska odmiana rzeczownika „zapis" po liczbie: 1 zapis, 2-4 zapisy, 5+ i 12-14 zapisów. */
export function pluralizeBookings(count: number): string {
  return pluralForm(count, BOOKING_FORMS);
}

/** „1 aktywny zapis", „3 aktywne zapisy", „5 aktywnych zapisów" — przymiotnik idzie za rzeczownikiem. */
function activeBookings(count: number): string {
  const noun = pluralizeBookings(count);
  const adjective = noun === "zapis" ? "aktywny" : noun === "zapisy" ? "aktywne" : "aktywnych";
  return `${String(count)} ${adjective} ${noun}`;
}

/**
 * Komunikat dla ośrodka. Treść mówi, CO blokuje zmianę i ILU zapisów dotyczy — decyzja
 * produktowa wymaga od ośrodka doprowadzenia do ich odwołania, więc samo „nie można"
 * zostawiłoby go w ślepym zaułku. `dbDetail` to pole DETAIL błędu bazy (`errorDetails`),
 * `caller` — kto zapisuje grafik.
 */
export function scheduleErrorMessage(
  code: string | undefined,
  dbDetail?: string,
  caller: ScheduleCaller = "owner",
): string {
  if (caller === "instructor") {
    if (code === SCHEDULE_PERMISSION_MISSING) {
      return SCHEDULE_PERMISSION_LOST;
    }
    // Kolidujące zapisy i przydziały koni rozwiązuje właściciel - instruktor dostaje wskazówkę, do kogo iść.
    const message = ownerScheduleErrorMessage(code, dbDetail);
    return code !== undefined && OWNER_RESOLVABLE_CODES.has(code) ? `${message} ${OWNER_RESOLVES}` : message;
  }
  return ownerScheduleErrorMessage(code, dbDetail);
}

/** Komunikat właściciela — instruktor dostaje ten sam, uzupełniony w `scheduleErrorMessage`. */
function ownerScheduleErrorMessage(code: string | undefined, dbDetail: string | undefined): string {
  const detail = parseRefusalDetail(dbDetail);
  const count = detail.bookings ?? null;
  const howMany = count === null ? " aktywne zapisy" : ` ${String(count)} ${pluralizeBookings(count)}`;
  // Przy jednym zapisie „ich odwołania" brzmi jak błąd - zaimek musi iść za liczbą.
  const theirCancellation = count === 1 ? "jego odwołania" : "ich odwołania";

  switch (code) {
    case SCHEDULE_HOURS_CONFLICT:
      return `Nie można zawęzić godzin pracy — poza nowym zakresem znalazłoby się${howMany}. Najpierw doprowadź do ${theirCancellation}.`;
    case SCHEDULE_DATE_CONFLICT:
      return `Nie można zmienić daty dnia, który ma${howMany}.`;
    case HORSE_NOT_IN_STABLE:
      return "Wybrany koń nie należy do Twojego ośrodka.";
    case HORSE_HAS_BOOKINGS:
    case FOREIGN_KEY_VIOLATION:
      return "Nie można wypisać konia, który jest przydzielony do zapisu w tym dniu. Najpierw zmień przydział konia albo doprowadź do odwołania zapisu.";
    case INSTRUCTOR_NOT_IN_STABLE:
      return "Wybrany instruktor nie należy do Twojego ośrodka.";
    case INSTRUCTOR_INACTIVE:
      return "Nieaktywnego instruktora nie można dodać do dnia, w którym wcześniej nie pracował. Najpierw go aktywuj.";
    case SEATS_EXCEED_HORSES: {
      const { hour, seats, horses } = detail;
      return hour !== undefined && seats !== undefined && horses !== undefined
        ? `O ${formatClockHour(hour)} ${SEATS_SUM} (${String(seats)}) ${EXCEEDS_HORSES} (${String(horses)}). Obniż limity w tej godzinie albo dodaj konia.`
        : `W jednej z godzin ${SEATS_SUM} ${EXCEEDS_HORSES}. Obniż limity albo dodaj konia.`;
    }
    case SEATS_BELOW_BOOKINGS: {
      const { hour, seats } = detail;
      const advice = "Podnieś limit albo najpierw doprowadź do odwołania zapisów.";
      return hour !== undefined && seats !== undefined && count !== null
        ? `O ${formatClockHour(hour)} limit miejsc (${String(seats)}) jest niższy niż liczba aktywnych zapisów w slocie (${String(count)}). ${advice}`
        : `W jednym ze slotów limit miejsc jest niższy niż liczba aktywnych zapisów. ${advice}`;
    }
    case INSTRUCTOR_HAS_BOOKINGS:
      return `Nie można wypisać z dnia instruktora, który ma w nim ${count === null ? "aktywne zapisy" : activeBookings(count)}. Najpierw doprowadź do ${theirCancellation}.`;
    case SCHEDULE_DAY_PAST:
      return "Nie można układać grafiku na przeszłe dni";
    case PLACE_NOT_IN_STABLE:
      return "Wybrany plac nie należy do Twojego ośrodka.";
    case PLACE_INACTIVE:
      return "Nieaktywnego placu nie można dodać do dnia, w którym wcześniej go nie było. Najpierw go aktywuj albo wybierz inny plac.";
    case PLACE_CHANGE_HAS_BOOKINGS: {
      const advice = `Zostaw slot na jego placu albo najpierw doprowadź do ${theirCancellation}.`;
      return detail.hour !== undefined && count !== null
        ? `Nie można przenieść slotu o ${formatClockHour(detail.hour)} na inny plac — ma ${activeBookings(count)}. ${advice}`
        : `Nie można przenieść na inny plac slotu, który ma aktywne zapisy. ${advice}`;
    }
    case KIND_CHANGE_HAS_BOOKINGS: {
      const advice = `Zostaw slotowi jego rodzaj albo najpierw doprowadź do ${theirCancellation}.`;
      return detail.hour !== undefined && count !== null
        ? `Nie można zmienić rodzaju slotu o ${formatClockHour(detail.hour)} — ma ${activeBookings(count)}. ${advice}`
        : `Nie można zmienić rodzaju slotu, który ma aktywne zapisy. ${advice}`;
    }
    default:
      return FALLBACK;
  }
}

/** Stan szkicu w formularzu grafiku dnia, po którym widać, czy odmowa jeszcze go dotyczy. */
export interface RefusedDraftState {
  /** Czy szkic zmieniono od powrotu z odmową. */
  edited: boolean;
  /** Godziny z za małą liczbą koni w szkicu (`daySummary().overHours`). */
  overHours: number[];
}

/**
 * Czy baner odmowy zapisu (`?error=`) nadal dotyczy szkicu w formularzu (zadanie 216). Odmowa „za mało koni”
 * (SB007) to jedyna, którą formularz sprawdza sam: znika, gdy szkic zmieniono i żadna godzina nie ma już więcej
 * miejsc rekreacyjnych niż koni. Bez zmiany szkicu stoi zawsze — formularz bez odtworzonego szkicu pokazuje
 * dzień z bazy, który reguły nie narusza. Pozostałe odmowy rozstrzyga baza, więc stoją do następnego zapisu.
 * Którą odmową jest baner, mówi `code` z adresu (`SCHEDULE_REFUSAL_PARAM`); adres bez kodu (stary link) —
 * treść komunikatu.
 */
export function scheduleRefusalStands(message: string, draft: RefusedDraftState, code?: string | null): boolean {
  const seatsExceedHorses = code ? code === SEATS_EXCEED_HORSES : isSeatsExceedHorsesMessage(message);
  if (!seatsExceedHorses) {
    return true;
  }
  return !draft.edited || draft.overHours.length > 0;
}

function isSeatsExceedHorsesMessage(message: string): boolean {
  return message.includes(SEATS_SUM) && message.includes(EXCEEDS_HORSES);
}
