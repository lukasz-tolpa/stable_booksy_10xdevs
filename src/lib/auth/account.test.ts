import { describe, expect, it } from "vitest";
import {
  LINK_UNKNOWN,
  accountBadge,
  accountStateOf,
  enteredSpaceOf,
  frameSpaceOf,
  inAccountFrame,
  hasInactiveInstructor,
  homeRouteOf,
  inactiveInstructorNotice,
  isProtectedRoute,
  pendingBookingsRouteFor,
  rememberedSpaceOf,
  routeRedirect,
  scheduleCallerFor,
  scheduleHomeRoute,
  scheduleRouteFor,
  spaceHomeRoute,
  spaceSwitcherOf,
  spaceTabs,
  spacesOf,
  stableTabBarSections,
  stableViewerOf,
  waitingForStableHint,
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
    ["konto do prowadzenia ośrodka powiązane z nieaktywnym instruktorem", founded("inactive"), []],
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
// stronach zaczyna w „Jeżdżę”. Dzisiejsze konta — jak dotąd (#72): właściciel w przestrzeni ośrodka, instruktor
// na „Moich slotach”, konto bez ośrodka na zakładaniu ośrodka. Zadanie #170: ekranu „Konto nieaktywne” nie ma —
// konto do prowadzenia ośrodka, które ośrodka nie prowadzi, ma jeden ekran: zakładanie ośrodka.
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
      "konto do prowadzenia ośrodka powiązane z nieaktywnym instruktorem — zakładanie ośrodka",
      founded("inactive"),
      "/osrodek/nowa-stadnina",
    ],
  ])("%s", (_name, account, home) => {
    expect(homeRouteOf(account)).toBe(home);
  });

  it("każda przestrzeń ma swój ekran startowy: Start, „Moje sloty”, panel ośrodka", () => {
    expect(spaceHomeRoute("riding")).toBe("/jezdziec");
    expect(spaceHomeRoute("teaching")).toBe("/instruktor");
    expect(spaceHomeRoute("stable")).toBe("/osrodek");
  });

  // Oracle: zadanie #167 (historyjki 16–17 spec #162) — logowanie kieruje do zapamiętanej przestrzeni; bez niej albo
  // gdy konto jej (już) nie ma, do „Jeżdżę”, a gdy konto nie ma „Jeżdżę”, do tej, którą ma.
  describe("z zapamiętaną przestrzenią", () => {
    it("konto po obu stronach wraca do przestrzeni, której używało ostatnio", () => {
      expect(homeRouteOf(person("teaching"), "teaching")).toBe("/instruktor");
      expect(homeRouteOf(person("arranging"), "teaching")).toBe("/instruktor");
      expect(homeRouteOf(person("teaching"), "riding")).toBe("/jezdziec");
    });

    it("bez zapamiętanej przestrzeni konto po obu stronach zaczyna w „Jeżdżę”", () => {
      expect(homeRouteOf(person("teaching"), null)).toBe("/jezdziec");
      expect(homeRouteOf(person("teaching"))).toBe("/jezdziec");
    });

    it("zapamiętana przestrzeń, której konto już nie ma, nie blokuje wejścia: konto trafia do „Jeżdżę”", () => {
      expect(homeRouteOf(person("inactive"), "teaching")).toBe("/jezdziec");
      expect(homeRouteOf(person("none"), "teaching")).toBe("/jezdziec");
      expect(homeRouteOf(person("teaching"), "stable")).toBe("/jezdziec");
    });

    it("konto bez „Jeżdżę” trafia do przestrzeni, którą ma, cokolwiek zapamiętano", () => {
      expect(homeRouteOf(founded("teaching"), "riding")).toBe("/instruktor");
      expect(homeRouteOf(founded("teaching"), null)).toBe("/instruktor");
      expect(homeRouteOf(founded("owner"), "teaching")).toBe("/osrodek");
    });

    it("konto bez żadnej przestrzeni zostaje przy swoim jedynym ekranie", () => {
      expect(homeRouteOf(founded("none"), "riding")).toBe("/osrodek/nowa-stadnina");
      expect(homeRouteOf(founded("inactive"), "teaching")).toBe("/osrodek/nowa-stadnina");
    });
  });
});

