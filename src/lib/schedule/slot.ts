/**
 * Slot w kalendarzu grafiku dnia (spec #192): to, co pokazuje pole siatki, czym startuje okno slotu i jak
 * „Gotowe” / „Usuń slot” wpisują zmianę do map formularza. Formularz i okno tylko renderują wyniki tych funkcji.
 */
import { formatClockHour, formatCount, formatHourRange, type PluralForms } from "@/lib/format";
import { SLOT_KIND, SLOT_KIND_LABELS, type SlotKind } from "@/lib/schedule/kind";
import { kindAt, placeAt, seatAt, seatKey, type KindMap, type PlaceMap, type SeatMap } from "@/lib/schedule/sheet";

/** Slot instruktora w jednej godzinie; `seats: 0` — w tej godzinie slotu nie ma. */
export interface Slot {
  seats: number;
  /** `null` tylko w ośrodku bez placów. */
  placeId: number | null;
  kind: SlotKind;
}

/** Cel okna slotu: jedna godzina instruktora albo jego cały dzień (`hour: null`). */
export interface SlotTarget {
  instructorId: number;
  hour: number | null;
}

/** Trzy mapy formularza grafiku: limit, plac i rodzaj pod kluczem `seatKey(instruktor, godzina)`. */
export interface SlotMaps {
  seats: SeatMap;
  places: PlaceMap;
  kinds: KindMap;
}

/** Limit miejsc w oknie slotu to co najmniej 1 — slot usuwa się przyciskiem, nie zerem. */
export const MIN_SLOT_SEATS = 1;

const SEAT_FORMS: PluralForms = { one: "miejsce", few: "miejsca", many: "miejsc" };
/** Godziny doby, od których może zacząć się slot: 0–23. */
export const DAY_HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** Limit miejsc słowami: `1 miejsce`, `2 miejsca`, `5 miejsc`. */
export function seatsLabel(seats: number): string {
  return formatCount(seats, SEAT_FORMS);
}

/**
 * Dostępna nazwa pola siatki: „instruktor, godzina: limit, plac, rodzaj” albo „instruktor, godzina: dodaj slot”.
 * `placeName: null` — ośrodek z jednym placem, którego nazwy pole nie pokazuje.
 */
export function slotCellName(instructorName: string, hour: number, slot: Slot, placeName: string | null): string {
  const cell = `${instructorName}, ${formatClockHour(hour)}`;
  if (slot.seats === 0) {
    return `${cell}: dodaj slot`;
  }

  return `${cell}: ${[seatsLabel(slot.seats), placeName, SLOT_KIND_LABELS[slot.kind]].filter(Boolean).join(", ")}`;
}

/** Przycisk − / + w oknie slotu. */
export function stepSlotSeats(seats: number, delta: 1 | -1): number {
  return Math.max(MIN_SLOT_SEATS, seats + delta);
}

/**
 * Mapy, którymi startuje formularz: plac i rodzaj wpisane jawnie dla każdej godziny doby każdego instruktora
 * (z `placeAt` / `kindAt`, czyli tak, jak godzinę bez wpisu czytał arkusz). Dzięki temu zmiana jednej godziny
 * nie przestawia godzin, które dotąd dziedziczyły po najwcześniejszej godzinie instruktora. Limity zostają.
 */
export function denseSlotMaps(maps: SlotMaps, instructorIds: number[], defaultPlaceId: number | null): SlotMaps {
  const places: PlaceMap = {};
  const kinds: KindMap = {};

  for (const instructorId of instructorIds) {
    for (const hour of DAY_HOURS) {
      const key = seatKey(instructorId, hour);
      const placeId = placeAt(maps.places, instructorId, hour, defaultPlaceId);
      if (placeId !== null) {
        places[key] = placeId;
      }
      kinds[key] = kindAt(maps.kinds, instructorId, hour);
    }
  }

  return { seats: maps.seats, places, kinds };
}

