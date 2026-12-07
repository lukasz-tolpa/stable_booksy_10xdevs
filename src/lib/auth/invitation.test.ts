import { describe, expect, it } from "vitest";
import type { AccountState, InstructorStanding } from "@/lib/auth/account";
import {
  isInvitationToken,
  isLinkedPerson,
  returnInvitationToken,
  sessionInvitation,
  signInRouteForInvitation,
  signupInvitation,
  toInvitationRow,
  type InvitationState,
} from "@/lib/auth/invitation";
import { RETURN_PARAM } from "@/lib/instructors/invitations";

const TOKEN = "0123456789abcdef".repeat(4);
const STABLE = "Stajnia Nad Rzeką";
const EMAIL = "tomasz.lis@example.com";

/**
 * Wiersz zaproszenia; `registered` — czy adres zaproszenia ma już konto (baza mówi to tylko o żywym), `ownStable` —
 * czy zaprasza ośrodek, z którego instruktorem zalogowane konto jest już powiązane.
 */
function row(state: InvitationState, registered = false, ownStable = false) {
  return { stable_name: STABLE, email: EMAIL, state, email_registered: registered, own_stable: ownStable };
}

describe("isInvitationToken", () => {
  it("rozpoznaje token z linku zaproszenia (64 znaki [0-9a-f])", () => {
    expect(isInvitationToken(TOKEN)).toBe(true);
  });

  it.each([[null], [undefined], [""], ["abc"], [TOKEN.toUpperCase()], [`${TOKEN} `], ["z".repeat(64)]])(
    "odrzuca %j",
    (value) => {
      expect(isInvitationToken(value)).toBe(false);
    },
  );
});

// US 16 i 19: żywe zaproszenie otwiera formularz z adresem i nazwą ośrodka; każdy inny stan
// daje jasny powód i prośbę o nowy link od właściciela.
describe("toInvitationRow", () => {
  it("przepuszcza wiersz ze znanym stanem", () => {
    expect(toInvitationRow({ ...row("expired"), state: "expired" })).toEqual(row("expired"));
  });

  it("przenosi informację, że adres żywego zaproszenia ma już konto", () => {
    expect(toInvitationRow(row("live", true))).toEqual(row("live", true));
  });

  it("przenosi informację, że zaprasza ośrodek, z którym konto jest już powiązane", () => {
    expect(toInvitationRow(row("live", true, true))).toEqual(row("live", true, true));
  });

  it("stan, którego aplikacja nie zna, i brak wiersza dają nieznane zaproszenie", () => {
    expect(toInvitationRow({ ...row("live"), state: "cos-nowego" })).toBeNull();
    expect(toInvitationRow(null)).toBeNull();
  });
});

describe("signupInvitation", () => {
  it("żywe zaproszenie otwiera formularz z nazwą ośrodka i adresem zaproszenia", () => {
    expect(signupInvitation(TOKEN, row("live"))).toEqual({
      kind: "open",
      token: TOKEN,
      stableName: STABLE,
      email: EMAIL,
    });
  });

  // Spec #162, historyjka 21: osoba z kontem nie zakłada drugiego — link prowadzi do logowania na to konto.
  it("żywe zaproszenie na adres, który ma już konto, prowadzi do logowania zamiast rejestracji", () => {
    expect(signupInvitation(TOKEN, row("live", true))).toEqual({
      kind: "sign-in",
      token: TOKEN,
      stableName: STABLE,
      email: EMAIL,
    });
  });

  it.each([
    ["nieznany token", null, "Ten link zaproszenia jest nieprawidłowy"],
    ["wygasłe", row("expired"), "Ten link zaproszenia wygasł"],
    ["wycofane", row("revoked"), "Ten link zaproszenia został wycofany"],
    ["wykorzystane", row("accepted"), "Ten link zaproszenia został już wykorzystany"],
    [
      "nieznany stan",
      toInvitationRow({ ...row("live"), state: "cos-nowego" }),
      "Ten link zaproszenia jest nieprawidłowy",
    ],
  ])("%s — powód i prośba o nowy link od właściciela", (_name, invitation, reason) => {
    const result = signupInvitation(TOKEN, invitation);
    expect(result.kind).toBe("refused");
    if (result.kind === "refused") {
      expect(result.message).toContain(reason);
      expect(result.message).toMatch(/[Pp]oproś właściciela ośrodka o nowy link\.$/);
    }
  });

  it("odmowy to zamknięty zbiór polskich zdań bez tekstu dostawcy", () => {
    const refusals: InvitationState[] = ["expired", "revoked", "accepted"];
    const states = [null, ...refusals.map((state) => row(state))];
    const messages = states.map((invitation) => {
      const result = signupInvitation(TOKEN, invitation);
      return result.kind === "refused" ? result.message : "";
    });
    expect(new Set(messages).size).toBe(states.length);
    for (const message of messages) {
      expect(message).not.toMatch(/SB0|expired|revoked|accepted|null/);
    }
  });

  it("wykorzystany link prowadzi do logowania, pozostałe na stronę główną", () => {
    const target = (invitation: ReturnType<typeof row> | null) => {
      const result = signupInvitation(TOKEN, invitation);
      return result.kind === "refused" ? result.href : null;
    };
    expect(target(row("accepted"))).toBe("/auth/signin");
    expect(target(row("expired"))).toBe("/");
    expect(target(null)).toBe("/");
  });
});

