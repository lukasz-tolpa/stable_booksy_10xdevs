import type { User } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { OUTAGE_MESSAGE } from "@/lib/auth/errors";
import {
  authFailureMessage,
  currentUser,
  resolveRole,
  retryOnFutureToken,
  signOutUser,
  signUpOutcome,
  type RoleLoader,
  type SessionClient,
} from "@/lib/auth/session";
import type { LogEntry } from "@/lib/log";

// Stub strukturalny (M3L2): awarie częściowe - odmowa wylogowania, błąd zapytania o profil,
// GoTrue nieosiągalny, rejestracja bez sesji - nie dają się wywołać na prawdziwym stacku,
// więc klient jest obiektem zwracającym zadane `{ data, error }`, a loader roli funkcją. Bez mockowania modułów.

/** Argument, który `signUpOutcome` podaje klientowi - kontrakt metadanych konta. */
type SignUpArgs = Parameters<SessionClient["auth"]["signUp"]>[0];

interface Results {
  signOut?: { error: unknown };
  /** Klient rzuca (np. TypeError z fetch) zamiast zwrócić `{ error }`. */
  signOutThrows?: Error;
  getUser?: { data: { user: User | null }; error: unknown };
  getUserThrows?: Error;
  signUp?: { data: { user: User | null; session: object | null }; error: unknown };
  signUpThrows?: Error;
  /** Podstawiona tablica zbiera argumenty `signUp` - inaczej payload jest nieobserwowalny. */
  signUpCalls?: SignUpArgs[];
}

function roleLoader(result: { data: { role: string } | null; error: unknown }): RoleLoader {
  return () => Promise.resolve(result);
}

// Minimalny użytkownik GoTrue - helpery czytają tylko `id`; reszta pól nie ma znaczenia.
function fakeUser(id: string): User {
  return { id, app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "" };
}

function stubClient(results: Results): SessionClient {
  return {
    auth: {
      signOut: () =>
        results.signOutThrows
          ? Promise.reject(results.signOutThrows)
          : Promise.resolve(results.signOut ?? { error: null }),
      getUser: () =>
        results.getUserThrows
          ? Promise.reject(results.getUserThrows)
          : Promise.resolve(results.getUser ?? { data: { user: null }, error: null }),
      signUp: (credentials) => {
        results.signUpCalls?.push(credentials);
        return results.signUpThrows
          ? Promise.reject(results.signUpThrows)
          : Promise.resolve(results.signUp ?? { data: { user: null, session: null }, error: null });
      },
    },
  };
}

const AUTH_OUTAGE = { name: "AuthRetryableFetchError", status: 0, code: undefined, message: "fetch failed" };

describe("signOutUser", () => {
  it("odmowa GoTrue nie udaje wylogowania i oddaje błąd", async () => {
    const error = { status: 500, message: "boom" };

    await expect(signOutUser(stubClient({ signOut: { error } }))).resolves.toEqual({ ok: false, error });
  });

  it("wyjątek z klienta też jest porażką, nie wybuchem", async () => {
    const thrown = new TypeError("fetch failed");

    const result = await signOutUser(stubClient({ signOutThrows: thrown }));

    expect(result).toEqual({ ok: false, error: thrown });
  });

  it("brak błędu to udane wylogowanie", async () => {
    await expect(signOutUser(stubClient({ signOut: { error: null } }))).resolves.toEqual({ ok: true });
  });
});

describe("resolveRole", () => {
  it("błąd zapytania o profil to awaria, nie brak roli", async () => {
    const error = { code: "PGRST000", message: "connection refused" };

    await expect(resolveRole(roleLoader({ data: null, error }), "u1")).resolves.toEqual({ kind: "outage", error });
  });

  it.each([
    ["brak wiersza profilu", null],
    ["rola spoza aplikacji", { role: "admin" }],
  ])("%s to brak roli", async (_label, data) => {
    await expect(resolveRole(roleLoader({ data, error: null }), "u1")).resolves.toEqual({ kind: "no-role" });
  });

  it("profil z rolą jeźdźca daje rolę", async () => {
    await expect(resolveRole(roleLoader({ data: { role: "rider" }, error: null }), "u1")).resolves.toEqual({
      kind: "role",
      role: "rider",
    });
  });
});

