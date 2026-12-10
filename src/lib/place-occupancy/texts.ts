import { OWNER_SCHEDULE_ROUTE } from "@/lib/auth/roles";
import type { PluralForms } from "@/lib/format";
import { SLOT_KIND_TEXTS, type SlotKind } from "@/lib/schedule/kind";

/**
 * Teksty zajętości placów (#116) — strona pensjonariusza `/jezdziec/zajetosc-placow` i właściciela
 * `/osrodek/zajetosc-placow`. Słowa z GLOSSARY: zajętość placów, plac, slot rekreacyjny, slot treningowy,
 * pensjonariusz. Nagłówek i podpisy komórek są kontraktem e2e.
 */
export const PLACE_OCCUPANCY_TEXTS = {
  title: "Zajętość placów",
  riderLead: "Ile miejsc jest zajętych na każdym placu w każdej godzinie — sprawdź, zanim wjedziesz na plac.",
  ownerLead: "Ile miejsc jest zajętych na każdym placu w każdej godzinie dnia — tak samo widzą to pensjonariusze.",
  /** Przełącznik ośrodków pensjonariusza (gdy koń stoi w kilku). */
  stables: "Ośrodek",
  dayNav: "Wybór dnia",
  previous: "Poprzedni",
  next: "Następny",
  pickDay: "Wybierz dzień:",
  show: "Pokaż",
  /** Nazwa listy godzin — e2e szuka komórki w niej. */
  grid: "Zajętość placów w godzinach",
  emptyHour: "Brak slotów na placach",
  emptyCell: "brak slotów",
  total: "Razem",
  /** Dzień bez grafiku — pensjonariusz. Tekst zależny od czytającego wybiera `unscheduledDayText`. */
  unscheduled: ["Ośrodek nie ułożył grafiku na ten dzień.", "Wybierz inny dzień."],
  /** Dzień bez grafiku — właściciel: zdanie pisane do niego i przejście do grafiku tego dnia. */
  ownerUnscheduled: ["Na ten dzień nie masz ułożonego grafiku."],
  ownerScheduleLink: "Przejdź do grafiku tego dnia",
  noStables: [
    "Zajętość placów widzi pensjonariusz, którego koń stoi w ośrodku.",
    "Gdy ośrodek doda Twojego konia pensjonatowego, zobaczysz tu jego place.",
  ],
  failure: "Nie udało się wczytać zajętości placów.",
  retry: "Odśwież stronę za chwilę.",
  kind: { recreation: SLOT_KIND_TEXTS.recreation.tag, training: SLOT_KIND_TEXTS.training.tag } satisfies Record<
    SlotKind,
    string
  >,
} as const;

export const TAKEN_SEAT_FORMS: PluralForms = { one: "zajęte miejsce", few: "zajęte miejsca", many: "zajętych miejsc" };

/** Kto czyta zajętość placów: właściciel ośrodka albo pensjonariusz. */
export type PlaceOccupancyViewer = "owner" | "boarder";

export interface UnscheduledDayText {
  lines: readonly string[];
  /** Przejście do grafiku dnia — tylko właściciel może go ułożyć. */
  link: { label: string; href: string } | null;
}

/**
 * Tekst dnia bez grafiku: pensjonariusz czyta, że ośrodek go nie ułożył; właściciel — zdanie pisane do niego,
 * z przejściem do grafiku tego dnia (`?dzien=`, tak jak czyta go strona grafiku).
 */
export function unscheduledDayText(viewer: PlaceOccupancyViewer, day: string): UnscheduledDayText {
  if (viewer === "owner") {
    return {
      lines: PLACE_OCCUPANCY_TEXTS.ownerUnscheduled,
      link: { label: PLACE_OCCUPANCY_TEXTS.ownerScheduleLink, href: `${OWNER_SCHEDULE_ROUTE}?dzien=${day}` },
    };
  }
  return { lines: PLACE_OCCUPANCY_TEXTS.unscheduled, link: null };
}