// Oracle: zadanie #167 (historyjki 7–8 spec #162) — przełącznik „Jeżdżę | Uczę” widzi tylko konto z dwiema
// przestrzeniami; segment prowadzi na ekran startowy swojej przestrzeni (Start, Moje sloty).
describe("spaceSwitcherOf — przełącznik przestrzeni", () => {
  it("konto po obu stronach ma przełącznik „Jeżdżę | Uczę” z zaznaczoną bieżącą przestrzenią", () => {
    expect(spaceSwitcherOf(person("teaching"), "riding")).toEqual([
      { space: "riding", label: "Jeżdżę", href: "/jezdziec", current: true },
      { space: "teaching", label: "Uczę", href: "/instruktor", current: false },
    ]);
    expect(spaceSwitcherOf(person("arranging"), "teaching")).toEqual([
      { space: "riding", label: "Jeżdżę", href: "/jezdziec", current: false },
      { space: "teaching", label: "Uczę", href: "/instruktor", current: true },
    ]);
  });

  it("konto z jedną przestrzenią nie ma przełącznika", () => {
    for (const [account, space] of [
      [person("none"), "riding"],
      [person("inactive"), "riding"],
      [founded("teaching"), "teaching"],
      [founded("arranging"), "teaching"],
      [founded("owner"), "stable"],
    ] as const) {
      expect(spaceSwitcherOf(account, space)).toEqual([]);
    }
  });

  it("konto bez przestrzeni i konto o nieustalonym stanie nie mają przełącznika", () => {
    expect(spaceSwitcherOf(founded("none"), "stable")).toEqual([]);
    expect(spaceSwitcherOf(founded("inactive"), "teaching")).toEqual([]);
    expect(spaceSwitcherOf(null, "riding")).toEqual([]);
  });
});

// Oracle: zadanie #167 — ostatnio używana przestrzeń żyje w ciasteczku; jego wartość to nazwa przestrzeni zapisana
// przy wejściu. Ciasteczko jest po stronie przeglądarki, więc każda inna wartość znaczy „nic nie zapamiętano”.
describe("rememberedSpaceOf — zapamiętana przestrzeń z ciasteczka", () => {
  it("odczytuje przestrzeń zapisaną przy wejściu", () => {
    expect(rememberedSpaceOf("riding")).toBe("riding");
    expect(rememberedSpaceOf("teaching")).toBe("teaching");
    expect(rememberedSpaceOf("stable")).toBe("stable");
  });

  it("brak ciasteczka albo wartość, której aplikacja nie zapisała, to brak zapamiętanej przestrzeni", () => {
    for (const value of [undefined, null, "", "ucze", "TEACHING", " teaching", "riding,teaching"]) {
      expect(rememberedSpaceOf(value), String(value)).toBeNull();
    }
  });
});

// Oracle: zadanie #167 — „Wejście do przestrzeni zapamiętuje ją”. Wejściem jest trasa przestrzeni, którą konto ma;
// trasy wspólne („Powiadomienia”) i adres przestrzeni, której konto nie ma, niczego nie zapamiętują.
describe("enteredSpaceOf — przestrzeń, do której konto weszło", () => {
  it("trasa przestrzeni, którą konto ma, jest wejściem do niej", () => {
    expect(enteredSpaceOf(person("teaching"), "/jezdziec")).toBe("riding");
    expect(enteredSpaceOf(person("teaching"), "/jezdziec/osrodki/5")).toBe("riding");
    expect(enteredSpaceOf(person("teaching"), "/instruktor")).toBe("teaching");
    expect(enteredSpaceOf(person("arranging"), "/instruktor/grafik")).toBe("teaching");
    expect(enteredSpaceOf(founded("teaching"), "/instruktor/podsumowanie")).toBe("teaching");
    expect(enteredSpaceOf(founded("owner"), "/osrodek/konie")).toBe("stable");
  });

  it("trasa wspólna i trasa publiczna nie są wejściem do żadnej przestrzeni", () => {
    for (const pathname of ["/powiadomienia", "/", "/auth/signin", "/dashboard"]) {
      expect(enteredSpaceOf(person("teaching"), pathname), pathname).toBeNull();
    }
  });

  it("adres przestrzeni, której konto nie ma, niczego nie zapamiętuje", () => {
    expect(enteredSpaceOf(person("none"), "/instruktor")).toBeNull();
    expect(enteredSpaceOf(person("inactive"), "/instruktor/podsumowanie")).toBeNull();
    expect(enteredSpaceOf(person("teaching"), "/osrodek")).toBeNull();
    expect(enteredSpaceOf(founded("inactive"), "/instruktor")).toBeNull();
    expect(enteredSpaceOf(founded("none"), "/osrodek/nowa-stadnina")).toBeNull();
    expect(enteredSpaceOf(null, "/jezdziec")).toBeNull();
  });
});

