import { describe, expect, it } from "vitest";
import {
  bellBadge,
  bellLabel,
  composeNotificationList,
  composeNotifications,
  countUnread,
  NOTIFICATIONS_FILTER_PARAM,
  NOTIFICATIONS_SEEN_PARAM,
  receivesNotifications,
  toStoredNotificationKind,
  type NotificationsInput,
  type PendingRiderBooking,
  type StoredBookingNotification,
  type StoredHorseNotification,
} from "@/lib/notifications/notifications";
import { LINK_UNKNOWN, accountStateOf } from "@/lib/auth/account";

/** 2026-11-24, 12:30 w Warszawie (czas zimowy, UTC+1). */
const NOW = new Date("2026-11-24T11:30:00Z");

// Stany konta buduje ta sama funkcja co middleware: rodzaj konta z profilu i powiązanie tak, jak oddaje je baza.
const ACCOUNT = "99999999-9999-9999-9999-999999999999";
const STABLE_OWNER = "11111111-1111-1111-1111-111111111111";
const TEACHING_LINK = { active: true, stableOwnerId: STABLE_OWNER, arrangesSchedule: false };

/** Konto osoby bez powiązania z instruktorem — ma tylko „Jeżdżę”. */
const RIDER = accountStateOf("rider", null, ACCOUNT);
/** Konto osoby powiązane z aktywnym instruktorem — „Jeżdżę” i „Uczę”. */
const BOTH_SIDES = accountStateOf("rider", TEACHING_LINK, ACCOUNT);
/** Dzisiejsze konto instruktora (rodzaj `instructor`, do #168) — tylko „Uczę”. */
const INSTRUCTOR = accountStateOf("instructor", TEACHING_LINK, ACCOUNT);
/** Właściciel — tylko „Ośrodek”. */
const OWNER = accountStateOf("instructor", { active: true, stableOwnerId: ACCOUNT, arrangesSchedule: false }, ACCOUNT);

function stored(overrides: Partial<StoredBookingNotification>): StoredBookingNotification {
  return {
    id: 1,
    kind: "booking_accepted",
    bookingId: 10,
    reason: null,
    createdAt: "2026-11-23T09:00:00+00:00",
    day: "2026-11-25",
    hour: 11,
    instructorName: "Joanna Wrona",
    stableName: "Stadnina Pod Dębem",
    riderName: "Anna Kowalska",
    ...overrides,
  };
}

/** Powiadomienie o wpisaniu konia pensjonatowego — bez zapisu, z imieniem konia i nazwą ośrodka. */
function horseAdded(overrides: Partial<StoredHorseNotification>): StoredHorseNotification {
  return {
    id: 50,
    kind: "boarding_horse_added",
    createdAt: "2026-11-23T10:00:00+00:00",
    horseName: "Zefir",
    stableName: "Stadnina Pod Dębem",
    ...overrides,
  };
}

function pendingBooking(overrides: Partial<PendingRiderBooking>): PendingRiderBooking {
  return {
    id: 20,
    day: "2026-11-24",
    hour: 11,
    instructorName: "Joanna Wrona",
    stableName: "Stadnina Pod Dębem",
    ...overrides,
  };
}

function input(overrides: Partial<NotificationsInput>): NotificationsInput {
  return { account: RIDER, stored: [], pendingBookings: [], seenAt: null, ...overrides };
}

/** Adres strony „Powiadomienia” z wybraną opcją filtra (`null` — bez parametru). */
function address(filter: string | null): URLSearchParams {
  return new URLSearchParams(filter === null ? {} : { [NOTIFICATIONS_FILTER_PARAM]: filter });
}

