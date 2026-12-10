import { describe, expect, it } from "vitest";
import { unscheduledDayText } from "@/lib/place-occupancy/texts";

describe("unscheduledDayText — dzień bez grafiku w zajętości placów", () => {
  it("właściciel czyta tekst pisany do niego, z przejściem do grafiku tego dnia", () => {
    expect(unscheduledDayText("owner", "2026-12-24")).toEqual({
      lines: ["Na ten dzień nie masz ułożonego grafiku."],
      link: { label: "Przejdź do grafiku tego dnia", href: "/osrodek/grafik?dzien=2026-12-24" },
    });
  });

  it("pensjonariusz czyta dotychczasowy tekst, bez przejścia do grafiku", () => {
    expect(unscheduledDayText("boarder", "2026-12-24")).toEqual({
      lines: ["Ośrodek nie ułożył grafiku na ten dzień.", "Wybierz inny dzień."],
      link: null,
    });
  });
});
