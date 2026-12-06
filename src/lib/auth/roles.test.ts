import { describe, expect, it } from "vitest";
import * as account from "@/lib/auth/account";
import { currentSection, instructorStandingOf, isProtectedRoute, routeRedirect } from "@/lib/auth/account";
import {
  homeRouteForRole,
  isLegacyHomeRoute,
  isStableSetupPath,
  isUserRole,
  signupRoleFromParam,
  signupRouteForRole,
} from "@/lib/auth/roles";
import type { UserRole } from "@/types";

// Oczekiwania sprzed #164 (spec #162) zostają tu bez zmian — to dowód, że dzisiejsze konta zachowują się jak dotąd.
// Odpowiedzi daje teraz moduł stanu konta (@/lib/auth/account), więc funkcje o dawnych nazwach są adapterami:
// zamieniają parę „rodzaj konta + stan powiązania” na stan konta i pytają moduł. Dotąd stan `null` oznaczał
// powiązanie niewczytane (jeździec, awaria odczytu) — w module to `unknown`. Nowe kombinacje (konto osoby
// z powiązaniem) sprawdza `account.test.ts`. Jeden wyjątek: oczekiwania wobec zdezaktywowanego instruktora odwróciło
// #170 — jego konto jest kontem osoby (#168), ekranu „Konto nieaktywne” nie ma, a konto trafia na Start (`DEACTIVATED`).
type Standing = Exclude<account.InstructorStanding, typeof account.LINK_UNKNOWN>;

function accountOf(role: UserRole, standing: Standing | null): account.AccountState {
  return { person: role === "rider", standing: standing ?? account.LINK_UNKNOWN };
}
/** Konto rodzaju `instructor` — jedyne, dla którego dotąd liczył się stan powiązania. */
const founded = (standing: Standing | null) => accountOf("instructor", standing);
/** Jeździec: konto osoby bez powiązania z instruktorem. */
const RIDER = accountOf("rider", "none");
/** Zdezaktywowany instruktor: konto osoby powiązane z nieaktywnym instruktorem (#168, #170). */
const DEACTIVATED = accountOf("rider", "inactive");

const homeRouteForAccount = (role: UserRole, standing: Standing | null) =>
  account.homeRouteOf(accountOf(role, standing));
const instructorRedirect = (pathname: string, standing: Standing) => routeRedirect(founded(standing), pathname);
const roleBadgeLabel = (role: UserRole, standing: Standing | null) =>
  account.accountBadge(accountOf(role, standing))?.label ?? null;
// Zakładka sprzed #167: adres, nazwa i liczba — krótki podpis i ikonę dołożyła wspólna rama konta (`account.test.ts`).
const instructorTabs = (standing: Standing | null, pendingCount: number | null = null) =>
  account
    .spaceTabs(founded(standing), "teaching", { pendingCount })
    .map(({ href, label, badge }) => (badge === undefined ? { href, label } : { href, label, badge }));
const stableSections = (standing: Standing | null) => account.spaceTabs(founded(standing), "stable");
const stableTabBarSections = (standing: Standing | null, pathname: string, pendingCount: number | null = null) =>
  account.stableTabBarSections(founded(standing), pathname, pendingCount);
const scheduleRouteFor = (standing: Standing | null) => account.scheduleRouteFor(founded(standing));
const scheduleCallerFor = (standing: Standing | null) => account.scheduleCallerFor(founded(standing));
const pendingBookingsRouteFor = (standing: Standing | null) => account.pendingBookingsRouteFor(founded(standing));
const stableViewerOf = (standing: Standing | null) => account.stableViewerOf(founded(standing));