describe("currentUser", () => {
  it("GoTrue nieosiągalny to awaria, nie anonim", async () => {
    await expect(currentUser(stubClient({ getUser: { data: { user: null }, error: AUTH_OUTAGE } }))).resolves.toEqual({
      kind: "outage",
      error: AUTH_OUTAGE,
    });
  });

  // GoTrue odpowiada, ale sam ma awarię (np. bez bazy): 5xx to problem dostawcy,
  // nie sesji użytkownika - komunikat o chwilowym problemie, nie "Sesja wygasła".
  it("błąd 5xx z GoTrue to awaria, nie wygaśnięcie", async () => {
    const error = { code: "unexpected_failure", status: 500, message: "Database error querying schema" };

    await expect(currentUser(stubClient({ getUser: { data: { user: null }, error } }))).resolves.toEqual({
      kind: "outage",
      error,
    });
  });

  // Kształt, który auth-js naprawdę oddaje przy awarii odświeżania tokenu (AuthApiError);
  // odrzuconą sesję (403 session_not_found) auth-js sam zamienia na AuthSessionMissingError
  // i czyści ciasteczko - to przypadek "anonim" wyżej, nie ten.
  it("awaria odświeżania tokenu to wygaśnięcie sesji", async () => {
    const error = {
      name: "AuthApiError",
      code: "refresh_token_not_found",
      status: 400,
      message: "Invalid Refresh Token",
    };

    await expect(currentUser(stubClient({ getUser: { data: { user: null }, error } }))).resolves.toEqual({
      kind: "expired",
      error,
    });
  });

  it("wyjątek klienta przy odczycie sesji to awaria, nie 500", async () => {
    const thrown = new TypeError("cookie adapter down");

    await expect(currentUser(stubClient({ getUserThrows: thrown }))).resolves.toEqual({
      kind: "outage",
      error: thrown,
    });
  });

  // auth-js zgłasza brak ciasteczka sesji jako AuthSessionMissingError (400, bez kodu):
  // to zwykły anonim, nie wygaśnięcie - inaczej każdy gość na trasie chronionej
  // widziałby "Sesja wygasła", a każde anonimowe żądanie trafiałoby do logu.
  it("brak ciasteczka sesji (AuthSessionMissingError) to anonim, nie wygaśnięcie", async () => {
    const error = { name: "AuthSessionMissingError", status: 400, code: undefined, message: "Auth session missing!" };

    await expect(currentUser(stubClient({ getUser: { data: { user: null }, error } }))).resolves.toEqual({
      kind: "anonymous",
    });
  });

  it("brak użytkownika bez błędu to anonim", async () => {
    await expect(currentUser(stubClient({ getUser: { data: { user: null }, error: null } }))).resolves.toEqual({
      kind: "anonymous",
    });
  });

  it("użytkownik z ważną sesją wraca w całości", async () => {
    const user = fakeUser("u1");

    await expect(currentUser(stubClient({ getUser: { data: { user }, error: null } }))).resolves.toEqual({
      kind: "user",
      user,
    });
  });
});

describe("signUpOutcome", () => {
  const input = {
    email: "nowy@example.com",
    password: "sekret123",
    role: "rider" as const,
    fullName: "Anna Kowalska",
  };

  // FR-005: ośrodek widzi listę zapisów godzina-koń-jeździec, więc imię musi dotrzeć
  // do profilu. Profil zakłada trigger `handle_new_user` z metadanych konta, a jedyne,
  // co robi aplikacja, to podanie ich przy rejestracji - i to jest tu asercjonowane.
  it("przekazuje rolę i imię jeźdźca w metadanych konta", async () => {
    const signUpCalls: SignUpArgs[] = [];
    const client = stubClient({
      signUp: { data: { user: fakeUser("u2"), session: {} }, error: null },
      signUpCalls,
    });

    await signUpOutcome(client, input);

    expect(signUpCalls[0]?.options?.data).toEqual({ role: "rider", full_name: "Anna Kowalska" });
  });

  // #75: zaproszenie przyjmuje trigger `handle_new_user` przy zakładaniu konta, więc token
  // z linku musi dotrzeć w metadanych — bez niego powstałoby zwykłe konto bez instruktora.
  // #168: konto z zaproszenia jest kontem osoby, więc rodzaj w metadanych to `rider`.
  it("przekazuje token zaproszenia w metadanych konta osoby", async () => {
    const signUpCalls: SignUpArgs[] = [];
    const client = stubClient({
      signUp: { data: { user: fakeUser("u3"), session: {} }, error: null },
      signUpCalls,
    });

    await signUpOutcome(client, { ...input, role: "rider", invitationToken: "ab".repeat(32) });

    expect(signUpCalls[0]?.options?.data).toEqual({
      role: "rider",
      full_name: "Anna Kowalska",
      invitation_token: "ab".repeat(32),
    });
  });

  it("konto bez sesji wymaga potwierdzenia, a nie wejścia do panelu", async () => {
    const client = stubClient({ signUp: { data: { user: fakeUser("u2"), session: null }, error: null } });

    await expect(signUpOutcome(client, input)).resolves.toEqual({ kind: "confirm" });
  });

  it("konto z sesją wchodzi do przestrzeni wysłanej roli", async () => {
    const client = stubClient({ signUp: { data: { user: fakeUser("u2"), session: {} }, error: null } });

    await expect(signUpOutcome(client, input)).resolves.toEqual({ kind: "session", role: "rider" });
  });

  it("błąd GoTrue wraca w całości do zmapowania", async () => {
    const error = { code: "user_already_exists", status: 422, message: "User already registered" };
    const client = stubClient({ signUp: { data: { user: null, session: null }, error } });

    await expect(signUpOutcome(client, input)).resolves.toEqual({ kind: "error", error });
  });

  it("wyjątek klienta przy rejestracji to błąd do zmapowania, nie 500", async () => {
    const thrown = new TypeError("cookie adapter down");

    await expect(signUpOutcome(stubClient({ signUpThrows: thrown }), input)).resolves.toEqual({
      kind: "error",
      error: thrown,
    });
  });
});

