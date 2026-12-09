import { describe, expect, it } from "vitest";
import { seatKey, sheetRows, type KindMap, type SeatMap } from "@/lib/schedule/sheet";
import { daySummary } from "@/lib/schedule/summary";

const KAROL = 1;
const OLA = 2;

function seatMap(entries: [instructorId: number, hour: number, seats: number][]): SeatMap {
  return Object.fromEntries(entries.map(([instructorId, hour, seats]) => [seatKey(instructorId, hour), seats]));
}

/** Podsumowanie tak, jak liczy je formularz: z wierszy kolumny „Koni zajętych” (`sheetRows`). */
function summaryOf(hours: number[], instructorIds: number[], seats: SeatMap, horseCount: number, kinds: KindMap = {}) {
  return daySummary(sheetRows(hours, instructorIds, seats, horseCount, kinds), instructorIds, seats, horseCount);
}

describe("daySummary", () => {
  it("suma miejsc liczy wszystkie sloty dnia — także treningowe, które nie zajmują koni", () => {
    const seats = seatMap([
      [KAROL, 9, 2],
      [OLA, 9, 3],
      [KAROL, 10, 1],
    ]);
    const kinds: KindMap = { [seatKey(OLA, 9)]: "training" };

    expect(summaryOf([9, 10], [KAROL, OLA], seats, 2, kinds).seats).toBe(6);
  });

  it("suma miejsc pomija godziny spoza godzin pracy i instruktorów odznaczonych w dniu", () => {
    const seats = seatMap([
      [KAROL, 9, 2],
      [KAROL, 15, 4],
      [OLA, 9, 3],
    ]);

    expect(summaryOf([9, 10], [KAROL], seats, 5).seats).toBe(2);
  });

  it("wymienia po kolei godziny, w których miejsc rekreacyjnych jest więcej niż koni", () => {
    const seats = seatMap([
      [KAROL, 9, 2],
      [OLA, 9, 1],
      [KAROL, 10, 2],
      [KAROL, 11, 2],
      [OLA, 11, 2],
    ]);

    expect(summaryOf([9, 10, 11], [KAROL, OLA], seats, 2).overHours).toEqual([9, 11]);
  });

  it("ostrzeżenie wymienia godziny z za małą liczbą koni, a bez takich godzin go nie ma", () => {
    const seats = seatMap([
      [KAROL, 9, 2],
      [OLA, 9, 1],
      [KAROL, 10, 2],
      [KAROL, 11, 3],
    ]);

    expect(summaryOf([9, 10, 11], [KAROL, OLA], seats, 2).warning).toBe("Za mało koni: 9:00, 11:00");
    expect(summaryOf([10], [KAROL, OLA], seats, 2).warning).toBeNull();
  });

  it("godzina pełna i godzina przekroczona samym slotem treningowym nie są na liście", () => {
    const seats = seatMap([
      [KAROL, 9, 2],
      [KAROL, 10, 1],
      [OLA, 10, 4],
    ]);
    const kinds: KindMap = { [seatKey(OLA, 10)]: "training" };

    expect(summaryOf([9, 10], [KAROL, OLA], seats, 2, kinds).overHours).toEqual([]);
  });

  it("zdanie podsumowania: godziny, instruktorzy, miejsca i konie z polską odmianą", () => {
    const seats = seatMap([
      [KAROL, 9, 2],
      [KAROL, 10, 3],
    ]);

    expect(summaryOf([9, 10, 11, 12], [KAROL], seats, 2).text).toBe("4 godziny · 1 instruktor · 5 miejsc · 2 konie");
    expect(summaryOf([9], [KAROL, OLA], seatMap([[OLA, 9, 1]]), 5).text).toBe(
      "1 godzina · 2 instruktorów · 1 miejsce · 5 koni",
    );
  });

  it("dzień bez godzin pracy i instruktorów ma zera, a nie puste zdanie", () => {
    const summary = summaryOf([], [], seatMap([[KAROL, 9, 2]]), 1);

    expect(summary.text).toBe("0 godzin · 0 instruktorów · 0 miejsc · 1 koń");
    expect(summary.overHours).toEqual([]);
  });
});
