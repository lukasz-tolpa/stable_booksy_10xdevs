import { PRODUCT_NAME } from "@/lib/brand";
import { logError, type LogSink } from "@/lib/log";

/**
 * Jedyne miejsce, które wysyła e-maile (#185, spec #184). Dostawcę wybiera konfiguracja (`providerFor`); dostawca
 * mówi tylko, jakim żądaniem HTTP wysłać wiadomość, a limit czasu, błędy i log są wspólne. Nowy dostawca to nowa
 * funkcja `Provider` i pole w `MailConfig`.
 */

/** Wiadomość do wysłania. Nadawcę i adres odpowiedzi dokłada moduł wysyłki. */
export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Sekrety serwera, wszystkie opcjonalne (`@/lib/mail/config`). Bez nich aplikacja nie wysyła. */
export interface MailConfig {
  /** Adres Mailpit — lokalnie i w CI; wiadomości nie wychodzą na zewnątrz. */
  mailpitUrl?: string;
}

/**
 * Wynik wysyłki: `sent` — dostawca przyjął wiadomość (nie znaczy „dostarczona”), `failed` — odmówił, nie odpowiedział
 * na czas albo zawiodła sieć, `off` — poczta nie jest skonfigurowana.
 */
export type EmailOutcome = "sent" | "failed" | "off";

const SENDER = { name: PRODUCT_NAME, email: "zaproszenia@getona.horse" };
const REPLY_TO = "hello@devtosky.com";

/** Właściciel czeka na odpowiedź formularza, więc limit jest krótki. */
const TIMEOUT_MS = 5000;

interface ProviderRequest {
  url: string;
  headers?: Record<string, string>;
  payload: unknown;
}

type Provider = (message: EmailMessage) => ProviderRequest;

const mailpit =
  (baseUrl: string): Provider =>
  (message) => ({
    url: new URL("/api/v1/send", baseUrl).href,
    payload: {
      From: { Name: SENDER.name, Email: SENDER.email },
      ReplyTo: [{ Email: REPLY_TO }],
      To: [{ Email: message.to }],
      Subject: message.subject,
      HTML: message.html,
      Text: message.text,
    },
  });

function providerFor(config: MailConfig): Provider | null {
  return config.mailpitUrl ? mailpit(config.mailpitUrl) : null;
}

interface SendOptions {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  sink?: LogSink;
}

/** Wysyła wiadomość i nigdy nie rzuca: awaria poczty jest wynikiem, nie błędem wołającego. */
export async function sendEmail(
  config: MailConfig,
  message: EmailMessage,
  { fetch: send = fetch, timeoutMs = TIMEOUT_MS, sink }: SendOptions = {},
): Promise<EmailOutcome> {
  const provider = providerFor(config);
  if (!provider) {
    return "off";
  }

  try {
    const { url, headers, payload } = provider(message);
    const response = await send(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) {
      return "sent";
    }
    logFailure({ message: "Dostawca poczty odrzucił wiadomość", status: response.status }, sink);
  } catch (error) {
    logFailure({ message: `Wysyłka e-maila nie powiodła się: ${error instanceof Error ? error.name : "?"}` }, sink);
  }
  return "failed";
}

/**
 * Do logu idzie tylko status albo nazwa błędu. Treść odpowiedzi i błędu pomijamy: dostawca może w niej zacytować
 * wiadomość z linkiem zaproszenia albo klucz.
 */
function logFailure(failure: { message: string; status?: number }, sink?: LogSink): void {
  logError("mail:send", failure, sink);
}