// Oracle: zadanie #166 (spec #162 „Powiadomienia”) — przestrzeń powiadomienia wynika z jego rodzaju, nie z konta:
// nowy zapis oczekujący i odwołanie przez jeźdźca należą do „Uczę” (u właściciela do „Ośrodka”), a przyjęcie,
// odrzucenie, wygaśnięcie i odwołanie przez ośrodek do „Jeżdżę”.
describe("przestrzeń powiadomienia", () => {
  it.each([
    ["booking_pending", "teaching"],
    ["booking_cancelled_by_rider", "teaching"],
    ["booking_accepted", "riding"],
    ["booking_rejected", "riding"],
    ["booking_cancelled_by_stable", "riding"],
  ] as const)("konto po obu stronach: %s należy do przestrzeni %s", (kind, space) => {
    const [item] = composeNotifications(input({ account: BOTH_SIDES, stored: [stored({ kind })] }), NOW);

    expect(item.space).toBe(space);
  });

  it("wygaśnięcie zapisu należy do „Jeżdżę”", () => {
    const [item] = composeNotifications(input({ account: BOTH_SIDES, pendingBookings: [pendingBooking({})] }), NOW);

    expect(item).toMatchObject({ kind: "booking_expired", space: "riding" });
  });

  it.each(["booking_pending", "booking_cancelled_by_rider"] as const)(
    "u właściciela %s należy do „Ośrodka”",
    (kind) => {
      const [item] = composeNotifications(input({ account: OWNER, stored: [stored({ kind })] }), NOW);

      expect(item.space).toBe("stable");
    },
  );

  it("dzisiejsze konto instruktora ma powiadomienia o swoich slotach w „Uczę”", () => {
    const [item] = composeNotifications(
      input({ account: INSTRUCTOR, stored: [stored({ kind: "booking_pending" })] }),
      NOW,
    );

    expect(item.space).toBe("teaching");
  });

  // Powiadomienia ośrodka niosą nazwiska jeźdźców: konto, które nie ma (już albo chwilowo — nieustalone powiązanie)
  // przestrzeni „Uczę” ani „Ośrodka”, ich nie ogląda. Baza kasuje je przy dezaktywacji i utracie powiązania.
  it.each([
    ["bez powiązania z instruktorem", RIDER],
    ["powiązane z nieaktywnym instruktorem", accountStateOf("rider", { ...TEACHING_LINK, active: false }, ACCOUNT)],
    ["z nieustalonym powiązaniem", accountStateOf("rider", LINK_UNKNOWN, ACCOUNT)],
  ])("konto osoby %s widzi tylko powiadomienia o własnych zapisach", (_name, account) => {
    const items = composeNotifications(
      input({
        account,
        stored: [
          stored({ id: 1, kind: "booking_pending" }),
          stored({ id: 2, kind: "booking_cancelled_by_rider" }),
          stored({ id: 3, kind: "booking_accepted" }),
        ],
      }),
      NOW,
    );

    expect(items.map((item) => item.key)).toEqual(["n3"]);
  });

  it("konto bez żadnej przestrzeni i brak stanu konta — pusta lista", () => {
    const notifications = [stored({ id: 1, kind: "booking_pending" }), stored({ id: 2, kind: "booking_accepted" })];

    for (const account of [accountStateOf("instructor", null, ACCOUNT), null]) {
      expect(composeNotifications(input({ account, stored: notifications }), NOW)).toEqual([]);
    }
  });
});

describe("composeNotifications", () => {
  it("najnowsze powiadomienie jest na górze", () => {
    const items = composeNotifications(
      input({
        stored: [
          stored({ id: 1, createdAt: "2026-11-22T09:00:00+00:00" }),
          stored({ id: 2, createdAt: "2026-11-23T09:00:00+00:00" }),
          stored({ id: 3, createdAt: "2026-11-21T09:00:00+00:00" }),
        ],
      }),
      NOW,
    );

    expect(items.map((item) => item.key)).toEqual(["n2", "n1", "n3"]);
  });

  it("bez otwarcia strony wszystkie są nieprzeczytane, po otwarciu — tylko nowsze od niego", () => {
    const notifications = [
      stored({ id: 1, createdAt: "2026-11-22T09:00:00+00:00" }),
      stored({ id: 2, createdAt: "2026-11-23T09:00:00+00:00" }),
    ];

    expect(composeNotifications(input({ stored: notifications }), NOW).map((item) => item.unread)).toEqual([
      true,
      true,
    ]);
    expect(
      composeNotifications(input({ stored: notifications, seenAt: "2026-11-22T12:00:00+00:00" }), NOW).map(
        (item) => item.unread,
      ),
    ).toEqual([true, false]);
  });
});

