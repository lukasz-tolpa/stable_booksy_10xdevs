import { describe, expect, it } from "vitest";
import { SLOT_KIND } from "@/lib/schedule/kind";
import { seatKey } from "@/lib/schedule/sheet";
import {
  denseSlotMaps,
  removeSlot,
  seatsLabel,
  slotAt,
  slotCellName,
  slotDraft,
  slotExists,
  slotTargetHours,
  slotWindowTitle,
  stepSlotSeats,
  writeSlot,
  type Slot,
  type SlotMaps,
} from "@/lib/schedule/slot";

const KAROL = 1;
const OLA = 2;
const HALA = 7;
const DUZY_PLAC = 8;
const HOURS = [9, 10, 11, 12];

type Entry = [instructorId: number, hour: number, slot: Slot];

/** Mapy formularza z podanych slotów — gęste, tak jak na starcie formularza (plac domyślny: Hala). */
function maps(entries: Entry[], defaultPlaceId: number | null = HALA): SlotMaps {
  const keyed = <T>(pick: (slot: Slot) => T) =>
    Object.fromEntries(entries.map(([instructorId, hour, slot]) => [seatKey(instructorId, hour), pick(slot)]));

  return denseSlotMaps(
    {
      seats: keyed((slot) => slot.seats),
      places: Object.fromEntries(
        entries.flatMap(([instructorId, hour, slot]) =>
          slot.placeId === null ? [] : [[seatKey(instructorId, hour), slot.placeId]],
        ),
      ),
      kinds: keyed((slot) => slot.kind),
    },
    [KAROL, OLA],
    defaultPlaceId,
  );
}

const recreation = (seats: number, placeId: number | null = HALA): Slot => ({
  seats,
  placeId,
  kind: SLOT_KIND.recreation,
});
const training = (seats: number, placeId: number | null = HALA): Slot => ({ seats, placeId, kind: SLOT_KIND.training });

describe("seatsLabel", () => {
  it("odmienia „miejsce” po liczbie", () => {
    expect([1, 2, 4, 5, 12, 22].map(seatsLabel)).toEqual([
      "1 miejsce",
      "2 miejsca",
      "4 miejsca",
      "5 miejsc",
      "12 miejsc",
      "22 miejsca",
    ]);
  });
});

describe("slotCellName", () => {
  it("slot nazywa instruktorem, godziną, limitem, placem i rodzajem", () => {
    expect(slotCellName("Karol", 10, training(2), "Hala")).toBe("Karol, 10:00: 2 miejsca, Hala, treningowy");
  });

  it("bez nazwy placu (ośrodek z jednym placem) pomija plac", () => {
    expect(slotCellName("Karol", 9, recreation(1), null)).toBe("Karol, 9:00: 1 miejsce, rekreacyjny");
  });

  it("godzinę bez slotu nazywa „dodaj slot”", () => {
    expect(slotCellName("Karol", 10, recreation(0), "Hala")).toBe("Karol, 10:00: dodaj slot");
  });
});

describe("stepSlotSeats", () => {
  it("zmienia limit o jeden i nie schodzi poniżej 1", () => {
    expect(stepSlotSeats(2, 1)).toBe(3);
    expect(stepSlotSeats(2, -1)).toBe(1);
    expect(stepSlotSeats(1, -1)).toBe(1);
  });
});

describe("denseSlotMaps", () => {
  it("godzina bez wpisu dostaje plac i rodzaj z najwcześniejszej godziny instruktora — jak przed zagęszczeniem", () => {
    const dense = maps([[KAROL, 10, training(2, DUZY_PLAC)]]);

    expect(slotAt(dense, KAROL, 12)).toEqual(training(0, DUZY_PLAC));
    expect(slotAt(dense, KAROL, 3)).toEqual(training(0, DUZY_PLAC));
  });

  it("instruktor bez żadnego wpisu dostaje plac domyślny i rodzaj rekreacyjny", () => {
    const dense = maps([[KAROL, 10, training(2, DUZY_PLAC)]]);

    expect(slotAt(dense, OLA, 10)).toEqual(recreation(0, HALA));
  });

  it("wpisuje każdą godzinę doby każdego instruktora", () => {
    const dense = maps([[KAROL, 10, recreation(1)]]);

    expect(Object.keys(dense.places)).toHaveLength(48);
    expect(Object.keys(dense.kinds)).toHaveLength(48);
  });

  it("w ośrodku bez placów plac slotu zostaje pusty", () => {
    const dense = maps([[KAROL, 10, recreation(1, null)]], null);

    expect(dense.places).toEqual({});
    expect(slotAt(dense, KAROL, 10)).toEqual(recreation(1, null));
  });

  it("nie zmienia limitów", () => {
    const dense = maps([[KAROL, 10, recreation(3)]]);

    expect(dense.seats).toEqual({ [seatKey(KAROL, 10)]: 3 });
  });
});