// Ticket #171: powrót po zalogowaniu prowadzi wyłącznie pod adres zaproszenia w aplikacji; każdy inny adres —
// spoza aplikacji albo inna jej strona — jest odrzucany. Adres powrotu przychodzi z przeglądarki, więc jest
// tylko nośnikiem tokenu: stronę, na którą logowanie wraca, aplikacja składa sama.
describe("returnInvitationToken", () => {
  const INVITATION = `/auth/signup?zaproszenie=${TOKEN}`;

  it("przyjmuje adres zaproszenia w aplikacji i oddaje jego token", () => {
    expect(returnInvitationToken(INVITATION)).toBe(TOKEN);
  });

  it.each([
    ["brak adresu", null],
    ["brak adresu (undefined)", undefined],
    ["pusty adres", ""],
    ["adres spoza aplikacji", `https://evil.example/auth/signup?zaproszenie=${TOKEN}`],
    ["adres bez protokołu spoza aplikacji", `//evil.example/auth/signup?zaproszenie=${TOKEN}`],
    ["ukośniki odwrotne", `/\\evil.example/auth/signup?zaproszenie=${TOKEN}`],
    ["ukośnik odwrotny w adresie zaproszenia", `/auth\\signup?zaproszenie=${TOKEN}`],
    ["inna strona aplikacji", "/jezdziec"],
    ["inna strona aplikacji z tokenem", `/osrodek?zaproszenie=${TOKEN}`],
    ["rejestracja bez zaproszenia", "/auth/signup"],
    ["token o złej postaci", "/auth/signup?zaproszenie=abc"],
    ["token wielkimi literami", `/auth/signup?zaproszenie=${TOKEN.toUpperCase()}`],
    ["dopisany parametr", `${INVITATION}&powrot=https://evil.example`],
    ["dopisany fragment", `${INVITATION}#https://evil.example`],
    ["spacja na początku", ` ${INVITATION}`],
    ["adres zakodowany drugi raz", encodeURIComponent(INVITATION)],
  ])("odrzuca: %s", (_name, value) => {
    expect(returnInvitationToken(value)).toBeNull();
  });
});

describe("signInRouteForInvitation", () => {
  it("prowadzi do logowania z adresem zaproszenia jako adresem powrotu", () => {
    const route = new URL(signInRouteForInvitation(TOKEN), "https://getona.horse");
    expect(route.pathname).toBe("/auth/signin");
    expect([...route.searchParams.keys()]).toEqual([RETURN_PARAM]);
    expect(route.searchParams.get(RETURN_PARAM)).toBe(`/auth/signup?zaproszenie=${TOKEN}`);
  });

  it("adres powrotu z tej trasy logowanie przyjmuje z powrotem", () => {
    const route = new URL(signInRouteForInvitation(TOKEN), "https://getona.horse");
    expect(returnInvitationToken(route.searchParams.get(RETURN_PARAM))).toBe(TOKEN);
  });
});

