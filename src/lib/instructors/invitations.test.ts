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
    for (const delivery of ["sent", "failed", "limited", "off"] as const) {
      const flash = { invitationId: 7, token: TOKEN, delivery };
      expect(parseInvitationFlash(encodeInvitationFlash(flash))).toEqual(flash);
    }
  });

  it.each([
    undefined,
    "",
    "7",
    `7.${TOKEN}`,
    `7.${TOKEN}.delivered`,
    `x.${TOKEN}.sent`,
    `7.${TOKEN.slice(1)}.sent`,
    `7.${TOKEN.toUpperCase()}.sent`,
    `0.${TOKEN}.sent`,
  ])("odrzuca wartość %j", (value) => {
    expect(parseInvitationFlash(value)).toBeNull();
  });
});

describe("invitationNotice", () => {
  const ORIGIN = "http://localhost:4173";
  const list = composeInstructorList(
    [],
    [],
    [
      { id: 81, email: "nowa@example.com", expires_at: "2030-05-21T10:00:00Z", email_sent_at: null },
      { id: 82, email: "stara@example.com", expires_at: "2030-05-13T10:00:00Z", email_sent_at: null },
    ],
    [],
    NOW,
  );

  it("po wysłaniu e-maila potwierdza adres, a link daje jako zapas", () => {
    expect(invitationNotice(list, { invitationId: 81, token: TOKEN, delivery: "sent" }, ORIGIN)).toEqual({
      variant: "success",
      message: "Wysłaliśmy zaproszenie na adres nowa@example.com",
      hint: "Jeśli e-mail nie dotrze, przekaż link sam.",
      expiresLabel: "Ważne do 21 maja",
      link: `http://localhost:4173/auth/signup?zaproszenie=${TOKEN}`,
    });
  });

  it("po nieudanej wysyłce mówi, że właściciel ma przekazać link sam", () => {
    expect(invitationNotice(list, { invitationId: 81, token: TOKEN, delivery: "failed" }, ORIGIN)).toMatchObject({
      variant: "warning",
      message: "Nie udało się wysłać e-maila. Przekaż link sam.",
      hint: "Zaproszenie dla adresu nowa@example.com czeka na przyjęcie.",
      link: `http://localhost:4173/auth/signup?zaproszenie=${TOKEN}`,
    });
  });

  it("po przekroczeniu limitu mówi o limicie i linku, bez szczegółów, które zdradzałyby inny ośrodek (#187)", () => {
    expect(invitationNotice(list, { invitationId: 81, token: TOKEN, delivery: "limited" }, ORIGIN)).toMatchObject({
      variant: "warning",
      message: "Nie wysłaliśmy e-maila, bo osiągnięto limit wysyłki. Przekaż link sam.",
      hint: "Zaproszenie dla adresu nowa@example.com czeka na przyjęcie.",
      link: `http://localhost:4173/auth/signup?zaproszenie=${TOKEN}`,
    });
  });

  it("bez konfiguracji poczty daje link do przekazania, bez słowa o błędzie", () => {
    expect(invitationNotice(list, { invitationId: 81, token: TOKEN, delivery: "off" }, ORIGIN)).toMatchObject({
      variant: "info",
      message: "Zaproszenie dla adresu nowa@example.com jest gotowe.",
      hint: "Przekaż link tej osobie SMS-em, komunikatorem albo e-mailem.",
      link: `http://localhost:4173/auth/signup?zaproszenie=${TOKEN}`,
    });
  });

  it("bez flasha, dla wygasłego i dla zaproszenia, którego nie ma już wśród oczekujących — nic", () => {
    expect(invitationNotice(list, null, ORIGIN)).toBeNull();
    expect(invitationNotice(list, { invitationId: 82, token: TOKEN, delivery: "sent" }, ORIGIN)).toBeNull();
    expect(invitationNotice(list, { invitationId: 99, token: TOKEN, delivery: "sent" }, ORIGIN)).toBeNull();
  });
});
