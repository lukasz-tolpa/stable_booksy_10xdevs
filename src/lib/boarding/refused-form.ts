import { isValidIsoDate } from "@/lib/schedule/dates";

/**
 * Formularz „Dodaj konia pensjonatowego” po odmowie (zadanie 215, spec #206). Endpoint wraca na stronę
 * „Pensjonariusze” przekierowaniem z komunikatem, więc to, co wpisał właściciel, odkłada w krótkim ciasteczku
 * (flash, wzorem linku zaproszenia instruktora), a strona wypełnia nim pola i je kasuje. Adres e-mail
 * pensjonariusza nie trafia przez to do adresu strony — nie zostaje w historii przeglądarki ani w logach.
 */
export interface RefusedBoardingHorse {
  name: string;
  email: string;
  /** Dzień `RRRR-MM-DD` albo `null`, gdy wpisany dzień nie był dniem — pole wraca wtedy do dzisiejszego. */
  arrival: string | null;
}

/** Nazwa ciasteczka; ścieżka ogranicza je do strony „Pensjonariusze”. */
export const REFUSED_BOARDING_HORSE_COOKIE = "kon_pensjonatowy_formularz";

/** Czas życia w sekundach — tyle, ile trwa przekierowanie na stronę. */
export const REFUSED_BOARDING_HORSE_MAX_AGE = 120;

/** Granice długości: ciasteczko mieści ok. 4 kB, a wartość jest w nim kodowana procentowo. */
const NAME_MAX = 120;
const EMAIL_MAX = 320;

function fits(form: { name: string; email: string }): boolean {
  return form.name.length <= NAME_MAX && form.email.length <= EMAIL_MAX;
}

/** Wartość ciasteczka z wpisanych pól; `null`, gdy są dłuższe, niż zmieści ciasteczko. */
export function encodeRefusedBoardingHorse(form: { name: string; email: string; arrival: string }): string | null {
  if (!fits(form)) {
    return null;
  }
  return JSON.stringify({
    name: form.name,
    email: form.email,
    arrival: isValidIsoDate(form.arrival) ? form.arrival : null,
  });
}

/** Odczyt ciasteczka; cokolwiek innego niż zapisał endpoint daje `null`. */
export function parseRefusedBoardingHorse(value: string | undefined): RefusedBoardingHorse | null {
  if (!value) {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const { name, email, arrival } = raw as Record<string, unknown>;
  if (typeof name !== "string" || typeof email !== "string") {
    return null;
  }
  const form = { name, email, arrival: typeof arrival === "string" && isValidIsoDate(arrival) ? arrival : null };
  return fits(form) ? form : null;
}
