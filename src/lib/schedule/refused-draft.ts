import { isSlotKind } from "@/lib/schedule/kind";
import type { SlotMaps } from "@/lib/schedule/slot";

/**
 * Ułożony dzień, którego zapis baza odrzuciła (np. „za mało koni”). Odmowa wraca przekierowaniem z samym
 * komunikatem, więc formularz zapamiętuje to, co wysłał, w `sessionStorage` karty i po powrocie z `?error=`
 * odtwarza: godziny, konie, instruktorów i sloty. Wystarczy wtedy poprawić to, o czym mówi komunikat.
 *
 * Wpis jest jeden na kartę i dotyczy jednego dnia; wejście na grafik bez komunikatu odmowy go usuwa.
 */
export interface RefusedDraft {
  day: string;
  /** Godziny tak, jak trzyma je formularz: liczba jako tekst albo `""` — niewybrana. */
  openHour: string;
  closeHour: string;
  horseIds: number[];
  instructorIds: number[];
  maps: SlotMaps;
}

/** Klucz wpisu w `sessionStorage`. */
export const REFUSED_DRAFT_KEY = "grafik-dnia:szkic-po-odmowie";

export function serializeRefusedDraft(draft: RefusedDraft): string {
  return JSON.stringify(draft);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function entriesWhere<T>(value: unknown, keep: (entry: unknown) => entry is T): Record<string, T> | null {
  if (!isRecord(value)) return null;
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, T] => keep(entry[1])));
}

function knownIds(value: unknown, known: number[]): number[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((id): id is number => typeof id === "number" && known.includes(id));
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);

/**
 * Szkic z wpisu `sessionStorage` dla dnia na ekranie albo `null`, gdy wpisu nie ma, dotyczy innego dnia
 * albo nie jest szkicem. Konie i instruktorzy, których formularz już nie pokazuje (wycofani, zdezaktywowani
 * między wysłaniem a powrotem), wypadają; wpisy map o złym kształcie też.
 */
export function restoreRefusedDraft(
  raw: string | null,
  day: string,
  known: { horseIds: number[]; instructorIds: number[] },
): RefusedDraft | null {
  if (raw === null) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.day !== day) return null;

  const { openHour, closeHour, maps } = parsed;
  const horseIds = knownIds(parsed.horseIds, known.horseIds);
  const instructorIds = knownIds(parsed.instructorIds, known.instructorIds);
  if (typeof openHour !== "string" || typeof closeHour !== "string" || !horseIds || !instructorIds || !isRecord(maps)) {
    return null;
  }

  const seats = entriesWhere(maps.seats, isCount);
  const places = entriesWhere(maps.places, isCount);
  const kinds = entriesWhere(maps.kinds, isSlotKind);
  if (!seats || !places || !kinds) return null;

  return { day, openHour, closeHour, horseIds, instructorIds, maps: { seats, places, kinds } };
}
