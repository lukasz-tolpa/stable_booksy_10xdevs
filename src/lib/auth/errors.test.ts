import { describe, expect, it } from "vitest";
import {
  EMAIL_ADDRESS_INVALID,
  EMAIL_ADDRESS_NOT_AUTHORIZED,
  EMAIL_EXISTS,
  EMAIL_NOT_CONFIRMED,
  INVALID_CREDENTIALS,
  OUTAGE_MESSAGE,
  RATE_LIMITED,
  REQUEST_TIMEOUT,
  USER_ALREADY_EXISTS,
  WEAK_PASSWORD,
  authErrorMessage,
  invitationAcceptErrorMessage,
  isExpectedInvitationAcceptRefusal,
  isExpectedUserError,
  isProviderOutage,
  isTransportError,
} from "@/lib/auth/errors";

// Oracle: PRD NFR "interfejs po polsku" + test-plan §6.4 (bez `{}` i tekstu dostawcy).
// Zdania mówią, co zrobić dalej, a nie co poszło nie tak w GoTrue.
describe("authErrorMessage", () => {
  it("złe dane logowania mówią o e-mailu lub haśle", () => {
    expect(authErrorMessage(INVALID_CREDENTIALS, "signin")).toBe("Nieprawidłowy e-mail lub hasło.");
  });

  it("niepotwierdzony adres każe sprawdzić skrzynkę", () => {
    expect(authErrorMessage(EMAIL_NOT_CONFIRMED, "signin")).toContain("Sprawdź skrzynkę");
  });

  it("istniejące konto (oba kody GoTrue) każe się zalogować", () => {
    const message = authErrorMessage(USER_ALREADY_EXISTS, "signup");

    expect(message).toBe("Konto z tym adresem już istnieje. Zaloguj się.");
    expect(authErrorMessage(EMAIL_EXISTS, "signup")).toBe(message);
  });

  it("nieprawidłowy lub nieobsługiwany adres (oba kody) ma jedno zdanie o adresie", () => {
    const message = authErrorMessage(EMAIL_ADDRESS_INVALID, "signup");

    expect(message).toContain("adres e-mail");
    expect(authErrorMessage(EMAIL_ADDRESS_NOT_AUTHORIZED, "signup")).toBe(message);
  });

  it("słabe hasło i limit prób mają własne zdania", () => {
    expect(authErrorMessage(WEAK_PASSWORD, "signup")).toContain("Hasło");
    expect(authErrorMessage(RATE_LIMITED[0], "signin")).toContain("Zbyt wiele prób");
    expect(authErrorMessage(RATE_LIMITED[1], "signup")).toContain("Zbyt wiele prób");
  });

  it("timeout dostawcy to zdanie o chwilowym problemie", () => {
    expect(authErrorMessage(REQUEST_TIMEOUT, "signin")).toBe(OUTAGE_MESSAGE);
  });

  it("nieznany kod daje wariant domyślny zależny od akcji", () => {
    expect(authErrorMessage("42501", "signin")).toBe("Nie udało się zalogować. Spróbuj ponownie.");
    expect(authErrorMessage(undefined, "signup")).toBe("Nie udało się utworzyć konta. Spróbuj ponownie.");
  });

  // Zbiór jest zamknięty: cokolwiek wejdzie, wychodzi jedno z polskich zdań.
  // Regresja, którą łapie: przepuszczenie `error.message` ("Invalid login credentials",
  // "fetch failed", `{}`) do parametru `?error=`.
  it("każdy kod trafia w zamknięty zbiór polskich zdań bez treści dostawcy", () => {
    const known = [
      INVALID_CREDENTIALS,
      EMAIL_NOT_CONFIRMED,
      USER_ALREADY_EXISTS,
      EMAIL_EXISTS,
      WEAK_PASSWORD,
      EMAIL_ADDRESS_INVALID,
      EMAIL_ADDRESS_NOT_AUTHORIZED,
      ...RATE_LIMITED,
      REQUEST_TIMEOUT,
      undefined,
    ];
    const closedSet = new Set([
      ...known.map((code) => authErrorMessage(code, "signin")),
      ...known.map((code) => authErrorMessage(code, "signup")),
    ]);
    expect(closedSet.size).toBe(9);

    const probes = [...known, "42501", "", "PGRST116", "invalid_credentialsx", "bad_json", "unexpected_failure"];
    for (const action of ["signin", "signup"] as const) {
      for (const message of probes.map((code) => authErrorMessage(code, action))) {
        expect(closedSet.has(message)).toBe(true);
        expect(message).not.toMatch(/fetch|TypeError|Invalid login|rate limit|registered|\{\}/);
      }
    }
  });
});

describe("isTransportError", () => {
  // AuthRetryableFetchError z auth-js: brak kodu, status 0; TypeError z fetch: nic.
  it.each([
    [
      "AuthRetryableFetchError",
      { name: "AuthRetryableFetchError", status: 0, code: undefined, message: "fetch failed" },
    ],
    ["TypeError z fetch", new TypeError("fetch failed")],
    ["obiekt bez kodu i statusu", { message: "socket hang up" }],
  ])("%s to awaria transportu", (_label, value) => {
    expect(isTransportError(value)).toBe(true);
  });

  it.each([
    ["błąd auth z kodem", { code: "invalid_credentials", status: 400, message: "Invalid login credentials" }],
    ["błąd z samym statusem HTTP", { status: 500, message: "boom" }],
    ["null", null],
  ])("%s nie jest awarią transportu", (_label, value) => {
    expect(isTransportError(value)).toBe(false);
  });
});

