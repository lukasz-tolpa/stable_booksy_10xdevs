import { RIDER_BOOKINGS_ROUTE } from "@/lib/auth/roles";
import type { RiderBooking } from "@/lib/bookings/queries";
import { slotEndedAt } from "@/lib/bookings/rides";
import { hasSlotStarted, unknownInstructorName } from "@/lib/bookings/slots";
import {
  bookingStateAt,
  cancelledByLabel,
  isActiveBooking,
  isPendingOrActive,
  type BookingState,
} from "@/lib/bookings/status";
import type { BookingStatus } from "@/types";

/**
 * Lista zapisów jeźdźca: podział na „nadchodzące" i „historię" (minione lub odwołane, bez akcji)
 * oraz podpisy wiersza — instruktor, koń albo informacja o oczekiwaniu na przydział, stan zapisu
 * („Czeka na przyjęcie”, „Wygasł — ośrodek nie zdecydował przed terminem”), kto odwołał.
 *
 * Nadchodzące: zapisy aktywne i oczekujące, których slot się nie zaczął (z odwołaniem), oraz wygasłe
 * (GLOSSARY „Wygaśnięcie zapisu”) i odrzucone („Odrzucony: <powód>”, GLOSSARY „Odrzucenie zapisu”) do końca
 * swojego slotu (bez odwołania); potem trafiają do historii jak odwołane.
 * Próg „slot się zaczął" to `hasSlotStarted` — ten sam co przy zapisie i odwołaniu, wygaśnięcie wyprowadza
 * `bookingStateAt`. `now` jest wstrzykiwane parametrem, żeby testy nie zależały od zegara.
 */

/**
 * Jak pokazać stan zapisu: pigułką (`tag`) — oczekujący (wyróżniony `warn`, czeka na ośrodek) i wygasły (neutralna);
 * tekstem (`text`) — odrzucony z powodem, bo powód ma do 300 znaków i nie mieści się w pigułce.
 */
export type RiderBookingStateView =
  | { as: "tag"; label: string; variant: "warn" | "neutral" }
  | { as: "text"; label: string };

export interface RiderBookingRow {
  id: number;
  day: string;
  hour: number;
  stableName: string;
  instructorName: string;
  /** Koń albo informacja o przydziale; `null` przy zapisie odwołanym (koń jest tylko przy aktywnym). */
  horseLabel: string | null;
  status: BookingStatus;
  /** Stan widoczny dla jeźdźca — z wyprowadzonym wygaśnięciem (`bookingStateAt`). */
  state: BookingState;
  /**
   * „Czeka na przyjęcie” / „Wygasł — ośrodek nie zdecydował przed terminem” / „Odrzucony: <powód>” i sposób pokazania;
   * `null` przy aktywnym i odwołanym.
   */
  stateView: RiderBookingStateView | null;
  /** Wiersz ma „Odwołaj”: zapis aktywny albo oczekujący, którego slot się nie zaczął. */
  cancellable: boolean;
  /**
   * „Odwołaj” ma drugi krok potwierdzenia (#214): zapis aktywny — odwołanie zwalnia przyjęte miejsce i konia
   * i liczy się w statystykach. Zapis oczekujący odwołuje się od razu, bo można go wysłać ponownie.
   */
  cancelNeedsConfirmation: boolean;
  /** „przez Ciebie" / „przez ośrodek" przy zapisie odwołanym, inaczej `null`. */
  cancelledByLabel: string | null;
}

export interface RiderBookingSections {
  /** Aktywne i oczekujące zapisy, które się nie zaczęły, i wygasłe albo odrzucone do końca slotu — rosnąco. */
  upcoming: RiderBookingRow[];
  /** Minione i odwołane — sortowane malejąco (najnowsze na górze). */
  history: RiderBookingRow[];
}

/** Parametr adresu „Moich zapisów” ze wskazanym zapisem — strona otwiera listę, na której ten zapis stoi. */
export const RIDER_BOOKING_PARAM = "zapis";

/** Kotwica karty zapisu na „Moich zapisach” — przeglądarka przewija do niej po wejściu z adresu `riderBookingHref`. */
export function riderBookingAnchor(bookingId: number): string {
  return `zapis-${String(bookingId)}`;
}

/**
 * Adres „Moich zapisów” prowadzący do zapisu `bookingId` (#166): parametr wybiera listę („Nadchodzące” albo
 * „Historia” — rozstrzyga strona, bo tylko ona zna bieżący stan zapisu), kotwica przewija do jego karty.
 */
export function riderBookingHref(bookingId: number): string {
  const query = new URLSearchParams({ [RIDER_BOOKING_PARAM]: String(bookingId) }).toString();
  return `${RIDER_BOOKINGS_ROUTE}?${query}#${riderBookingAnchor(bookingId)}`;
}