/** Slot instruktora w godzinie, czytany z gęstych map formularza. */
export function slotAt(maps: SlotMaps, instructorId: number, hour: number): Slot {
  return {
    seats: seatAt(maps.seats, instructorId, hour),
    placeId: placeAt(maps.places, instructorId, hour, null),
    kind: kindAt(maps.kinds, instructorId, hour),
  };
}

/**
 * Wartości, którymi startuje okno slotu. Istniejący slot — jego własne. Pusta godzina — najbliższa wcześniejsza
 * godzina instruktora ze slotem, potem dowolna jego godzina ze slotem, na końcu limit 1, pierwszy aktywny plac
 * ośrodka (`defaultPlaceId`) i rodzaj rekreacyjny — tak jak nowy slot w bazie. Okno całego dnia (`hour: null`)
 * startuje z pierwszego slotu instruktora. Liczą się tylko godziny pracy (`hours`, rosnąco).
 */
export function slotDraft(maps: SlotMaps, target: SlotTarget, hours: number[], defaultPlaceId: number | null): Slot {
  const { instructorId, hour } = target;
  const slots = hours
    .map((slotHour) => ({ hour: slotHour, slot: slotAt(maps, instructorId, slotHour) }))
    .filter(({ slot }) => slot.seats > 0);
  const own = slots.find((entry) => entry.hour === hour);
  const before = hour === null ? undefined : slots.findLast((entry) => entry.hour < hour);
  const source = own ?? before ?? slots.at(0);

  return source?.slot ?? { seats: MIN_SLOT_SEATS, placeId: defaultPlaceId, kind: SLOT_KIND.recreation };
}

/** Ta sama wartość pod kluczem każdej z podanych godzin instruktora. */
function atHours<T>(instructorId: number, hours: number[], value: T): Record<string, T> {
  return Object.fromEntries(hours.map((hour) => [seatKey(instructorId, hour), value]));
}

/**
 * „Gotowe”: wpisuje szkic jawnie do każdej godziny docelowej instruktora. Pozostałe godziny i inni
 * instruktorzy zostają bez zmian.
 */
export function writeSlot(maps: SlotMaps, instructorId: number, hours: number[], slot: Slot): SlotMaps {
  const { placeId } = slot;
  const entries = <T>(value: T) => atHours(instructorId, hours, value);

  return {
    seats: { ...maps.seats, ...entries(slot.seats) },
    places: placeId === null ? maps.places : { ...maps.places, ...entries(placeId) },
    kinds: { ...maps.kinds, ...entries(slot.kind) },
  };
}

/** „Usuń slot”: limit 0 w godzinach docelowych instruktora; plac i rodzaj nie mają już znaczenia i zostają. */
export function removeSlot(maps: SlotMaps, instructorId: number, hours: number[]): SlotMaps {
  return {
    ...maps,
    seats: { ...maps.seats, ...atHours(instructorId, hours, 0) },
  };
}

/**
 * Godziny, do których okno wpisuje zmianę: godzina celu, a w oknie całego dnia (`hour: null`) i przy
 * zaznaczonym „Ustaw tak samo we wszystkich godzinach tego instruktora” (`everyHour`) — wszystkie godziny pracy.
 */
export function slotTargetHours(target: SlotTarget, hours: number[], everyHour = false): number[] {
  return target.hour === null || everyHour ? hours : [target.hour];
}

/** Nagłówek okna slotu: zakres godziny (`10:00–11:00`) albo „Cały dzień · od–do” z godzin pracy (rosnąco). */
export function slotDialogTitle(target: SlotTarget, hours: number[]): string {
  if (target.hour !== null) {
    return formatHourRange(target.hour, target.hour + 1);
  }

  return `Cały dzień · ${formatHourRange(hours.at(0) ?? 0, (hours.at(-1) ?? 0) + 1)}`;
}

/** Czy okno ma co usuwać: slot w godzinie celu, a w oknie całego dnia — dowolny slot instruktora w godzinach pracy. */
export function slotExists(maps: SlotMaps, target: SlotTarget, hours: number[]): boolean {
  return slotTargetHours(target, hours).some((hour) => slotAt(maps, target.instructorId, hour).seats > 0);
}
