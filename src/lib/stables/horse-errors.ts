/**
 * Komunikaty strony „Konie” (#210): odmowy bazy przy dodaniu konia ośrodka i przy zmianie jego stanu
 * przetłumaczone na zamknięty zbiór polskich zdań. Tekst dostawcy nigdy nie trafia do ośrodka.
 */

/**
 * Imię zajęte przez innego konia ośrodka w służbie (GLOSSARY „Koń ośrodka”) — wyzwalacze
 * `horses_stable_name_unique_on_insert` / `_on_update` (migracja 20261230090000). Bez względu na wielkość
 * liter i spacje na brzegach; konie pensjonatowe i wycofane ze służby imienia nie zajmują.
 */
export const HORSE_NAME_TAKEN = "SB097";

/** Czynność na stronie „Konie” — od niej zależy zdanie odmowy i wariant domyślny. */
export type HorseAction = "create" | "toggle";

/** Przy zmianie stanu `SB097` pada tylko przy przywróceniu do służby — wycofanie imienia nie zajmuje. */
const NAME_TAKEN: Record<HorseAction, string> = {
  create:
    "Masz już w służbie konia o tym imieniu (wielkość liter nie ma znaczenia). Dodaj do imienia dopisek, np. „Iskra II”.",
  toggle:
    "Imię tego konia nosi już inny koń w służbie. Wycofaj tamtego ze służby albo dodaj tego konia ponownie z dopiskiem do imienia.",
};

const FALLBACKS: Record<HorseAction, string> = {
  create: "Nie udało się dodać konia. Spróbuj ponownie.",
  toggle: "Nie udało się zmienić stanu konia. Spróbuj ponownie.",
};

export function horseErrorMessage(code: string | undefined, action: HorseAction): string {
  return code === HORSE_NAME_TAKEN ? NAME_TAKEN[action] : FALLBACKS[action];
}

/** Odmowa wynikająca z reguły imienia, nie awaria — endpoint jej nie loguje. */
export function isExpectedHorseRefusal(code: string | undefined): boolean {
  return code === HORSE_NAME_TAKEN;
}
