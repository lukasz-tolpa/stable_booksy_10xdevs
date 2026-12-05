import { describe, expect, it } from "vitest";
import {
  LINK_UNKNOWN,
  accountBadge,
  accountStateOf,
  homeRouteOf,
  isProtectedRoute,
  pendingBookingsRouteFor,
  routeRedirect,
  scheduleCallerFor,
  scheduleHomeRoute,
  scheduleRouteFor,
  spaceHomeRoute,
  spaceTabs,
  spacesOf,
  stableTabBarSections,
  stableViewerOf,
  type InstructorLink,
} from "@/lib/auth/account";

// Oracle: zadanie #164 (spec #162, ADR-0007) — „Jeżdżę” ma konto osoby, „Uczę” konto powiązane z aktywnym
// instruktorem niezależnie od rodzaju konta, „Ośrodek” właściciel; zachowanie dzisiejszych kont bez zmian.
// Stany buduje ta sama funkcja co middleware: rodzaj konta z profilu i powiązanie tak, jak oddaje je baza.
const ACCOUNT = "99999999-9999-9999-9999-999999999999";
const STABLE_OWNER = "11111111-1111-1111-1111-111111111111";

const LINKS = {
  none: null,
  inactive: { active: false, stableOwnerId: null, arrangesSchedule: false },
  teaching: { active: true, stableOwnerId: STABLE_OWNER, arrangesSchedule: false },
  arranging: { active: true, stableOwnerId: STABLE_OWNER, arrangesSchedule: true },
  owner: { active: true, stableOwnerId: ACCOUNT, arrangesSchedule: false },
} satisfies Record<string, InstructorLink | null>;

type Link = keyof typeof LINKS;

/** Konto osoby (rodzaj `rider`) z danym powiązaniem. */
const person = (link: Link) => accountStateOf("rider", LINKS[link], ACCOUNT);
/** Konto założone do prowadzenia ośrodka (rodzaj `instructor`) z danym powiązaniem. */
const founded = (link: Link) => accountStateOf("instructor", LINKS[link], ACCOUNT);

describe("spacesOf — przestrzenie konta", () => {
  it.each([
    ["konto osoby bez powiązania (jeździec)", person("none"), ["riding"]],
    ["konto osoby powiązane z aktywnym instruktorem", person("teaching"), ["riding", "teaching"]],
    ["konto osoby z uprawnieniem do układania grafiku", person("arranging"), ["riding", "teaching"]],
    ["konto osoby powiązane z nieaktywnym instruktorem", person("inactive"), ["riding"]],
    ["konto do prowadzenia ośrodka przed założeniem ośrodka", founded("none"), []],
    ["właściciel", founded("owner"), ["stable"]],
    ["dzisiejsze konto instruktora", founded("teaching"), ["teaching"]],
    ["dzisiejsze konto instruktora z uprawnieniem do układania grafiku", founded("arranging"), ["teaching"]],
    ["dzisiejsze konto instruktora zdezaktywowanego", founded("inactive"), []],
  ])("%s", (_name, account, spaces) => {
    expect(spacesOf(account)).toEqual(spaces);
  });

  it("konto osoby, które byłoby właścicielem (dziś nie do utworzenia), ma „Jeżdżę” i „Ośrodek”", () => {
    expect(spacesOf(person("owner"))).toEqual(["riding", "stable"]);
  });

  it("bez ustalonego stanu konta nie ma żadnej przestrzeni", () => {
    expect(spacesOf(null)).toEqual([]);
  });
});

