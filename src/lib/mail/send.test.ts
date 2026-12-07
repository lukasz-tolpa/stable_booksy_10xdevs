import { describe, expect, it } from "vitest";
import type { LogEntry } from "@/lib/log";
import { sendEmail, type EmailMessage } from "@/lib/mail/send";

const SECRET_LINK = `https://getona.horse/auth/signup?zaproszenie=${"0123456789abcdef".repeat(4)}`;

const MESSAGE: EmailMessage = {
  to: "nowa@example.com",
  subject: "Temat",
  html: `<p>${SECRET_LINK}</p>`,
  text: SECRET_LINK,
};

const MAILPIT = { mailpitUrl: "http://127.0.0.1:54324" };

const RESEND = { resendApiKey: "re_tajny_klucz" };
const REAL_MESSAGE: EmailMessage = { ...MESSAGE, to: "nowa@stajnia.pl" };

/** Dostawca, który nie odpowiada — żądanie kończy dopiero limit czasu. */
const neverAnswers = (signal: AbortSignal | null | undefined) =>
  new Promise<Response>((_, reject) => {
    signal?.addEventListener("abort", () => {
      reject(signal.reason as Error);
    });
  });

/** Sieć i log podstawione na granicy modułu: zapamiętuje żądania i wpisy. */
function outside(respond: (signal: AbortSignal | null | undefined) => Promise<Response>) {
  const requests: { url: string; method: string | undefined; body: unknown }[] = [];
  const headers: Headers[] = [];
  const entries: LogEntry[] = [];
  return {
    requests,
    headers,
    entries,
    options: {
      fetch: (url: string, init: RequestInit) => {
        requests.push({ url, method: init.method, body: JSON.parse(init.body as string) as unknown });
        headers.push(new Headers(init.headers));
        return respond(init.signal);
      },
      sink: (entry: LogEntry) => {
        entries.push(entry);
      },
    },
  };
}

describe("sendEmail — Mailpit i zasady wspólne", () => {
  it("wysyła przez HTTP API Mailpit od getona.horse, z odpowiedziami na adres operatora", async () => {
    const { requests, entries, options } = outside(() => Promise.resolve(Response.json({ ID: "abc" })));

    expect(await sendEmail(MAILPIT, MESSAGE, options)).toBe("sent");
    expect(requests).toEqual([
      {
        url: "http://127.0.0.1:54324/api/v1/send",
        method: "POST",
        body: {
          From: { Name: "getona.horse", Email: "zaproszenia@getona.horse" },
          ReplyTo: [{ Email: "hello@devtosky.com" }],
          To: [{ Email: "nowa@example.com" }],
          Subject: "Temat",
          HTML: MESSAGE.html,
          Text: MESSAGE.text,
        },
      },
    ]);
    expect(entries).toEqual([]);
  });

  it.each([undefined, ""])("bez konfiguracji (%j) nie wysyła i nie zgłasza błędu", async (empty) => {
    const { requests, entries, options } = outside(() => Promise.resolve(new Response()));

    expect(await sendEmail({ mailpitUrl: empty, resendApiKey: empty }, REAL_MESSAGE, options)).toBe("off");
    expect(requests).toEqual([]);
    expect(entries).toEqual([]);
  });

  it("odmowa dostawcy — niewysłany; do logu idzie status, bez treści odpowiedzi", async () => {
    const { entries, options } = outside(() =>
      Promise.resolve(new Response(`Zły link ${SECRET_LINK}`, { status: 422 })),
    );

    expect(await sendEmail(MAILPIT, MESSAGE, options)).toBe("failed");
    expect(entries).toMatchObject([{ scope: "mail:send", status: 422 }]);
    expect(JSON.stringify(entries)).not.toContain("zaproszenie=");
  });

  it("błąd sieci — niewysłany; treść błędu nie idzie do logu", async () => {
    const { entries, options } = outside(() => Promise.reject(new TypeError(`fetch failed: ${SECRET_LINK}`)));

    expect(await sendEmail(MAILPIT, MESSAGE, options)).toBe("failed");
    expect(entries).toMatchObject([{ scope: "mail:send", message: "Wysyłka e-maila nie powiodła się: TypeError" }]);
    expect(JSON.stringify(entries)).not.toContain("zaproszenie=");
  });

  it("dostawca, który nie odpowiada w limicie czasu — niewysłany", async () => {
    const { entries, options } = outside(neverAnswers);

    expect(await sendEmail(MAILPIT, MESSAGE, { ...options, timeoutMs: 5 })).toBe("failed");
    expect(entries).toMatchObject([{ message: "Wysyłka e-maila nie powiodła się: TimeoutError" }]);
  });

  it("niepoprawny adres dostawcy w konfiguracji — niewysłany, bez wyjątku", async () => {
    const { entries, options } = outside(() => Promise.resolve(new Response()));

    expect(await sendEmail({ mailpitUrl: "###" }, MESSAGE, options)).toBe("failed");
    expect(entries).toHaveLength(1);
  });
});