describe("signupRoleFromParam", () => {
  it("zamienia „jezdziec” na rolę jeźdźca", () => {
    expect(signupRoleFromParam("jezdziec")).toBe("rider");
  });

  it("zamienia „osrodek” na rolę instruktora (zakładającego ośrodek)", () => {
    expect(signupRoleFromParam("osrodek")).toBe("instructor");
  });

  it("nie zaznacza niczego bez parametru", () => {
    expect(signupRoleFromParam(null)).toBeNull();
    expect(signupRoleFromParam(undefined)).toBeNull();
  });

  it("nie zaznacza niczego przy pustej wartości", () => {
    expect(signupRoleFromParam("")).toBeNull();
  });

  it("nie zaznacza niczego przy nieznanej wartości", () => {
    expect(signupRoleFromParam("admin")).toBeNull();
    expect(signupRoleFromParam("rider")).toBeNull();
    expect(signupRoleFromParam("stable")).toBeNull();
    expect(signupRoleFromParam("instructor")).toBeNull();
    expect(signupRoleFromParam(" osrodek ")).toBeNull();
    expect(signupRoleFromParam("constructor")).toBeNull();
  });

  it("nie zaznacza niczego przy innej wielkości liter", () => {
    expect(signupRoleFromParam("Osrodek")).toBeNull();
    expect(signupRoleFromParam("JEZDZIEC")).toBeNull();
  });
});

describe("signupRouteForRole", () => {
  it("daje adres rejestracji z parametrem roli jeźdźca", () => {
    expect(signupRouteForRole("rider")).toBe("/auth/signup?rola=jezdziec");
  });

  it("daje adres rejestracji z parametrem „osrodek” dla roli instruktora", () => {
    expect(signupRouteForRole("instructor")).toBe("/auth/signup?rola=osrodek");
  });
});

describe("homeRouteForRole", () => {
  it("kieruje instruktora (właściciela) do przestrzeni ośrodka", () => {
    expect(homeRouteForRole("instructor")).toBe("/osrodek");
  });

  it("kieruje jeźdźca do jego przestrzeni", () => {
    expect(homeRouteForRole("rider")).toBe("/jezdziec");
  });
});

// Dawna tabela `routeGuardFor` przypisywała prefiksowi wymaganą rolę konta. Trasy chroni teraz przestrzeń, nie rola,
// więc te same reguły są tu zapisane zachowaniem: trasa wymaga sesji (`isProtectedRoute`), a konto bez tej
// przestrzeni straż tras przenosi na jego stronę startową.
describe("trasy chronione", () => {
  it("chroni trasę dokładną", () => {
    expect(isProtectedRoute("/osrodek")).toBe(true);
    expect(routeRedirect(RIDER, "/osrodek")).toBe("/jezdziec");
  });

  it("chroni trasę zagnieżdżoną", () => {
    expect(isProtectedRoute("/osrodek/nowa-stadnina")).toBe(true);
    expect(routeRedirect(RIDER, "/osrodek/nowa-stadnina")).toBe("/jezdziec");
  });

  it("chroni trasę zagnieżdżoną głęboko, której jeszcze nie ma", () => {
    expect(isProtectedRoute("/jezdziec/osrodki/12/rezerwacja")).toBe(true);
    expect(routeRedirect(RIDER, "/jezdziec/osrodki/12/rezerwacja")).toBeNull();
    expect(instructorRedirect("/jezdziec/osrodki/12/rezerwacja", "owner")).toBe("/osrodek");
    expect(instructorRedirect("/jezdziec/osrodki/12/rezerwacja", "instructor")).toBe("/instruktor");
  });

  it("traktuje trasę z ukośnikiem na końcu jak tę samą przestrzeń", () => {
    expect(isProtectedRoute("/osrodek/")).toBe(true);
    expect(routeRedirect(RIDER, "/osrodek/")).toBe("/jezdziec");
  });

  it("NIE łapie ścieżki zaczynającej się tym samym ciągiem znaków", () => {
    expect(isProtectedRoute("/osrodekxyz")).toBe(false);
    expect(isProtectedRoute("/jezdziec-cennik")).toBe(false);
  });

  it("przepuszcza trasy publiczne", () => {
    expect(isProtectedRoute("/")).toBe(false);
    expect(isProtectedRoute("/auth/signin")).toBe(false);
    expect(isProtectedRoute("/auth/signup")).toBe(false);
  });

  it("wymaga sesji bez konkretnej roli na starym adresie panelu", () => {
    expect(isProtectedRoute("/dashboard")).toBe(true);
    expect(routeRedirect(RIDER, "/dashboard")).toBe("/jezdziec");
    expect(instructorRedirect("/dashboard", "owner")).toBe("/osrodek");
  });
});

