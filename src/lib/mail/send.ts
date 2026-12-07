import { CONTACT_EMAIL, PRODUCT_NAME } from "@/lib/brand";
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
  /** Klucz API Resend — tylko produkcja; wiadomości wychodzą do prawdziwych skrzynek. */
  resendApiKey?: string;
}

/**
 * Wynik wysyłki: `sent` — dostawca przyjął wiadomość (nie znaczy „dostarczona”), `failed` — odmówił, nie odpowiedział
 * na czas albo zawiodła sieć lub rezerwacja, `limited` — limit wysyłki (#187) nie pozwolił wysłać, `off` — aplikacja nie próbowała: poczta nie jest skonfigurowana albo Resend dostałby adres
 * w domenie zastrzeżonej.
 */
export const EMAIL_OUTCOMES = ["sent", "failed", "limited", "off"] as const;
export type EmailOutcome = (typeof EMAIL_OUTCOMES)[number];

/** Odpowiedź rezerwacji: wolno wysłać albo wynik, z którym wysyłka się kończy. */
export type EmailReservation = "granted" | Extract<EmailOutcome, "limited" | "failed">;

const SENDER = { name: PRODUCT_NAME, email: "zaproszenia@getona.horse" };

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
      ReplyTo: [{ Email: CONTACT_EMAIL }],
      To: [{ Email: message.to }],
      Subject: message.subject,
      HTML: message.html,
      Text: message.text,
    },
  });

/** https://resend.com/docs/api-reference/emails/send-email */
const resend =
  (apiKey: string): Provider =>
  (message) => ({
    url: "https://api.resend.com/emails",
    // Resend odrzuca żądania bez User-Agent (403), a `fetch` na Workers sam go nie dokłada.
    headers: { Authorization: `Bearer ${apiKey}`, "User-Agent": PRODUCT_NAME },
    payload: {
      from: `${SENDER.name} <${SENDER.email}>`,
      reply_to: CONTACT_EMAIL,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    },
  });

/** Domeny zastrzeżone (RFC 2606, RFC 6761), razem z poddomenami: używają ich konta demo, a skrzynek tam nie ma. */
const RESERVED_DOMAIN = /(?:^|\.)(?:example\.(?:com|net|org)|test|example|invalid|localhost)\.?$/i;

function isReservedAddress(email: string): boolean {
  return RESERVED_DOMAIN.test(email.slice(email.lastIndexOf("@") + 1));
}

/**
 * Mailpit wygrywa z kluczem Resend, a jego awaria nie przełącza na Resend: klucz wpisany przez pomyłkę do lokalnej
 * konfiguracji nie wyśle prawdziwego e-maila.
 */
function providerFor(config: MailConfig, to: string): Provider | null {
  if (config.mailpitUrl) {
    return mailpit(config.mailpitUrl);
  }
  return config.resendApiKey && !isReservedAddress(to) ? resend(config.resendApiKey) : null;
}

interface SendOptions {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  sink?: LogSink;
  /**
   * Rezerwacja prawa do wysyłki tam, gdzie obowiązuje limit (#187). Wołana raz, tuż przed żądaniem do dostawcy,
   * i tylko gdy aplikacja naprawdę spróbuje wysłać — `off` limitu nie zużywa.
   */
  reserve?: () => Promise<EmailReservation>;
}

/** Wysyła wiadomość i nigdy nie rzuca: awaria poczty jest wynikiem, nie błędem wołającego. */
export async function sendEmail(
  config: MailConfig,
  message: EmailMessage,
  { fetch: send = fetch, timeoutMs = TIMEOUT_MS, sink, reserve }: SendOptions = {},
): Promise<EmailOutcome> {
  const provider = providerFor(config, message.to);
  if (!provider) {
    return "off";
  }

  try {
    const { url, headers, payload } = provider(message);
    const reservation = reserve ? await reserve() : "granted";
    if (reservation !== "granted") {
      return reservation;
    }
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