// Oracle: spec #162 „Stan konta i przestrzenie” — ekrany startowe: Start w „Jeżdżę”, Moje sloty w „Uczę”; konto po obu
// stronach zaczyna w „Jeżdżę”. Dzisiejsze konta — jak dotąd (#72, #73): właściciel w przestrzeni ośrodka, instruktor
// na „Moich slotach”, konto bez ośrodka na zakładaniu ośrodka, zdezaktywowany na ekranie nieaktywnego konta.
describe("homeRouteOf — strona startowa konta", () => {
  it.each([
    ["jeździec — Start", person("none"), "/jezdziec"],
    ["konto osoby powiązane z aktywnym instruktorem — Start w „Jeżdżę”", person("teaching"), "/jezdziec"],
    ["konto osoby z uprawnieniem do układania grafiku — Start w „Jeżdżę”", person("arranging"), "/jezdziec"],
    ["konto osoby powiązane z nieaktywnym instruktorem — Start", person("inactive"), "/jezdziec"],
    [
      "konto do prowadzenia ośrodka przed założeniem ośrodka — zakładanie ośrodka",
      founded("none"),
      "/osrodek/nowa-stadnina",
    ],
    ["właściciel — panel ośrodka", founded("owner"), "/osrodek"],
    ["dzisiejsze konto instruktora — „Moje sloty”", founded("teaching"), "/instruktor"],
    ["dzisiejsze konto instruktora z uprawnieniem — „Moje sloty”", founded("arranging"), "/instruktor"],
    [
      "dzisiejsze konto instruktora zdezaktywowanego — ekran nieaktywnego konta",
      founded("inactive"),
      "/instruktor/konto-nieaktywne",
    ],
  ])("%s", (_name, account, home) => {
    expect(homeRouteOf(account)).toBe(home);
  });

  it("każda przestrzeń ma swój ekran startowy: Start, „Moje sloty”, panel ośrodka", () => {
    expect(spaceHomeRoute("riding")).toBe("/jezdziec");
    expect(spaceHomeRoute("teaching")).toBe("/instruktor");
    expect(spaceHomeRoute("stable")).toBe("/osrodek");
  });
});

describe("isProtectedRoute — trasy wymagające sesji", () => {
  it("chroni przestrzenie konta, „Powiadomienia” i stary adres panelu — także trasy zagnieżdżone i z ukośnikiem na końcu", () => {
    for (const pathname of [
      "/jezdziec",
      "/jezdziec/osrodki/12/rezerwacja",
      "/instruktor",
      "/instruktor/podsumowanie",
      "/osrodek",
      "/osrodek/",
      "/osrodek/nowa-stadnina",
      "/osrodek/rozliczenia/33333333-3333-3333-3333-333333333333/pdf",
      "/powiadomienia",
      "/dashboard",
    ]) {
      expect(isProtectedRoute(pathname), pathname).toBe(true);
    }
  });

  it("przepuszcza trasy publiczne i ścieżki, które tylko zaczynają się tym samym ciągiem znaków", () => {
    for (const pathname of [
      "/",
      "/auth/signin",
      "/auth/signup",
      "/osrodekxyz",
      "/jezdziec-cennik",
      "/instruktorzy",
      "/dashboards",
    ]) {
      expect(isProtectedRoute(pathname), pathname).toBe(false);
    }
  });
});

