// Przestrzeń jeźdźca: podpisy dni i osoby w ramie — pasek dni na stronie
// ośrodka („dziś”, „jutro”, „pon 8”), kafelek daty przy zapisie (dzień + skrót miesiąca), inicjał konta.
import { formatLongDate, formatShortWeekday } from "@/lib/format";
import { addDays } from "@/lib/schedule/dates";

const MONTH_SHORT = new Intl.DateTimeFormat("pl-PL", { month: "short", timeZone: "UTC" });

/** `2026-12-08` → `8`. */
export function dayNumber(iso: string): string {
  return String(Number(iso.slice(8, 10)));
}

/** `2026-12-08` → `gru`. */
export function monthShort(iso: string): string {
  return MONTH_SHORT.format(new Date(`${iso}T00:00:00Z`)).replace(/\.$/, "");
}

/** `2026-12-08` → `pon`. */
export function weekdayShort(iso: string): string {
  return formatShortWeekday(iso).replace(/\.$/, "");
}

/** `dziś` / `jutro` / `null`. */
export function relativeDay(iso: string, today: string): string | null {
  if (iso === today) return "dziś";
  if (iso === addDays(today, 1)) return "jutro";
  return null;
}

/** `jutro · poniedziałek, 8 grudnia` albo `środa, 10 grudnia`. */
export function dayPhrase(iso: string, today: string): string {
  const relative = relativeDay(iso, today);
  const long = formatLongDate(iso);
  return relative ? `${relative} · ${long}` : long;
}

/** Kolejne dni od `from` (włącznie). */
export function daysFrom(from: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addDays(from, index));
}

/** Imię z pełnego imienia i nazwiska; `null`, gdy go nie ma. */
export function firstName(fullName: string | null): string | null {
  const first = fullName?.trim().split(/\s+/)[0];
  if (first === undefined || first === "") return null;
  return first;
}

/** Litera na kółku konta. */
export function initialOf(fullName: string | null, email: string | null): string {
  const name = fullName?.trim();
  const source = name !== undefined && name !== "" ? name : (email ?? "?");
  return source.charAt(0).toUpperCase();
}
