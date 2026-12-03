// PROTOTYP — do wyrzucenia. Wspólne narzędzia podstron wariantu D: napisy ramy (`_DShell.astro`),
// skład (`tidy`, `stops`, `split`) i wycinki znaku marki. Teksty podstron trzymają pliki obok
// (`audiences.ts`, `help.ts`, `legal.ts`) — fakty biorą wyłącznie z `../_content.ts`.
import { TOC } from "../_content";

/** Napisy samej ramy podstrony — nie treść produktu. */
export const SHELL = {
  crumbsLabel: "Ścieżka nawigacji",
  homeCrumb: "Strona główna",
  tocLabel: TOC.heading,
  relatedLabel: "Zobacz też",
} as const;

/** Wycinki `viewBox` z arkusza znaku (`_brand.svg`): cały znak, sam napis, sam koń. */
export const BRAND = { lockup: "101 222 1178 360", word: "101 259 617 255", mark: "717 220 565 364" } as const;

/** Numer porządkowy w składzie „01”, „02”… */
export const pad = (value: number): string => String(value).padStart(2, "0");

/** Skład, nie treść: jednoliterowe słowo nie zostaje na końcu wiersza, a „e-mail” nie łamie się na łączniku. */
export const tidy = (text: string): string =>
  text.replace(/(?<=^|[\s(„])([aiouwz])\s+/gi, "$1 ").replace(/\b([eE])-mail/g, "$1‑mail");

/** Kropki w dużym nagłówku jako osobne znaki — CSS dosuwa je do liter (`.stop`, `.stop--in`). */
export const stops = (text: string): { text: string; stop: string | null }[] => {
  const parts = tidy(text).split(".");
  return parts.map((part, index) => {
    if (index === parts.length - 1) return { text: part, stop: null };
    const inside = parts[index + 1].charAt(0).trim() !== "";
    return { text: part, stop: inside ? "stop stop--in" : "stop" };
  });
};

export interface Title {
  head: string;
  tail: string;
}

/** „Kategoria: obietnica” → mały nadtytuł i duży tytuł; bez dwukropka cały tekst jest tytułem. */
export const split = (text: string): Title => {
  const colon = text.indexOf(": ");
  return colon > 0 ? { head: text.slice(0, colon + 1), tail: text.slice(colon + 2) } : { head: "", tail: text };
};

/** Wszystkie teksty wartości — do wyszukania znaczników luk. */
function allStrings(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string") found.push(value);
  else if (Array.isArray(value)) for (const entry of value) allStrings(entry, found);
  else if (value && typeof value === "object") for (const entry of Object.values(value)) allStrings(entry, found);
  return found;
}

/** Znaczniki `[DO POTWIERDZENIA: …]` w treści podstron — do raportu przed produkcją. */
export function marksIn(...values: unknown[]): string[] {
  const marks = allStrings(values).flatMap((text) => text.match(/\[DO POTWIERDZENIA[^\]]*\]/g) ?? []);
  return [...new Set(marks)];
}