// Oracle: zadanie #164 — konto wchodzi na trasy swoich przestrzeni; spec #162 historyjka 18 — osoba bez „Uczę” spod
// jej adresu trafia do „Jeżdżę”. Dzisiejsze konta jak dotąd: #72 (instruktor poza przestrzenią ośrodka), #73
// (zdezaktywowany tylko na ekranie nieaktywnego konta), #79 (grafik instruktora tylko z uprawnieniem), #129
// („Powiadomienia” wspólne). `null` — konto zostaje na trasie.
describe("routeRedirect — straże tras", () => {
  const RIDING = ["/jezdziec", "/jezdziec/zapisy", "/jezdziec/osrodki/5"];
  const TEACHING = ["/instruktor", "/instruktor/zapisy-do-przyjecia", "/instruktor/podsumowanie"];
  const TEACHING_SCHEDULE = "/instruktor/grafik";
  const INACTIVE_SCREEN = "/instruktor/konto-nieaktywne";
  const STABLE = ["/osrodek", "/osrodek/grafik", "/osrodek/zapisy-do-przyjecia", "/osrodek/rozliczenia"];
  const STABLE_SETUP = "/osrodek/nowa-stadnina";
  const NOTIFICATIONS = "/powiadomienia";
  const LEGACY = "/dashboard";
  const EVERY = [
    ...RIDING,
    ...TEACHING,
    TEACHING_SCHEDULE,
    INACTIVE_SCREEN,
    ...STABLE,
    STABLE_SETUP,
    NOTIFICATIONS,
    LEGACY,
  ];

  /** Oczekiwanie: konto zostaje na trasach `stays`, z każdej innej chronionej trafia pod adres z `elsewhere`. */
  function expectGuards(
    account: ReturnType<typeof person>,
    stays: readonly string[],
    elsewhere: (pathname: string) => string,
  ) {
    for (const pathname of EVERY) {
      expect(routeRedirect(account, pathname), pathname).toBe(stays.includes(pathname) ? null : elsewhere(pathname));
    }
  }

  it("jeździec zostaje w „Jeżdżę” i na „Powiadomieniach”; spod adresów „Uczę” i „Ośrodka” trafia na Start", () => {
    expectGuards(person("none"), [...RIDING, NOTIFICATIONS], () => "/jezdziec");
  });

  it("konto osoby powiązane z aktywnym instruktorem wchodzi do „Jeżdżę” i do „Uczę”, bez grafiku", () => {
    expectGuards(person("teaching"), [...RIDING, ...TEACHING, NOTIFICATIONS], (pathname) =>
      pathname === TEACHING_SCHEDULE || pathname === INACTIVE_SCREEN ? "/instruktor" : "/jezdziec",
    );
  });

  it("konto osoby z uprawnieniem do układania grafiku wchodzi także na grafik w „Uczę”", () => {
    expectGuards(person("arranging"), [...RIDING, ...TEACHING, TEACHING_SCHEDULE, NOTIFICATIONS], (pathname) =>
      pathname === INACTIVE_SCREEN ? "/instruktor" : "/jezdziec",
    );
  });

  it("konto osoby powiązane z nieaktywnym instruktorem nie ma „Uczę”: spod jej adresów trafia na Start", () => {
    expectGuards(person("inactive"), [...RIDING, NOTIFICATIONS], () => "/jezdziec");
  });

  it("konto osoby, które byłoby właścicielem, wchodzi do „Jeżdżę” i do „Ośrodka”, bez zakładania ośrodka", () => {
    expectGuards(person("owner"), [...RIDING, ...STABLE, NOTIFICATIONS], (pathname) =>
      pathname === STABLE_SETUP ? "/osrodek" : "/jezdziec",
    );
  });

  it("konto do prowadzenia ośrodka przed założeniem ośrodka nie wychodzi poza zakładanie ośrodka", () => {
    expectGuards(founded("none"), [STABLE_SETUP], () => "/osrodek/nowa-stadnina");
  });

  it("właściciel zostaje w „Ośrodku” i na „Powiadomieniach”; skądinąd trafia do panelu", () => {
    expectGuards(founded("owner"), [...STABLE, NOTIFICATIONS], () => "/osrodek");
  });

  it("dzisiejsze konto instruktora zostaje w „Uczę” bez grafiku; skądinąd trafia na „Moje sloty”", () => {
    expectGuards(founded("teaching"), [...TEACHING, NOTIFICATIONS], () => "/instruktor");
  });

  it("dzisiejsze konto instruktora z uprawnieniem wchodzi także na grafik w „Uczę”", () => {
    expectGuards(founded("arranging"), [...TEACHING, TEACHING_SCHEDULE, NOTIFICATIONS], () => "/instruktor");
  });

  it("dzisiejsze konto instruktora zdezaktywowanego widzi wyłącznie ekran nieaktywnego konta", () => {
    expectGuards(founded("inactive"), [INACTIVE_SCREEN], () => "/instruktor/konto-nieaktywne");
  });
});