// Ticket #171 i historyjki 22, 25–27, 30 spec #162: co ekran zaproszenia pokazuje zalogowanemu kontu. Kolejność
// powodów jest ta sama co w bazie (`public.accept_instructor_invitation`): najpierw link, potem adres, na końcu
// samo konto.
describe("sessionInvitation", () => {
  const HOME = "/jezdziec";
  const SIGN_IN = `/auth/signin?powrot=${encodeURIComponent(`/auth/signup?zaproszenie=${TOKEN}`)}`;
  const person = (standing: InstructorStanding = "none"): AccountState => ({ person: true, standing });
  const founded = (standing: InstructorStanding = "none"): AccountState => ({ person: false, standing });
  const session = (account: AccountState = person(), email: string = EMAIL) => ({ email, account, home: HOME });

  it("konto o adresie zaproszenia, bez instruktora, dostaje „Dołącz do ośrodka” z nazwą ośrodka", () => {
    expect(sessionInvitation(TOKEN, row("live", true), session())).toEqual({
      kind: "join",
      token: TOKEN,
      stableName: STABLE,
      email: EMAIL,
    });
  });

  it("adres konta jest porównywany z adresem zaproszenia bez wielkości liter i spacji na brzegach", () => {
    const view = sessionInvitation(TOKEN, row("live", true), session(person(), "  Tomasz.Lis@Example.COM "));
    expect(view.kind).toBe("join");
  });

  it("konto o innym adresie czyta, na jaki adres wystawiono zaproszenie, i może zalogować się na tamto konto", () => {
    expect(sessionInvitation(TOKEN, row("live", true), session(person(), "anna.kowalska@example.com"))).toEqual({
      kind: "other-address",
      stableName: STABLE,
      invitationEmail: EMAIL,
      accountEmail: "anna.kowalska@example.com",
      signInHref: SIGN_IN,
      homeHref: HOME,
    });
  });

  it.each([
    ["przed założeniem ośrodka", founded("none")],
    ["właściciel", founded("owner")],
  ])("konto założone do prowadzenia ośrodka (%s) nie dostaje przycisku, tylko powód", (_name, account) => {
    expect(sessionInvitation(TOKEN, row("live", true), session(account))).toEqual({
      kind: "refused",
      heading: "To konto nie może przyjąć zaproszenia",
      message:
        "To konto zostało założone do prowadzenia ośrodka i nie przyjmuje zaproszeń. Poproś właściciela ośrodka o zaproszenie na adres innego konta.",
      href: HOME,
      linkText: "Wróć do swojego konta",
    });
  });

  // Ticket #172 (historyjki 23, 29): zmiana ośrodka wymaga świadomej zgody na ekranie z nazwami obu ośrodków.
  const OLD_STABLE = "Stadnina Pod Dębem";
  const linked = (standing: InstructorStanding, active = true) => ({
    ...session(person(standing)),
    link: { name: "Joanna Wrona", stableName: OLD_STABLE, active },
  });

  it.each([
    ["aktywnym", "instructor" as const],
    ["aktywnym, z uprawnieniem do układania grafiku", "arranging-instructor" as const],
  ])("konto powiązane z instruktorem (%s) dostaje ekran zmiany ośrodka z nazwami obu ośrodków", (_name, standing) => {
    expect(sessionInvitation(TOKEN, row("live", true), linked(standing))).toEqual({
      kind: "change",
      token: TOKEN,
      stableName: STABLE,
      previousStableName: OLD_STABLE,
      lead: "Zaczynasz uczyć w ośrodku Stajnia Nad Rzeką, przestajesz w ośrodku Stadnina Pod Dębem. Konto uczy w jednym ośrodku naraz.",
      note: "Instruktor (Joanna Wrona) zostaje w ośrodku Stadnina Pod Dębem jako nieaktywny; o zapisach na jego sloty decyduje ośrodek. Z dawnego ośrodka nie zobaczysz już slotów, zapisów ani powiadomień. Twoje jazdy, konie i podsumowania zostają.",
      homeHref: HOME,
    });
  });

  it("konto powiązane ze zdezaktywowanym instruktorem przyjmuje zaproszenie tą samą drogą, przez potwierdzenie", () => {
    expect(sessionInvitation(TOKEN, row("live", true), linked("inactive", false))).toEqual({
      kind: "change",
      token: TOKEN,
      stableName: STABLE,
      previousStableName: OLD_STABLE,
      lead: "Zaczynasz uczyć w ośrodku Stajnia Nad Rzeką. Konto przestaje być powiązane z instruktorem (Joanna Wrona) dezaktywowanym w ośrodku Stadnina Pod Dębem.",
      note: "Z dawnego ośrodka nie zobaczysz już slotów, zapisów ani powiadomień. Twoje jazdy, konie i podsumowania zostają.",
      homeHref: HOME,
    });
  });

  // Ticket #182: właściciel zdezaktywował instruktora i zaprasza tę samą osobę ponownie. Ośrodka nikt nie zmienia,
  // więc osoba przyjmuje zaproszenie zwyczajnie — baza bez zgody na zmianę aktywuje tego samego instruktora.
  it("konto zdezaktywowane w ośrodku, który zaprasza je ponownie, dostaje „Dołącz do ośrodka”, nie zmianę ośrodka", () => {
    expect(sessionInvitation(TOKEN, row("live", true, true), linked("inactive", false))).toEqual({
      kind: "join",
      token: TOKEN,
      stableName: STABLE,
      email: EMAIL,
    });
  });

  it("konto powiązane z instruktorem, którego nazw nie wczytano, czyta powód zamiast ekranu bez nazw", () => {
    expect(sessionInvitation(TOKEN, row("live", true), session(person("instructor")))).toEqual({
      kind: "refused",
      heading: "To konto nie może przyjąć zaproszenia",
      message:
        "Twoje konto uczy już w innym ośrodku. Zmianę ośrodka trzeba potwierdzić — otwórz link zaproszenia jeszcze raz.",
      href: HOME,
      linkText: "Wróć do swojego konta",
    });
  });

  it("konto bez instruktora dostaje „Dołącz do ośrodka”, nawet gdy strona podała powiązanie", () => {
    expect(sessionInvitation(TOKEN, row("live", true), { ...linked("none"), account: person("none") }).kind).toBe(
      "join",
    );
  });

  it("gdy powiązania konta nie udało się wczytać, przycisk zostaje — rozstrzyga baza", () => {
    expect(sessionInvitation(TOKEN, row("live", true), session(person("unknown"))).kind).toBe("join");
  });

  it("inny adres ma pierwszeństwo przed powodem dla samego konta", () => {
    const view = sessionInvitation(TOKEN, row("live", true), session(founded("owner"), "osrodek.debem@example.com"));
    expect(view.kind).toBe("other-address");
  });

  it.each([
    ["nieznany token", null, "Ten link zaproszenia jest nieprawidłowy"],
    ["wygasłe", row("expired"), "Ten link zaproszenia wygasł"],
    ["wycofane", row("revoked"), "Ten link zaproszenia został wycofany"],
    ["wykorzystane", row("accepted"), "Ten link zaproszenia został już wykorzystany"],
  ])("link, który nie działa (%s), pokazuje powód i wyjście na stronę startową konta", (_name, invitation, reason) => {
    // Także konto o innym adresie i konto do prowadzenia ośrodka czytają powód linku, nie powód dla siebie.
    for (const account of [session(), session(person(), "anna.kowalska@example.com"), session(founded("owner"))]) {
      const view = sessionInvitation(TOKEN, invitation, account);
      expect(view).toMatchObject({
        kind: "refused",
        heading: "Link zaproszenia nie działa",
        href: HOME,
        linkText: "Wróć do swojego konta",
      });
      expect(view.kind === "refused" && view.message).toContain(reason);
    }
  });
});

describe("isLinkedPerson", () => {
  it.each([
    ["instructor", true],
    ["arranging-instructor", true],
    ["inactive", true],
    ["none", false],
    ["unknown", false],
  ] as const)("konto osoby ze stanem %s: powiązane z instruktorem = %s", (standing, expected) => {
    expect(isLinkedPerson({ person: true, standing })).toBe(expected);
  });

  it("konto założone do prowadzenia ośrodka nie zmienia ośrodka, także właściciel", () => {
    expect(isLinkedPerson({ person: false, standing: "owner" })).toBe(false);
    expect(isLinkedPerson({ person: false, standing: "instructor" })).toBe(false);
  });
});