// Oracle: zadanie #167 — rama pokazuje zakładki bieżącej przestrzeni. Strona przestrzeni stoi w jej ramie;
// „Powiadomienia” są wspólne, więc stoją w ramie przestrzeni używanej ostatnio (wariant A prototypu: ekrany wspólne
// stoją w ramie bieżącej), a bez niej tam, gdzie konto zaczyna: w „Jeżdżę” albo w przestrzeni, którą ma.
describe("frameSpaceOf — przestrzeń, w której ramie stoi strona", () => {
  it("strona przestrzeni stoi w jej ramie, cokolwiek zapamiętano", () => {
    expect(frameSpaceOf(person("teaching"), "/instruktor/podsumowanie", "riding")).toBe("teaching");
    expect(frameSpaceOf(person("teaching"), "/jezdziec/zapisy", "teaching")).toBe("riding");
    expect(frameSpaceOf(founded("owner"), "/osrodek/konie", null)).toBe("stable");
  });

  it("„Powiadomienia” konta po obu stronach stoją w ramie ostatnio używanej przestrzeni, bez niej — w „Jeżdżę”", () => {
    expect(frameSpaceOf(person("teaching"), "/powiadomienia", "teaching")).toBe("teaching");
    expect(frameSpaceOf(person("teaching"), "/powiadomienia", "riding")).toBe("riding");
    expect(frameSpaceOf(person("teaching"), "/powiadomienia", null)).toBe("riding");
  });

  it("„Powiadomienia” konta z jedną przestrzenią stoją w jej ramie", () => {
    expect(frameSpaceOf(person("none"), "/powiadomienia", "teaching")).toBe("riding");
    expect(frameSpaceOf(person("inactive"), "/powiadomienia", "teaching")).toBe("riding");
    expect(frameSpaceOf(founded("teaching"), "/powiadomienia", null)).toBe("teaching");
    expect(frameSpaceOf(founded("owner"), "/powiadomienia", "riding")).toBe("stable");
  });

  it("konto bez przestrzeni i konto o nieustalonym stanie nie mają ramy przestrzeni", () => {
    expect(frameSpaceOf(founded("none"), "/osrodek/nowa-stadnina", null)).toBeNull();
    expect(frameSpaceOf(founded("inactive"), "/osrodek/nowa-stadnina", "teaching")).toBeNull();
    expect(frameSpaceOf(null, "/powiadomienia", "riding")).toBeNull();
  });
});