describe("isProviderOutage", () => {
  it.each([
    ["transport", { name: "AuthRetryableFetchError", status: 0, code: undefined, message: "fetch failed" }],
    ["5xx z GoTrue", { code: "unexpected_failure", status: 500, message: "Database error querying schema" }],
    ["502 z bramki", { status: 502, message: "Bad Gateway" }],
  ])("%s to awaria dostawcy", (_label, value) => {
    expect(isProviderOutage(value)).toBe(true);
  });

  it.each([
    ["złe hasło", { code: "invalid_credentials", status: 400 }],
    ["odrzucona sesja", { code: "session_not_found", status: 403 }],
    ["null", null],
  ])("%s nie jest awarią dostawcy", (_label, value) => {
    expect(isProviderOutage(value)).toBe(false);
  });
});

describe("isExpectedUserError", () => {
  it.each([
    INVALID_CREDENTIALS,
    EMAIL_NOT_CONFIRMED,
    USER_ALREADY_EXISTS,
    EMAIL_EXISTS,
    WEAK_PASSWORD,
    EMAIL_ADDRESS_INVALID,
    EMAIL_ADDRESS_NOT_AUTHORIZED,
    ...RATE_LIMITED,
  ])("%s to błąd użytkownika, nie incydent", (code) => {
    expect(isExpectedUserError(code)).toBe(true);
  });

  it.each([REQUEST_TIMEOUT, "unexpected_failure", "", undefined])("%j wymaga wpisu w logu", (code) => {
    expect(isExpectedUserError(code)).toBe(false);
  });
});

// Ticket #171: przyjęcie zaproszenia przez zalogowane konto (`public.accept_instructor_invitation`) pierwszy raz
// oddaje aplikacji kody odmów bazy — przy rejestracji chował je GoTrue. Każda odmowa ma polskie zdanie, które
// mówi, co zrobić dalej; SB092 i SB093 to odmowy dla samego konta.
describe("invitationAcceptErrorMessage", () => {
  const ASK = "Poproś właściciela ośrodka o nowy link.";
  const REFUSALS: [string, string][] = [
    ["SB016", `Ten link zaproszenia jest nieprawidłowy — sprawdź, czy skopiowano go w całości. ${ASK}`],
    ["SB017", `Ten link zaproszenia wygasł — zaproszenie jest ważne 7 dni. ${ASK}`],
    ["SB018", `Ten link zaproszenia został wycofany albo zastąpiony nowszym. ${ASK}`],
    [
      "SB019",
      "Ten link zaproszenia został już wykorzystany. Jeśli to Twoje konto, zaloguj się; jeśli nie, poproś właściciela ośrodka o nowy link.",
    ],
    [
      "SB020",
      "To zaproszenie wystawiono na inny adres e-mail niż adres Twojego konta. Zaloguj się na konto z tym adresem albo poproś właściciela ośrodka o zaproszenie na adres swojego konta.",
    ],
    ["SB021", `Instruktor z tego zaproszenia jest nieaktywny w ośrodku. ${ASK}`],
    [
      "SB022",
      "Instruktor z tego zaproszenia ma już konto. Jeśli to Ty, zaloguj się; jeśli nie, poproś właściciela ośrodka o nowy link.",
    ],
    [
      "SB092",
      "To konto zostało założone do prowadzenia ośrodka i nie przyjmuje zaproszeń. Poproś właściciela ośrodka o zaproszenie na adres innego konta.",
    ],
    [
      "SB093",
      "Twoje konto uczy już w innym ośrodku. Zmianę ośrodka trzeba potwierdzić — otwórz link zaproszenia jeszcze raz.",
    ],
  ];
  const FAILED = "Nie udało się przyjąć zaproszenia. Spróbuj ponownie.";

  it.each(REFUSALS)("odmowa %s ma własne zdanie", (code, message) => {
    expect(invitationAcceptErrorMessage(code)).toBe(message);
  });

  it.each([["42501"], ["23505"], [""], ["sb092"], ["SB0930"], ["SB015"], ["PGRST202"], [undefined]])(
    "kod %j daje dokładnie wariant awarii",
    (code) => {
      expect(invitationAcceptErrorMessage(code)).toBe(FAILED);
    },
  );

  it("odmowy to zamknięty zbiór polskich zdań bez kodu i tekstu bazy", () => {
    const probes = [...REFUSALS.map(([code]) => code), "42501", "23505", "", "fetch failed", undefined];
    const messages = new Set(probes.map((code) => invitationAcceptErrorMessage(code)));
    expect(messages).toEqual(new Set([...REFUSALS.map(([, message]) => message), FAILED]));
    expect(messages.size).toBe(10);
    for (const message of messages) {
      expect(message).not.toMatch(/SB0|duplicate key|violates|fetch|Nieznany token|juz|\{\}/);
    }
  });

  it.each(REFUSALS.map(([code]) => code))("odmowa %s jest spodziewana (bez logu)", (code) => {
    expect(isExpectedInvitationAcceptRefusal(code)).toBe(true);
  });

  it.each(["42501", "23505", "SB015", "", undefined])("kod %j nie jest spodziewaną odmową", (code) => {
    expect(isExpectedInvitationAcceptRefusal(code)).toBe(false);
  });
});
