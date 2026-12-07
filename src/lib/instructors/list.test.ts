import { describe, expect, it } from "vitest";
import { composeInstructorList } from "@/lib/instructors/list";

/** 2030-05-14, 12:30 w Warszawie (czas letni, UTC+2). */
const NOW = new Date("2030-05-14T10:30:00Z");

const marek = { id: 4, name: "Marek Dębowski", active: true };
const joanna = { id: 1, name: "Joanna Wrona", active: true };
const karol = { id: 2, name: "Karol Jasny", active: false };
const tomasz = { id: 3, name: "Tomasz Lis", active: false };
const ewa = { id: 5, name: "Ewa Rzecka", active: true };

/** Konta instruktorów ośrodka (`list_instructor_accounts`): Marek to właściciel; konto Karola usunięto. */
const ACCOUNTS = [
  { instructor_id: marek.id, owner: true, arranges_schedule: false, email: "osrodek.rzeka@example.com" },
  { instructor_id: ewa.id, owner: false, arranges_schedule: false, email: "ewa@example.com" },
  { instructor_id: joanna.id, owner: false, arranges_schedule: true, email: "joanna@example.com" },
  { instructor_id: tomasz.id, owner: false, arranges_schedule: false, email: "tomasz@example.com" },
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

describe("composeInstructorList — przełącznik „Układa grafik”", () => {
  it("ma go każdy aktywny instruktor poza właścicielem, w stanie swojego uprawnienia", () => {
    const list = composeInstructorList([marek, ewa, joanna], [], [], ACCOUNTS, NOW);

    expect(list.active.map((i) => [i.name, i.schedulePermission])).toEqual([
      ["Marek Dębowski", null],
      ["Ewa Rzecka", { granted: false }],
      ["Joanna Wrona", { granted: true }],
    ]);
  });

  it("nieaktywny nie ma przełącznika", () => {
    const list = composeInstructorList([tomasz], [], [], ACCOUNTS, NOW);

    expect(list.inactive[0]).not.toHaveProperty("schedulePermission");
  });
});

describe("composeInstructorList — zaproszenia oczekujące (#181)", () => {
  // Wygasają o 0:30 czasu warszawskiego (w UTC dzień wcześniej).
  const live = { id: 81, email: "nowa@example.com", expires_at: "2030-05-20T22:30:00Z", email_sent_at: null };
  const expired = { id: 82, email: "stara@example.com", expires_at: "2030-05-13T22:30:00Z", email_sent_at: null };

  it("zaproszenie jest w osobnej sekcji z adresem i ważnością, a nie instruktorem", () => {
    const list = composeInstructorList([joanna], [], [live], ACCOUNTS, NOW);

    expect(list.pending).toEqual([
      {
        id: 81,
        email: "nowa@example.com",
        expiresLabel: "Ważne do 21 maja",
        expired: false,
        emailLabel: "E-mail niewysłany — przekaż link",
      },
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

  it("wygasłe i niewysłane nie każe przekazać linku, który już nie działa (#187)", () => {
    const list = composeInstructorList([], [], [live, expired], [], NOW);

    expect(list.pending.map((p) => p.emailLabel)).toEqual(["E-mail niewysłany — przekaż link", "E-mail niewysłany"]);
  });

  it.each([
    ["czas zimowy", "2026-12-07T14:20:31.123456+00:00", "E-mail wysłany 7 grudnia, 15:20"],
    ["czas letni, w UTC dzień wcześniej", "2030-05-13T22:05:00+00:00", "E-mail wysłany 14 maja, 00:05"],
  ])("pokazuje, kiedy dostawca przyjął e-mail, w czasie polskim: %s (#186)", (_, sentAt, label) => {
    const list = composeInstructorList([], [], [{ ...live, email_sent_at: sentAt }], [], NOW);

    expect(list.pending[0]?.emailLabel).toBe(label);
  });
});

describe("composeInstructorList — adres e-mail konta (#181)", () => {
  it("instruktor, aktywny i nieaktywny, ma adres konta; po usunięciu konta zostaje bez adresu", () => {
    const list = composeInstructorList([marek, ewa, karol, tomasz], [], [], ACCOUNTS, NOW);

    expect(list.active.map((i) => [i.name, i.accountEmail])).toEqual([
      ["Marek Dębowski", "osrodek.rzeka@example.com"],
      ["Ewa Rzecka", "ewa@example.com"],
    ]);
    expect(list.inactive.map((i) => [i.name, i.accountEmail])).toEqual([
      ["Karol Jasny", null],
      ["Tomasz Lis", "tomasz@example.com"],
    ]);
  });
});