describe("slotDraft", () => {
  it("istniejący slot otwiera się ze swoimi wartościami", () => {
    const day = maps([
      [KAROL, 9, recreation(1, HALA)],
      [KAROL, 10, training(3, DUZY_PLAC)],
    ]);

    expect(slotDraft(day, { instructorId: KAROL, hour: 10 }, HOURS, HALA)).toEqual(training(3, DUZY_PLAC));
  });

  it("pusta godzina dziedziczy z najbliższej wcześniejszej godziny instruktora", () => {
    const day = maps([
      [KAROL, 9, recreation(1, HALA)],
      [KAROL, 10, training(3, DUZY_PLAC)],
      [KAROL, 12, recreation(4, HALA)],
      [OLA, 10, recreation(5, HALA)],
    ]);

    expect(slotDraft(day, { instructorId: KAROL, hour: 11 }, HOURS, HALA)).toEqual(training(3, DUZY_PLAC));
  });

  it("bez wcześniejszej godziny dziedziczy z dowolnej godziny instruktora", () => {
    const day = maps([[KAROL, 11, training(2, DUZY_PLAC)]]);

    expect(slotDraft(day, { instructorId: KAROL, hour: 9 }, HOURS, HALA)).toEqual(training(2, DUZY_PLAC));
  });

  it("pierwszy slot instruktora startuje z limitem 1, placem domyślnym i rodzajem rekreacyjnym", () => {
    const day = maps([[OLA, 10, training(5, DUZY_PLAC)]]);

    expect(slotDraft(day, { instructorId: KAROL, hour: 10 }, HOURS, HALA)).toEqual(recreation(1, HALA));
  });

  it("nie dziedziczy z godziny bez slotu ani z godziny spoza godzin pracy", () => {
    const day = maps([
      [KAROL, 8, training(4, DUZY_PLAC)],
      [KAROL, 9, training(0, DUZY_PLAC)],
    ]);

    expect(slotDraft(day, { instructorId: KAROL, hour: 10 }, HOURS, HALA)).toEqual(recreation(1, HALA));
  });

  it("okno całego dnia startuje z pierwszego slotu instruktora", () => {
    const day = maps([
      [KAROL, 10, training(3, DUZY_PLAC)],
      [KAROL, 12, recreation(4, HALA)],
    ]);

    expect(slotDraft(day, { instructorId: KAROL, hour: null }, HOURS, HALA)).toEqual(training(3, DUZY_PLAC));
  });

  it("okno całego dnia bez slotów startuje z wartości domyślnych", () => {
    expect(slotDraft(maps([]), { instructorId: KAROL, hour: null }, HOURS, HALA)).toEqual(recreation(1, HALA));
  });
});

describe("writeSlot", () => {
  it("wpisuje szkic do jednej godziny; sąsiednie godziny instruktora nie zmieniają placu ani rodzaju", () => {
    const day = maps([[KAROL, 9, recreation(1, HALA)]]);

    const next = writeSlot(day, KAROL, [10], training(2, DUZY_PLAC));

    expect(slotAt(next, KAROL, 10)).toEqual(training(2, DUZY_PLAC));
    expect(slotAt(next, KAROL, 9)).toEqual(recreation(1, HALA));
    expect(slotAt(next, KAROL, 11)).toEqual(recreation(0, HALA));
  });

  it("zmiana najwcześniejszej godziny nie przestawia późniejszych", () => {
    const day = maps([
      [KAROL, 9, recreation(1, HALA)],
      [KAROL, 11, recreation(1, HALA)],
    ]);

    const next = writeSlot(day, KAROL, [9], training(1, DUZY_PLAC));

    expect(slotAt(next, KAROL, 10)).toEqual(recreation(0, HALA));
    expect(slotAt(next, KAROL, 11)).toEqual(recreation(1, HALA));
  });

  it("wpisuje ten sam szkic do wszystkich godzin docelowych i nie rusza innych instruktorów", () => {
    const day = maps([[OLA, 10, recreation(1, HALA)]]);

    const next = writeSlot(day, KAROL, [9, 10], training(2, DUZY_PLAC));

    expect([9, 10].map((hour) => slotAt(next, KAROL, hour))).toEqual([training(2, DUZY_PLAC), training(2, DUZY_PLAC)]);
    expect(slotAt(next, KAROL, 11)).toEqual(recreation(0, HALA));
    expect(slotAt(next, OLA, 10)).toEqual(recreation(1, HALA));
  });

  it("nie zmienia map, z których liczy", () => {
    const day = maps([[KAROL, 9, recreation(1, HALA)]]);

    writeSlot(day, KAROL, [9], training(2, DUZY_PLAC));

    expect(slotAt(day, KAROL, 9)).toEqual(recreation(1, HALA));
  });
});

