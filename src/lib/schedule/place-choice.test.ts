import { describe, expect, it } from "vitest";
import { PLACE_RADIO_LIMIT, placeChoiceControl, placeChoiceLabel } from "@/lib/schedule/place-choice";

describe("placeChoiceControl", () => {
  it("do sześciu placów do wyboru okno pokazuje pola wyboru", () => {
    expect(placeChoiceControl(2)).toBe("radios");
    expect(placeChoiceControl(6)).toBe("radios");
  });

  it("od siedmiu placów do wyboru okno pokazuje listę rozwijaną", () => {
    expect(placeChoiceControl(7)).toBe("select");
    expect(placeChoiceControl(PLACE_RADIO_LIMIT + 6)).toBe("select");
  });
});

describe("placeChoiceLabel", () => {
  it("aktywny plac to sama nazwa", () => {
    expect(placeChoiceLabel({ id: 1, name: "Hala", active: true })).toBe("Hala");
  });

  it("plac nieaktywny ma dopisek „(nieaktywny)”", () => {
    expect(placeChoiceLabel({ id: 2, name: "Lonżownik", active: false })).toBe("Lonżownik (nieaktywny)");
  });
});
