import { describe, expect, it } from "vitest";
import type { RiderBooking } from "@/lib/bookings/queries";
import { composeInstructorMonthSummary } from "@/lib/month-summary/instructor";
import { resolveSummaryMonth } from "@/lib/month-summary/month";
import { composeOwnerMonthSummary, type OwnerMonthSummaryView } from "@/lib/month-summary/owner";
import { composeRiderMonthSummary } from "@/lib/month-summary/rider";
import type { SummarySection } from "@/lib/month-summary/summary";
import type { InstructorSummaryRow } from "@/lib/my-slots/queries";
import type { StatsBooking } from "@/lib/stats/stats";

// Oracle: spec #162 historyjki 51–52 i ADR-0007 — instruktor jako jeździec jest zwykłym jeźdźcem w podsumowaniu
// miesiąca; GLOSSARY „Podsumowanie miesiąca”: instruktor z kontem widzi jeźdźców ze swoich slotów, jeździec —
// tylko siebie, właściciel — wszystkich, osobno jeźdźców rekreacyjnych i pensjonariuszy.
//
// Jedna osoba po obu stronach: Joanna Wrona ma konto, jest instruktorką Stadniny Pod Dębem i pensjonariuszką
// (klacz Iskierka stoi w ośrodku od 15 października). Listopad 2026 opisany raz, jako jazdy ośrodka; każda strona
// dostaje z niego to, co czyta z bazy: jeździec — zapisy swojego konta, instruktor — zapisy na sloty swojego
// instruktora, właściciel — wszystkie zapisy ośrodka.

/** 20 listopada 2026, 14:30 w Warszawie. */
const NOW = new Date("2026-11-20T13:30:00Z");
const NOVEMBER = resolveSummaryMonth(null, "2026-11-20");

const STABLE = { stableId: 1, stableName: "Stadnina Pod Dębem" };
const JOANNA_INSTRUCTOR = { id: 1, name: "Joanna Wrona" };
const KAROL = { id: 2, name: "Karol Jasny" };
const BELLA = { id: 1, name: "Bella" };
const ISKIERKA = { id: 7, name: "Iskierka" };

const JOANNA = { key: "joanna", name: "Joanna Wrona" };
const ANNA = { key: "anna", name: "Anna Kowalska" };
const PIOTR = { key: "piotr", name: "Piotr Nowak" };

/** Pensjonariuszka w listopadzie: pobyt Iskierki trwa od 15 października. */
const BOARDING_HORSES = [{ riderKey: JOANNA.key, stays: [{ arrivalDay: "2026-10-15", departureDay: null }] }];
const BOARDERS = new Set([JOANNA.key]);

interface Booking {
  day: string;
  hour: number;
  rider: typeof JOANNA;
  instructor: typeof KAROL;
  horse: typeof BELLA | null;
}

const NOVEMBER_BOOKINGS: Booking[] = [
  // Jazdy na slotach Joanny: Anna dwa razy, Piotr raz.
  { day: "2026-11-03", hour: 10, rider: ANNA, instructor: JOANNA_INSTRUCTOR, horse: BELLA },
  { day: "2026-11-04", hour: 11, rider: PIOTR, instructor: JOANNA_INSTRUCTOR, horse: null },
  { day: "2026-11-10", hour: 10, rider: ANNA, instructor: JOANNA_INSTRUCTOR, horse: BELLA },
  // Własne jazdy Joanny: na Iskierce u Karola.
  { day: "2026-11-05", hour: 16, rider: JOANNA, instructor: KAROL, horse: ISKIERKA },
  { day: "2026-11-12", hour: 16, rider: JOANNA, instructor: KAROL, horse: ISKIERKA },
  // Nadchodzący zapis Joanny — jeszcze nie jazda.
  { day: "2026-11-25", hour: 16, rider: JOANNA, instructor: KAROL, horse: ISKIERKA },
];

/** Zapisy konta — to, co czyta „Jeżdżę” (`getRiderBookings` z filtrem po koncie). */
function bookingsOfAccount(bookings: Booking[], rider: typeof JOANNA): RiderBooking[] {
  return bookings
    .filter((booking) => booking.rider.key === rider.key)
    .map((booking, index) => ({
      id: index + 1,
      day: booking.day,
      hour: booking.hour,
      ...STABLE,
      instructorId: booking.instructor.id,
      instructorName: booking.instructor.name,
      horseName: booking.horse?.name ?? null,
      status: "active",
      cancelledBy: null,
      rejectionReason: null,
    }));
}