describe("countUnread", () => {
  it("liczy powiadomienia nowsze od ostatniego otwarcia strony", () => {
    const notifications = [
      stored({ id: 1, createdAt: "2026-11-22T09:00:00+00:00" }),
      stored({ id: 2, createdAt: "2026-11-23T09:00:00+00:00" }),
      stored({ id: 3, createdAt: "2026-11-23T10:00:00+00:00" }),
    ];

    expect(countUnread(input({ stored: notifications, seenAt: "2026-11-23T09:00:00+00:00" }), NOW)).toBe(1);
    expect(countUnread(input({ stored: notifications, seenAt: "2026-11-24T00:00:00+00:00" }), NOW)).toBe(0);
  });
});

describe("wygaśnięcie zapisu", () => {
  it("zapis oczekujący, którego slot się zaczął, daje powiadomienie o wygaśnięciu z czasem startu slotu", () => {
    const items = composeNotifications(
      input({
        pendingBookings: [
          pendingBooking({ id: 20, day: "2026-11-24", hour: 11 }),
          pendingBooking({ id: 21, day: "2026-11-24", hour: 13 }),
          pendingBooking({ id: 22, day: "2026-11-25", hour: 10 }),
        ],
      }),
      NOW,
    );

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ key: "e20", kind: "booking_expired", at: new Date("2026-11-24T10:00:00Z") });
  });

  it("czas wygaśnięcia w czasie letnim to też start slotu w Warszawie", () => {
    const [item] = composeNotifications(
      input({ pendingBookings: [pendingBooking({ day: "2026-07-01", hour: 11 })] }),
      NOW,
    );

    expect(item.at).toEqual(new Date("2026-07-01T09:00:00Z"));
  });

  it("wygaśnięcie jest nieprzeczytane, gdy slot zaczął się po ostatnim otwarciu strony", () => {
    const pendingBookings = [pendingBooking({ day: "2026-11-24", hour: 11 })];

    expect(countUnread(input({ pendingBookings, seenAt: "2026-11-24T09:59:00Z" }), NOW)).toBe(1);
    expect(countUnread(input({ pendingBookings, seenAt: "2026-11-24T10:30:00Z" }), NOW)).toBe(0);
  });

  it("wygaśnięcia i powiadomienia zapisane układają się razem po czasie", () => {
    const items = composeNotifications(
      input({
        stored: [
          stored({ id: 1, createdAt: "2026-11-24T09:00:00Z" }),
          stored({ id: 2, createdAt: "2026-11-24T11:00:00Z" }),
        ],
        pendingBookings: [pendingBooking({ id: 20, day: "2026-11-24", hour: 11 })],
      }),
      NOW,
    );

    expect(items.map((item) => item.key)).toEqual(["n2", "e20", "n1"]);
  });

  it("ośrodek nie dostaje wygaśnięć", () => {
    const items = composeNotifications(
      input({ account: OWNER, pendingBookings: [pendingBooking({ day: "2026-11-24", hour: 11 })] }),
      NOW,
    );

    expect(items).toEqual([]);
  });
});

