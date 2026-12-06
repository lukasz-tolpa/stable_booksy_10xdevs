import { describe, expect, it } from "vitest";
import { composeMySlots } from "@/lib/my-slots/compose";

describe("composeMySlots", () => {
  it("pokazuje godziny z limitem > 0 i pomija godziny z limitem zero", () => {
    const days = composeMySlots({
      slots: [
        { day: "2026-11-18", hour: 10, seats: 0, placeName: "Hala", kind: "recreation" },
        { day: "2026-11-18", hour: 11, seats: 2, placeName: "Hala", kind: "recreation" },
        { day: "2026-11-18", hour: 12, seats: 0, placeName: "Hala", kind: "recreation" },
      ],
      bookings: [],
    });

    expect(days).toEqual([
      {
        day: "2026-11-18",
        slots: [{ hour: 11, placeName: "Hala", kind: "recreation", seats: 2, taken: 0, riders: [] }],
      },
    ]);
  });

  it("każdy slot pokazuje swój plac", () => {
    const days = composeMySlots({
      slots: [
        { day: "2026-11-18", hour: 10, seats: 1, placeName: "Hala", kind: "recreation" },
        { day: "2026-11-18", hour: 11, seats: 1, placeName: "Duży plac", kind: "recreation" },
      ],
      bookings: [],
    });

    expect(days[0]?.slots.map((slot) => [slot.hour, slot.placeName])).toEqual([
      [10, "Hala"],
      [11, "Duży plac"],
    ]);
  });

  // Oracle: AC #115 — sloty instruktora pokazują rodzaj slotu.
  it("każdy slot pokazuje swój rodzaj", () => {
    const days = composeMySlots({
      slots: [
        { day: "2026-11-18", hour: 10, seats: 1, placeName: "Hala", kind: "training" },
        { day: "2026-11-18", hour: 11, seats: 1, placeName: "Hala", kind: "recreation" },
      ],
      bookings: [],
    });

    expect(days[0]?.slots.map((slot) => [slot.hour, slot.kind])).toEqual([
      [10, "training"],
      [11, "recreation"],
    ]);
  });

  // Oracle: spec #112 — zapis na slot treningowy zawsze ma konia pensjonariusza: instruktor nie cofa przydziału.
  it("„bez konia” do wyboru tylko przy zapisie na slot rekreacyjny", () => {
    const booking = (bookingId: number, hour: number) => ({
      bookingId,
      day: "2026-11-18",
      hour,
      riderName: "Katarzyna Zając",
      horseId: 31,
      horseName: "Hrabia",
      anonymised: false,
      own: false,
    });
    const days = composeMySlots({
      slots: [
        { day: "2026-11-18", hour: 10, seats: 1, placeName: "Hala", kind: "training" },
        { day: "2026-11-18", hour: 11, seats: 1, placeName: "Hala", kind: "recreation" },
      ],
      bookings: [booking(1, 10), booking(2, 11)],
    });

    expect(days[0]?.slots.map((slot) => [slot.hour, slot.riders.map((rider) => rider.noHorseChoice)])).toEqual([
      [10, [false]],
      [11, [true]],
    ]);
  });

  it("pomija dzień, w którym wszystkie godziny mają limit zero", () => {
    const days = composeMySlots({
      slots: [
        { day: "2026-11-18", hour: 10, seats: 0, placeName: "Hala", kind: "recreation" },
        { day: "2026-11-19", hour: 10, seats: 1, placeName: "Hala", kind: "recreation" },
      ],
      bookings: [],
    });

    expect(days.map((day) => day.day)).toEqual(["2026-11-19"]);
  });

  it("liczy zajęte miejsca i pokazuje zapisanych z przydzielonym koniem albo „bez konia”", () => {
    const days = composeMySlots({
      slots: [{ day: "2026-11-18", hour: 11, seats: 3, placeName: "Hala", kind: "recreation" }],
      bookings: [
        {
          bookingId: 101,
          day: "2026-11-18",
          hour: 11,
          riderName: "Piotr Nowak",
          horseId: null,
          horseName: null,
          anonymised: false,
          own: false,
        },
        {
          bookingId: 102,
          day: "2026-11-18",
          hour: 11,
          riderName: "Anna Kowalska",
          horseId: 1,
          horseName: "Bella",
          anonymised: false,
          own: false,
        },
      ],
    });

    expect(days[0]?.slots).toEqual([
      {
        hour: 11,
        placeName: "Hala",
        kind: "recreation",
        seats: 3,
        taken: 2,
        riders: [
          {
            bookingId: 102,
            name: "Anna Kowalska",
            horse: "Bella",
            hasHorse: true,
            assignsHorse: true,
            horseChoices: [],
            noHorseChoice: true,
          },
          {
            bookingId: 101,
            name: "Piotr Nowak",
            horse: "bez konia",
            hasHorse: false,
            assignsHorse: true,
            horseChoices: [],
            noHorseChoice: true,
          },
        ],
      },
    ]);
  });

  it("przypisuje zapis do slotu tego samego dnia i godziny", () => {
    const days = composeMySlots({
      slots: [
        { day: "2026-11-18", hour: 11, seats: 1, placeName: "Hala", kind: "recreation" },
        { day: "2026-11-19", hour: 11, seats: 1, placeName: "Hala", kind: "recreation" },
      ],
      bookings: [
        {
          bookingId: 103,
          day: "2026-11-19",
          hour: 11,
          riderName: "Anna Kowalska",
          horseId: null,
          horseName: null,
          anonymised: false,
          own: false,
        },
      ],
    });

    expect(days.map((day) => day.slots.map((slot) => slot.taken))).toEqual([[0], [1]]);
  });

  it("układa dni i godziny chronologicznie", () => {
    const days = composeMySlots({
      slots: [
        { day: "2026-11-19", hour: 9, seats: 1, placeName: "Hala", kind: "recreation" },
        { day: "2026-11-18", hour: 14, seats: 1, placeName: "Hala", kind: "recreation" },
        { day: "2026-11-18", hour: 10, seats: 1, placeName: "Hala", kind: "recreation" },
      ],
      bookings: [],
    });

    expect(days.map((day) => [day.day, day.slots.map((slot) => slot.hour)])).toEqual([
      ["2026-11-18", [10, 14]],
      ["2026-11-19", [9]],
    ]);
  });

  it("podpisuje jeźdźca bez nazwiska i jeźdźca, który usunął konto", () => {
    const days = composeMySlots({
      slots: [{ day: "2026-11-18", hour: 11, seats: 2, placeName: "Hala", kind: "recreation" }],
      bookings: [
        {
          bookingId: 104,
          day: "2026-11-18",
          hour: 11,
          riderName: null,
          horseId: null,
          horseName: null,
          anonymised: false,
          own: false,
        },
        {
          bookingId: 105,
          day: "2026-11-18",
          hour: 11,
          riderName: null,
          horseId: null,
          horseName: null,
          anonymised: true,
          own: false,
        },
      ],
    });

    expect(days[0]?.slots[0]?.riders.map((rider) => rider.name)).toEqual(["(bez nazwiska)", "Usunięty jeździec"]);
  });

  it("przy zapisie podaje konie pracujące tego dnia, a zajęte o tej godzinie oznacza „zajęty”", () => {
    const days = composeMySlots({
      slots: [{ day: "2026-11-18", hour: 11, seats: 1, placeName: "Hala", kind: "recreation" }],
      bookings: [
        {
          bookingId: 7,
          day: "2026-11-18",
          hour: 11,
          riderName: "Anna Kowalska",
          horseId: null,
          horseName: null,
          anonymised: false,
          own: false,
        },
      ],
      horseOptions: [
        { bookingId: 7, horseId: 2, horseName: "Kasztan", taken: false },
        { bookingId: 7, horseId: 1, horseName: "Bella", taken: true },
        { bookingId: 8, horseId: 3, horseName: "Iskra", taken: false },
      ],
    });

    expect(days[0]?.slots[0]?.riders[0]).toMatchObject({
      bookingId: 7,
      horseChoices: [
        { id: 1, label: "Bella — zajęty", taken: true, selected: false },
        { id: 2, label: "Kasztan", taken: false, selected: false },
      ],
    });
  });

  it("zaznacza konia przydzielonego temu zapisowi", () => {
    const days = composeMySlots({
      slots: [{ day: "2026-11-18", hour: 11, seats: 1, placeName: "Hala", kind: "recreation" }],
      bookings: [
        {
          bookingId: 7,
          day: "2026-11-18",
          hour: 11,
          riderName: "Anna Kowalska",
          horseId: 2,
          horseName: "Kasztan",
          anonymised: false,
          own: false,
        },
      ],
      horseOptions: [
        { bookingId: 7, horseId: 1, horseName: "Bella", taken: false },
        { bookingId: 7, horseId: 2, horseName: "Kasztan", taken: false },
      ],
    });

    expect(days[0]?.slots[0]?.riders[0]?.horseChoices).toEqual([
      { id: 1, label: "Bella", taken: false, selected: false },
      { id: 2, label: "Kasztan", taken: false, selected: true },
    ]);
  });

  // Oracle: #165 i #168 — o własnym zapisie sprzed powiązania konto nie decyduje; konia przydziela właściciel.
  it("przydział konia daje przy zapisach jeźdźców, a przy własnym zapisie konta sprzed powiązania — nie", () => {
    const booking = (bookingId: number, riderName: string, own: boolean) => ({
      bookingId,
      day: "2026-11-18",
      hour: 11,
      riderName,
      horseId: null,
      horseName: null,
      anonymised: false,
      own,
    });
    const days = composeMySlots({
      slots: [{ day: "2026-11-18", hour: 11, seats: 2, placeName: "Hala", kind: "recreation" }],
      bookings: [booking(7, "Anna Kowalska", false), booking(8, "Joanna Wrona", true)],
      horseOptions: [
        { bookingId: 7, horseId: 1, horseName: "Bella", taken: false },
        { bookingId: 8, horseId: 1, horseName: "Bella", taken: false },
      ],
    });

    expect(days[0]?.slots[0]?.riders.map((rider) => [rider.name, rider.assignsHorse])).toEqual([
      ["Anna Kowalska", true],
      ["Joanna Wrona", false],
    ]);
  });
});