describe("sendEmail — Resend", () => {
  it("wysyła tę samą wiadomość przez HTTP API Resend, z kluczem tylko w nagłówku", async () => {
    const { requests, headers, entries, options } = outside(() => Promise.resolve(Response.json({ id: "abc" })));

    expect(await sendEmail(RESEND, REAL_MESSAGE, options)).toBe("sent");
    expect(requests).toEqual([
      {
        url: "https://api.resend.com/emails",
        method: "POST",
        body: {
          from: "getona.horse <zaproszenia@getona.horse>",
          reply_to: "hello@devtosky.com",
          to: ["nowa@stajnia.pl"],
          subject: "Temat",
          html: MESSAGE.html,
          text: MESSAGE.text,
        },
      },
    ]);
    expect(headers[0]?.get("Authorization")).toBe("Bearer re_tajny_klucz");
    expect(headers[0]?.get("Content-Type")).toBe("application/json");
    // Resend odrzuca żądania bez User-Agent (403), a Workers sam go nie dokłada.
    expect(headers[0]?.get("User-Agent")).toBe("getona.horse");
    expect(entries).toEqual([]);
  });

  it.each([
    "jan@example.com",
    "jan@example.net",
    "jan@example.org",
    "jan@poczta.example.com",
    "jan@stajnia.test",
    "jan@stajnia.example",
    "jan@stajnia.invalid",
    "jan@stajnia.localhost",
    "jan@localhost",
    "Jan@EXAMPLE.COM",
    "jan@example.com.",
  ])("na adres w domenie zastrzeżonej (%s) nic nie wychodzi — właściciel przekazuje link", async (to) => {
    const { requests, entries, options } = outside(() => Promise.resolve(Response.json({ id: "abc" })));

    expect(await sendEmail(RESEND, { ...MESSAGE, to }, options)).toBe("off");
    expect(requests).toEqual([]);
    expect(entries).toEqual([]);
  });

  it.each(["jan@mojexample.com", "jan@example.com.pl", "jan@test.pl", "example.com@stajnia.pl"])(
    "adres tylko podobny do zastrzeżonego (%s) dostaje e-mail",
    async (to) => {
      const { requests, options } = outside(() => Promise.resolve(Response.json({ id: "abc" })));

      expect(await sendEmail(RESEND, { ...MESSAGE, to }, options)).toBe("sent");
      expect(requests).toHaveLength(1);
    },
  );

  it.each(["http://127.0.0.1:54324", "###"])(
    "gdy ustawiony jest też Mailpit (%s), do Resend nic nie idzie, nawet po awarii Mailpit",
    async (mailpitUrl) => {
      const { requests, headers, options } = outside(() => Promise.reject(new TypeError("fetch failed")));

      expect(await sendEmail({ ...RESEND, mailpitUrl }, REAL_MESSAGE, options)).toBe("failed");
      expect(requests.filter(({ url }) => !url.startsWith("http://127.0.0.1:54324/"))).toEqual([]);
      expect(headers.filter((sent) => sent.has("Authorization"))).toEqual([]);
    },
  );

  it.each([
    [401, "invalid_api_key"],
    [429, "daily_quota_exceeded"],
    [429, "monthly_quota_exceeded"],
    [500, "application_error"],
  ])("odmowa Resend (%i %s) — niewysłany; w logu jest status, bez klucza i linku", async (status, name) => {
    const { requests, entries, options } = outside(() =>
      Promise.resolve(Response.json({ name, message: `${RESEND.resendApiKey} ${SECRET_LINK}` }, { status })),
    );

    expect(await sendEmail(RESEND, REAL_MESSAGE, options)).toBe("failed");
    expect(requests).toHaveLength(1);
    expect(entries).toEqual([{ scope: "mail:send", status, message: "Dostawca poczty odrzucił wiadomość" }]);
  });

  it("Resend, który nie odpowiada w limicie czasu — niewysłany", async () => {
    const { entries, options } = outside(neverAnswers);

    expect(await sendEmail(RESEND, REAL_MESSAGE, { ...options, timeoutMs: 5 })).toBe("failed");
    expect(entries).toEqual([{ scope: "mail:send", message: "Wysyłka e-maila nie powiodła się: TimeoutError" }]);
  });
});

