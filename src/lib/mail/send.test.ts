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

/** Sieć i log podstawione na granicy modułu: zapamiętuje żądania i wpisy. */
function outside(respond: (signal: AbortSignal | null | undefined) => Promise<Response>) {
  const requests: { url: string; method: string | undefined; body: unknown }[] = [];
  const entries: LogEntry[] = [];
  return {
    requests,
    entries,
    options: {
      fetch: (url: string, init: RequestInit) => {
        requests.push({ url, method: init.method, body: JSON.parse(init.body as string) as unknown });
        return respond(init.signal);
      },
      sink: (entry: LogEntry) => {
        entries.push(entry);
      },
    },
  };
}

describe("sendEmail", () => {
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

  it.each([undefined, ""])("bez konfiguracji (%j) nie wysyła i nie zgłasza błędu", async (mailpitUrl) => {
    const { requests, entries, options } = outside(() => Promise.resolve(new Response()));

    expect(await sendEmail({ mailpitUrl }, MESSAGE, options)).toBe("off");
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
    const { entries, options } = outside(
      (signal) =>
        new Promise((_, reject) => {
          signal?.addEventListener("abort", () => {
            reject(signal.reason as Error);
          });
        }),
    );

    expect(await sendEmail(MAILPIT, MESSAGE, { ...options, timeoutMs: 5 })).toBe("failed");
    expect(entries).toMatchObject([{ message: "Wysyłka e-maila nie powiodła się: TimeoutError" }]);
  });

  it("niepoprawny adres dostawcy w konfiguracji — niewysłany, bez wyjątku", async () => {
    const { entries, options } = outside(() => Promise.resolve(new Response()));

    expect(await sendEmail({ mailpitUrl: "###" }, MESSAGE, options)).toBe("failed");
    expect(entries).toHaveLength(1);
  });
});