// Oracle: zadanie #166 — powiadomienie prowadzi do zapisu, którego dotyczy, w jego przestrzeni. W „Jeżdżę” adres
// „Moich zapisów” niesie zapis, żeby strona otworzyła listę, na której on stoi (zapis odwołany przez ośrodek jest
// w „Historii”, a strona otwiera się na „Nadchodzących”). „Ośrodek” i „Uczę” — jak dotąd (#129, #126).
describe("treść i cel powiadomienia", () => {
  it.each([
    ["booking_accepted", "Ośrodek przyjął Twój zapis"],
    ["booking_rejected", "Ośrodek odrzucił Twój zapis"],
    ["booking_cancelled_by_stable", "Ośrodek odwołał Twój zapis"],
  ] as const)("własny zapis: %s — „%s”, prowadzi do tego zapisu na „Moich zapisach”", (kind, title) => {
    const [item] = composeNotifications(input({ stored: [stored({ kind, bookingId: 10 })] }), NOW);

    expect(item).toMatchObject({
      title,
      subject: "Stadnina Pod Dębem",
      slot: { day: "2026-11-25", hour: 11, instructorName: "Joanna Wrona" },
      detail: null,
      href: "/jezdziec/zapisy?zapis=10#zapis-10",
    });
  });

  it("odrzucenie niesie powód", () => {
    const [item] = composeNotifications(
      input({ stored: [stored({ kind: "booking_rejected", reason: "Brak miejsc" })] }),
      NOW,
    );

    expect(item.reason).toBe("Brak miejsc");
  });

  it("wygaśnięcie: „Twój zapis wygasł”, prowadzi do tego zapisu na „Moich zapisach”", () => {
    const [item] = composeNotifications(input({ pendingBookings: [pendingBooking({ id: 20 })] }), NOW);

    expect(item).toMatchObject({
      title: "Twój zapis wygasł",
      subject: "Stadnina Pod Dębem",
      slot: { day: "2026-11-24", hour: 11, instructorName: "Joanna Wrona" },
      detail: null,
      reason: null,
      href: "/jezdziec/zapisy?zapis=20#zapis-20",
    });
  });

  it.each([
    ["właściciel", OWNER, "booking_pending", "Nowy zapis czeka na przyjęcie", "/osrodek/zapisy-do-przyjecia"],
    ["właściciel", OWNER, "booking_cancelled_by_rider", "Jeździec odwołał zapis", "/osrodek/zapisy?dzien=2026-11-25"],
    ["instruktor", INSTRUCTOR, "booking_pending", "Nowy zapis czeka na przyjęcie", "/instruktor/zapisy-do-przyjecia"],
    ["instruktor", INSTRUCTOR, "booking_cancelled_by_rider", "Jeździec odwołał zapis", "/instruktor"],
    [
      "konto po obu stronach",
      BOTH_SIDES,
      "booking_pending",
      "Nowy zapis czeka na przyjęcie",
      "/instruktor/zapisy-do-przyjecia",
    ],
    ["konto po obu stronach", BOTH_SIDES, "booking_cancelled_by_rider", "Jeździec odwołał zapis", "/instruktor"],
  ] as const)("%s: %s — „%s”, prowadzi do %s", (_name, account, kind, title, href) => {
    const [item] = composeNotifications(input({ account, stored: [stored({ kind })] }), NOW);

    expect(item).toMatchObject({ title, subject: "Anna Kowalska", href });
  });

  it("konto po obu stronach: własny zapis prowadzi do „Jeżdżę”, zapis na swój slot — do „Uczę”, na jednej liście", () => {
    const items = composeNotifications(
      input({
        account: BOTH_SIDES,
        stored: [
          stored({ id: 1, kind: "booking_pending", bookingId: 31, createdAt: "2026-11-23T10:00:00+00:00" }),
          stored({ id: 2, kind: "booking_cancelled_by_stable", bookingId: 32, createdAt: "2026-11-23T09:00:00+00:00" }),
        ],
      }),
      NOW,
    );

    expect(items.map((item) => [item.space, item.subject, item.href])).toEqual([
      ["teaching", "Anna Kowalska", "/instruktor/zapisy-do-przyjecia"],
      ["riding", "Stadnina Pod Dębem", "/jezdziec/zapisy?zapis=32#zapis-32"],
    ]);
  });

  it("jeździec anonimizowany w powiadomieniu ośrodka", () => {
    const [item] = composeNotifications(
      input({ account: OWNER, stored: [stored({ kind: "booking_cancelled_by_rider", riderName: null })] }),
      NOW,
    );

    expect(item.subject).toBe("(jeździec)");
  });
});

