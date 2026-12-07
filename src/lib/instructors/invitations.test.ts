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
    expect(parseInvitationFlash(encodeInvitationFlash({ invitationId: 7, token: TOKEN }))).toEqual({
      invitationId: 7,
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
  const ORIGIN = "http://localhost:4173";
  const list = composeInstructorList(
    [],
    [],
    [
      { id: 81, email: "nowa@example.com", expires_at: "2030-05-21T10:00:00Z" },
      { id: 82, email: "stara@example.com", expires_at: "2030-05-13T10:00:00Z" },
    ],
    [],
    NOW,
  );

  it("pokazuje link zaproszenia oczekującego — z adresem i terminem", () => {
    expect(invitationNotice(list, { invitationId: 81, token: TOKEN }, ORIGIN)).toEqual({
      email: "nowa@example.com",
      expiresLabel: "Ważne do 21 maja",
      link: `http://localhost:4173/auth/signup?zaproszenie=${TOKEN}`,
    });
  });

  it("bez flasha, dla wygasłego i dla zaproszenia, którego nie ma już wśród oczekujących — nic", () => {
    expect(invitationNotice(list, null, ORIGIN)).toBeNull();
    expect(invitationNotice(list, { invitationId: 82, token: TOKEN }, ORIGIN)).toBeNull();
    expect(invitationNotice(list, { invitationId: 99, token: TOKEN }, ORIGIN)).toBeNull();
  });
});
