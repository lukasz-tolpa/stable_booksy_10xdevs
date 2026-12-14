import { describe, expect, it } from "vitest";
import {
  computeSlotHours,
  countRidesWithFreeSeat,
  currentWarsawHour,
  formatRidesWithFreeSeat,
  hasSlotStarted,
  ownPendingNote,
  riderSeesDay,
  riderSlotAnchor,
  riderSlotHref,
  riderStableHref,
  riderStandingOn,
  slotStatusLabel,
  type RiderStanding,
  type SlotHoursInput,
} from "@/lib/bookings/slots";
import type { SlotSeats } from "@/lib/schedule/queries";

const JOANNA = { id: 1, name: "Joanna Wrona" };
const KAROL = { id: 2, name: "Karol Jasny" };
const ANIA = { id: 3, name: "Ania Bąk" };
const HALA = { id: 21, name: "Hala" };
const DUZY_PLAC = { id: 22, name: "Duży plac" };

function input(overrides: Partial<SlotHoursInput> = {}): SlotHoursInput {
  return {
    openHour: 10,
    closeHour: 12,
    instructors: [JOANNA, KAROL],
    places: [HALA, DUZY_PLAC],
    seats: [],
    occupancy: [],
    myBookings: [],
    currentHour: null,
    standing: { boarder: false },
    ...overrides,
  };
}