/** Przed przydziałem konia — żeby brak konia nie wyglądał na błąd (US 52). */
export const HORSE_PENDING = "Koń zostanie przydzielony";
/** Miniona jazda, do której ośrodek nie przydzielił konia. */
export const HORSE_NOT_ASSIGNED = "Bez przydzielonego konia";
/** Zapis oczekujący (GLOSSARY „Zapis oczekujący”). */
export const PENDING_LABEL = "Czeka na przyjęcie";
/** Zapis wygasły — ośrodek nie zdecydował do startu slotu (GLOSSARY „Wygaśnięcie zapisu”). */
export const EXPIRED_LABEL = "Wygasł — ośrodek nie zdecydował przed terminem";

/** Zapis odrzucony z powodem, który ośrodek podał albo który dało odrzucenie automatyczne („Brak miejsc”). */
export function rejectedLabel(reason: string): string {
  return `Odrzucony: ${reason}`;
}

const STATE_TAGS: Partial<Record<BookingState, RiderBookingStateView>> = {
  pending: { as: "tag", label: PENDING_LABEL, variant: "warn" },
  expired: { as: "tag", label: EXPIRED_LABEL, variant: "neutral" },
};

function stateView(booking: RiderBooking, state: BookingState): RiderBookingStateView | null {
  // CHECK spójności: odrzucony zapis zawsze ma powód.
  if (state === "rejected") return { as: "text", label: rejectedLabel(booking.rejectionReason ?? "") };
  return STATE_TAGS[state] ?? null;
}

function byDayHourAsc(a: RiderBookingRow, b: RiderBookingRow): number {
  // Daty ISO porównują się poprawnie jako ciągi - ten sam idiom co `isPastDate`.
  if (a.day !== b.day) {
    return a.day < b.day ? -1 : 1;
  }
  return a.hour - b.hour;
}

function horseLabel(booking: RiderBooking, state: BookingState, upcoming: boolean): string | null {
  // Zapis oczekujący ma konia tylko z zapisu (slot treningowy); przydziału ośrodka nie obiecuje.
  if (state === "pending") return booking.horseName;
  if (!isActiveBooking(booking)) return null;
  if (booking.horseName !== null) return booking.horseName;
  return upcoming ? HORSE_PENDING : HORSE_NOT_ASSIGNED;
}

function cancelledByLine(booking: RiderBooking): string | null {
  if (booking.status !== "cancelled") return null;
  // CHECK spójności: odwołany zapis zawsze ma `cancelled_by`.
  return cancelledByLabel(booking.cancelledBy ?? "rider", "rider");
}

export function splitRiderBookings(bookings: RiderBooking[], now: Date = new Date()): RiderBookingSections {
  const upcoming: RiderBookingRow[] = [];
  const history: RiderBookingRow[] = [];
  const ended = slotEndedAt(now);

  for (const booking of bookings) {
    const state = bookingStateAt(booking, now);
    const cancellable = isPendingOrActive({ status: state }) && !hasSlotStarted(booking.day, booking.hour, now);
    // Wygasły i odrzucony zostają widoczne do końca swojego slotu, potem są historią.
    const decided = state === "expired" || state === "rejected";
    const isUpcoming = cancellable || (decided && !ended(booking.day, booking.hour));
    const row: RiderBookingRow = {
      id: booking.id,
      day: booking.day,
      hour: booking.hour,
      stableName: booking.stableName,
      instructorName: booking.instructorName ?? unknownInstructorName(booking.instructorId),
      horseLabel: horseLabel(booking, state, isUpcoming),
      status: booking.status,
      state,
      stateView: stateView(booking, state),
      cancellable,
      cancelNeedsConfirmation: cancellable && state === "active",
      cancelledByLabel: cancelledByLine(booking),
    };

    (isUpcoming ? upcoming : history).push(row);
  }

  upcoming.sort(byDayHourAsc);
  history.sort((a, b) => byDayHourAsc(b, a));

  return { upcoming, history };
}

/** Zapis wskazany w adresie „Moich zapisów” i lista, na której stoi. */
export interface RiderBookingFocus {
  id: number;
  section: keyof RiderBookingSections;
}

/**
 * Zapis wskazany parametrem `RIDER_BOOKING_PARAM` (wartość `param`) — strona otwiera listę, na której stoi, żeby
 * wejście z powiadomienia trafiało na zapis także wtedy, gdy jest w historii. `null` — adres nie wskazuje zapisu
 * z listy konta (brak parametru, nie numer, cudzy albo usunięty zapis): strona otwiera się jak zwykle.
 */
export function focusedRiderBooking(sections: RiderBookingSections, param: string | null): RiderBookingFocus | null {
  if (param === null || !/^\d+$/.test(param)) return null;
  const id = Number(param);
  const section = (["upcoming", "history"] as const).find((key) => sections[key].some((row) => row.id === id));
  return section ? { id, section } : null;
}