// Oracle: zadanie #166 (historyjki 55–57 spec #162) — jeden dzwonek z liczbą nowych z obu przestrzeni i jedna lista,
// najnowsze na górze; konto z dwiema przestrzeniami widzi przy każdym powiadomieniu plakietkę przestrzeni oraz filtr
// „Wszystkie | Jeżdżę | Uczę” z liczbami, konto z jedną przestrzenią nie zauważa różnicy. Adres filtra — prototyp,
// wariant A (`?filtr=`).
describe("konto po obu stronach", () => {
  /** Dwa powiadomienia o zapisach na swoje sloty, jedno o własnym zapisie i jedno wygaśnięcie własnego zapisu. */
  const mixed = {
    account: BOTH_SIDES,
    stored: [
      stored({ id: 1, kind: "booking_pending", createdAt: "2026-11-24T11:00:00Z" }),
      stored({ id: 2, kind: "booking_accepted", createdAt: "2026-11-24T09:00:00Z" }),
      stored({ id: 3, kind: "booking_cancelled_by_rider", createdAt: "2026-11-23T09:00:00Z" }),
    ],
    // Slot 24.11 o 11:00 w Warszawie zaczął się o 10:00 UTC.
    pendingBookings: [pendingBooking({ id: 20, day: "2026-11-24", hour: 11 })],
  } satisfies Partial<NotificationsInput>;

  it("jedna lista, najnowsze na górze: zapisy na swoje sloty, własne zapisy i wygaśnięcia razem", () => {
    const items = composeNotifications(input(mixed), NOW);

    expect(items.map((item) => [item.key, item.space])).toEqual([
      ["n1", "teaching"],
      ["e20", "riding"],
      ["n2", "riding"],
      ["n3", "teaching"],
    ]);
  });

  it("dzwonek liczy nowe powiadomienia z obu przestrzeni", () => {
    // Po ostatnim otwarciu strony przyszły: nowy zapis na swój slot (11:00) i wygaśnięcie własnego zapisu (10:00).
    expect(countUnread(input({ ...mixed, seenAt: "2026-11-24T09:30:00Z" }), NOW)).toBe(2);
    expect(countUnread(input(mixed), NOW)).toBe(4);
  });

  it("każde powiadomienie ma plakietkę swojej przestrzeni", () => {
    const items = composeNotifications(input(mixed), NOW);

    expect(items.map((item) => item.spaceBadge)).toEqual(["Uczę", "Jeżdżę", "Jeżdżę", "Uczę"]);
  });

  it("filtr „Wszystkie | Jeżdżę | Uczę” z liczbami powiadomień; bez wyboru lista pokazuje wszystkie", () => {
    const list = composeNotificationList(input(mixed), address(null), NOW);

    expect(list.filter).toEqual([
      { space: null, label: "Wszystkie", count: 4, href: "/powiadomienia?widziane=", current: true },
      { space: "riding", label: "Jeżdżę", count: 2, href: "/powiadomienia?filtr=jezdze&widziane=", current: false },
      { space: "teaching", label: "Uczę", count: 2, href: "/powiadomienia?filtr=ucze&widziane=", current: false },
    ]);
    expect(list.items.map((item) => item.key)).toEqual(["n1", "e20", "n2", "n3"]);
    expect(list.bothSpaces).toBe(true);
  });

  it.each([
    ["jezdze", "riding", ["e20", "n2"]],
    ["ucze", "teaching", ["n1", "n3"]],
  ] as const)("filtr %s zawęża listę do przestrzeni, liczby zostają", (selected, space, keys) => {
    const list = composeNotificationList(input(mixed), address(selected), NOW);

    expect(list.items.map((item) => item.key)).toEqual(keys);
    expect(list.bothSpaces).toBe(false);
    expect(list.filter?.map((option) => [option.space, option.count, option.current])).toEqual([
      [null, 4, false],
      ["riding", 2, space === "riding"],
      ["teaching", 2, space === "teaching"],
    ]);
  });

  it.each(["osrodek", "teaching", "", "cokolwiek"])("wartość filtra „%s” nie zawęża listy", (selected) => {
    const list = composeNotificationList(input(mixed), address(selected), NOW);

    expect(list.items).toHaveLength(4);
    expect(list.filter?.find((option) => option.current)?.space).toBeNull();
  });

  it("przestrzeń bez powiadomień zostaje w filtrze z zerem, a jej pusta lista mówi, co tu trafi", () => {
    const onlyOwn = input({ account: BOTH_SIDES, stored: [stored({ kind: "booking_accepted" })] });

    const list = composeNotificationList(onlyOwn, address("ucze"), NOW);

    expect(list.filter?.map((option) => [option.label, option.count])).toEqual([
      ["Wszystkie", 1],
      ["Jeżdżę", 1],
      ["Uczę", 0],
    ]);
    expect(list.items).toEqual([]);
    expect(list.emptyHints).toEqual([
      "Gdy jeździec zapisze się na Twój slot albo odwoła przyjęty zapis, zobaczysz to tutaj.",
    ]);
  });

  // Oracle: historyjka 57 spec #162 i przegląd po spec — powiadomienia nowe na początku wizyty zostają w „Nowych”,
  // gdy konto filtruje listę w tej samej wizycie, choć otwarcie strony ustawiło datę ostatniego otwarcia na teraz.
  describe("filtrowanie w jednej wizycie", () => {
    /** Pierwsze wejście: ostatnio otwierana o 09:30, więc nowe są dwa (11:00 i wygaśnięcie z 10:00). */
    const firstVisit = input({ ...mixed, seenAt: "2026-11-24T09:30:00Z" });
    /** To samo konto po kliknięciu opcji filtra: strona już zapisała otwarcie z pierwszego wejścia. */
    const afterOpening = { ...firstVisit, seenAt: "2026-11-24T11:30:00Z" };

    /** Adres, pod który prowadzi opcja filtra z pierwszego wejścia. */
    function clicked(label: string): URLSearchParams {
      const option = composeNotificationList(firstVisit, address(null), NOW).filter?.find((o) => o.label === label);
      if (option === undefined) throw new Error(`Brak opcji filtra ${label}`);
      return new URL(option.href, "https://getona.horse").searchParams;
    }

    it.each([
      ["Uczę", ["n1"]],
      ["Jeżdżę", ["e20"]],
      ["Wszystkie", ["n1", "e20"]],
    ])("po wyborze „%s” nowe z początku wizyty zostają nowe", (label, fresh) => {
      const list = composeNotificationList(afterOpening, clicked(label), NOW);

      expect(list.items.filter((item) => item.unread).map((item) => item.key)).toEqual(fresh);
    });

    it("kolejny wybór w tej samej wizycie dalej niesie jej początek", () => {
      const second = composeNotificationList(afterOpening, clicked("Uczę"), NOW).filter?.find(
        (o) => o.label === "Jeżdżę",
      );
      const list = composeNotificationList(afterOpening, new URL(second?.href ?? "", "https://x").searchParams, NOW);

      expect(list.items.filter((item) => item.unread).map((item) => item.key)).toEqual(["e20"]);
    });

    it("konto, które otwiera stronę pierwszy raz, ma wszystko w „Nowych” także po wyborze filtra", () => {
      const never = input({ ...mixed, seenAt: null });
      const option = composeNotificationList(never, address(null), NOW).filter?.find((o) => o.label === "Uczę");
      const params = new URL(option?.href ?? "", "https://x").searchParams;

      const list = composeNotificationList({ ...never, seenAt: "2026-11-24T11:30:00Z" }, params, NOW);

      expect(list.items.every((item) => item.unread)).toBe(true);
    });

    it("nowe wejście na stronę (adres bez początku wizyty) liczy od ostatniego otwarcia", () => {
      const list = composeNotificationList(afterOpening, address("ucze"), NOW);

      expect(list.items.filter((item) => item.unread)).toEqual([]);
    });

    it.each(["2026-11-24T23:00:00Z", "wczoraj"])(
      "początek wizyty „%s” — późniejszy niż ostatnie otwarcie albo nie data — nie ukrywa nowych",
      (carried) => {
        const params = new URLSearchParams({ filtr: "ucze", [NOTIFICATIONS_SEEN_PARAM]: carried });

        const list = composeNotificationList(firstVisit, params, NOW);

        expect(list.items.filter((item) => item.unread).map((item) => item.key)).toEqual(["n1"]);
      },
    );
  });

  it("pusta lista bez filtra mówi o obu przestrzeniach", () => {
    expect(composeNotificationList(input({ account: BOTH_SIDES }), address(null), NOW).emptyHints).toEqual([
      "Gdy ośrodek przyjmie, odrzuci albo odwoła Twój zapis, zobaczysz to tutaj.",
      "Gdy jeździec zapisze się na Twój slot albo odwoła przyjęty zapis, zobaczysz to tutaj.",
    ]);
  });
});

