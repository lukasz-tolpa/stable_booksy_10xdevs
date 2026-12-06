import { describe, expect, it } from "vitest";
import { BOARDING_PAGE_TEXTS } from "@/lib/boarding/texts";

// Oracle: spec #162 (historyjki 6 i 44), GLOSSARY „Konto” — jedno konto jednej osoby; pensjonariuszem może być
// każda osoba z kontem, także instruktor, więc teksty nie nazywają rodzaju konta („konto jeźdźca”).

/** Wszystkie teksty obiektu, także zagnieżdżone. */
function textsOf(value: unknown): string[] {
  if (typeof value === "string") {
    return [value];
  }
  return typeof value === "object" && value !== null ? Object.values(value).flatMap(textsOf) : [];
}

describe("teksty stron „Pensjonariusze” i „Moje konie”", () => {
  it("pod formularzem konia pensjonatowego: pensjonariusz musi mieć konto, bez nazywania jego rodzaju", () => {
    expect(BOARDING_PAGE_TEXTS.stable.addHint).toBe(
      "Pensjonariusz musi mieć konto w getona.horse — wpisz adres e-mail tego konta.",
    );
  });

  it("żaden tekst nie nazywa rodzaju konta", () => {
    for (const text of textsOf(BOARDING_PAGE_TEXTS)) {
      expect(text).not.toMatch(/kont\S* (jeźdźca|instruktora)/i);
    }
  });
});