// Oracle: spec #162 historyjki 12–15 — „Jeżdżę”: Start, Moje zapisy z liczbą nadchodzących, Podsumowanie miesiąca,
// u pensjonariusza także Moje konie i Zajętość placów; „Uczę”: Moje sloty, Zapisy do przyjęcia z liczbą,
// Podsumowanie miesiąca, z uprawnieniem do układania grafiku także Grafik. „Ośrodek” — sekcje właściciela (#83, #124).
describe("spaceTabs — zakładki przestrzeni", () => {
  const START = { href: "/jezdziec", label: "Start i ośrodki", shortLabel: "Start", icon: "start" };
  const MY_BOOKINGS = { href: "/jezdziec/zapisy", label: "Moje zapisy", shortLabel: "Zapisy", icon: "my-bookings" };
  const MY_HORSES = { href: "/jezdziec/konie", label: "Moje konie", shortLabel: "Konie", icon: "horses" };
  const PLACES = { href: "/jezdziec/zajetosc-placow", label: "Zajętość placów", shortLabel: "Place", icon: "places" };
  const RIDER_MONTH = {
    href: "/jezdziec/podsumowanie",
    label: "Podsumowanie miesiąca",
    shortLabel: "Miesiąc",
    icon: "month",
  };

  const MY_SLOTS = { href: "/instruktor", label: "Moje sloty" };
  const PENDING = { href: "/instruktor/zapisy-do-przyjecia", label: "Zapisy do przyjęcia" };
  const SCHEDULE = { href: "/instruktor/grafik", label: "Grafik" };
  const TEACHING_MONTH = { href: "/instruktor/podsumowanie", label: "Podsumowanie miesiąca" };

  describe("„Jeżdżę”", () => {
    it("jeździec ma Start, Moje zapisy i Podsumowanie miesiąca", () => {
      expect(spaceTabs(person("none"), "riding")).toEqual([START, MY_BOOKINGS, RIDER_MONTH]);
    });

    it("pensjonariusz ma także Moje konie i Zajętość placów", () => {
      expect(spaceTabs(person("none"), "riding", { boarder: true, seesPlaceOccupancy: true })).toEqual([
        START,
        MY_BOOKINGS,
        MY_HORSES,
        PLACES,
        RIDER_MONTH,
      ]);
    });

    it("pensjonariusz, którego koń nie stoi dziś w żadnym ośrodku, ma Moje konie bez Zajętości placów", () => {
      expect(spaceTabs(person("none"), "riding", { boarder: true })).toEqual([
        START,
        MY_BOOKINGS,
        MY_HORSES,
        RIDER_MONTH,
      ]);
    });

    it("liczba nadchodzących zapisów stoi przy Moich zapisach, także zero; nie podana — bez liczby", () => {
      expect(spaceTabs(person("none"), "riding", { upcomingCount: 2 })).toEqual([
        START,
        { ...MY_BOOKINGS, badge: 2 },
        RIDER_MONTH,
      ]);
      expect(spaceTabs(person("none"), "riding", { upcomingCount: 0 })).toEqual([
        START,
        { ...MY_BOOKINGS, badge: 0 },
        RIDER_MONTH,
      ]);
      expect(spaceTabs(person("none"), "riding").every((tab) => tab.badge === undefined)).toBe(true);
    });

    it("te same zakładki ma każde konto osoby, niezależnie od powiązania z instruktorem", () => {
      for (const link of ["teaching", "arranging", "inactive", "owner"] as const) {
        expect(spaceTabs(person(link), "riding"), link).toEqual([START, MY_BOOKINGS, RIDER_MONTH]);
      }
    });

    it("konto założone do prowadzenia ośrodka nie ma zakładek „Jeżdżę”", () => {
      for (const link of ["none", "owner", "teaching", "arranging", "inactive"] as const) {
        expect(spaceTabs(founded(link), "riding"), link).toEqual([]);
      }
    });
  });

  describe("„Uczę”", () => {
    it("konto powiązane z aktywnym instruktorem ma Moje sloty, Zapisy do przyjęcia i Podsumowanie miesiąca — konto osoby i dzisiejsze konto instruktora", () => {
      expect(spaceTabs(person("teaching"), "teaching")).toEqual([MY_SLOTS, PENDING, TEACHING_MONTH]);
      expect(spaceTabs(founded("teaching"), "teaching")).toEqual([MY_SLOTS, PENDING, TEACHING_MONTH]);
    });

    it("z uprawnieniem do układania grafiku dochodzi Grafik, przed Podsumowaniem miesiąca", () => {
      expect(spaceTabs(person("arranging"), "teaching")).toEqual([MY_SLOTS, PENDING, SCHEDULE, TEACHING_MONTH]);
      expect(spaceTabs(founded("arranging"), "teaching")).toEqual([MY_SLOTS, PENDING, SCHEDULE, TEACHING_MONTH]);
    });

    it("liczba zapisów do przyjęcia stoi przy Zapisach do przyjęcia, także zero; nie wczytana — bez liczby", () => {
      expect(spaceTabs(person("teaching"), "teaching", { pendingCount: 3 })).toEqual([
        MY_SLOTS,
        { ...PENDING, badge: 3 },
        TEACHING_MONTH,
      ]);
      expect(spaceTabs(person("arranging"), "teaching", { pendingCount: 0 })).toEqual([
        MY_SLOTS,
        { ...PENDING, badge: 0 },
        SCHEDULE,
        TEACHING_MONTH,
      ]);
      expect(spaceTabs(person("teaching"), "teaching", { pendingCount: null })).toEqual([
        MY_SLOTS,
        PENDING,
        TEACHING_MONTH,
      ]);
    });

    it("konto bez aktywnego powiązania i właściciel nie mają zakładek „Uczę”", () => {
      for (const account of [
        person("none"),
        person("inactive"),
        person("owner"),
        founded("none"),
        founded("inactive"),
        founded("owner"),
        null,
      ]) {
        expect(spaceTabs(account, "teaching")).toEqual([]);
      }
    });
  });

  describe("„Ośrodek”", () => {
    it("właściciel ma panel i sześć sekcji ośrodka, z liczbą przy Zapisach do przyjęcia", () => {
      expect(spaceTabs(founded("owner"), "stable", { pendingCount: 4 })).toEqual([
        { href: "/osrodek", label: "Panel", icon: "panel" },
        { href: "/osrodek/grafik", label: "Grafik", icon: "schedule" },
        { href: "/osrodek/zapisy", label: "Zapisy", icon: "bookings" },
        {
          href: "/osrodek/zapisy-do-przyjecia",
          label: "Zapisy do przyjęcia",
          shortLabel: "Przyjęcia",
          icon: "pending-bookings",
          badge: 4,
        },
        { href: "/osrodek/konie", label: "Konie", icon: "horses" },
        { href: "/osrodek/instruktorzy", label: "Instruktorzy", icon: "instructors" },
        { href: "/osrodek/statystyki", label: "Statystyki", icon: "stats" },
      ]);
    });

    it("konto, które nie jest właścicielem, nie ma sekcji ośrodka", () => {
      for (const account of [
        person("none"),
        person("teaching"),
        person("arranging"),
        person("inactive"),
        founded("none"),
        founded("teaching"),
        founded("arranging"),
        founded("inactive"),
        null,
      ]) {
        expect(spaceTabs(account, "stable")).toEqual([]);
      }
    });
  });
});