describe("removeSlot", () => {
  it("zeruje limit godziny docelowej i zostawia pozostałe sloty", () => {
    const day = maps([
      [KAROL, 9, recreation(1, HALA)],
      [KAROL, 10, training(2, DUZY_PLAC)],
    ]);

    const next = removeSlot(day, KAROL, [10]);

    expect(slotAt(next, KAROL, 10).seats).toBe(0);
    expect(slotAt(next, KAROL, 9)).toEqual(recreation(1, HALA));
  });

  it("zeruje limity instruktora we wszystkich godzinach docelowych i nie rusza innych instruktorów", () => {
    const day = maps([
      [KAROL, 9, recreation(1, HALA)],
      [KAROL, 11, training(2, DUZY_PLAC)],
      [OLA, 9, recreation(3, HALA)],
    ]);

    const next = removeSlot(day, KAROL, HOURS);

    expect(HOURS.map((hour) => slotAt(next, KAROL, hour).seats)).toEqual([0, 0, 0, 0]);
    expect(slotAt(next, OLA, 9)).toEqual(recreation(3, HALA));
  });
});

describe("slotTargetHours", () => {
  it("okno jednej godziny wpisuje zmianę tylko do niej", () => {
    expect(slotTargetHours({ instructorId: KAROL, hour: 10 }, HOURS)).toEqual([10]);
  });

  it("okno całego dnia wpisuje zmianę do wszystkich godzin pracy", () => {
    expect(slotTargetHours({ instructorId: KAROL, hour: null }, HOURS)).toEqual([9, 10, 11, 12]);
  });

  it("okno jednej godziny z „tak samo we wszystkich godzinach” wpisuje zmianę do wszystkich godzin pracy", () => {
    expect(slotTargetHours({ instructorId: KAROL, hour: 10 }, HOURS, true)).toEqual([9, 10, 11, 12]);
  });

  it("szkic okna całego dnia trafia do każdej godziny pracy instruktora, a kolumna innego instruktora zostaje", () => {
    const day = maps([
      [KAROL, 10, recreation(1, HALA)],
      [OLA, 9, recreation(3, HALA)],
    ]);
    const target = { instructorId: KAROL, hour: null };

    const next = writeSlot(day, KAROL, slotTargetHours(target, HOURS), training(2, DUZY_PLAC));

    expect(HOURS.map((hour) => slotAt(next, KAROL, hour))).toEqual(HOURS.map(() => training(2, DUZY_PLAC)));
    expect(slotAt(next, KAROL, 13)).toEqual(recreation(0, HALA));
    expect(HOURS.map((hour) => slotAt(next, OLA, hour))).toEqual([
      recreation(3, HALA),
      recreation(0, HALA),
      recreation(0, HALA),
      recreation(0, HALA),
    ]);
  });
});

describe("slotWindowTitle", () => {
  it("okno jednej godziny nazywa jej zakres", () => {
    expect(slotWindowTitle({ instructorId: KAROL, hour: 10 }, HOURS)).toBe("10:00–11:00");
  });

  it("okno całego dnia nazywa zakres godzin pracy", () => {
    expect(slotWindowTitle({ instructorId: KAROL, hour: null }, HOURS)).toBe("Cały dzień · 9:00–13:00");
  });
});

describe("slotExists", () => {
  const day = maps([
    [KAROL, 8, recreation(2, HALA)],
    [KAROL, 10, recreation(1, HALA)],
  ]);

  it("w oknie jednej godziny liczy się slot tej godziny", () => {
    expect(slotExists(day, { instructorId: KAROL, hour: 10 }, HOURS)).toBe(true);
    expect(slotExists(day, { instructorId: KAROL, hour: 11 }, HOURS)).toBe(false);
  });

  it("w oknie całego dnia liczy się dowolny slot instruktora w godzinach pracy", () => {
    expect(slotExists(day, { instructorId: KAROL, hour: null }, HOURS)).toBe(true);
    expect(slotExists(day, { instructorId: OLA, hour: null }, HOURS)).toBe(false);
    expect(slotExists(day, { instructorId: KAROL, hour: null }, [8])).toBe(true);
    expect(slotExists(day, { instructorId: KAROL, hour: null }, [11, 12])).toBe(false);
  });
});
