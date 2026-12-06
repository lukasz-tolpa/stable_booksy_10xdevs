import { describe, expect, it } from "vitest";
import { composeInstructorList } from "@/lib/instructors/list";

/** 2030-05-14, 12:30 w Warszawie (czas letni, UTC+2). */
const NOW = new Date("2030-05-14T10:30:00Z");

const marek = { id: 4, name: "Marek Dębowski", active: true };
const joanna = { id: 1, name: "Joanna Wrona", active: true };
const karol = { id: 2, name: "Karol Jasny", active: false };
const tomasz = { id: 3, name: "Tomasz Lis", active: false };
const ewa = { id: 5, name: "Ewa Rzecka", active: true };

/** Konta instruktorów ośrodka (`list_instructor_accounts`): Marek to właściciel, Ewa ma konto bez praw właściciela. */
const ACCOUNTS = [
  { instructor_id: marek.id, owner: true, arranges_schedule: false, email: "osrodek.rzeka@example.com" },
  { instructor_id: ewa.id, owner: false, arranges_schedule: false, email: "ewa@example.com" },
];

describe("composeInstructorList", () => {
  it("dzieli instruktorów na aktywnych i nieaktywnych, z zachowaniem kolejności listy", () => {
    const list = composeInstructorList([joanna, karol, tomasz], [], [], ACCOUNTS, NOW);

    expect(list.active.map((i) => i.name)).toEqual(["Joanna Wrona"]);
    expect(list.inactive.map((i) => i.name)).toEqual(["Karol Jasny", "Tomasz Lis"]);
  });

  it("oznacza właściciela — instruktora powiązanego z kontem właściciela ośrodka — i tylko jego", () => {
    const list = composeInstructorList([joanna, marek], [], [], ACCOUNTS, NOW);

    expect(list.active.map((i) => [i.name, i.owner])).toEqual([
      ["Joanna Wrona", false],
      ["Marek Dębowski", true],
    ]);
  });

  it("instruktor z kontem innym niż konto właściciela nie jest właścicielem", () => {
    expect(composeInstructorList([ewa], [], [], ACCOUNTS, NOW).active[0]?.owner).toBe(false);
  });

  it("nieaktywny z wystawionymi miejscami dostaje notkę z liczbą dni, bez miejsc — żadnej", () => {
    const list = composeInstructorList(
      [joanna, karol, tomasz],
      [
        { instructorId: karol.id, day: "2030-05-15", hour: 10 },
        { instructorId: karol.id, day: "2030-05-16", hour: 10 },
        // Joanna jest aktywna — jej miejsca nie wymagają notki.
        { instructorId: joanna.id, day: "2030-05-15", hour: 10 },
      ],
      [],
      ACCOUNTS,
      NOW,
    );

    expect(list.inactive.map((i) => [i.name, i.note])).toEqual([
      ["Karol Jasny", "Nadal ma wystawione miejsca w 2 dniach — wyzeruj jego limity w grafiku."],
      ["Tomasz Lis", null],
    ]);
  });

  it("pusta lista daje dwie puste grupy", () => {
    expect(composeInstructorList([], [], [], [], NOW)).toEqual({ active: [], inactive: [], pending: [] });
  });
});

describe("composeInstructorList — stan konta", () => {
  const karolActive = { ...karol, active: true };
  // Wygasa 21 maja o 0:30 czasu warszawskiego — w UTC to jeszcze 20 maja.
  const joannaInvitation = {
    id: 70,
    instructor_id: joanna.id,
    email: "joanna@example.com",
    expires_at: "2030-05-20T22:30:00Z",
  };

  it("przy każdym aktywnym: z kontem, zaproszenie ważne do dnia (w Warszawie) z adresem albo bez konta", () => {
    const list = composeInstructorList([marek, ewa, joanna, karolActive], [], [joannaInvitation], ACCOUNTS, NOW);

    expect(list.active.map((i) => [i.name, i.account])).toEqual([
      ["Marek Dębowski", { kind: "account", label: "Z kontem" }],
      ["Ewa Rzecka", { kind: "account", label: "Z kontem" }],
      ["Joanna Wrona", { kind: "invited", label: "Zaproszenie ważne do 21 maja", email: "joanna@example.com" }],
      ["Karol Jasny", { kind: "none", label: "Bez konta" }],
    ]);
  });

  it("nieaktywny ma stan konta, ale nigdy zaproszenia — zaproszenie dostaje tylko aktywny", () => {
    const list = composeInstructorList(
      [karol],
      [],
      [{ id: 71, instructor_id: karol.id, email: "karol@example.com", expires_at: "2030-05-20T10:00:00Z" }],
      ACCOUNTS,
      NOW,
    );

    expect(list.inactive[0]?.account).toEqual({ kind: "none", label: "Bez konta" });
  });

  it("instruktor z kontem jest „z kontem” nawet przy pozostałym zaproszeniu", () => {
    const list = composeInstructorList(
      [ewa],
      [],
      [{ id: 72, instructor_id: ewa.id, email: "ewa@example.com", expires_at: "2030-05-20T10:00:00Z" }],
      ACCOUNTS,
      NOW,
    );

    expect(list.active[0]?.account.kind).toBe("account");
  });

  it("zaproszenie: „Zaproś” z pustym adresem bez konta, „Zaproś ponownie” z adresem poprzedniego, bez przycisku z kontem", () => {
    const list = composeInstructorList([marek, joanna, karolActive], [], [joannaInvitation], ACCOUNTS, NOW);

    expect(list.active.map((i) => [i.name, i.invite])).toEqual([
      ["Marek Dębowski", null],
      ["Joanna Wrona", { summary: "Zaproś ponownie", defaultEmail: "joanna@example.com" }],
      ["Karol Jasny", { summary: "Zaproś", defaultEmail: "" }],
    ]);
  });
});

