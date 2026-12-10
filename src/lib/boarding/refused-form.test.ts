import { describe, expect, it } from "vitest";
import { encodeRefusedBoardingHorse, parseRefusedBoardingHorse } from "@/lib/boarding/refused-form";

const typed = {
  name: "Żołędna Iskra",
  email: "nikt-taki@example.com",
  arrival: "2026-12-07",
};

describe("parseRefusedBoardingHorse", () => {
  it("oddaje imię konia, adres e-mail i dzień przyjazdu wpisane przed odmową", () => {
    expect(parseRefusedBoardingHorse(encodeRefusedBoardingHorse(typed) ?? undefined)).toEqual(typed);
  });

  it("zostawia wartości tak, jak wpisał je właściciel — także błędny adres", () => {
    const wrong = { name: "  Iskra ", email: "to nie adres", arrival: "2026-12-07" };
    expect(parseRefusedBoardingHorse(encodeRefusedBoardingHorse(wrong) ?? undefined)).toEqual(wrong);
  });

  it("dzień przyjazdu, który nie jest dniem, wraca pusty", () => {
    const encoded = encodeRefusedBoardingHorse({ ...typed, arrival: "wczoraj" });
    expect(parseRefusedBoardingHorse(encoded ?? undefined)).toEqual({ ...typed, arrival: null });
  });

  it("bez ciasteczka nie ma czego oddać", () => {
    expect(parseRefusedBoardingHorse(undefined)).toBeNull();
    expect(parseRefusedBoardingHorse("")).toBeNull();
  });

  it("odrzuca wpis, którego nie zapisał endpoint", () => {
    expect(parseRefusedBoardingHorse("nie-json")).toBeNull();
    expect(parseRefusedBoardingHorse("[1,2,3]")).toBeNull();
    expect(parseRefusedBoardingHorse('{"name":"Iskra","arrival":"2026-12-07"}')).toBeNull();
    expect(parseRefusedBoardingHorse('{"name":1,"email":"a@b.pl","arrival":"2026-12-07"}')).toBeNull();
  });
});

describe("encodeRefusedBoardingHorse", () => {
  it("nie zapisuje wartości dłuższych, niż zmieści ciasteczko", () => {
    expect(encodeRefusedBoardingHorse({ ...typed, name: "a".repeat(121) })).toBeNull();
    expect(encodeRefusedBoardingHorse({ ...typed, email: "a".repeat(321) })).toBeNull();
    expect(encodeRefusedBoardingHorse({ ...typed, name: "a".repeat(120) })).not.toBeNull();
  });

  it("odrzuca przy odczycie wartości dłuższe, niż zapisałby endpoint", () => {
    expect(parseRefusedBoardingHorse(JSON.stringify({ ...typed, name: "a".repeat(121) }))).toBeNull();
  });
});