// Oracle: AC #102 — PDF rozliczenia jeźdźca to trasa właściciela: bez sesji logowanie (middleware przy
// każdej chronionej trasie), konto jeźdźca do własnej przestrzeni (inna rola), instruktor bez roli
// właściciela do „Moje sloty”; właściciel przechodzi.
describe("PDF rozliczenia jeźdźca — trasa właściciela", () => {
  const PDF = "/osrodek/rozliczenia/33333333-3333-3333-3333-333333333333/pdf";

  it("jest chroniony przestrzenią ośrodka (rola konta instruktora)", () => {
    expect(isProtectedRoute(PDF)).toBe(true);
    expect(routeRedirect(RIDER, PDF)).toBe("/jezdziec");
  });

  it("instruktor bez roli właściciela trafia do „Moje sloty”, właściciel zostaje", () => {
    expect(instructorRedirect(PDF, "instructor")).toBe("/instruktor");
    expect(instructorRedirect(PDF, "owner")).toBeNull();
  });
});

describe("isLegacyHomeRoute", () => {
  it("rozpoznaje stary adres panelu", () => {
    expect(isLegacyHomeRoute("/dashboard")).toBe(true);
    expect(isLegacyHomeRoute("/dashboard/")).toBe(true);
  });

  it("nie łapie przestrzeni ról ani ścieżki o podobnej nazwie", () => {
    expect(isLegacyHomeRoute("/osrodek")).toBe(false);
    expect(isLegacyHomeRoute("/dashboards")).toBe(false);
  });
});

describe("isUserRole", () => {
  it("rozpoznaje obie znane role", () => {
    expect(isUserRole("instructor")).toBe(true);
    expect(isUserRole("rider")).toBe(true);
  });

  it("odrzuca wartość, której aplikacja nie zna", () => {
    expect(isUserRole("admin")).toBe(false);
    expect(isUserRole("stable")).toBe(false);
    expect(isUserRole("")).toBe(false);
    expect(isUserRole(null)).toBe(false);
    expect(isUserRole(undefined)).toBe(false);
  });
});

describe("isStableSetupPath", () => {
  it("obejmuje ekran zakładania stadniny", () => {
    expect(isStableSetupPath("/osrodek/nowa-stadnina")).toBe(true);
  });

  it("obejmuje endpoint przyjmujący formularz", () => {
    expect(isStableSetupPath("/api/stables/create")).toBe(true);
  });

  it("nie obejmuje reszty przestrzeni ośrodka", () => {
    expect(isStableSetupPath("/osrodek")).toBe(false);
    expect(isStableSetupPath("/osrodek/grafik")).toBe(false);
  });
});

describe("homeRouteForAccount", () => {
  it("kieruje właściciela do przestrzeni ośrodka", () => {
    expect(homeRouteForAccount("instructor", "owner")).toBe("/osrodek");
  });

  it("kieruje instruktora, który nie jest właścicielem, do „Moje sloty”", () => {
    expect(homeRouteForAccount("instructor", "instructor")).toBe("/instruktor");
  });

  it("kieruje konto instruktora bez ośrodka na zakładanie ośrodka", () => {
    expect(homeRouteForAccount("instructor", "none")).toBe("/osrodek/nowa-stadnina");
  });

  it("kieruje zdezaktywowanego instruktora na Start w „Jeżdżę”", () => {
    expect(homeRouteForAccount("rider", "inactive")).toBe("/jezdziec");
  });

  it("kieruje jeźdźca do jego przestrzeni niezależnie od powiązań", () => {
    expect(homeRouteForAccount("rider", null)).toBe("/jezdziec");
  });
});

// Oracle: #129 — strona „Powiadomienia” jest wspólna dla wszystkich ról: wymaga sesji bez konkretnej roli,
// właściciel i instruktor z kontem na niej zostają, konto bez ośrodka — nie. Zdezaktywowany instruktor zostaje
// (#170): jego konto działa dalej w „Jeżdżę” i ma tam swoje powiadomienia.
describe("strona „Powiadomienia” — każda rola", () => {
  it("wymaga sesji bez konkretnej roli", () => {
    expect(isProtectedRoute("/powiadomienia")).toBe(true);
    expect(routeRedirect(RIDER, "/powiadomienia")).toBeNull();
  });

  it("właściciel i instruktor z kontem zostają na stronie", () => {
    expect(instructorRedirect("/powiadomienia", "owner")).toBeNull();
    expect(instructorRedirect("/powiadomienia", "instructor")).toBeNull();
    expect(instructorRedirect("/powiadomienia", "arranging-instructor")).toBeNull();
  });

  it("konto bez ośrodka trafia na swój ekran, zdezaktywowany instruktor zostaje na stronie", () => {
    expect(instructorRedirect("/powiadomienia", "none")).toBe("/osrodek/nowa-stadnina");
    expect(routeRedirect(DEACTIVATED, "/powiadomienia")).toBeNull();
  });
});