describe("composeInstructorList — przełącznik „Układa grafik”", () => {
  const karolActive = { ...karol, active: true };
  const joannaInvitation = {
    id: 70,
    instructor_id: joanna.id,
    email: "joanna@example.com",
    expires_at: "2030-05-20T22:30:00Z",
  };

  it("pokazuje przełącznik tylko aktywnemu instruktorowi z kontem, poza właścicielem", () => {
    const list = composeInstructorList([marek, ewa, joanna, karolActive], [], [joannaInvitation], ACCOUNTS, NOW);

    expect(list.active.map((i) => [i.name, i.schedulePermission])).toEqual([
      ["Marek Dębowski", null],
      ["Ewa Rzecka", { granted: false }],
      // Nieprzyjęte zaproszenie to jeszcze nie konto.
      ["Joanna Wrona", null],
      ["Karol Jasny", null],
    ]);
  });

  it("przełącznik pokazuje, czy instruktor ma uprawnienie", () => {
    const list = composeInstructorList(
      [ewa],
      [],
      [],
      [{ instructor_id: ewa.id, owner: false, arranges_schedule: true, email: "ewa@example.com" }],
      NOW,
    );

    expect(list.active[0]?.schedulePermission).toEqual({ granted: true });
  });

  it("nieaktywny z kontem nie ma przełącznika", () => {
    const list = composeInstructorList(
      [karol],
      [],
      [],
      [{ instructor_id: karol.id, owner: false, arranges_schedule: false, email: "karol@example.com" }],
      NOW,
    );

    expect(list.inactive[0]).not.toHaveProperty("schedulePermission");
  });
});

describe("composeInstructorList — zaproszenia oczekujące (#181)", () => {
  // Zaproszenia samym adresem nie mają instruktora; wygasają o 0:30 czasu warszawskiego (w UTC dzień wcześniej).
  const live = { id: 81, instructor_id: null, email: "nowa@example.com", expires_at: "2030-05-20T22:30:00Z" };
  const expired = { id: 82, instructor_id: null, email: "stara@example.com", expires_at: "2030-05-13T22:30:00Z" };

  it("zaproszenie samym adresem jest w osobnej sekcji z adresem i ważnością, a nie instruktorem", () => {
    const list = composeInstructorList([joanna], [], [live], ACCOUNTS, NOW);

    expect(list.pending).toEqual([
      { id: 81, email: "nowa@example.com", expiresLabel: "Ważne do 21 maja", expired: false },
    ]);
    expect(list.active.map((i) => i.name)).toEqual(["Joanna Wrona"]);
    expect(list.inactive).toEqual([]);
  });

  it("wygasłe zaproszenie zostaje w sekcji, oznaczone jako wygasłe", () => {
    const list = composeInstructorList([], [], [live, expired], [], NOW);

    expect(list.pending.map((p) => [p.email, p.expiresLabel, p.expired])).toEqual([
      ["nowa@example.com", "Ważne do 21 maja", false],
      ["stara@example.com", "Wygasło 14 maja", true],
    ]);
  });

  it("zaproszenie instruktora (stara droga) zostaje przy jego karcie, nie w sekcji oczekujących", () => {
    const old = { id: 83, instructor_id: joanna.id, email: "joanna@example.com", expires_at: "2030-05-20T22:30:00Z" };
    const list = composeInstructorList([joanna], [], [old], ACCOUNTS, NOW);

    expect(list.pending).toEqual([]);
    expect(list.active[0]?.account.kind).toBe("invited");
  });
});

describe("composeInstructorList — adres e-mail konta (#181)", () => {
  it("instruktor z kontem, aktywny i nieaktywny, ma adres konta; bez konta — żadnego", () => {
    const karolAccount = {
      instructor_id: karol.id,
      owner: false,
      arranges_schedule: false,
      email: "karol@example.com",
    };
    const list = composeInstructorList([marek, ewa, joanna, karol], [], [], [...ACCOUNTS, karolAccount], NOW);

    expect(list.active.map((i) => [i.name, i.accountEmail])).toEqual([
      ["Marek Dębowski", "osrodek.rzeka@example.com"],
      ["Ewa Rzecka", "ewa@example.com"],
      ["Joanna Wrona", null],
    ]);
    expect(list.inactive.map((i) => [i.name, i.accountEmail])).toEqual([["Karol Jasny", "karol@example.com"]]);
  });
});
