import { describe, expect, it } from "vitest";
import {
  encodeInvitationFlash,
  invitationLink,
  invitationNotice,
  parseInvitationFlash,
} from "@/lib/instructors/invitations";
import { composeInstructorList } from "@/lib/instructors/list";

const TOKEN = "0123456789abcdef".repeat(4);
const NOW = new Date("2030-05-14T10:30:00Z");

describe("invitationLink", () => {
  it("prowadzi na rejestrację z tokenem w parametrze „zaproszenie”", () => {
    expect(invitationLink("https://getona.horse", TOKEN)).toBe(`https://getona.horse/auth/signup?zaproszenie=${TOKEN}`);
  });
});

describe("flash linku zaproszenia", () => {
  it("odczytuje to, co zapisał endpoint", () => {
    expect(parseInvitationFlash(encodeInvitationFlash({ instructorId: 7, token: TOKEN }))).toEqual({
      instructorId: 7,
      token: TOKEN,
    });
  });

  it.each([undefined, "", "7", `x.${TOKEN}`, `7.${TOKEN.slice(1)}`, `7.${TOKEN.toUpperCase()}`, `0.${TOKEN}`])(
    "odrzuca wartość %j",
    (value) => {
      expect(parseInvitationFlash(value)).toBeNull();
    },
  );
});

describe("invitationNotice", () => {
  const joanna = { id: 1, name: "Joanna Wrona", active: true };
  const karol = { id: 2, name: "Karol Jasny", active: true };
  const list = composeInstructorList(
    [joanna, karol],
    [],
    [{ id: 1, instructor_id: joanna.id, email: "joanna@example.com", expires_at: "2030-05-21T10:00:00Z" }],
    [],
    NOW,
  );

  it("pokazuje link instruktora, który ma żywe zaproszenie — z adresem i terminem", () => {
    expect(invitationNotice(list, { instructorId: joanna.id, token: TOKEN }, "http://localhost:4173")).toEqual({
      instructorName: "Joanna Wrona",
      email: "joanna@example.com",
      expiresLabel: "Zaproszenie ważne do 21 maja",
      link: `http://localhost:4173/auth/signup?zaproszenie=${TOKEN}`,
    });
  });

  it("bez flasha albo dla instruktora bez żywego zaproszenia — nic", () => {
    expect(invitationNotice(list, null, "http://localhost:4173")).toBeNull();
    expect(invitationNotice(list, { instructorId: karol.id, token: TOKEN }, "http://localhost:4173")).toBeNull();
    expect(invitationNotice(list, { instructorId: 99, token: TOKEN }, "http://localhost:4173")).toBeNull();
  });
});

describe("flash i link zaproszenia samym adresem (#181)", () => {
  const list = composeInstructorList(
    [],
    [],
    [{ id: 81, instructor_id: null, email: "nowa@example.com", expires_at: "2030-05-21T10:00:00Z" }],
    [],
    NOW,
  );

  it("flash zaproszenia odczytuje to, co zapisał endpoint — i nie myli go z flashem instruktora", () => {
    const value = encodeInvitationFlash({ invitationId: 81, token: TOKEN });
    expect(parseInvitationFlash(value)).toEqual({ invitationId: 81, token: TOKEN });
    expect(value).not.toBe(encodeInvitationFlash({ instructorId: 81, token: TOKEN }));
  });

  it("pokazuje link zaproszenia oczekującego — z adresem i terminem, bez nazwy instruktora", () => {
    expect(invitationNotice(list, { invitationId: 81, token: TOKEN }, "http://localhost:4173")).toEqual({
      instructorName: null,
      email: "nowa@example.com",
      expiresLabel: "Ważne do 21 maja",
      link: `http://localhost:4173/auth/signup?zaproszenie=${TOKEN}`,
    });
  });

  it("zaproszenie, którego nie ma już wśród oczekujących — nic", () => {
    expect(invitationNotice(list, { invitationId: 82, token: TOKEN }, "http://localhost:4173")).toBeNull();
  });
});