describe("authFailureMessage", () => {
  function capture() {
    const entries: LogEntry[] = [];
    return { entries, sink: (entry: LogEntry) => entries.push(entry) };
  }

  it("awaria dostawcy daje zdanie o chwilowym problemie i wpis w logu", () => {
    const { entries, sink } = capture();
    const error = { name: "AuthRetryableFetchError", status: 0, code: undefined, message: "fetch failed" };

    expect(authFailureMessage("auth:signin", error, "signin", sink)).toBe(OUTAGE_MESSAGE);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ scope: "auth:signin", message: "fetch failed" });
  });

  it("błąd użytkownika (złe hasło) daje polskie zdanie bez wpisu w logu", () => {
    const { entries, sink } = capture();
    const error = { code: "invalid_credentials", status: 400, message: "Invalid login credentials" };

    expect(authFailureMessage("auth:signin", error, "signin", sink)).toBe("Nieprawidłowy e-mail lub hasło.");
    expect(entries).toHaveLength(0);
  });

  it("limit prób daje polskie zdanie i wpis bez treści (sam kod i status)", () => {
    const { entries, sink } = capture();
    const error = { code: "over_request_rate_limit", status: 429, message: "Request rate limit reached x@y.pl" };

    expect(authFailureMessage("auth:signin", error, "signin", sink)).toContain("Zbyt wiele prób");
    expect(entries).toEqual([{ scope: "auth:signin", code: "over_request_rate_limit", status: 429 }]);
  });

  it("nieznany kod daje wariant domyślny akcji i wpis w logu", () => {
    const { entries, sink } = capture();
    const error = { code: "bad_json", status: 400, message: "Bad JSON" };

    expect(authFailureMessage("auth:signup", error, "signup", sink)).toBe(
      "Nie udało się utworzyć konta. Spróbuj ponownie.",
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].code).toBe("bad_json");
  });
});

describe("retryOnFutureToken", () => {
  // PostgREST sprzed 14.18 potrafi odrzucić świeżo wydany token kodem PGRST303 („JWT issued at future”);
  // ten sam odczyt chwilę później przechodzi.
  const futureToken = { code: "PGRST303", message: "JWT issued at future" };

  /** Odczyt oddający kolejne wyniki z listy; liczy wywołania. */
  function reads<T>(results: T[]) {
    let calls = 0;
    const waits: number[] = [];
    return {
      read: () => Promise.resolve(results[Math.min(calls++, results.length - 1)]),
      wait: (ms: number) => {
        waits.push(ms);
        return Promise.resolve();
      },
      calls: () => calls,
      waits,
    };
  }

  it("odczyt odrzucony jako token z przyszłości jest ponawiany raz i oddaje drugi wynik", async () => {
    const profile = { data: { role: "instructor" }, error: null };
    const source = reads([{ data: null, error: futureToken }, profile]);

    expect(await retryOnFutureToken(source.read, source.wait)).toBe(profile);
    expect(source.calls()).toBe(2);
    expect(source.waits).toHaveLength(1);
  });

  it("udany odczyt nie czeka i nie jest powtarzany", async () => {
    const profile = { data: { role: "rider" }, error: null };
    const source = reads([profile]);

    expect(await retryOnFutureToken(source.read, source.wait)).toBe(profile);
    expect(source.calls()).toBe(1);
    expect(source.waits).toEqual([]);
  });

  it("inna awaria odczytu wraca od razu", async () => {
    const outage = { data: null, error: { code: "PGRST301", message: "connection refused" } };
    const source = reads([outage]);

    expect(await retryOnFutureToken(source.read, source.wait)).toBe(outage);
    expect(source.calls()).toBe(1);
  });

  it("druga odmowa wraca jako błąd — bez trzeciej próby", async () => {
    const refused = { data: null, error: futureToken };
    const source = reads([refused, refused, { data: { role: "rider" }, error: null }]);

    expect(await retryOnFutureToken(source.read, source.wait)).toBe(refused);
    expect(source.calls()).toBe(2);
  });
});