describe("sendEmail — rezerwacja prawa do wysyłki (#187)", () => {
  /** Rezerwacja, która odpowiada `answer` i zapamiętuje, ile żądań do dostawcy wyszło przed nią. */
  function reservation(requests: unknown[], answer: () => Promise<"granted" | "limited" | "failed">) {
    const requestsBefore: number[] = [];
    return {
      requestsBefore,
      reserve: () => {
        requestsBefore.push(requests.length);
        return answer();
      },
    };
  }

  it("rezerwuje raz, przed wysłaniem", async () => {
    const { requests, options } = outside(() => Promise.resolve(Response.json({ ID: "abc" })));
    const { requestsBefore, reserve } = reservation(requests, () => Promise.resolve("granted"));

    expect(await sendEmail(MAILPIT, MESSAGE, { ...options, reserve })).toBe("sent");
    expect(requestsBefore).toEqual([0]);
    expect(requests).toHaveLength(1);
  });

  it.each(["limited", "failed"] as const)("bez prawa do wysyłki (%s) nic nie wychodzi", async (refusal) => {
    const { requests, entries, options } = outside(() => Promise.resolve(Response.json({ ID: "abc" })));

    expect(await sendEmail(MAILPIT, MESSAGE, { ...options, reserve: () => Promise.resolve(refusal) })).toBe(refusal);
    expect(requests).toEqual([]);
    expect(entries).toEqual([]);
  });

  it("rezerwacja, która rzuca — niewysłany, sendEmail nie rzuca", async () => {
    const { requests, entries, options } = outside(() => Promise.resolve(Response.json({ ID: "abc" })));

    expect(
      await sendEmail(MAILPIT, MESSAGE, { ...options, reserve: () => Promise.reject(new TypeError("fetch failed")) }),
    ).toBe("failed");
    expect(requests).toEqual([]);
    expect(entries).toMatchObject([{ scope: "mail:send" }]);
  });

  it.each([
    ["poczta bez konfiguracji", {}, REAL_MESSAGE],
    ["domena zastrzeżona przy Resend", RESEND, MESSAGE],
  ])("%s nie zużywa limitu", async (_, config, message) => {
    const { requests, options } = outside(() => Promise.resolve(new Response()));
    const { requestsBefore, reserve } = reservation(requests, () => Promise.resolve("limited"));

    expect(await sendEmail(config, message, { ...options, reserve })).toBe("off");
    expect(requestsBefore).toEqual([]);
  });
});
