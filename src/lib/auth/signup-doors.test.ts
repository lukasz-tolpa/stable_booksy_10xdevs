import { describe, expect, it } from "vitest";
import {
  SIGNUP_DOORS,
  accountRoleOfDoor,
  homeAfterSignUp,
  signupEntryFromParams,
  signupRoute,
  signupDoorValue,
} from "@/lib/auth/signup-doors";

const entryOf = (query: string) => signupEntryFromParams(new URLSearchParams(query));

describe("signupEntryFromParams", () => {
  it("bez parametru otwiera „Załóż konto” bez dopisku", () => {
    expect(entryOf("")).toEqual({ door: "account", teaching: false });
  });

  it("„wejscie=osrodek” otwiera „Załóż ośrodek”", () => {
    expect(entryOf("wejscie=osrodek")).toEqual({ door: "stable", teaching: false });
  });

  it("„wejscie=konto” otwiera „Załóż konto”", () => {
    expect(entryOf("wejscie=konto")).toEqual({ door: "account", teaching: false });
  });

  it("„wejscie=ucze” (wejście „Uczę jazdy”) otwiera „Załóż konto” z dopiskiem o zaproszeniu", () => {
    expect(entryOf("wejscie=ucze")).toEqual({ door: "account", teaching: true });
  });

  it("dawny link „rola=osrodek” prowadzi do „Załóż ośrodek”", () => {
    expect(entryOf("rola=osrodek")).toEqual({ door: "stable", teaching: false });
  });

  it("dawny link „rola=jezdziec” prowadzi do „Załóż konto”", () => {
    expect(entryOf("rola=jezdziec")).toEqual({ door: "account", teaching: false });
  });

  it.each([
    "wejscie=admin",
    "wejscie=Osrodek",
    "wejscie= osrodek ",
    "rola=instructor",
    "rola=stable",
    "rola=constructor",
    "rola=__proto__",
    "wejscie=",
  ])("nieznana wartość (%s) otwiera „Załóż konto”", (query) => {
    expect(entryOf(query)).toEqual({ door: "account", teaching: false });
  });

  it("nowy parametr ma pierwszeństwo przed dawnym", () => {
    expect(entryOf("wejscie=konto&rola=osrodek")).toEqual({ door: "account", teaching: false });
  });
});

describe("signupRoute", () => {
  it("„Załóż konto” to sam adres rejestracji", () => {
    expect(signupRoute("account")).toBe("/auth/signup");
  });

  it("„Załóż ośrodek” niesie wejście w adresie", () => {
    expect(signupRoute("stable")).toBe("/auth/signup?wejscie=osrodek");
  });

  it("„Uczę jazdy” prowadzi do „Załóż konto” z dopiskiem", () => {
    expect(signupRoute("teaching")).toBe("/auth/signup?wejscie=ucze");
  });

  it("każdy adres otwiera to wejście, które nazywa", () => {
    const entry = (route: string) => signupEntryFromParams(new URL(route, "https://getona.horse").searchParams);
    expect(entry(signupRoute("account"))).toEqual({ door: "account", teaching: false });
    expect(entry(signupRoute("stable"))).toEqual({ door: "stable", teaching: false });
    expect(entry(signupRoute("teaching"))).toEqual({ door: "account", teaching: true });
  });
});

describe("wejścia rejestracji", () => {
  it("są dwa, w kolejności „Załóż konto”, „Załóż ośrodek”", () => {
    expect(SIGNUP_DOORS.map(({ door, label }) => ({ door, label }))).toEqual([
      { door: "account", label: "Załóż konto" },
      { door: "stable", label: "Załóż ośrodek" },
    ]);
  });

  it("wartość pola formularza każdego wejścia", () => {
    expect(signupDoorValue("account")).toBe("konto");
    expect(signupDoorValue("stable")).toBe("osrodek");
  });

  it("„Załóż konto” zakłada konto osoby, „Załóż ośrodek” konto do prowadzenia ośrodka", () => {
    expect(accountRoleOfDoor("account")).toBe("rider");
    expect(accountRoleOfDoor("stable")).toBe("instructor");
  });

  it("po „Załóż konto” osoba zaczyna na Starcie w „Jeżdżę”, po „Załóż ośrodek” w przestrzeni ośrodka", () => {
    expect(homeAfterSignUp("account")).toBe("/jezdziec");
    expect(homeAfterSignUp("stable")).toBe("/osrodek");
  });
});