// Oracle: #79 — grafik układa właściciel w „Ośrodku” i instruktor z uprawnieniem w „Uczę”; zadanie #164 — to samo ma
// konto osoby z takim powiązaniem. Komunikaty grafiku instruktora dostaje każde konto powiązane z instruktorem, który
// nie jest właścicielem (także po utracie uprawnienia i po dezaktywacji).
describe("grafik konta", () => {
  it("strona grafiku: właściciel w „Ośrodku”, instruktor z uprawnieniem w „Uczę” — niezależnie od rodzaju konta", () => {
    expect(scheduleRouteFor(person("arranging"))).toBe("/instruktor/grafik");
    expect(scheduleRouteFor(founded("arranging"))).toBe("/instruktor/grafik");
    expect(scheduleRouteFor(person("owner"))).toBe("/osrodek/grafik");
    expect(scheduleRouteFor(founded("owner"))).toBe("/osrodek/grafik");
  });

  it("konto bez uprawnienia, bez aktywnego powiązania i jeździec nie mają strony grafiku", () => {
    for (const account of [person("none"), person("teaching"), person("inactive"), founded("teaching"), null]) {
      expect(scheduleRouteFor(account)).toBeNull();
    }
  });

  it("komunikaty grafiku: konto osoby powiązane z instruktorem dostaje komunikaty instruktora, jeździec — właściciela", () => {
    expect(scheduleCallerFor(person("teaching"))).toBe("instructor");
    expect(scheduleCallerFor(person("arranging"))).toBe("instructor");
    expect(scheduleCallerFor(person("inactive"))).toBe("instructor");
    expect(scheduleCallerFor(person("none"))).toBe("owner");
    expect(scheduleCallerFor(person("owner"))).toBe("owner");
  });

  it("bez strony grafiku konto wraca na ekran startowy przestrzeni, w której grafik się układa: „Moje sloty” także u konta osoby", () => {
    expect(scheduleHomeRoute(person("teaching"))).toBe("/instruktor");
    expect(scheduleHomeRoute(person("arranging"))).toBe("/instruktor");
    expect(scheduleHomeRoute(founded("teaching"))).toBe("/instruktor");
    expect(scheduleHomeRoute(founded("arranging"))).toBe("/instruktor");
    expect(scheduleHomeRoute(person("owner"))).toBe("/osrodek");
    expect(scheduleHomeRoute(founded("owner"))).toBe("/osrodek");
  });

  it("konto bez „Uczę” i bez „Ośrodka” wraca na swoją stronę startową", () => {
    expect(scheduleHomeRoute(person("none"))).toBe("/jezdziec");
    expect(scheduleHomeRoute(person("inactive"))).toBe("/jezdziec");
    expect(scheduleHomeRoute(founded("none"))).toBe("/osrodek/nowa-stadnina");
    expect(scheduleHomeRoute(founded("inactive"))).toBe("/instruktor/konto-nieaktywne");
  });
});

