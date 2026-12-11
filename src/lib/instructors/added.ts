import { INSTRUCTORS_ROUTE } from "@/lib/instructors/redirect";

/**
 * Potwierdzenie dodania instruktora (zadanie 215, spec #206): endpoint „Dodaj instruktora” wraca na stronę
 * „Instruktorzy” z numerem nowego instruktora w tym parametrze i z kotwicą jego karty. Strona pokazuje
 * komunikat tuż nad kartą, więc po przewinięciu do kotwicy widać jedno i drugie — także na długiej liście,
 * na której nowy instruktor stoi poniżej ekranu (lista jest ułożona po nazwie).
 */
export const INSTRUCTOR_ADDED_PARAM = "dodano";

export const INSTRUCTOR_ADDED_MESSAGE = "Dodano instruktora.";

/** Kotwica karty instruktora na stronie „Instruktorzy”. */
export function instructorAnchor(instructorId: number): string {
  return `instruktor-${String(instructorId)}`;
}

/** Adres powrotu po dodaniu instruktora: potwierdzenie i przewinięcie do nowej karty. */
export function addedInstructorHref(instructorId: number): string {
  return `${INSTRUCTORS_ROUTE}?${INSTRUCTOR_ADDED_PARAM}=${String(instructorId)}#${instructorAnchor(instructorId)}`;
}

const ID_PATTERN = /^[1-9]\d*$/;

/**
 * Instruktor, przy którym strona pokazuje potwierdzenie: numer z `?dodano=`, o ile taki instruktor stoi wśród
 * aktywnych na liście ośrodka. Cokolwiek innego — brak potwierdzenia.
 */
export function addedInstructorId(raw: string | null, active: readonly { id: number }[]): number | null {
  if (raw === null || !ID_PATTERN.test(raw)) {
    return null;
  }
  const id = Number(raw);
  return active.some((instructor) => instructor.id === id) ? id : null;
}
