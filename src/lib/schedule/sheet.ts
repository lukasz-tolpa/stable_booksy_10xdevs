/**
 * Logika arkusza grafiku dnia (wiersz = godzina jazd, kolumna = instruktor pracujący tego dnia).
 * Formularz tylko renderuje wyniki tych funkcji.
 */
import { formatClockHour } from "@/lib/format";
import { SLOT_KIND, type SlotKind } from "@/lib/schedule/kind";

/** Limity miejsc w formularzu: klucz `seatKey(instruktor, godzina)` → limit. Brak wpisu to limit 0. */
export type SeatMap = Record<string, number>;

export function seatKey(instructorId: number, hour: number): string {
  return `${String(instructorId)}.${String(hour)}`;
}

export function seatAt(seats: SeatMap, instructorId: number, hour: number): number {
  return seats[seatKey(instructorId, hour)] ?? 0;
}

/** Stan godziny wobec koni dnia: suma limitów < konie | suma == konie (i > 0) | suma > konie. */
export type HourFill = "free" | "full" | "over";

export interface HourRow {
  hour: number;
  total: number;
  fill: HourFill;
}

/**
 * Wiersze arkusza z kolumną „Koni zajętych”. Liczą się tylko instruktorzy pracujący tego dnia
 * i tylko sloty rekreacyjne (`kindAt`) — sloty treningowe nie zużywają koni ośrodka (#115) — a brak
 * wpisu limitu to 0, tak samo jak w `save_schedule_day`.
 */
export function sheetRows(
  hours: number[],
  instructorIds: number[],
  seats: SeatMap,
  horseCount: number,
  kinds: KindMap = {},
): HourRow[] {
  return hours.map((hour) => {
    const total = instructorIds
      .filter((instructorId) => kindAt(kinds, instructorId, hour) === SLOT_KIND.recreation)
      .reduce((sum, instructorId) => sum + seatAt(seats, instructorId, hour), 0);

    return { hour, total, fill: hourFill(total, horseCount) };
  });
}

function hourFill(total: number, horseCount: number): HourFill {
  if (total > horseCount) {
    return "over";
  }

  return total === horseCount && total > 0 ? "full" : "free";
}

/**
 * Godziny jazd dnia z pól godzin pracy: przedział półotwarty [otwarcie, zamknięcie). Zakres,
 * którego nie przyjmie `scheduleDaySchema` (niewybrana godzina, pusty, odwrócony, poza dobą,
 * niecałe godziny), nie daje żadnej godziny.
 */
export function workingHours(openText: string, closeText: string): number[] {
  const open = fieldHour(openText);
  const close = fieldHour(closeText);
  const valid = open !== null && close !== null && close <= 24 && close > open;

  return valid ? Array.from({ length: close - open }, (_, index) => open + index) : [];
}

/** Godzina z pola formularza: sam ciąg cyfr, tak jak `formInt` w schemacie; inaczej `null`. */
function fieldHour(text: string): number | null {
  return /^\d+$/.test(text.trim()) ? Number(text) : null;
}

/**
 * Usuwa wszystkie wpisy limitów danego instruktora, także z godzin spoza zakresu; wpisy innych
 * instruktorów zostają. Brak wpisu to limit 0.
 */
export function withoutInstructor(seats: SeatMap, instructorId: number): SeatMap {
  const prefix = `${String(instructorId)}.`;

  return Object.fromEntries(Object.entries(seats).filter(([key]) => !key.startsWith(prefix)));
}

/** Podpowiedź przy godzinach pracy: koniec zakresu to zamknięcie, a nie ostatnia jazda. */
export function lastRideLabel(open: string, close: string): string | null {
  const hours = workingHours(open, close);

  return hours.length > 0 ? `ostatnia jazda o ${formatClockHour(hours[hours.length - 1])}` : null;
}

/**
 * Wartość komórki z poprawką godziny: wpis jej godziny, a bez niego wartość wiersza instruktora (z jego
 * najwcześniejszej godziny z wpisem), a bez niego `fallback`. Wspólny kształt placu i rodzaju slotu.
 */
function cellValueAt<T>(map: Record<string, T>, instructorId: number, hour: number, fallback: T): T {
  const key = seatKey(instructorId, hour);
  if (key in map) {
    return map[key];
  }

  const prefix = `${String(instructorId)}.`;
  const row = Object.entries(map)
    .filter(([entry]) => entry.startsWith(prefix))
    .map(([entry, value]) => ({ hour: Number(entry.slice(prefix.length)), value }))
    .sort((a, b) => a.hour - b.hour);

  return row.length > 0 ? row[0].value : fallback;
}

/**
 * Place slotów w formularzu: klucz `seatKey(instruktor, godzina)` → plac. Formularz zagęszcza mapę na starcie
 * (`denseSlotMaps` w `slot.ts`) i odtąd wpisuje plac każdej godziny jawnie.
 */
export type PlaceMap = Record<string, number>;

/**
 * Plac slotu: wpis jego godziny, a bez niego plac wiersza instruktora (z jego najwcześniejszej godziny
 * z placem), a bez niego `fallback` (pierwszy aktywny plac ośrodka — jak w `save_schedule_day`).
 */
export function placeAt(places: PlaceMap, instructorId: number, hour: number, fallback: number | null): number | null {
  return cellValueAt<number | null>(places, instructorId, hour, fallback);
}

/**
 * Rodzaje slotów w formularzu (#115): klucz `seatKey(instruktor, godzina)` → rodzaj — gęsto, jak plac.
 */
export type KindMap = Record<string, SlotKind>;

/** Rodzaj slotu: wpis jego godziny, a bez niego rodzaj wiersza instruktora, a bez niego rekreacyjny (jak w bazie). */
export function kindAt(kinds: KindMap, instructorId: number, hour: number): SlotKind {
  return cellValueAt<SlotKind>(kinds, instructorId, hour, SLOT_KIND.recreation);
}