// Oracle: zadania #167 i #173 — wspólne strony konta osoby stoją w ramie konta, właściciela — w górnym pasku.
describe("inAccountFrame — wspólna strona w ramie konta", () => {
  it.each([
    ["konto osoby", person("none"), "/powiadomienia", true],
    ["konto po obu stronach w „Uczę”", person("teaching"), "/konto", true],
    ["dzisiejsze konto instruktora", founded("teaching"), "/powiadomienia", true],
    ["właściciel", founded("owner"), "/konto", false],
    ["konto bez przestrzeni", founded("none"), "/konto", false],
    ["bez stanu konta", null, "/powiadomienia", false],
  ])("%s: %s → %s", (_name, account, pathname, expected) => {
    expect(inAccountFrame(account, pathname, "teaching")).toBe(expected);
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

// Oracle: zadanie #173 — strona „Konto” jest wspólna: menu konta prowadzi na nią z ramy konta osoby i z ramy
// właściciela; ekran potwierdzenia „Przestań uczyć” stoi pod nią.
describe("strona „Konto” — trasa wspólna", () => {
  const ACCOUNT_PAGES = ["/konto", "/konto/przestan-uczyc"];

  it("wymaga sesji", () => {
    for (const pathname of ACCOUNT_PAGES) {
      expect(isProtectedRoute(pathname), pathname).toBe(true);
    }
    expect(isProtectedRoute("/kontos")).toBe(false);
  });

  it("konto osoby (z „Uczę” i bez, także po dezaktywacji) i właściciel zostają na niej", () => {
    for (const account of [person("none"), person("teaching"), person("inactive"), founded("owner")]) {
      for (const pathname of ACCOUNT_PAGES) {
        expect(routeRedirect(account, pathname), pathname).toBeNull();
      }
    }
  });

  it("nie jest wejściem do żadnej przestrzeni: stoi w ramie ostatnio używanej", () => {
    expect(enteredSpaceOf(person("teaching"), "/konto")).toBeNull();
    expect(frameSpaceOf(person("teaching"), "/konto", "teaching")).toBe("teaching");
    expect(frameSpaceOf(founded("owner"), "/konto", null)).toBe("stable");
  });
});

// Oracle: zadanie #164 — konto wchodzi na trasy swoich przestrzeni; spec #162 historyjka 18 — osoba bez „Uczę” spod
// jej adresu trafia do „Jeżdżę”. Dzisiejsze konta jak dotąd: #72 (instruktor poza przestrzenią ośrodka), #79 (grafik
// instruktora tylko z uprawnieniem), #129 („Powiadomienia” wspólne). Zadanie #170: ekran „Konto nieaktywne” jest
// usunięty, a jego dawny adres prowadzi na Start. `null` — konto zostaje na trasie.
describe("routeRedirect — straże tras", () => {
  const RIDING = ["/jezdziec", "/jezdziec/zapisy", "/jezdziec/osrodki/5"];
  const TEACHING = ["/instruktor", "/instruktor/zapisy-do-przyjecia", "/instruktor/podsumowanie"];
  const TEACHING_SCHEDULE = "/instruktor/grafik";
  const FORMER_INACTIVE_SCREEN = "/instruktor/konto-nieaktywne";
  const STABLE = ["/osrodek", "/osrodek/grafik", "/osrodek/zapisy-do-przyjecia", "/osrodek/rozliczenia"];
  const STABLE_SETUP = "/osrodek/nowa-stadnina";
  const NOTIFICATIONS = "/powiadomienia";
  const LEGACY = "/dashboard";
  const EVERY = [
    ...RIDING,
    ...TEACHING,
    TEACHING_SCHEDULE,
    FORMER_INACTIVE_SCREEN,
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
      pathname === TEACHING_SCHEDULE ? "/instruktor" : "/jezdziec",
    );
  });

  it("konto osoby z uprawnieniem do układania grafiku wchodzi także na grafik w „Uczę”", () => {
    expectGuards(person("arranging"), [...RIDING, ...TEACHING, TEACHING_SCHEDULE, NOTIFICATIONS], () => "/jezdziec");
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

  it("konto do prowadzenia ośrodka powiązane z nieaktywnym instruktorem nie wychodzi poza zakładanie ośrodka", () => {
    expectGuards(founded("inactive"), [STABLE_SETUP], () => "/osrodek/nowa-stadnina");
  });

  // Oracle: zadanie #170 — „Ekran »Konto nieaktywne« jest usunięty, a jego dawny adres przekierowuje na Start”.
  // Start ma konto z „Jeżdżę”; konto bez niej trafia stamtąd tam, dokąd z każdego adresu, na który nie wchodzi.
  describe("dawny adres ekranu „Konto nieaktywne”", () => {
    it("prowadzi konto osoby na Start — zdezaktywowanego instruktora, jeźdźca i instruktora aktywnego", () => {
      for (const link of ["inactive", "none", "teaching", "arranging"] as const) {
        expect(routeRedirect(person(link), FORMER_INACTIVE_SCREEN), link).toBe("/jezdziec");
        expect(routeRedirect(person(link), `${FORMER_INACTIVE_SCREEN}/`), link).toBe("/jezdziec");
      }
    });

    it("prowadzi na Start także konto, które ostatnio używało „Uczę”", () => {
      expect(routeRedirect(person("inactive"), FORMER_INACTIVE_SCREEN, "teaching")).toBe("/jezdziec");
      expect(routeRedirect(person("teaching"), FORMER_INACTIVE_SCREEN, "teaching")).toBe("/jezdziec");
    });

    it("konto bez „Jeżdżę” trafia stamtąd na swoją stronę startową", () => {
      expect(routeRedirect(founded("owner"), FORMER_INACTIVE_SCREEN)).toBe("/osrodek");
      expect(routeRedirect(founded("teaching"), FORMER_INACTIVE_SCREEN)).toBe("/instruktor");
      expect(routeRedirect(founded("none"), FORMER_INACTIVE_SCREEN)).toBe("/osrodek/nowa-stadnina");
      expect(routeRedirect(founded("inactive"), FORMER_INACTIVE_SCREEN)).toBe("/osrodek/nowa-stadnina");
    });

    it("wymaga sesji jak każdy adres „Uczę” i niczego nie zapamiętuje", () => {
      expect(isProtectedRoute(FORMER_INACTIVE_SCREEN)).toBe(true);
      expect(enteredSpaceOf(person("inactive"), FORMER_INACTIVE_SCREEN)).toBeNull();
    });
  });

  // Oracle: zadanie #167 — spod adresu przestrzeni, której konto nie ma, i ze starego adresu panelu konto trafia na
  // swoją stronę startową, czyli do ostatnio używanej przestrzeni; zapamiętana przestrzeń niczego nie otwiera.
  describe("z zapamiętaną przestrzenią", () => {
    it("konto po obu stronach trafia spod cudzej przestrzeni i ze starego adresu panelu do ostatnio używanej", () => {
      for (const pathname of [...STABLE, STABLE_SETUP, LEGACY]) {
        expect(routeRedirect(person("teaching"), pathname, "teaching"), pathname).toBe("/instruktor");
        expect(routeRedirect(person("teaching"), pathname, "riding"), pathname).toBe("/jezdziec");
        expect(routeRedirect(person("teaching"), pathname, null), pathname).toBe("/jezdziec");
      }
    });

    it("konto zostaje na trasach swoich przestrzeni niezależnie od tego, którą zapamiętano", () => {
      for (const pathname of [...RIDING, ...TEACHING, NOTIFICATIONS]) {
        expect(routeRedirect(person("teaching"), pathname, "teaching"), pathname).toBeNull();
        expect(routeRedirect(person("teaching"), pathname, "riding"), pathname).toBeNull();
      }
    });

    it("zapamiętana „Uczę” nie wpuszcza konta, które jej już nie ma: spod jej adresu trafia do „Jeżdżę”", () => {
      for (const pathname of [...TEACHING, TEACHING_SCHEDULE, LEGACY]) {
        expect(routeRedirect(person("inactive"), pathname, "teaching"), pathname).toBe("/jezdziec");
        expect(routeRedirect(person("none"), pathname, "teaching"), pathname).toBe("/jezdziec");
      }
    });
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

  // Krótkie podpisy i ikony „Uczę” (#167) — jak w wariancie A prototypu: Sloty, Przyjęcia, Grafik, Miesiąc.
  const MY_SLOTS = { href: "/instruktor", label: "Moje sloty", shortLabel: "Sloty", icon: "my-slots" };
  const PENDING = {
    href: "/instruktor/zapisy-do-przyjecia",
    label: "Zapisy do przyjęcia",
    shortLabel: "Przyjęcia",
    icon: "pending-bookings",
  };
  const SCHEDULE = { href: "/instruktor/grafik", label: "Grafik", icon: "schedule" };
  const TEACHING_MONTH = {
    href: "/instruktor/podsumowanie",
    label: "Podsumowanie miesiąca",
    shortLabel: "Miesiąc",
    icon: "month",
  };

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
    expect(scheduleHomeRoute(founded("inactive"))).toBe("/osrodek/nowa-stadnina");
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
// przed założeniem ośrodka — „Ośrodek”. Pigułki „Instruktor” nie ma (#175): instruktor bez praw właściciela ma od #168
// konto osoby, a konto rodzaju `instructor` powiązane z cudzym instruktorem nie powstaje. Zadanie #167 (historyjka 6
// spec #162): plakietka rodzaju konta nie występuje u konta osoby — rama „Jeżdżę” i „Uczę” jej nie ma, a górny
// pasek aplikacji jest ramą „Ośrodka” i ekranów konta założonego do prowadzenia ośrodka; rama właściciela bez zmian.
describe("accountBadge — pigułka konta w górnym pasku", () => {
  it.each([
    ["jeździec", person("none")],
    ["konto osoby powiązane z nieaktywnym instruktorem", person("inactive")],
    ["konto osoby powiązane z aktywnym instruktorem", person("teaching")],
    ["konto osoby z uprawnieniem do układania grafiku", person("arranging")],
  ])("%s nie ma pigułki", (_name, account) => {
    expect(accountBadge(account)).toBeNull();
  });

  it.each([
    ["konto przed założeniem ośrodka", founded("none"), { role: "instructor", label: "Ośrodek" }],
    ["właściciel", founded("owner"), { role: "instructor", label: "Ośrodek" }],
  ])("%s", (_name, account, badge) => {
    expect(accountBadge(account)).toEqual(badge);
  });
});

// Oracle: zadanie #170 (historyjki 41–42 i 61 spec #162; wariant A prototypu, stan „dezaktywacja”) — dezaktywacja
// instruktora odbiera kontu tylko „Uczę”: konto ma samą „Jeżdżę” bez przełącznika, a Start mówi jednym zdaniem
// dlaczego, z nazwą ośrodka i instruktora tak, jak są zapisane — instruktor w nawiasie, ośrodek w mianowniku po
// słowie „Ośrodek” (orzeczenie zgadza się z tym słowem, nie z nazwą). Zdanie wynika z samego powiązania
// z nieaktywnym instruktorem: znika po ponownej aktywacji i po utracie powiązania.
describe("konto powiązane z nieaktywnym instruktorem — zdanie na Starcie", () => {
  const JOANNA = { name: "Joanna Wrona", stableName: "Stadnina Pod Dębem" };

  it("ma samą „Jeżdżę”, bez przełącznika przestrzeni, i zaczyna na Starcie także z zapamiętaną „Uczę”", () => {
    expect(spacesOf(person("inactive"))).toEqual(["riding"]);
    expect(spaceSwitcherOf(person("inactive"), "riding")).toEqual([]);
    expect(homeRouteOf(person("inactive"), "teaching")).toBe("/jezdziec");
  });

  it("Start mówi jednym zdaniem, dlaczego konto nie ma „Uczę” — z nazwą ośrodka i instruktora", () => {
    expect(hasInactiveInstructor(person("inactive"))).toBe(true);
    expect(inactiveInstructorNotice(person("inactive"), JOANNA)).toBe(
      "Ośrodek Stadnina Pod Dębem dezaktywował instruktora, z którym było powiązane Twoje konto (Joanna Wrona). Konto działa dalej — do jazd.",
    );
  });

  it("pensjonariuszowi zdanie mówi także o pensjonacie", () => {
    expect(inactiveInstructorNotice(person("inactive"), JOANNA, { boarder: true })).toBe(
      "Ośrodek Stadnina Pod Dębem dezaktywował instruktora, z którym było powiązane Twoje konto (Joanna Wrona). Konto działa dalej — do jazd i pensjonatu.",
    );
    expect(inactiveInstructorNotice(person("inactive"), JOANNA, { boarder: false })).toBe(
      "Ośrodek Stadnina Pod Dębem dezaktywował instruktora, z którym było powiązane Twoje konto (Joanna Wrona). Konto działa dalej — do jazd.",
    );
  });

  it("nazw nie odmienia: nazwa instruktora stoi w nawiasie, nazwa ośrodka po słowie „Ośrodek”, obie jak zapisane", () => {
    expect(inactiveInstructorNotice(person("inactive"), { name: "Kasia z Hali", stableName: "Ranczo Siwek" })).toBe(
      "Ośrodek Ranczo Siwek dezaktywował instruktora, z którym było powiązane Twoje konto (Kasia z Hali). Konto działa dalej — do jazd.",
    );
  });

  it("zdanie znika po ponownej aktywacji: konto znów ma „Uczę”, z uprawnieniem do układania grafiku i bez", () => {
    for (const link of ["teaching", "arranging"] as const) {
      expect(spacesOf(person(link)), link).toEqual(["riding", "teaching"]);
      expect(hasInactiveInstructor(person(link)), link).toBe(false);
      expect(inactiveInstructorNotice(person(link), JOANNA, { boarder: true }), link).toBeNull();
    }
  });

  it("zdanie znika po utracie powiązania: konto bez instruktora jest zwykłym jeźdźcem", () => {
    expect(hasInactiveInstructor(person("none"))).toBe(false);
    expect(inactiveInstructorNotice(person("none"), null)).toBeNull();
    expect(inactiveInstructorNotice(person("none"), JOANNA)).toBeNull();
  });

  it("bez wczytanych nazw powiązania zdania nie ma — Start zostaje bez niego", () => {
    expect(inactiveInstructorNotice(person("inactive"), null)).toBeNull();
  });

  it("konto bez Startu zdania nie ma: właściciel, konto do prowadzenia ośrodka, stan nieustalony", () => {
    for (const account of [founded("owner"), founded("none"), accountStateOf("rider", LINK_UNKNOWN, ACCOUNT), null]) {
      expect(hasInactiveInstructor(account)).toBe(false);
      expect(inactiveInstructorNotice(account, JOANNA)).toBeNull();
    }
  });
});

// Oracle: zadanie #209 (spec #206, historyjki 14–16) — konto, które nie ma instruktora ani konia pensjonatowego,
// czyta w pustym stanie Startu, że uczący i pensjonariusz mają podać ośrodkowi adres e-mail konta. Wskazówka znika,
// gdy konto ma instruktora (także nieaktywnego) albo konia w pensjonacie. Konto z żywym zaproszeniem ma już baner
// (#207), który mówi mu, co zrobić — wskazówka mu ustępuje. Gdy stanu nie da się ustalić, wskazówki nie ma.
describe("wskazówka „czekam na ośrodek” w pustym stanie Startu", () => {
  const FRESH = { boarder: false, invited: false };

  it("konto bez instruktora i bez konia pensjonatowego czyta, co ma zrobić", () => {
    expect(waitingForStableHint(person("none"), FRESH)).toBe(
      "Uczysz jazdy albo masz konia w pensjonacie? Podaj ośrodkowi adres e-mail tego konta — sloty lub konie pojawią się po jego ruchu.",
    );
  });

  it("konto z instruktorem wskazówki nie ma — także z nieaktywnym", () => {
    for (const link of ["teaching", "arranging", "inactive"] as const) {
      expect(waitingForStableHint(person(link), FRESH), link).toBeNull();
    }
  });

  it("pensjonariusz wskazówki nie ma", () => {
    expect(waitingForStableHint(person("none"), { boarder: true, invited: false })).toBeNull();
  });

  it("konto z żywym zaproszeniem wskazówki nie ma — co zrobić, mówi mu baner zaproszenia", () => {
    expect(waitingForStableHint(person("none"), { boarder: false, invited: true })).toBeNull();
  });

  it("bez ustalonego stanu wskazówki nie ma: nieznane powiązanie, niewczytane konie, brak stanu konta", () => {
    expect(waitingForStableHint(accountStateOf("rider", LINK_UNKNOWN, ACCOUNT), FRESH)).toBeNull();
    expect(waitingForStableHint(person("none"), { boarder: null, invited: false })).toBeNull();
    expect(waitingForStableHint(null, FRESH)).toBeNull();
  });
});

// Oracle: zadanie #164 — powiązanie wczytuje się przy każdym żądaniu dla każdego konta, więc awaria tego odczytu
// dotyka teraz także jeźdźca. Zachowanie bez zmian: jeździec dalej jeździ (dotąd powiązania nie czytał), a konto
// do prowadzenia ośrodka dostaje prawdziwą przyczynę zamiast zepsutego widoku (jak dotąd w middleware).
describe("powiązania z instruktorem nie udało się wczytać", () => {
  const OUTAGE_SIGN_IN = `/auth/signin?error=${encodeURIComponent("Chwilowy problem z połączeniem. Spróbuj ponownie za chwilę.")}`;
  const personUnknown = accountStateOf("rider", LINK_UNKNOWN, ACCOUNT);
  const foundedUnknown = accountStateOf("instructor", LINK_UNKNOWN, ACCOUNT);

  it("konto osoby zostaje z samą „Jeżdżę”: zaczyna na Starcie, ma jej zakładki, bez pigułki", () => {
    expect(spacesOf(personUnknown)).toEqual(["riding"]);
    expect(homeRouteOf(personUnknown)).toBe("/jezdziec");
    expect(spaceTabs(personUnknown, "riding").map((tab) => tab.label)).toEqual([
      "Start i ośrodki",
      "Moje zapisy",
      "Podsumowanie miesiąca",
    ]);
    expect(spaceTabs(personUnknown, "teaching")).toEqual([]);
    expect(accountBadge(personUnknown)).toBeNull();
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