/** Zapisy na sloty instruktora — to, co czyta „Uczę” (`get_my_month_bookings`, instruktor z sesji). */
function bookingsOnSlotsOf(bookings: Booking[], instructor: typeof KAROL): InstructorSummaryRow[] {
  return bookings
    .filter((booking) => booking.instructor.id === instructor.id)
    .map((booking) => ({
      day: booking.day,
      hour: booking.hour,
      riderKey: booking.rider.key,
      riderName: booking.rider.name,
      horseName: booking.horse?.name ?? null,
      anonymised: false,
      boarder: BOARDERS.has(booking.rider.key),
    }));
}

/** Wszystkie zapisy ośrodka — to, co czyta właściciel (`getStatsRows`). */
function bookingsOfStable(bookings: Booking[]): StatsBooking[] {
  return bookings.map((booking) => ({
    day: booking.day,
    hour: booking.hour,
    instructorId: booking.instructor.id,
    horseId: booking.horse?.id ?? null,
    status: "active",
    riderId: booking.rider.key,
    cancelledBy: null,
    wasAccepted: true,
  }));
}

function riding(bookings: Booking[]) {
  return composeRiderMonthSummary({ month: NOVEMBER, bookings: bookingsOfAccount(bookings, JOANNA) }, NOW);
}

function teaching(bookings: Booking[]) {
  return composeInstructorMonthSummary(
    { month: NOVEMBER, instructor: JOANNA_INSTRUCTOR, bookings: bookingsOnSlotsOf(bookings, JOANNA_INSTRUCTOR) },
    NOW,
  );
}

function owner(bookings: Booking[], instructorParam: string | null = null): OwnerMonthSummaryView {
  return composeOwnerMonthSummary(
    {
      month: NOVEMBER,
      bookings: bookingsOfStable(bookings),
      riders: [JOANNA, ANNA, PIOTR].map((person) => ({ id: person.key, name: person.name })),
      horses: [BELLA, ISKIERKA],
      instructors: [JOANNA_INSTRUCTOR, KAROL],
      boardingHorses: BOARDING_HORSES,
      instructorParam,
    },
    NOW,
  );
}

/** Sekcje widoku: nagłówek, liczby i jeźdźcy z liczbą jazd. */
function sections(view: { sections: SummarySection[] }) {
  return view.sections.map((section) => ({
    heading: section.heading,
    counts: section.countsText,
    riders: section.rows.map((row) => [row.name, row.ridesText]),
  }));
}