describe("instructorRedirect", () => {
  it("przenosi instruktora z przestrzeni ośrodka do „Moje sloty”", () => {
    expect(instructorRedirect("/osrodek", "instructor")).toBe("/instruktor");
    expect(instructorRedirect("/osrodek/grafik", "instructor")).toBe("/instruktor");
    expect(instructorRedirect("/osrodek/statystyki", "instructor")).toBe("/instruktor");
  });

  it("nie wpuszcza instruktora z ośrodkiem na ekran zakładania ośrodka", () => {
    expect(instructorRedirect("/osrodek/nowa-stadnina", "instructor")).toBe("/instruktor");
    expect(instructorRedirect("/osrodek/nowa-stadnina", "owner")).toBe("/osrodek");
  });

  it("zostawia instruktora na „Moje sloty”", () => {
    expect(instructorRedirect("/instruktor", "instructor")).toBeNull();
  });

  it("zostawia właściciela w przestrzeni ośrodka, a z przestrzeni instruktora przenosi do niej", () => {
    expect(instructorRedirect("/osrodek", "owner")).toBeNull();
    expect(instructorRedirect("/osrodek/zapisy", "owner")).toBeNull();
    expect(instructorRedirect("/instruktor", "owner")).toBe("/osrodek");
  });

  it("trzyma konto bez ośrodka na ekranie zakładania ośrodka", () => {
    expect(instructorRedirect("/osrodek", "none")).toBe("/osrodek/nowa-stadnina");
    expect(instructorRedirect("/instruktor", "none")).toBe("/osrodek/nowa-stadnina");
    expect(instructorRedirect("/osrodek/nowa-stadnina", "none")).toBeNull();
  });
});

// Oracle: #170 — dezaktywacja odbiera kontu tylko „Uczę”: ekran „Konto nieaktywne” jest usunięty, konto zostaje
// w „Jeżdżę”, a spod adresów „Uczę”, „Ośrodka” i dawnego ekranu trafia na Start.
describe("routeRedirect — zdezaktywowany instruktor", () => {
  it("z tras „Uczę”, „Ośrodka” i starego adresu panelu przenosi na Start", () => {
    for (const pathname of [
      "/instruktor",
      "/osrodek",
      "/osrodek/zapisy",
      "/osrodek/grafik",
      "/osrodek/nowa-stadnina",
      "/dashboard",
    ]) {
      expect(routeRedirect(DEACTIVATED, pathname), pathname).toBe("/jezdziec");
    }
  });

  it("zostawia go w „Jeżdżę”", () => {
    for (const pathname of ["/jezdziec", "/jezdziec/zapisy", "/jezdziec/osrodki/5"]) {
      expect(routeRedirect(DEACTIVATED, pathname), pathname).toBeNull();
    }
  });

  it("dawny adres ekranu nieaktywnego konta przenosi go na Start, a konta bez „Jeżdżę” — na ich stronę startową", () => {
    expect(routeRedirect(DEACTIVATED, "/instruktor/konto-nieaktywne")).toBe("/jezdziec");
    expect(instructorRedirect("/instruktor/konto-nieaktywne", "instructor")).toBe("/instruktor");
    expect(instructorRedirect("/instruktor/konto-nieaktywne", "owner")).toBe("/osrodek");
    expect(instructorRedirect("/instruktor/konto-nieaktywne", "none")).toBe("/osrodek/nowa-stadnina");
  });
});

describe("trasy chronione — przestrzeń instruktora", () => {
  it("chroni „Moje sloty” rolą instruktora", () => {
    expect(isProtectedRoute("/instruktor")).toBe(true);
    expect(routeRedirect(RIDER, "/instruktor")).toBe("/jezdziec");
  });

  it("NIE łapie ścieżki zaczynającej się tym samym ciągiem znaków", () => {
    expect(isProtectedRoute("/instruktorzy")).toBe(false);
  });
});

