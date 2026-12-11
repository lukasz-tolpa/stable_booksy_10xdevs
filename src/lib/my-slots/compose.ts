import { ANONYMISED_RIDER, NO_HORSE, UNNAMED_RIDER } from "@/lib/bookings/rows";
import { bookingStateAt } from "@/lib/bookings/status";
import { formatSlotWaiting } from "@/lib/bookings/waiting";
import { SLOT_KIND, type SlotKind } from "@/lib/schedule/kind";

/**
 * „Moje sloty” instruktora (#72): dni od dziś, w każdym jego godziny z limitem > 0, zajęte
 * miejsca wobec limitu i zapisani jeźdźcy z przydzielonym koniem albo „bez konia”, a przy każdym
 * zapisie konie do przydziału (#81): pracujące tego dnia (przy slocie treningowym — konie pensjonariusza, #115),
 * zajęte o tej godzinie oznaczone „zajęty”. Wyjątek: własny zapis konta instruktora sprzed powiązania — o nim
 * konto nie decyduje, więc przydziału konia przy nim nie ma (#165, #168).
 * Limit zero znaczy „nie prowadzę jazdy w tej godzinie” (GLOSSARY „Limit miejsc”), więc taka
 * godzina nie trafia na listę, a dzień bez żadnej prowadzonej godziny — też nie.
 * Zapis oczekujący nie zajmuje miejsca (GLOSSARY „Zapis oczekujący”, ADR 0006), ale slot nazywa go wprost:
 * „1 czeka na przyjęcie” obok „zajęte 0 z 2” (#212) — tych samych zapisów dotyczy liczba przy zakładce
 * „Zapisy do przyjęcia”, więc wygasłe (slot już się zaczął) odpadają. `now` jest wstrzykiwane.
 */

/** Slot instruktora: godzina dnia z limitem miejsc (`schedule_slots`). */
export interface MySlotInput {
  day: string;
  hour: number;
  seats: number;
  /** Plac slotu (#113). */
  placeName: string;
  /** Rodzaj slotu (#115); przy treningowym konie do przydziału to konie pensjonariusza (`get_my_slot_horse_options`). */
  kind: SlotKind;
}

/** Aktywny zapis na slot instruktora — z `get_my_slot_bookings`. */
export interface MySlotBookingInput {
  bookingId: number;
  day: string;
  hour: number;
  /** `null` — jeździec bez imienia i nazwiska albo zanonimizowany. */
  riderName: string | null;
  /** `null` — zapis jeszcze bez konia. */
  horseId: number | null;
  horseName: string | null;
  /** Jeździec usunął konto (ADR-0001). */
  anonymised: boolean;
  /**
   * Zapis własnego konta instruktora, złożony przed powiązaniem (#165 — nowego na swój slot nie złoży).
   * O własnym zapisie konto nie decyduje: konia przydziela właściciel.
   */
  own: boolean;
}

/** Zapis oczekujący ośrodka — z `get_pending_bookings`; liczy się sam slot (instruktor, dzień, godzina), nie jeździec. */
export interface MySlotWaitingInput {
  instructorId: number;
  day: string;
  hour: number;
}

/** Koń do przydziału przy zapisie — z `get_my_slot_horse_options`. */
export interface MySlotHorseOptionInput {
  bookingId: number;
  horseId: number;
  horseName: string;
  /** Koń przydzielony innemu aktywnemu zapisowi o tej godzinie (także na cudzym slocie). */
  taken: boolean;
}

/** Pozycja listy przydziału konia; zajętej nie da się wybrać. */
export interface MySlotHorseChoice {
  id: number;
  /** Nazwa konia, przy zajętym z dopiskiem `HORSE_TAKEN_LABEL`. */
  label: string;
  taken: boolean;
  /** Koń przydzielony temu zapisowi. */
  selected: boolean;
}

/** Dopisek przy koniu zajętym o tej godzinie. */
export const HORSE_TAKEN_LABEL = "zajęty";

/** Zamiast przydziału konia przy własnym zapisie konta instruktora (złożonym przed powiązaniem). */
export const OWN_BOOKING_HORSE_NOTE = "To Twój zapis — konia przydziela właściciel ośrodka.";

export interface MySlotRider {
  bookingId: number;
  name: string;
  /** Nazwa konia albo `NO_HORSE`. */
  horse: string;
  hasHorse: boolean;
  /** Instruktor przydziela konia przy tym zapisie — przy każdym poza własnym zapisem konta (#168). */
  assignsHorse: boolean;
  /** Konie do przydziału (z `get_my_slot_horse_options`), alfabetycznie; „bez konia” dokłada formularz. */
  horseChoices: MySlotHorseChoice[];
  /**
   * Formularz dokłada „bez konia” (cofnięcie przydziału) — tylko przy slocie rekreacyjnym; zapis na slot
   * treningowy zawsze ma konia pensjonariusza (#112, odmowa bazy SB063).
   */
  noHorseChoice: boolean;
}