describe("computeSlotHours", () => {
  // Oracle: GLOSSARY „Limit miejsc", AC #41 — „2 z 4 wolne".
  it("wolne miejsca to limit minus aktywne zapisy w slocie", () => {
    const hours = computeSlotHours(
      input({
        seats: [{ instructorId: JOANNA.id, hour: 10, seats: 4, placeId: HALA.id, kind: "recreation" }],
        occupancy: [{ instructorId: JOANNA.id, hour: 10, taken: 2 }],
      }),
    );

    expect(hours).toEqual([
      {
        hour: 10,
        slots: [
          {
            instructorId: 1,
            instructorName: "Joanna Wrona",
            placeName: "Hala",
            seats: 4,
            freeSeats: 2,
            status: "free",
            open: true,
            kind: "recreation",
            horses: [],
            waiting: null,
          },
        ],
      },
    ]);
  });

  it("slot pokazuje swój plac; plac spoza listy dostaje nazwę zastępczą", () => {
    const hours = computeSlotHours(
      input({
        seats: [
          { instructorId: JOANNA.id, hour: 10, seats: 1, placeId: DUZY_PLAC.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 11, seats: 1, placeId: 99, kind: "recreation" },
        ],
      }),
    );

    expect(hours.map((h) => h.slots.map((s) => [s.instructorName, s.placeName]))).toEqual([
      [
        ["Joanna Wrona", "Duży plac"],
        ["Karol Jasny", "Hala"],
      ],
      [["Karol Jasny", "(plac #99)"]],
    ]);
  });

  it("slot bez wolnych miejsc jest pełny i nadal widoczny", () => {
    const hours = computeSlotHours(
      input({
        seats: [{ instructorId: JOANNA.id, hour: 10, seats: 2, placeId: HALA.id, kind: "recreation" }],
        occupancy: [{ instructorId: JOANNA.id, hour: 10, taken: 2 }],
      }),
    );

    expect(hours[0].slots[0]).toMatchObject({ freeSeats: 0, status: "full" });
  });

  it("własny zapis jest „mój”, a inni instruktorzy w tej godzinie są niedostępni — także z wolnymi miejscami", () => {
    const hours = computeSlotHours(
      input({
        seats: [
          { instructorId: JOANNA.id, hour: 10, seats: 2, placeId: HALA.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 11, seats: 1, placeId: HALA.id, kind: "recreation" },
        ],
        occupancy: [{ instructorId: JOANNA.id, hour: 10, taken: 1 }],
        myBookings: [{ instructorId: JOANNA.id, hour: 10 }],
      }),
    );

    expect(hours.map((h) => h.slots.map((s) => [s.instructorName, s.status]))).toEqual([
      [
        ["Joanna Wrona", "mine"],
        ["Karol Jasny", "unavailable"],
      ],
      [["Karol Jasny", "free"]],
    ]);
  });

  it("własny zapis w pełnym slocie jest „mój”, a pełny slot innego instruktora — niedostępny", () => {
    const hours = computeSlotHours(
      input({
        seats: [
          { instructorId: JOANNA.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
        ],
        occupancy: [
          { instructorId: JOANNA.id, hour: 10, taken: 1 },
          { instructorId: KAROL.id, hour: 10, taken: 1 },
        ],
        myBookings: [{ instructorId: JOANNA.id, hour: 10 }],
      }),
    );

    expect(hours[0].slots.map((s) => s.status)).toEqual(["mine", "unavailable"]);
  });

  // Spec #122, AC #124: na stronie dnia przy slocie, na który jeździec czeka, „Czekasz na przyjęcie” zamiast
  // „Zapisz się”; zapis oczekujący zajmuje godzinę jeźdźca jak aktywny (jeden zapis na godzinę).
  it("własny zapis oczekujący czeka na przyjęcie, a inni instruktorzy w tej godzinie są niedostępni", () => {
    const hours = computeSlotHours(
      input({
        seats: [
          { instructorId: JOANNA.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
        ],
        myBookings: [{ instructorId: JOANNA.id, hour: 10, pending: true }],
      }),
    );

    expect(hours[0].slots.map((s) => [s.instructorName, s.status, s.freeSeats])).toEqual([
      // Zapis oczekujący nie zajmuje miejsca (ADR 0006).
      ["Joanna Wrona", "pending", 1],
      ["Karol Jasny", "unavailable", 1],
    ]);
  });

  it("slot z limitem zero nie jest pokazywany, a godzina bez żadnego miejsca znika", () => {
    const hours = computeSlotHours(
      input({
        seats: [
          { instructorId: JOANNA.id, hour: 10, seats: 0, placeId: HALA.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 10, seats: 0, placeId: HALA.id, kind: "recreation" },
          { instructorId: JOANNA.id, hour: 11, seats: 0, placeId: HALA.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 11, seats: 1, placeId: HALA.id, kind: "recreation" },
        ],
      }),
    );

    expect(hours.map((h) => [h.hour, h.slots.map((s) => s.instructorName)])).toEqual([[11, ["Karol Jasny"]]]);
  });

  // Próg z S-04: slot o godzinie <= bieżącej (Europe/Warsaw) w dniu dzisiejszym już się zaczął.
  it("dzisiaj pomija godziny, które się zaczęły — także własny zapis", () => {
    const hours = computeSlotHours(
      input({
        openHour: 10,
        closeHour: 13,
        seats: [10, 11, 12].map((hour) => ({
          instructorId: JOANNA.id,
          hour,
          seats: 1,
          placeId: HALA.id,
          kind: "recreation",
        })),
        myBookings: [{ instructorId: JOANNA.id, hour: 11 }],
        currentHour: 11,
      }),
    );

    expect(hours.map((h) => h.hour)).toEqual([12]);
  });

  it("w dzień przyszły (currentHour null) pokazuje wszystkie godziny", () => {
    const hours = computeSlotHours(
      input({
        seats: [10, 11].map((hour) => ({
          instructorId: JOANNA.id,
          hour,
          seats: 1,
          placeId: HALA.id,
          kind: "recreation",
        })),
      }),
    );

    expect(hours.map((h) => h.hour)).toEqual([10, 11]);
  });

  it("slot poza godzinami pracy dnia [open, close) nie jest pokazywany", () => {
    const hours = computeSlotHours(
      input({
        openHour: 10,
        closeHour: 12,
        seats: [
          { instructorId: JOANNA.id, hour: 9, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: JOANNA.id, hour: 12, seats: 1, placeId: HALA.id, kind: "recreation" },
        ],
      }),
    );

    expect(hours).toEqual([]);
  });

  it("grupuje po godzinie rosnąco, a pod godziną instruktorów alfabetycznie (po polsku)", () => {
    const hours = computeSlotHours(
      input({
        instructors: [KAROL, JOANNA, ANIA],
        seats: [
          { instructorId: KAROL.id, hour: 11, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: JOANNA.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: ANIA.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
        ],
      }),
    );

    expect(hours.map((h) => [h.hour, h.slots.map((s) => s.instructorName)])).toEqual([
      [10, ["Ania Bąk", "Joanna Wrona", "Karol Jasny"]],
      [11, ["Karol Jasny"]],
    ]);
  });

  it("dzień bez wystawionych miejsc daje pustą listę (stan pusty)", () => {
    expect(computeSlotHours(input())).toEqual([]);
  });

  it("instruktor spoza listy dostaje nazwę zastępczą zamiast wywrócić widok", () => {
    const hours = computeSlotHours(
      input({ seats: [{ instructorId: 99, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" }] }),
    );

    expect(hours[0].slots[0].instructorName).toBe("(instruktor #99)");
  });

  it("zajętość ponad limit (limit obniżony wstecz) nie daje ujemnych wolnych miejsc", () => {
    const hours = computeSlotHours(
      input({
        seats: [{ instructorId: JOANNA.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" }],
        occupancy: [{ instructorId: JOANNA.id, hour: 10, taken: 3 }],
      }),
    );

    expect(hours[0].slots[0]).toMatchObject({ freeSeats: 0, status: "full" });
  });
});

const HRABIA = { id: 31, name: "Hrabia" };
const HRABINA = { id: 32, name: "Hrabina" };
const RECREATION: RiderStanding = { boarder: false };
const boarder = (horses = [HRABIA]): RiderStanding => ({ boarder: true, horses });

/** Dzień z jednym slotem rekreacyjnym Joanny i jednym treningowym Karola o 10:00. */
const MIXED_DAY: SlotSeats[] = [
  { instructorId: JOANNA.id, hour: 10, seats: 2, placeId: HALA.id, kind: "recreation" },
  { instructorId: KAROL.id, hour: 10, seats: 3, placeId: DUZY_PLAC.id, kind: "training" },
];

// Oracle: GLOSSARY „Slot treningowy”, „Pensjonariusz”, AC #115 — jeździec rekreacyjny nie widzi slotów
// treningowych, pensjonariusz widzi je i zapisuje się na swoim koniu, a sloty rekreacyjne są nie dla niego.
describe("computeSlotHours — rodzaj slotu wobec jeźdźca", () => {
  it("jeździec rekreacyjny nie widzi slotów treningowych", () => {
    const hours = computeSlotHours(input({ seats: MIXED_DAY, standing: RECREATION }));

    expect(hours).toHaveLength(1);
    expect(hours[0].slots.map((slot) => [slot.instructorName, slot.kind, slot.status])).toEqual([
      ["Joanna Wrona", "recreation", "free"],
    ]);
  });

  it("pensjonariusz widzi slot treningowy jako wolny, a rekreacyjny jako nie dla siebie", () => {
    const hours = computeSlotHours(input({ seats: MIXED_DAY, standing: boarder() }));

    expect(hours[0].slots.map((slot) => [slot.instructorName, slot.kind, slot.status])).toEqual([
      ["Joanna Wrona", "recreation", "not_for_me"],
      ["Karol Jasny", "training", "free"],
    ]);
  });

  it("pensjonariusz zapisuje się na koniach z pobytem w dniu jazdy: jeden koń albo wybór kilku", () => {
    const one = computeSlotHours(input({ seats: MIXED_DAY, standing: boarder() }));
    const two = computeSlotHours(input({ seats: MIXED_DAY, standing: boarder([HRABIA, HRABINA]) }));

    expect(one[0].slots[1].horses).toEqual([HRABIA]);
    expect(two[0].slots[1].horses).toEqual([HRABIA, HRABINA]);
    expect(two[0].slots[0].horses).toEqual([]);
  });

  it("pensjonariusz bez konia w ośrodku w dniu jazdy nie zapisze się na slot treningowy", () => {
    const hours = computeSlotHours(input({ seats: MIXED_DAY, standing: boarder([]) }));

    expect(hours[0].slots[1]).toMatchObject({ status: "no_horse", horses: [] });
  });

  it("własny zapis i zajęta godzina mają pierwszeństwo przed rodzajem slotu", () => {
    const hours = computeSlotHours(
      input({ seats: MIXED_DAY, standing: boarder(), myBookings: [{ instructorId: KAROL.id, hour: 10 }] }),
    );

    expect(hours[0].slots.map((slot) => slot.status)).toEqual(["unavailable", "mine"]);
  });
});

// Oracle: ADR 0006, spec #122 (US 6, 7) — kto widzi liczbę czekających na slot, rozstrzyga baza
// (`get_slot_occupancy`, dowód: supabase/tests/waiting_counts.sql): pensjonariusz przy slotach treningowych, także 0
// przy slocie bez zapisów; jeździec rekreacyjny nie. Dzień pokazuje liczbę dokładnie tak, jak ją dostał.
describe("computeSlotHours — liczba czekających na przyjęcie", () => {
  it("liczba czekających z odczytu zajętości — także 0 — trafia do slotu bez zmian", () => {
    const hours = computeSlotHours(
      input({
        seats: MIXED_DAY,
        standing: boarder(),
        occupancy: [
          { instructorId: JOANNA.id, hour: 10, taken: 1, waiting: null },
          { instructorId: KAROL.id, hour: 10, taken: 0, waiting: 0 },
        ],
      }),
    );

    expect(hours[0].slots.map((slot) => [slot.kind, slot.waiting, slot.freeSeats])).toEqual([
      ["recreation", null, 1],
      ["training", 0, 3],
    ]);
  });

  it("slot bez wiersza zajętości albo z liczbą ukrytą przez bazę nie pokazuje liczby czekających", () => {
    const missing = computeSlotHours(input({ seats: MIXED_DAY, standing: boarder() }));
    const hidden = computeSlotHours(
      input({
        seats: MIXED_DAY,
        standing: boarder(),
        occupancy: [{ instructorId: KAROL.id, hour: 10, taken: 1, waiting: null }],
      }),
    );

    expect(missing[0].slots.map((slot) => slot.waiting)).toEqual([null, null]);
    expect(hidden[0].slots[1].waiting).toBeNull();
  });
});

// Oracle: spec #162 (historyjki 48, 49, 53), AC #165, GLOSSARY „Jeździec” — nikt nie zapisuje się na slot instruktora,
// z którym powiązane jest jego konto (także nieaktywnego): przy takim slocie nie ma „Zapisz się”, tylko krótkie
// wyjaśnienie. Zapis złożony przed powiązaniem zostaje. Odmawia i tak baza (SB087, dowód:
// supabase/tests/booking_both_sides.sql); tu tylko to, co konto widzi.
describe("computeSlotHours — slot instruktora powiązanego z kontem", () => {
  it("przy własnym slocie nie ma zapisu — także z wolnymi miejscami; sloty innych instruktorów bez zmian", () => {
    const hours = computeSlotHours(
      input({
        seats: [
          { instructorId: JOANNA.id, hour: 10, seats: 2, placeId: HALA.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
        ],
        ownInstructorId: JOANNA.id,
      }),
    );

    expect(hours[0].slots.map((slot) => [slot.instructorName, slot.status, slot.freeSeats])).toEqual([
      ["Joanna Wrona", "own_slot", 2],
      ["Karol Jasny", "free", 1],
    ]);
  });

  it("własny slot zostaje własnym, gdy nie ma w nim miejsc albo konto ma zapis o tej godzinie u innego instruktora", () => {
    const hours = computeSlotHours(
      input({
        seats: [
          { instructorId: JOANNA.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: JOANNA.id, hour: 11, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: KAROL.id, hour: 11, seats: 1, placeId: HALA.id, kind: "recreation" },
        ],
        occupancy: [{ instructorId: JOANNA.id, hour: 10, taken: 1 }],
        myBookings: [{ instructorId: KAROL.id, hour: 11 }],
        ownInstructorId: JOANNA.id,
      }),
    );

    expect(hours.map((h) => h.slots.map((slot) => [slot.instructorName, slot.status]))).toEqual([
      [["Joanna Wrona", "own_slot"]],
      [
        ["Joanna Wrona", "own_slot"],
        ["Karol Jasny", "mine"],
      ],
    ]);
  });

  it("zapis złożony przed powiązaniem konta zostaje widoczny jak każdy własny zapis", () => {
    const hours = computeSlotHours(
      input({
        seats: [
          { instructorId: JOANNA.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
          { instructorId: JOANNA.id, hour: 11, seats: 1, placeId: HALA.id, kind: "recreation" },
        ],
        occupancy: [{ instructorId: JOANNA.id, hour: 10, taken: 1 }],
        myBookings: [
          { instructorId: JOANNA.id, hour: 10 },
          { instructorId: JOANNA.id, hour: 11, pending: true },
        ],
        ownInstructorId: JOANNA.id,
      }),
    );

    expect(hours.map((h) => h.slots[0].status)).toEqual(["mine", "pending"]);
  });

  it("u pensjonariusza własny slot ma pierwszeństwo przed rodzajem slotu", () => {
    const own = (ownInstructorId: number) =>
      computeSlotHours(input({ seats: MIXED_DAY, standing: boarder(), ownInstructorId }))[0].slots.map(
        (slot) => slot.status,
      );

    // MIXED_DAY: Joanna — slot rekreacyjny, Karol — treningowy.
    expect(own(JOANNA.id)).toEqual(["own_slot", "free"]);
    expect(own(KAROL.id)).toEqual(["not_for_me", "own_slot"]);
  });

  it("konto bez powiązania z instruktorem widzi sloty jak dotąd", () => {
    const seats: SlotSeats[] = [{ instructorId: JOANNA.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" }];

    expect(computeSlotHours(input({ seats, ownInstructorId: null }))[0].slots[0].status).toBe("free");
    expect(computeSlotHours(input({ seats }))[0].slots[0].status).toBe("free");
  });
});

// Oracle: #213 (spec #206, US 20 i 23) — nagłówek dnia liczy jazdy z wolnym miejscem niezależnie od zapisów
// oglądającego; miejsce zajmuje tylko zapis aktywny (GLOSSARY „Zapis oczekujący”).
describe("countRidesWithFreeSeat — nagłówek dnia na stronie ośrodka", () => {
  const DAY: SlotSeats[] = [
    { instructorId: JOANNA.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
    { instructorId: KAROL.id, hour: 10, seats: 1, placeId: HALA.id, kind: "recreation" },
    { instructorId: JOANNA.id, hour: 11, seats: 2, placeId: HALA.id, kind: "recreation" },
  ];

  it("liczy sloty, w których zostało wolne miejsce", () => {
    const hours = computeSlotHours(input({ seats: DAY, occupancy: [{ instructorId: KAROL.id, hour: 10, taken: 1 }] }));

    expect(countRidesWithFreeSeat(hours)).toBe(2);
  });

  it("własny zapis oczekujący nie zmienia liczby — także przy drugim slocie o tej samej godzinie", () => {
    const before = computeSlotHours(input({ seats: DAY }));
    const after = computeSlotHours(
      input({ seats: DAY, myBookings: [{ instructorId: JOANNA.id, hour: 10, pending: true }] }),
    );

    expect(after[0].slots.map((slot) => slot.status)).toEqual(["pending", "unavailable"]);
    expect(countRidesWithFreeSeat(before)).toBe(3);
    expect(countRidesWithFreeSeat(after)).toBe(3);
  });

  it("własny zapis aktywny zdejmuje z liczby tylko slot, w którym zajął ostatnie miejsce", () => {
    const hours = computeSlotHours(
      input({
        seats: DAY,
        occupancy: [{ instructorId: JOANNA.id, hour: 10, taken: 1 }],
        myBookings: [{ instructorId: JOANNA.id, hour: 10 }],
      }),
    );

    expect(countRidesWithFreeSeat(hours)).toBe(2);
  });

  it("u pensjonariusza liczy sloty treningowe, a rekreacyjnych nie — także gdy ma zapis o tej godzinie", () => {
    const before = computeSlotHours(input({ seats: MIXED_DAY, standing: boarder() }));
    const after = computeSlotHours(
      input({
        seats: MIXED_DAY,
        standing: boarder(),
        myBookings: [{ instructorId: KAROL.id, hour: 10, pending: true }],
      }),
    );

    expect(after[0].slots.map((slot) => slot.status)).toEqual(["unavailable", "pending"]);
    expect(countRidesWithFreeSeat(before)).toBe(1);
    expect(countRidesWithFreeSeat(after)).toBe(1);
  });

  it("nie liczy slotów, na które jeździec i tak by się nie zapisał: własnego slotu i treningowego bez konia", () => {
    const own = computeSlotHours(input({ seats: DAY, ownInstructorId: JOANNA.id }));
    const noHorse = computeSlotHours(input({ seats: MIXED_DAY, standing: boarder([]) }));

    expect(countRidesWithFreeSeat(own)).toBe(1);
    expect(countRidesWithFreeSeat(noHorse)).toBe(0);
  });
});

describe("formatRidesWithFreeSeat", () => {
  it("odmienia „jazda” po liczbie", () => {
    expect(formatRidesWithFreeSeat(1)).toBe("1 jazda z wolnym miejscem");
    expect(formatRidesWithFreeSeat(2)).toBe("2 jazdy z wolnym miejscem");
    expect(formatRidesWithFreeSeat(5)).toBe("5 jazd z wolnym miejscem");
    expect(formatRidesWithFreeSeat(22)).toBe("22 jazdy z wolnym miejscem");
    expect(formatRidesWithFreeSeat(25)).toBe("25 jazd z wolnym miejscem");
  });

  it("zero — bez liczby", () => {
    expect(formatRidesWithFreeSeat(0)).toBe("brak jazd z wolnym miejscem");
  });
});

describe("riderSeesDay", () => {
  const trainingOnly: SlotSeats[] = [
    { instructorId: KAROL.id, hour: 10, seats: 3, placeId: HALA.id, kind: "training" },
    { instructorId: JOANNA.id, hour: 10, seats: 0, placeId: HALA.id, kind: "recreation" },
  ];

  it("jeździec rekreacyjny nie widzi dnia, w którym są wyłącznie sloty treningowe", () => {
    expect(riderSeesDay(trainingOnly, RECREATION)).toBe(false);
    expect(riderSeesDay(MIXED_DAY, RECREATION)).toBe(true);
  });

  it("pensjonariusz widzi każdy ułożony dzień", () => {
    expect(riderSeesDay(trainingOnly, boarder())).toBe(true);
    expect(riderSeesDay([], boarder())).toBe(true);
  });
});

describe("riderStandingOn", () => {
  const stays = (arrivalDay: string, departureDay: string | null) => [{ arrivalDay, departureDay }];
  const standing = (horse: { id: number; name: string }, arrivalDay: string, departureDay: string | null) => ({
    horseId: horse.id,
    horseName: horse.name,
    stays: stays(arrivalDay, departureDay),
  });

  it("jeździec bez koni pensjonatowych w ośrodku jest rekreacyjny", () => {
    expect(riderStandingOn([], "2026-12-15")).toEqual({ boarder: false });
  });

  it("pensjonariusz w miesiącu dnia z końmi, których pobyt obejmuje dzień jazdy", () => {
    const horses = [
      standing(HRABIA, "2026-09-01", null),
      standing(HRABINA, "2026-12-16", null),
      standing({ id: 33, name: "Baron" }, "2026-09-01", "2026-12-15"),
    ];

    expect(riderStandingOn(horses, "2026-12-15")).toEqual({
      boarder: true,
      horses: [{ id: 33, name: "Baron" }, HRABIA],
    });
  });

  it("koń, który wyjechał w poprzednim miesiącu, nie czyni jeźdźca pensjonariuszem", () => {
    expect(riderStandingOn([standing(HRABIA, "2026-09-01", "2026-11-30")], "2026-12-15")).toEqual({
      boarder: false,
    });
  });
});

describe("slotStatusLabel", () => {
  // Kontrakt lokatorów (test-plan §6.3): pigułki „Twój zapis”, „Brak miejsc”,
  // „Masz już zapis o tej godzinie”; wolny slot ma przycisk, nie pigułkę.
  it("daje podpis pigułki dla slotu, na który nie da się zapisać", () => {
    expect(slotStatusLabel("mine")).toBe("Twój zapis");
    expect(slotStatusLabel("full")).toBe("Brak miejsc");
    expect(slotStatusLabel("unavailable")).toBe("Masz już zapis o tej godzinie");
  });

  it("własny zapis oczekujący to „Czekasz na przyjęcie”", () => {
    expect(slotStatusLabel("pending")).toBe("Czekasz na przyjęcie");
  });

  it("slot nie dla pensjonariusza i slot treningowy bez konia mają własne podpisy", () => {
    expect(slotStatusLabel("not_for_me")).toBe("Slot rekreacyjny — nie dla pensjonariuszy");
    expect(slotStatusLabel("no_horse")).toBe("Twój koń nie stoi tego dnia w ośrodku");
  });

  // AC #165: przy slocie instruktora powiązanego z kontem — krótkie wyjaśnienie zamiast przycisku.
  it("własny slot mówi, że to slot konta i że nie zapisuje się u siebie", () => {
    expect(slotStatusLabel("own_slot")).toBe("To Twój slot — nie zapisujesz się u siebie");
  });

  it("wolny slot nie ma pigułki", () => {
    expect(slotStatusLabel("free")).toBeNull();
  });
});

// Oracle: #213 (spec #206, US 22) — obok „1 z 1 wolne” jeździec czyta wprost, że jego zapis czeka na przyjęcie,
// żeby wolne miejsce nie wyglądało na zapis, który przepadł.
describe("ownPendingNote", () => {
  it("własny zapis oczekujący jest nazwany przy liczbie wolnych miejsc", () => {
    expect(ownPendingNote("pending")).toBe("Twój zapis czeka na przyjęcie i jeszcze nie zajmuje miejsca");
  });

  it("pozostałe stany slotu nie mają dopisku", () => {
    expect(ownPendingNote("mine")).toBeNull();
    expect(ownPendingNote("free")).toBeNull();
    expect(ownPendingNote("unavailable")).toBeNull();
    expect(ownPendingNote("full")).toBeNull();
  });
});

// Oracle: #213 (spec #206, US 44) — po zapisie strona ośrodka pokazuje slot, o którym mówi baner: adres powrotu
// niesie kotwicę slotu, a przeglądarka sama do niego przewija.
describe("riderSlotHref", () => {
  it("kotwica slotu to instruktor i godzina", () => {
    expect(riderSlotAnchor(7, 15)).toBe("jazda-7-15");
  });

  it("adres strony ośrodka po odmowie zapisu: dzień i komunikat, bez kotwicy", () => {
    expect(riderStableHref(3)).toBe("/jezdziec/osrodki/3");
    expect(riderStableHref(3, { dzien: "2026-12-11" })).toBe("/jezdziec/osrodki/3?dzien=2026-12-11");
    expect(riderStableHref(3, { dzien: "2026-12-11", error: "Brak miejsc." })).toBe(
      "/jezdziec/osrodki/3?dzien=2026-12-11&error=Brak+miejsc.",
    );
  });

  it("adres strony ośrodka z dniem, potwierdzeniem zapisu i kotwicą slotu", () => {
    expect(riderSlotHref({ stableId: 3, day: "2026-12-11", instructorId: 7, hour: 15 })).toBe(
      "/jezdziec/osrodki/3?dzien=2026-12-11&sukces=1#jazda-7-15",
    );
  });
});

describe("hasSlotStarted", () => {
  // 2026-11-13 12:30 w Warszawie (czas zimowy, UTC+1). Próg odwołania przez jeźdźca i przez
  // ośrodek oraz zapisu: slot o godzinie <= bieżącej w dniu dzisiejszym już się zaczął.
  const NOW = new Date("2026-11-13T11:30:00Z");

  it("slot dnia minionego już się zaczął, nawet o późnej godzinie", () => {
    expect(hasSlotStarted("2026-11-12", 23, NOW)).toBe(true);
  });

  it("dziś slot o godzinie późniejszej niż bieżąca jeszcze się nie zaczął", () => {
    expect(hasSlotStarted("2026-11-13", 13, NOW)).toBe(false);
  });

  it("dziś slot bieżącej godziny już się zaczął (jazda trwa), wcześniejszy też", () => {
    expect(hasSlotStarted("2026-11-13", 12, NOW)).toBe(true);
    expect(hasSlotStarted("2026-11-13", 11, NOW)).toBe(true);
  });

  it("jutro żaden slot się nie zaczął, także o północy", () => {
    expect(hasSlotStarted("2026-11-14", 0, NOW)).toBe(false);
  });

  it("dzień liczy w strefie Europe/Warsaw: o 23:30 UTC w Warszawie jest już następna doba", () => {
    const afterWarsawMidnight = new Date("2026-11-13T23:30:00Z");

    expect(hasSlotStarted("2026-11-14", 0, afterWarsawMidnight)).toBe(true);
    expect(hasSlotStarted("2026-11-14", 1, afterWarsawMidnight)).toBe(false);
  });
});

describe("currentWarsawHour", () => {
  it("liczy godzinę w strefie Europe/Warsaw, nie w UTC (czas zimowy: UTC+1)", () => {
    expect(currentWarsawHour(new Date("2026-01-15T13:30:00Z"))).toBe(14);
  });

  it("uwzględnia czas letni (UTC+2)", () => {
    expect(currentWarsawHour(new Date("2026-07-15T13:30:00Z"))).toBe(15);
  });

  it("obsługuje przejście przez północ", () => {
    expect(currentWarsawHour(new Date("2026-01-15T23:30:00Z"))).toBe(0);
  });
});