describe("konto z jedną przestrzenią", () => {
  const notifications = {
    stored: [stored({ id: 1, kind: "booking_pending" }), stored({ id: 2, kind: "booking_accepted" })],
  };

  it.each([
    ["konto osoby bez powiązania", RIDER, ["n2"]],
    ["dzisiejsze konto instruktora", INSTRUCTOR, ["n1"]],
    ["właściciel", OWNER, ["n1"]],
  ])("%s nie ma filtra ani plakietek — także gdy adres niesie filtr", (_name, account, keys) => {
    for (const selected of [null, "ucze", "jezdze"]) {
      const list = composeNotificationList(input({ account, ...notifications }), address(selected), NOW);

      expect(list.filter).toBeNull();
      expect(list.bothSpaces).toBe(false);
      expect(list.items.map((item) => item.key)).toEqual(keys);
      expect(list.items.map((item) => item.spaceBadge)).toEqual([null]);
    }
  });

  it.each([
    ["konto osoby", RIDER, "Gdy ośrodek przyjmie, odrzuci albo odwoła Twój zapis, zobaczysz to tutaj."],
    ["właściciel", OWNER, "Gdy jeździec zapisze się na jazdę albo odwoła przyjęty zapis, zobaczysz to tutaj."],
    ["instruktor", INSTRUCTOR, "Gdy jeździec zapisze się na Twój slot albo odwoła przyjęty zapis, zobaczysz to tutaj."],
  ])("pusta lista mówi, o czym %s dostaje powiadomienia", (_name, account, hint) => {
    expect(composeNotificationList(input({ account }), address(null), NOW).emptyHints).toEqual([hint]);
  });
});

