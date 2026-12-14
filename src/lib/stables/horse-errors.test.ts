import { describe, expect, it } from "vitest";
import { horseErrorMessage, isExpectedHorseRefusal } from "@/lib/stables/horse-errors";

describe("horseErrorMessage", () => {
  it("zajęte imię przy dodaniu konia: odmowa mówi, żeby dodać dopisek do imienia", () => {
    expect(horseErrorMessage("SB097", "create")).toBe(
      "Masz już w służbie konia o tym imieniu (wielkość liter nie ma znaczenia). Dodaj do imienia dopisek, np. „Iskra II”.",
    );
  });

  it("zajęte imię przy przywróceniu do służby: odmowa mówi, jak zwolnić imię", () => {
    expect(horseErrorMessage("SB097", "toggle")).toBe(
      "Imię tego konia nosi już inny koń w służbie. Wycofaj tamtego ze służby albo dodaj tego konia ponownie z dopiskiem do imienia.",
    );
  });

  it("nieznany kod i brak kodu dają komunikat awarii danej czynności, nigdy tekst dostawcy", () => {
    expect(horseErrorMessage("XX000", "create")).toBe("Nie udało się dodać konia. Spróbuj ponownie.");
    expect(horseErrorMessage(undefined, "create")).toBe("Nie udało się dodać konia. Spróbuj ponownie.");
    expect(horseErrorMessage("XX000", "toggle")).toBe("Nie udało się zmienić stanu konia. Spróbuj ponownie.");
    expect(horseErrorMessage(undefined, "toggle")).toBe("Nie udało się zmienić stanu konia. Spróbuj ponownie.");
  });
});

describe("isExpectedHorseRefusal", () => {
  it("zajęte imię to odmowa z reguły, nie awaria — endpoint jej nie loguje", () => {
    expect(isExpectedHorseRefusal("SB097")).toBe(true);
    expect(isExpectedHorseRefusal("XX000")).toBe(false);
    expect(isExpectedHorseRefusal(undefined)).toBe(false);
  });
});