// Oracle: #126 — instruktor z kontem decyduje o zapisach na swoje sloty na swojej stronie „Zapisy do przyjęcia”;
// zadanie #164 — konto osoby z aktywnym powiązaniem ma to samo co dzisiejsze konto instruktora.
describe("strona ośrodka, z której konto ogląda zapisy", () => {
  it("konto osoby powiązane z aktywnym instruktorem ogląda zapisy jako instruktor i wraca na swoje „Zapisy do przyjęcia”", () => {
    for (const account of [person("teaching"), person("arranging")]) {
      expect(stableViewerOf(account)).toBe("instructor");
      expect(pendingBookingsRouteFor(account)).toBe("/instruktor/zapisy-do-przyjecia");
    }
  });

  it("jeździec i konto osoby powiązane z nieaktywnym instruktorem nie oglądają zapisów ośrodka", () => {
    for (const account of [person("none"), person("inactive")]) {
      expect(stableViewerOf(account)).toBeNull();
      expect(pendingBookingsRouteFor(account)).toBe("/osrodek/zapisy-do-przyjecia");
    }
  });

  it("konto osoby, które byłoby właścicielem, ogląda zapisy jako ośrodek", () => {
    expect(stableViewerOf(person("owner"))).toBe("owner");
    expect(pendingBookingsRouteFor(person("owner"))).toBe("/osrodek/zapisy-do-przyjecia");
  });
});

describe("stableTabBarSections — dolny pasek „Ośrodka”", () => {
  it("konto bez „Ośrodka” nie ma dolnego paska, także konto osoby powiązane z instruktorem pod adresem ośrodka", () => {
    for (const account of [person("none"), person("teaching"), person("arranging"), person("inactive")]) {
      expect(stableTabBarSections(account, "/osrodek")).toEqual([]);
    }
  });

  it("właściciel ma pasek na stronach „Ośrodka”, z liczbą przy „Zapisach do przyjęcia”; poza nimi paska nie ma", () => {
    const sections = stableTabBarSections(person("owner"), "/osrodek/konie", 5);
    expect(sections.map((section) => section.label)).toEqual([
      "Panel",
      "Grafik",
      "Zapisy",
      "Zapisy do przyjęcia",
      "Konie",
      "Instruktorzy",
      "Statystyki",
    ]);
    expect(sections.filter((section) => section.badge !== undefined).map((section) => section.badge)).toEqual([5]);
    expect(stableTabBarSections(person("owner"), "/jezdziec")).toEqual([]);
  });
});

// Oracle: #72 — pigułka w górnym pasku aplikacji mówi, po której stronie ośrodka konto stoi: właściciel i konto
// przed założeniem ośrodka — „Ośrodek”, instruktor bez praw właściciela — „Instruktor”, jeździec — „Jeździec”.
// Górny pasek aplikacji to rama „Uczę” i „Ośrodka”, więc konto osoby, które tam wchodzi, ma pigułkę tej strony.
describe("accountBadge — pigułka konta w górnym pasku", () => {
  it.each([
    ["jeździec", person("none"), { role: "rider", label: "Jeździec" }],
    ["konto osoby powiązane z nieaktywnym instruktorem", person("inactive"), { role: "rider", label: "Jeździec" }],
    ["konto osoby powiązane z aktywnym instruktorem", person("teaching"), { role: "instructor", label: "Instruktor" }],
    [
      "konto osoby z uprawnieniem do układania grafiku",
      person("arranging"),
      { role: "instructor", label: "Instruktor" },
    ],
    ["konto osoby, które byłoby właścicielem", person("owner"), { role: "instructor", label: "Ośrodek" }],
    ["konto przed założeniem ośrodka", founded("none"), { role: "instructor", label: "Ośrodek" }],
    ["właściciel", founded("owner"), { role: "instructor", label: "Ośrodek" }],
    ["dzisiejsze konto instruktora", founded("teaching"), { role: "instructor", label: "Instruktor" }],
    ["dzisiejsze konto instruktora z uprawnieniem", founded("arranging"), { role: "instructor", label: "Instruktor" }],
    ["dzisiejsze konto instruktora zdezaktywowanego", founded("inactive"), { role: "instructor", label: "Instruktor" }],
  ])("%s", (_name, account, badge) => {
    expect(accountBadge(account)).toEqual(badge);
  });
});