// Konto osoby prowadzące ośrodek to ostatni krok ADR-0007 (dziś nie do utworzenia) — filtr wynika z przestrzeni
// konta, nie z listy wpisanej na sztywno.
it("konto z „Jeżdżę” i „Ośrodkiem” ma filtr „Wszystkie | Jeżdżę | Ośrodek”", () => {
  const account = accountStateOf("rider", { active: true, stableOwnerId: ACCOUNT, arrangesSchedule: false }, ACCOUNT);

  const list = composeNotificationList(
    input({ account, stored: [stored({ kind: "booking_pending" })] }),
    address("osrodek"),
    NOW,
  );

  expect(list.filter?.map((option) => [option.label, option.count, option.href, option.current])).toEqual([
    ["Wszystkie", 1, "/powiadomienia?widziane=", false],
    ["Jeżdżę", 0, "/powiadomienia?filtr=jezdze&widziane=", false],
    ["Ośrodek", 1, "/powiadomienia?filtr=osrodek&widziane=", true],
  ]);
  expect(list.items.map((item) => [item.space, item.spaceBadge])).toEqual([["stable", "Ośrodek"]]);
});

// Oracle: #129 i #164 — dzwonek i stronę ma każde konto, które ma choć jedną przestrzeń; konto założone do
// prowadzenia ośrodka bez ośrodka, ze zdezaktywowanym instruktorem albo z nieustalonym powiązaniem — nie.
describe("receivesNotifications", () => {
  const INACTIVE_LINK = { ...TEACHING_LINK, active: false };

  it.each([
    ["konto osoby bez powiązania", RIDER, true],
    ["konto po obu stronach", BOTH_SIDES, true],
    ["konto osoby powiązane z nieaktywnym instruktorem", accountStateOf("rider", INACTIVE_LINK, ACCOUNT), true],
    ["konto osoby z nieustalonym powiązaniem", accountStateOf("rider", LINK_UNKNOWN, ACCOUNT), true],
    ["właściciel", OWNER, true],
    ["dzisiejsze konto instruktora", INSTRUCTOR, true],
    ["konto do prowadzenia ośrodka bez ośrodka", accountStateOf("instructor", null, ACCOUNT), false],
    ["dzisiejsze konto instruktora zdezaktywowanego", accountStateOf("instructor", INACTIVE_LINK, ACCOUNT), false],
    [
      "konto do prowadzenia ośrodka z nieustalonym powiązaniem",
      accountStateOf("instructor", LINK_UNKNOWN, ACCOUNT),
      false,
    ],
  ])("%s", (_name, account, receives) => {
    expect(receivesNotifications(account)).toBe(receives);
  });

  it("bez stanu konta nie ma powiadomień", () => {
    expect(receivesNotifications(null)).toBe(false);
  });
});