describe("instructorStandingOf", () => {
  const account = "99999999-9999-9999-9999-999999999999";

  it("konto bez powiązanego instruktora nie ma ośrodka", () => {
    expect(instructorStandingOf(null, account)).toBe("none");
  });

  it("konto zapisane jako właściciel ośrodka swojego instruktora to właściciel", () => {
    expect(instructorStandingOf({ active: true, stableOwnerId: account, arrangesSchedule: false }, account)).toBe(
      "owner",
    );
  });

  it("konto instruktora w cudzym ośrodku (albo bez wglądu w ośrodek) to instruktor", () => {
    expect(
      instructorStandingOf(
        { active: true, stableOwnerId: "11111111-1111-1111-1111-111111111111", arrangesSchedule: false },
        account,
      ),
    ).toBe("instructor");
    expect(instructorStandingOf({ active: true, stableOwnerId: null, arrangesSchedule: false }, account)).toBe(
      "instructor",
    );
  });

  it("konto instruktora zdezaktywowanego przez właściciela jest nieaktywne", () => {
    expect(instructorStandingOf({ active: false, stableOwnerId: null, arrangesSchedule: false }, account)).toBe(
      "inactive",
    );
  });
});

describe("roleBadgeLabel", () => {
  it("podpisuje instruktora, który nie jest właścicielem, jako „Instruktor”", () => {
    expect(roleBadgeLabel("instructor", "instructor")).toBe("Instruktor");
    expect(roleBadgeLabel("instructor", "inactive")).toBe("Instruktor");
  });

  it("zostawia etykietę roli dla właściciela", () => {
    expect(roleBadgeLabel("instructor", "owner")).toBe("Ośrodek");
    expect(roleBadgeLabel("instructor", null)).toBe("Ośrodek");
  });

  // #167 odwróciło to oczekiwanie: plakietka rodzaju konta nie występuje u konta osoby (dotąd „Jeździec”).
  it("konto osoby nie ma pigułki", () => {
    expect(roleBadgeLabel("rider", null)).toBeNull();
  });
});

describe("instruktor z uprawnieniem do układania grafiku", () => {
  const account = "99999999-9999-9999-9999-999999999999";
  const owner = "11111111-1111-1111-1111-111111111111";

  it("aktywny instruktor z uprawnieniem ma osobny stan konta", () => {
    expect(instructorStandingOf({ active: true, stableOwnerId: owner, arrangesSchedule: true }, account)).toBe(
      "arranging-instructor",
    );
    expect(instructorStandingOf({ active: true, stableOwnerId: owner, arrangesSchedule: false }, account)).toBe(
      "instructor",
    );
  });

  it("właściciel zostaje właścicielem, nieaktywny — nieaktywnym, niezależnie od znacznika", () => {
    expect(instructorStandingOf({ active: true, stableOwnerId: account, arrangesSchedule: true }, account)).toBe(
      "owner",
    );
    expect(instructorStandingOf({ active: false, stableOwnerId: null, arrangesSchedule: true }, account)).toBe(
      "inactive",
    );
  });

  it("strona startowa to nadal „Moje sloty”, a pigułka — „Instruktor”", () => {
    expect(homeRouteForAccount("instructor", "arranging-instructor")).toBe("/instruktor");
    expect(roleBadgeLabel("instructor", "arranging-instructor")).toBe("Instruktor");
  });

  it("wchodzi na stronę grafiku w swojej przestrzeni i na „Moje sloty”", () => {
    expect(instructorRedirect("/instruktor/grafik", "arranging-instructor")).toBeNull();
    expect(instructorRedirect("/instruktor", "arranging-instructor")).toBeNull();
  });

  it("instruktora bez uprawnienia strona grafiku przenosi do „Moje sloty”", () => {
    expect(instructorRedirect("/instruktor/grafik", "instructor")).toBe("/instruktor");
  });

  it("przestrzeń ośrodka — także jej grafik — zostaje przy właścicielu", () => {
    for (const pathname of [
      "/osrodek",
      "/osrodek/grafik",
      "/osrodek/konie",
      "/osrodek/zapisy",
      "/osrodek/statystyki",
      "/osrodek/instruktorzy",
    ]) {
      expect(instructorRedirect(pathname, "arranging-instructor")).toBe("/instruktor");
    }
    expect(instructorRedirect("/instruktor/grafik", "owner")).toBe("/osrodek");
  });

  it("zdezaktywowanego instruktora strona grafiku przenosi na Start", () => {
    expect(routeRedirect(DEACTIVATED, "/instruktor/grafik")).toBe("/jezdziec");
  });
});