// Oracle: zadanie #164 — powiązanie wczytuje się przy każdym żądaniu dla każdego konta, więc awaria tego odczytu
// dotyka teraz także jeźdźca. Zachowanie bez zmian: jeździec dalej jeździ (dotąd powiązania nie czytał), a konto
// do prowadzenia ośrodka dostaje prawdziwą przyczynę zamiast zepsutego widoku (jak dotąd w middleware).
describe("powiązania z instruktorem nie udało się wczytać", () => {
  const OUTAGE_SIGN_IN = `/auth/signin?error=${encodeURIComponent("Chwilowy problem z połączeniem. Spróbuj ponownie za chwilę.")}`;
  const personUnknown = accountStateOf("rider", LINK_UNKNOWN, ACCOUNT);
  const foundedUnknown = accountStateOf("instructor", LINK_UNKNOWN, ACCOUNT);

  it("konto osoby zostaje z samą „Jeżdżę”: zaczyna na Starcie, ma jej zakładki i pigułkę jeźdźca", () => {
    expect(spacesOf(personUnknown)).toEqual(["riding"]);
    expect(homeRouteOf(personUnknown)).toBe("/jezdziec");
    expect(spaceTabs(personUnknown, "riding").map((tab) => tab.label)).toEqual([
      "Start i ośrodki",
      "Moje zapisy",
      "Podsumowanie miesiąca",
    ]);
    expect(spaceTabs(personUnknown, "teaching")).toEqual([]);
    expect(accountBadge(personUnknown)).toEqual({ role: "rider", label: "Jeździec" });
  });

  it("konto osoby wchodzi na trasy „Jeżdżę” i „Powiadomienia”; z tras zależnych od powiązania trafia do logowania z komunikatem o awarii", () => {
    for (const pathname of ["/jezdziec", "/jezdziec/zapisy", "/jezdziec/osrodki/5", "/powiadomienia"]) {
      expect(routeRedirect(personUnknown, pathname), pathname).toBeNull();
    }
    for (const pathname of ["/instruktor", "/instruktor/grafik", "/osrodek", "/osrodek/nowa-stadnina"]) {
      expect(routeRedirect(personUnknown, pathname), pathname).toBe(OUTAGE_SIGN_IN);
    }
  });

  it("konto do prowadzenia ośrodka nie ma przestrzeni i z każdej chronionej trasy trafia do logowania z komunikatem o awarii", () => {
    expect(spacesOf(foundedUnknown)).toEqual([]);
    for (const pathname of [
      "/osrodek",
      "/osrodek/nowa-stadnina",
      "/instruktor",
      "/instruktor/konto-nieaktywne",
      "/jezdziec",
      "/powiadomienia",
      "/dashboard",
    ]) {
      expect(routeRedirect(foundedUnknown, pathname), pathname).toBe(OUTAGE_SIGN_IN);
    }
  });

  it("konto do prowadzenia ośrodka zachowuje pigułkę „Ośrodek” i „Mój panel” pod adresem ośrodka", () => {
    expect(accountBadge(foundedUnknown)).toEqual({ role: "instructor", label: "Ośrodek" });
    expect(homeRouteOf(foundedUnknown)).toBe("/osrodek");
  });

  it("nie daje strony grafiku ani strony ośrodka do oglądania zapisów", () => {
    for (const account of [personUnknown, foundedUnknown]) {
      expect(scheduleRouteFor(account)).toBeNull();
      expect(scheduleCallerFor(account)).toBe("owner");
      expect(stableViewerOf(account)).toBeNull();
    }
  });
});
