// PROTOTYP — do wyrzucenia. Wspólny stan trzech wariantów ekranu „Grafik dnia” (`?variant=A|B|C` na
// `/osrodek/grafik`, tylko dev). Dane startowe są prawdziwe (te same co w `ScheduleDayForm`), ale stan żyje
// w pamięci i NIC nie jest zapisywane — „Zapisz grafik” w prototypie tylko pokazuje, co by poszło do serwera.
import { useState } from "react";
import type { PlaceListItem } from "@/lib/places/queries";
import type { FormInstructor } from "@/lib/schedule/form";
import { SLOT_KIND, type SlotKind } from "@/lib/schedule/kind";
import type { SlotSeats } from "@/lib/schedule/queries";
import {
  kindAt,
  placeAt,
  seatAt,
  seatKey,
  sheetRows,
  workingHours,
  type HourRow,
  type KindMap,
  type PlaceMap,
  type SeatMap,
} from "@/lib/schedule/sheet";
import type { HorseListItem } from "@/lib/stables/queries";

export const VARIANTS = [
  { key: "A", name: "Kalendarz dnia" },
  { key: "B", name: "Arkusz bez list w komórkach" },
] as const;
export type VariantKey = (typeof VARIANTS)[number]["key"];

export interface ProtoProps {
  day: string;
  openHour: number | "";
  closeHour: number | "";
  selectedHorseIds: number[];
  horses: HorseListItem[];
  selectedInstructorIds: number[];
  instructors: FormInstructor[];
  seats: SlotSeats[];
  places: PlaceListItem[];
  slotPlaces: PlaceMap;
  defaultPlaceId: number | null;
  choosePlace: boolean;
  slotKinds: KindMap;
  prefillFrom: string | null;
}

export interface Slot {
  seats: number;
  placeId: number | null;
  kind: SlotKind;
}

const ALL_HOURS = Array.from({ length: 24 }, (_, hour) => hour);
export const OPEN_HOURS = ALL_HOURS;
export const CLOSE_HOURS = ALL_HOURS.map((hour) => hour + 1);

export function useDay(props: ProtoProps) {
  const [openHour, setOpenHour] = useState(String(props.openHour));
  const [closeHour, setCloseHour] = useState(String(props.closeHour));
  const [horseIds, setHorseIds] = useState<number[]>(props.selectedHorseIds);
  const [instructorIds, setInstructorIds] = useState<number[]>(props.selectedInstructorIds);
  const [seats, setSeats] = useState<SeatMap>(() =>
    Object.fromEntries(props.seats.map((slot) => [seatKey(slot.instructorId, slot.hour), slot.seats])),
  );
  // Gęste mapy (każdy instruktor × każda godzina doby), żeby zmiana jednej godziny nie przestawiała sąsiednich.
  const [placeMap, setPlaceMap] = useState<PlaceMap>(() => {
    const dense: PlaceMap = {};
    for (const instructor of props.instructors)
      for (const hour of ALL_HOURS) {
        const place = placeAt(props.slotPlaces, instructor.id, hour, props.defaultPlaceId);
        if (place !== null) dense[seatKey(instructor.id, hour)] = place;
      }
    return dense;
  });
  const [kindMap, setKindMap] = useState<KindMap>(() => {
    const dense: KindMap = {};
    for (const instructor of props.instructors)
      for (const hour of ALL_HOURS) dense[seatKey(instructor.id, hour)] = kindAt(props.slotKinds, instructor.id, hour);
    return dense;
  });

  const hours = workingHours(openHour, closeHour);
  const working = props.instructors.filter((instructor) => instructorIds.includes(instructor.id));
  const rows: HourRow[] = sheetRows(
    hours,
    working.map((instructor) => instructor.id),
    seats,
    horseIds.length,
    kindMap,
  );

  const slot = (instructorId: number, hour: number): Slot => ({
    seats: seatAt(seats, instructorId, hour),
    placeId: placeAt(placeMap, instructorId, hour, props.defaultPlaceId),
    kind: kindAt(kindMap, instructorId, hour),
  });

  /** Zmiana jednego albo kilku slotów instruktora: tylko pola podane w `patch`. */
  function setSlots(instructorId: number, slotHours: number[], patch: Partial<Slot>) {
    const keys = slotHours.map((hour) => seatKey(instructorId, hour));
    const { seats: nextSeats, placeId, kind } = patch;
    if (nextSeats !== undefined)
      setSeats((prev) => ({ ...prev, ...Object.fromEntries(keys.map((key) => [key, nextSeats])) }));
    if (placeId !== undefined && placeId !== null)
      setPlaceMap((prev) => ({ ...prev, ...Object.fromEntries(keys.map((key) => [key, placeId])) }));
    if (kind !== undefined) setKindMap((prev) => ({ ...prev, ...Object.fromEntries(keys.map((key) => [key, kind])) }));
  }

  const toggle = (list: number[], id: number): number[] =>
    list.includes(id) ? list.filter((value) => value !== id) : [...list, id];

  const totalSeats = hours.reduce(
    (sum, hour) => sum + working.reduce((inner, instructor) => inner + seatAt(seats, instructor.id, hour), 0),
    0,
  );

  return {
    input: props,
    openHour,
    closeHour,
    setOpenHour,
    setCloseHour,
    hours,
    horseIds,
    toggleHorse: (id: number) => {
      setHorseIds((prev) => toggle(prev, id));
    },
    instructorIds,
    toggleInstructor: (id: number) => {
      setInstructorIds((prev) => toggle(prev, id));
    },
    working,
    rows,
    slot,
    setSlots,
    totalSeats,
    overHours: rows.filter((row) => row.fill === "over").map((row) => row.hour),
    placeName: (placeId: number | null): string => props.places.find((place) => place.id === placeId)?.name ?? "—",
    /** To, co poszłoby do serwera — do podglądu po „Zapisz”. */
    snapshot: () => ({
      dzien: props.day,
      godziny: `${openHour}–${closeHour}`,
      konie: props.horses.filter((horse) => horseIds.includes(horse.id)).map((horse) => horse.name),
      sloty: working.flatMap((instructor) =>
        hours
          .filter((hour) => seatAt(seats, instructor.id, hour) > 0)
          .map((hour) => ({
            instruktor: instructor.name,
            godzina: hour,
            limit: seatAt(seats, instructor.id, hour),
            plac: props.places.find((place) => place.id === placeAt(placeMap, instructor.id, hour, null))?.name ?? null,
            rodzaj: kindAt(kindMap, instructor.id, hour),
          })),
      ),
    }),
  };
}

export type Day = ReturnType<typeof useDay>;

export const DEFAULT_KIND: SlotKind = SLOT_KIND.recreation;