// Oracle: zadanie #208 (spec #206 „Powiadomienie o koniu pensjonatowym”, historyjki 8–12) — pierwszy rodzaj
// powiadomienia bez zapisu: niesie imię konia i nazwę ośrodka, mówi o nowych zakładkach „Moje konie” i „Zajętość
// placów”, prowadzi do „Moich koni” i należy do „Jeżdżę” — także u konta, które uczy.
describe("ośrodek wpisał konia pensjonatowego", () => {
  it("niesie imię konia i nazwę ośrodka, mówi o nowych zakładkach i prowadzi do „Moich koni”", () => {
    const [item] = composeNotifications(input({ stored: [horseAdded({})] }), NOW);

    expect(item).toMatchObject({
      kind: "boarding_horse_added",
      title: "Ośrodek wpisał Twojego konia",
      subject: "Stadnina Pod Dębem",
      detail: "Koń Zefir. Masz nowe zakładki „Moje konie” i „Zajętość placów”.",
      slot: null,
      reason: null,
      href: "/jezdziec/konie",
    });
    expect(item.at).toEqual(new Date("2026-11-23T10:00:00Z"));
  });

  it("konto z jedną przestrzenią: należy do „Jeżdżę”, bez plakietki", () => {
    const [item] = composeNotifications(input({ stored: [horseAdded({})] }), NOW);

    expect(item).toMatchObject({ space: "riding", spaceBadge: null });
  });

  it("konto, które także uczy, widzi je w „Jeżdżę” — nie wśród powiadomień o swoich slotach", () => {
    const both = input({
      account: BOTH_SIDES,
      stored: [horseAdded({}), stored({ id: 2, kind: "booking_pending" })],
    });

    const riding = composeNotificationList(both, address("jezdze"), NOW);
    const teaching = composeNotificationList(both, address("ucze"), NOW);

    expect(riding.items.map((item) => [item.kind, item.spaceBadge])).toEqual([["boarding_horse_added", "Jeżdżę"]]);
    expect(teaching.items.map((item) => item.kind)).toEqual(["booking_pending"]);
  });

  it("liczy się w nieprzeczytanych, dopóki konto nie otworzy „Powiadomień”", () => {
    const stored = [horseAdded({ createdAt: "2026-11-23T10:00:00+00:00" })];

    expect(countUnread(input({ stored }), NOW)).toBe(1);
    expect(countUnread(input({ stored, seenAt: "2026-11-23T09:59:00+00:00" }), NOW)).toBe(1);
    expect(countUnread(input({ stored, seenAt: "2026-11-23T10:01:00+00:00" }), NOW)).toBe(0);
  });

  it("stoi na jednej liście z powiadomieniami o zapisach, najnowsze na górze", () => {
    const items = composeNotifications(
      input({
        stored: [
          stored({ id: 1, createdAt: "2026-11-23T09:00:00+00:00" }),
          horseAdded({ createdAt: "2026-11-23T10:00:00+00:00" }),
        ],
      }),
      NOW,
    );

    expect(items.map((item) => item.kind)).toEqual(["boarding_horse_added", "booking_accepted"]);
  });

  it("konto bez „Jeżdżę” go nie ogląda", () => {
    expect(composeNotifications(input({ account: OWNER, stored: [horseAdded({})] }), NOW)).toEqual([]);
  });
});

describe("toStoredNotificationKind", () => {
  it("zna rodzaje zapisywane przez bazę i odrzuca nieznany", () => {
    expect(toStoredNotificationKind("booking_rejected")).toBe("booking_rejected");
    expect(toStoredNotificationKind("boarding_horse_added")).toBe("boarding_horse_added");
    expect(() => toStoredNotificationKind("booking_expired")).toThrow("Nieznany rodzaj powiadomienia");
  });
});

describe("dzwonek", () => {
  it("podpis mówi, ile jest nieprzeczytanych", () => {
    expect(bellLabel(0)).toBe("Powiadomienia");
    expect(bellLabel(1)).toBe("Powiadomienia (1 nieprzeczytane)");
    expect(bellLabel(3)).toBe("Powiadomienia (3 nieprzeczytane)");
    expect(bellLabel(5)).toBe("Powiadomienia (5 nieprzeczytanych)");
  });

  it("liczba na dzwonku: brak przy zerze, powyżej 99 — „99+”", () => {
    expect(bellBadge(0)).toBeNull();
    expect(bellBadge(7)).toBe("7");
    expect(bellBadge(100)).toBe("99+");
  });
});