describe("instructorTabs", () => {
  it("instruktor z uprawnieniem ma zakładki „Moje sloty”, „Zapisy do przyjęcia”, „Grafik” i „Podsumowanie miesiąca”", () => {
    expect(instructorTabs("arranging-instructor")).toEqual([
      { href: "/instruktor", label: "Moje sloty" },
      { href: "/instruktor/zapisy-do-przyjecia", label: "Zapisy do przyjęcia" },
      { href: "/instruktor/grafik", label: "Grafik" },
      { href: "/instruktor/podsumowanie", label: "Podsumowanie miesiąca" },
    ]);
  });

  it("instruktor bez uprawnienia ma zakładki „Moje sloty”, „Zapisy do przyjęcia” i „Podsumowanie miesiąca”, bez „Grafik”", () => {
    expect(instructorTabs("instructor")).toEqual([
      { href: "/instruktor", label: "Moje sloty" },
      { href: "/instruktor/zapisy-do-przyjecia", label: "Zapisy do przyjęcia" },
      { href: "/instruktor/podsumowanie", label: "Podsumowanie miesiąca" },
    ]);
  });

  // #128: liczba zapisów, które czekają na decyzję instruktora, siedzi na jego „Zapisach do przyjęcia”.
  it("liczba zapisów do przyjęcia trafia na plakietkę „Zapisów do przyjęcia”, inne zakładki jej nie mają", () => {
    const tabs = instructorTabs("instructor", 3);
    expect(tabs.map((tab) => [tab.label, tab.badge])).toEqual([
      ["Moje sloty", undefined],
      ["Zapisy do przyjęcia", 3],
      ["Podsumowanie miesiąca", undefined],
    ]);
    expect(instructorTabs("arranging-instructor", 0).find((tab) => tab.badge !== undefined)?.badge).toBe(0);
  });

  it("pozostałe stany nie mają zakładek instruktora", () => {
    expect(instructorTabs("owner")).toEqual([]);
    expect(instructorTabs("inactive")).toEqual([]);
    expect(instructorTabs("none")).toEqual([]);
    expect(instructorTabs(null)).toEqual([]);
  });
});

describe("instructorRedirect — Podsumowanie miesiąca instruktora", () => {
  it("wpuszcza instruktora z kontem, z uprawnieniem i bez", () => {
    expect(instructorRedirect("/instruktor/podsumowanie", "instructor")).toBeNull();
    expect(instructorRedirect("/instruktor/podsumowanie", "arranging-instructor")).toBeNull();
  });

  it("właściciela przenosi do przestrzeni ośrodka, zdezaktywowanego — na Start", () => {
    expect(instructorRedirect("/instruktor/podsumowanie", "owner")).toBe("/osrodek");
    expect(routeRedirect(DEACTIVATED, "/instruktor/podsumowanie")).toBe("/jezdziec");
    expect(instructorRedirect("/instruktor/podsumowanie", "none")).toBe("/osrodek/nowa-stadnina");
  });

  it("strona wymaga konta instruktora — jeźdźca strażnik tras przenosi do jego przestrzeni", () => {
    expect(isProtectedRoute("/instruktor/podsumowanie")).toBe(true);
    expect(routeRedirect(RIDER, "/instruktor/podsumowanie")).toBe("/jezdziec");
  });
});

