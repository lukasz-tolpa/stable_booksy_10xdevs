/**
 * Podsumowanie dnia przy „Zapisz grafik” (#197, spec #192): jedno zdanie o ułożonym dniu i godziny,
 * w których miejsc rekreacyjnych jest więcej niż koni. Formularz tylko renderuje wynik.
 */
import { formatClockHour, formatCount, type PluralForms } from "@/lib/format";
import { seatAt, type HourRow, type SeatMap } from "@/lib/schedule/sheet";
import { seatsLabel } from "@/lib/schedule/slot";

const HOUR_FORMS: PluralForms = { one: "godzina", few: "godziny", many: "godzin" };
const INSTRUCTOR_FORMS: PluralForms = { one: "instruktor", few: "instruktorów", many: "instruktorów" };
const HORSE_FORMS: PluralForms = { one: "koń", few: "konie", many: "koni" };

export interface DaySummary {
  /** Suma limitów miejsc wszystkich slotów dnia — rekreacyjnych i treningowych. */
  seats: number;
  /** Zdanie przy przycisku zapisu: „4 godziny · 1 instruktor · 5 miejsc · 2 konie”. */
  text: string;
  /** Godziny z za małą liczbą koni, rosnąco; pusta lista — bez ostrzeżenia. */
  overHours: number[];
  /** Ostrzeżenie pod zdaniem: „Za mało koni: 9:00, 11:00”; `null` — żadnej takiej godziny. */
  warning: string | null;
}

/**
 * Podsumowanie z wierszy kolumny „Koni zajętych” (`sheetRows`): godziny dnia i stan koni pochodzą z nich,
 * więc lista godzin z za małą liczbą koni nie może rozminąć się z siatką (tylko sloty rekreacyjne). Suma
 * miejsc liczy każdy slot instruktorów dnia w godzinach pracy, bez względu na rodzaj.
 */
export function daySummary(rows: HourRow[], instructorIds: number[], seats: SeatMap, horseCount: number): DaySummary {
  const total = rows.reduce(
    (sum, row) =>
      sum + instructorIds.reduce((inHour, instructorId) => inHour + seatAt(seats, instructorId, row.hour), 0),
    0,
  );

  const overHours = rows.filter((row) => row.fill === "over").map((row) => row.hour);

  return {
    seats: total,
    text: [
      formatCount(rows.length, HOUR_FORMS),
      formatCount(instructorIds.length, INSTRUCTOR_FORMS),
      seatsLabel(total),
      formatCount(horseCount, HORSE_FORMS),
    ].join(" · "),
    overHours,
    warning: overHours.length > 0 ? `Za mało koni: ${overHours.map((hour) => formatClockHour(hour)).join(", ")}` : null,
  };
}