describe("podsumowanie miesiąca osoby po obu stronach — instruktorka, która jest pensjonariuszką", () => {
  it("w „Jeżdżę” są tylko jej własne jazdy: u innego instruktora, na jej koniu", () => {
    const view = riding(NOVEMBER_BOOKINGS);

    expect(view.stables.map((stable) => [stable.name, stable.ridesText])).toEqual([["Stadnina Pod Dębem", "2 jazdy"]]);
    expect(view.stables[0]?.list.map((ride) => [ride.date, ride.hour, ride.instructorName, ride.horseName])).toEqual([
      ["czw., 5 lis", "16:00", "Karol Jasny", "Iskierka"],
      ["czw., 12 lis", "16:00", "Karol Jasny", "Iskierka"],
    ]);
  });

  it("w „Uczę” są tylko jazdy na jej slotach: jeźdźcy, których uczy, bez niej samej", () => {
    const view = teaching(NOVEMBER_BOOKINGS);

    expect(view.list.totalText).toBe("3 jazdy · 2 jeźdźców");
    expect(view.list.rows.map((row) => [row.riderKey, row.name, row.ridesText])).toEqual([
      ["anna", "Anna Kowalska", "2 jazdy"],
      ["piotr", "Piotr Nowak", "1 jazda"],
    ]);
    expect(sections(view)).toEqual([
      {
        heading: "Rekreacja",
        counts: "2 jeźdźców · 3 jazdy",
        riders: [
          ["Anna Kowalska", "2 jazdy"],
          ["Piotr Nowak", "1 jazda"],
        ],
      },
    ]);
  });

  it("ta sama osoba jest liczona osobno po każdej stronie: 2 jazdy jako jeździec, 3 jako instruktor", () => {
    const ridden = riding(NOVEMBER_BOOKINGS).stables.reduce((sum, stable) => sum + stable.rides, 0);
    const taught = teaching(NOVEMBER_BOOKINGS).list.rides;

    expect({ ridden, taught }).toEqual({ ridden: 2, taught: 3 });
    // Razem tyle, ile jazd ośrodka: żadna jazda nie jest po obu stronach naraz ani nie ginie.
    expect(owner(NOVEMBER_BOOKINGS).list.rides).toBe(5);
  });

  it("u właściciela jest wśród pensjonariuszy ze swoimi jazdami, a jako instruktor — przy jazdach swoich jeźdźców", () => {
    const view = owner(NOVEMBER_BOOKINGS);

    expect(view.list.totalText).toBe("5 jazd · 3 jeźdźców");
    expect(sections(view)).toEqual([
      {
        heading: "Rekreacja",
        counts: "2 jeźdźców · 3 jazdy",
        riders: [
          ["Anna Kowalska", "2 jazdy"],
          ["Piotr Nowak", "1 jazda"],
        ],
      },
      { heading: "Pensjonariusze", counts: "1 jeździec · 2 jazdy", riders: [["Joanna Wrona", "2 jazdy"]] },
    ]);

    const instructorsOf = (riderKey: string) =>
      view.list.rows.find((row) => row.riderKey === riderKey)?.list.map((ride) => ride.instructorName);
    expect(instructorsOf("joanna")).toEqual(["Karol Jasny", "Karol Jasny"]);
    expect(instructorsOf("anna")).toEqual(["Joanna Wrona", "Joanna Wrona"]);
  });

  it("filtr instruktora u właściciela rozdziela obie strony tej samej osoby", () => {
    const onHerSlots = owner(NOVEMBER_BOOKINGS, String(JOANNA_INSTRUCTOR.id));
    expect(onHerSlots.list.totalText).toBe("3 jazdy · 2 jeźdźców");
    expect(onHerSlots.list.rows.map((row) => row.name)).toEqual(["Anna Kowalska", "Piotr Nowak"]);

    const herOwnRides = owner(NOVEMBER_BOOKINGS, String(KAROL.id));
    expect(herOwnRides.list.totalText).toBe("2 jazdy · 1 jeździec");
    expect(sections(herOwnRides)).toEqual([
      { heading: "Pensjonariusze", counts: "1 jeździec · 2 jazdy", riders: [["Joanna Wrona", "2 jazdy"]] },
    ]);
  });

  // Zapis złożony na własny slot przed powiązaniem konta zostaje (#165) — jedyna jazda, która stoi po obu stronach.
  it("jazda z zapisu sprzed powiązania na własny slot jest jej jazdą w „Jeżdżę” i jazdą na jej slocie w „Uczę”", () => {
    const withOwnSlotRide: Booking[] = [
      ...NOVEMBER_BOOKINGS,
      { day: "2026-11-02", hour: 9, rider: JOANNA, instructor: JOANNA_INSTRUCTOR, horse: ISKIERKA },
    ];

    expect(
      riding(withOwnSlotRide).stables[0]?.list.map((ride) => [ride.date, ride.instructorName, ride.horseName]),
    ).toEqual([
      ["pon., 2 lis", "Joanna Wrona", "Iskierka"],
      ["czw., 5 lis", "Karol Jasny", "Iskierka"],
      ["czw., 12 lis", "Karol Jasny", "Iskierka"],
    ]);

    const taught = teaching(withOwnSlotRide);
    expect(taught.list.totalText).toBe("4 jazdy · 3 jeźdźców");
    expect(sections(taught)).toEqual([
      {
        heading: "Rekreacja",
        counts: "2 jeźdźców · 3 jazdy",
        riders: [
          ["Anna Kowalska", "2 jazdy"],
          ["Piotr Nowak", "1 jazda"],
        ],
      },
      { heading: "Pensjonariusze", counts: "1 jeździec · 1 jazda", riders: [["Joanna Wrona", "1 jazda"]] },
    ]);
  });
});