export interface MySlotView {
  hour: number;
  placeName: string;
  kind: SlotKind;
  seats: number;
  /** Aktywne zapisy — tylko one zajmują miejsce. */
  taken: number;
  /** Np. „1 czeka na przyjęcie”; `null` — żaden zapis nie czeka na ten slot. */
  waitingLabel: string | null;
  /** Slot bez zapisów aktywnych i oczekujących — „Nikt jeszcze się nie zapisał.”. */
  nobody: boolean;
  riders: MySlotRider[];
}

export interface MySlotsDay {
  day: string;
  slots: MySlotView[];
}

export interface MySlotsInput {
  slots: MySlotInput[];
  bookings: MySlotBookingInput[];
  /**
   * Zapisy oczekujące całego ośrodka i instruktor, którego sloty składamy. `composeMySlots` bierze z nich zapisy
   * do tego instruktora i pomija wygasłe. Bez tego pola (np. odczyt się nie udał) sloty nie nazywają czekających.
   */
  waiting?: { instructorId: number; bookings: MySlotWaitingInput[] };
  horseOptions?: MySlotHorseOptionInput[];
}

function riderName(booking: MySlotBookingInput): string {
  return booking.anonymised ? ANONYMISED_RIDER : (booking.riderName ?? UNNAMED_RIDER);
}

const slotKey = (day: string, hour: number) => `${day} ${String(hour)}`;

function horseChoices(booking: MySlotBookingInput, options: MySlotHorseOptionInput[]): MySlotHorseChoice[] {
  return [...options]
    .sort((a, b) => a.horseName.localeCompare(b.horseName, "pl"))
    .map((option) => ({
      id: option.horseId,
      label: option.taken ? `${option.horseName} — ${HORSE_TAKEN_LABEL}` : option.horseName,
      taken: option.taken,
      selected: option.horseId === booking.horseId,
    }));
}

export function composeMySlots(input: MySlotsInput, now: Date = new Date()): MySlotsDay[] {
  const optionsByBooking = new Map<number, MySlotHorseOptionInput[]>();
  for (const option of input.horseOptions ?? []) {
    const options = optionsByBooking.get(option.bookingId) ?? [];
    options.push(option);
    optionsByBooking.set(option.bookingId, options);
  }

  const ridersBySlot = new Map<string, Omit<MySlotRider, "noHorseChoice">[]>();
  for (const booking of input.bookings) {
    const key = slotKey(booking.day, booking.hour);
    const riders = ridersBySlot.get(key) ?? [];
    riders.push({
      bookingId: booking.bookingId,
      name: riderName(booking),
      horse: booking.horseName ?? NO_HORSE,
      hasHorse: booking.horseName !== null,
      assignsHorse: !booking.own,
      horseChoices: horseChoices(booking, optionsByBooking.get(booking.bookingId) ?? []),
    });
    ridersBySlot.set(key, riders);
  }

  const waitingBySlot = new Map<string, number>();
  for (const { instructorId, day, hour } of input.waiting?.bookings ?? []) {
    if (
      instructorId === input.waiting?.instructorId &&
      bookingStateAt({ status: "pending", day, hour }, now) === "pending"
    ) {
      const key = slotKey(day, hour);
      waitingBySlot.set(key, (waitingBySlot.get(key) ?? 0) + 1);
    }
  }

  const days = new Map<string, MySlotView[]>();
  const taught = input.slots
    .filter((slot) => slot.seats > 0)
    .sort((a, b) => a.day.localeCompare(b.day) || a.hour - b.hour);

  for (const slot of taught) {
    const riders = (ridersBySlot.get(slotKey(slot.day, slot.hour)) ?? [])
      .map((rider) => ({ ...rider, noHorseChoice: slot.kind !== SLOT_KIND.training }))
      .sort((a, b) => a.name.localeCompare(b.name, "pl"));
    const waiting = waitingBySlot.get(slotKey(slot.day, slot.hour)) ?? 0;
    const daySlots = days.get(slot.day) ?? [];
    daySlots.push({
      hour: slot.hour,
      placeName: slot.placeName,
      kind: slot.kind,
      seats: slot.seats,
      taken: riders.length,
      waitingLabel: waiting > 0 ? formatSlotWaiting(waiting) : null,
      nobody: riders.length === 0 && waiting === 0,
      riders,
    });
    days.set(slot.day, daySlots);
  }

  return [...days].map(([day, slots]) => ({ day, slots }));
}