describe("instructorRedirect — Zapisy do przyjęcia instruktora (#126)", () => {
  it("wpuszcza instruktora z kontem, z uprawnieniem do układania grafiku i bez", () => {
    expect(instructorRedirect("/instruktor/zapisy-do-przyjecia", "instructor")).toBeNull();
    expect(instructorRedirect("/instruktor/zapisy-do-przyjecia", "arranging-instructor")).toBeNull();
  });

  it("właściciela przenosi do przestrzeni ośrodka (ma tam własne „Zapisy do przyjęcia”), zdezaktywowanego — na Start", () => {
    expect(instructorRedirect("/instruktor/zapisy-do-przyjecia", "owner")).toBe("/osrodek");
    expect(routeRedirect(DEACTIVATED, "/instruktor/zapisy-do-przyjecia")).toBe("/jezdziec");
  });

  it("„Zapisy do przyjęcia” ośrodka zostają przy właścicielu — instruktora przenosi do „Moje sloty”", () => {
    expect(instructorRedirect("/osrodek/zapisy-do-przyjecia", "owner")).toBeNull();
    expect(instructorRedirect("/osrodek/zapisy-do-przyjecia", "instructor")).toBe("/instruktor");
  });
});

describe("instructorRedirect — Rozliczenia (#94)", () => {
  it("wpuszcza tylko właściciela; instruktora z uprawnieniem do układania grafiku i bez przenosi do „Moje sloty”", () => {
    expect(instructorRedirect("/osrodek/rozliczenia", "owner")).toBeNull();
    expect(instructorRedirect("/osrodek/rozliczenia", "instructor")).toBe("/instruktor");
    expect(instructorRedirect("/osrodek/rozliczenia", "arranging-instructor")).toBe("/instruktor");
    expect(routeRedirect(DEACTIVATED, "/osrodek/rozliczenia")).toBe("/jezdziec");
  });

  it("strona wymaga konta instruktora — jeźdźca strażnik tras przenosi do jego przestrzeni", () => {
    expect(isProtectedRoute("/osrodek/rozliczenia")).toBe(true);
    expect(routeRedirect(RIDER, "/osrodek/rozliczenia")).toBe("/jezdziec");
  });
});

describe("scheduleRouteFor", () => {
  it("właściciel układa grafik w przestrzeni ośrodka, instruktor z uprawnieniem — w swojej", () => {
    expect(scheduleRouteFor("owner")).toBe("/osrodek/grafik");
    expect(scheduleRouteFor("arranging-instructor")).toBe("/instruktor/grafik");
  });

  it("pozostali nie mają strony grafiku", () => {
    expect(scheduleRouteFor("instructor")).toBeNull();
    expect(scheduleRouteFor("inactive")).toBeNull();
    expect(scheduleRouteFor("none")).toBeNull();
    expect(scheduleRouteFor(null)).toBeNull();
  });
});

describe("scheduleCallerFor", () => {
  it("instruktor — z uprawnieniem, po jego utracie albo zdezaktywowany — dostaje komunikaty grafiku instruktora", () => {
    expect(scheduleCallerFor("arranging-instructor")).toBe("instructor");
    expect(scheduleCallerFor("instructor")).toBe("instructor");
    expect(scheduleCallerFor("inactive")).toBe("instructor");
  });

  it("właściciel i pozostałe konta dostają komunikaty właściciela", () => {
    expect(scheduleCallerFor("owner")).toBe("owner");
    expect(scheduleCallerFor("none")).toBe("owner");
    expect(scheduleCallerFor(null)).toBe("owner");
  });
});

describe("stableSections", () => {
  it("właściciel ma panel i sześć sekcji ośrodka w kolejności nawigacji", () => {
    expect(stableSections("owner")).toEqual([
      { href: "/osrodek", label: "Panel", icon: "panel" },
      { href: "/osrodek/grafik", label: "Grafik", icon: "schedule" },
      { href: "/osrodek/zapisy", label: "Zapisy", icon: "bookings" },
      // #124: zapisy oczekujące czekają na decyzję ośrodka; w dolnym pasku krótko.
      {
        href: "/osrodek/zapisy-do-przyjecia",
        label: "Zapisy do przyjęcia",
        shortLabel: "Przyjęcia",
        icon: "pending-bookings",
      },
      { href: "/osrodek/konie", label: "Konie", icon: "horses" },
      { href: "/osrodek/instruktorzy", label: "Instruktorzy", icon: "instructors" },
      { href: "/osrodek/statystyki", label: "Statystyki", icon: "stats" },
    ]);
  });

  it("pozostałe konta nie mają sekcji ośrodka", () => {
    expect(stableSections("arranging-instructor")).toEqual([]);
    expect(stableSections("instructor")).toEqual([]);
    expect(stableSections("inactive")).toEqual([]);
    expect(stableSections("none")).toEqual([]);
    expect(stableSections(null)).toEqual([]);
  });
});

describe("currentSection", () => {
  const sections = stableSections("owner");

  it("na stronie sekcji bieżąca jest ta sekcja, także z ukośnikiem na końcu", () => {
    expect(currentSection("/osrodek/zapisy", sections)).toBe("/osrodek/zapisy");
    expect(currentSection("/osrodek/zapisy/", sections)).toBe("/osrodek/zapisy");
  });

  it("na panelu bieżący jest panel, a nie sekcja leżąca pod nim", () => {
    expect(currentSection("/osrodek", sections)).toBe("/osrodek");
    expect(currentSection("/osrodek/", sections)).toBe("/osrodek");
  });

  it("adres tylko podobny do sekcji zaznacza panel, nie sekcję", () => {
    expect(currentSection("/osrodek/zapisyx", sections)).toBe("/osrodek");
  });

  it("strona spoza sekcji nie zaznacza niczego", () => {
    expect(currentSection("/", sections)).toBeNull();
  });
});

describe("stableTabBarSections", () => {
  it("właściciel ma dolny pasek na panelu i stronach sekcji ośrodka", () => {
    expect(stableTabBarSections("owner", "/osrodek")).toHaveLength(7);
    expect(stableTabBarSections("owner", "/osrodek/konie")).toHaveLength(7);
  });

  it("liczba zapisów do przyjęcia trafia na plakietkę „Zapisów do przyjęcia” w pasku", () => {
    const sections = stableTabBarSections("owner", "/osrodek/konie", 12);
    expect(
      sections.filter((section) => section.badge !== undefined).map((section) => [section.href, section.badge]),
    ).toEqual([["/osrodek/zapisy-do-przyjecia", 12]]);
    expect(stableTabBarSections("owner", "/osrodek").every((section) => section.badge === undefined)).toBe(true);
  });

  it("na stronie „Zapisy do przyjęcia” pasek zaznacza tę sekcję, a nie „Zapisy”", () => {
    const sections = stableTabBarSections("owner", "/osrodek/zapisy-do-przyjecia");
    expect(currentSection("/osrodek/zapisy-do-przyjecia", sections)).toBe("/osrodek/zapisy-do-przyjecia");
  });

  it("na stronie głównej i innych stronach spoza ośrodka pasek się nie pokazuje", () => {
    expect(stableTabBarSections("owner", "/")).toEqual([]);
    expect(stableTabBarSections("owner", "/stadniny")).toEqual([]);
  });

  it("inne konta nie mają dolnego paska także w przestrzeni ośrodka", () => {
    expect(stableTabBarSections("instructor", "/osrodek")).toEqual([]);
    expect(stableTabBarSections(null, "/osrodek")).toEqual([]);
  });
});

describe("pendingBookingsRouteFor", () => {
  it("instruktor z kontem wraca na swoje „Zapisy do przyjęcia” — z uprawnieniem do układania grafiku i bez", () => {
    expect(pendingBookingsRouteFor("instructor")).toBe("/instruktor/zapisy-do-przyjecia");
    expect(pendingBookingsRouteFor("arranging-instructor")).toBe("/instruktor/zapisy-do-przyjecia");
  });

  it("właściciel i pozostałe konta — „Zapisy do przyjęcia” ośrodka", () => {
    expect(pendingBookingsRouteFor("owner")).toBe("/osrodek/zapisy-do-przyjecia");
    expect(pendingBookingsRouteFor("inactive")).toBe("/osrodek/zapisy-do-przyjecia");
    expect(pendingBookingsRouteFor("none")).toBe("/osrodek/zapisy-do-przyjecia");
    expect(pendingBookingsRouteFor(null)).toBe("/osrodek/zapisy-do-przyjecia");
  });
});

describe("stableViewerOf", () => {
  it("właściciel ogląda zapisy jako ośrodek, instruktor z kontem — jako instruktor; pozostałe konta — wcale", () => {
    expect(stableViewerOf("owner")).toBe("owner");
    expect(stableViewerOf("instructor")).toBe("instructor");
    expect(stableViewerOf("arranging-instructor")).toBe("instructor");
    expect(stableViewerOf("inactive")).toBeNull();
    expect(stableViewerOf("none")).toBeNull();
    expect(stableViewerOf(null)).toBeNull();
  });
});
