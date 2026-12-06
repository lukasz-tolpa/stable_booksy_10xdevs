/**
 * Tłumaczenie błędów GoTrue (Supabase Auth) na komunikaty dla użytkownika.
 *
 * Odpowiednik `bookingErrorMessage` / `scheduleErrorMessage` dla obszaru auth.
 * Mapujemy po `error.code` (auth-js >= 2.43 niesie kody z `error-codes.d.ts`),
 * nigdy po treści `error.message`, bo ta jest po angielsku i przy awarii sieci
 * brzmi `fetch failed` albo `{}`. Zbiór zdań jest zamknięty i pilnowany testem.
 */

import { errorCode } from "@/lib/db-errors";

export const INVALID_CREDENTIALS = "invalid_credentials";
export const EMAIL_NOT_CONFIRMED = "email_not_confirmed";
export const USER_ALREADY_EXISTS = "user_already_exists";
export const EMAIL_EXISTS = "email_exists";
export const WEAK_PASSWORD = "weak_password";
/** GoTrue wstawia podany adres do treści tych błędów - to błędy użytkownika, bez wpisu w logu. */
export const EMAIL_ADDRESS_INVALID = "email_address_invalid";
export const EMAIL_ADDRESS_NOT_AUTHORIZED = "email_address_not_authorized";
export const RATE_LIMITED = ["over_request_rate_limit", "over_email_send_rate_limit"] as const;
export const REQUEST_TIMEOUT = "request_timeout";

export type AuthAction = "signin" | "signup";

export const OUTAGE_MESSAGE = "Chwilowy problem z połączeniem. Spróbuj ponownie za chwilę.";
export const SIGN_OUT_FAILED_MESSAGE = "Nie udało się wylogować. Spróbuj ponownie.";
export const SESSION_EXPIRED_MESSAGE = "Sesja wygasła. Zaloguj się ponownie.";
export const SIGNUP_CONFIRM_MESSAGE = "Konto utworzone. Potwierdź adres e-mail z wiadomości, a potem zaloguj się.";
/** Sign-in: profil bez rozpoznawalnej roli - użytkownik nic z tym nie zrobi sam. */
export const BROKEN_ACCOUNT_MESSAGE = "Nie udało się ustalić rodzaju Twojego konta. Skontaktuj się z obsługą.";
/** Middleware: sesja jest, ale profil nie mówi kim jest użytkownik. */
export const BROKEN_SESSION_MESSAGE = "Nie udało się ustalić rodzaju Twojego konta. Zaloguj się ponownie.";

const FALLBACK: Record<AuthAction, string> = {
  signin: "Nie udało się zalogować. Spróbuj ponownie.",
  signup: "Nie udało się utworzyć konta. Spróbuj ponownie.",
};

const USER_ERROR_CODES: ReadonlySet<string> = new Set([
  INVALID_CREDENTIALS,
  EMAIL_NOT_CONFIRMED,
  USER_ALREADY_EXISTS,
  EMAIL_EXISTS,
  WEAK_PASSWORD,
  EMAIL_ADDRESS_INVALID,
  EMAIL_ADDRESS_NOT_AUTHORIZED,
  ...RATE_LIMITED,
]);

/** Komunikat dla użytkownika; nieznany kod daje wariant domyślny danej akcji. */
export function authErrorMessage(code: string | undefined, action: AuthAction): string {
  switch (code) {
    case INVALID_CREDENTIALS:
      return "Nieprawidłowy e-mail lub hasło.";
    case EMAIL_NOT_CONFIRMED:
      return "Adres e-mail nie został jeszcze potwierdzony. Sprawdź skrzynkę.";
    case USER_ALREADY_EXISTS:
    case EMAIL_EXISTS:
      return "Konto z tym adresem już istnieje. Zaloguj się.";
    case WEAK_PASSWORD:
      return "Hasło nie spełnia wymagań bezpieczeństwa. Wybierz dłuższe hasło.";
    case EMAIL_ADDRESS_INVALID:
    case EMAIL_ADDRESS_NOT_AUTHORIZED:
      return "Podany adres e-mail nie może być użyty. Sprawdź pisownię lub użyj innego adresu.";
    case RATE_LIMITED[0]:
    case RATE_LIMITED[1]:
      return "Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.";
    case REQUEST_TIMEOUT:
      return OUTAGE_MESSAGE;
    default:
      return FALLBACK[action];
  }
}

/**
 * Awaria transportu (GoTrue nieosiągalny): auth-js rzuca `AuthRetryableFetchError`
 * (rozpoznawalny po nazwie; status 0, bez kodu), a `fetch` rzuca `TypeError` bez kodu
 * i bez statusu. Wszystko, co niesie kod albo prawdziwy status HTTP, jest odpowiedzią serwera.
 */
export function isTransportError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("name" in error && error.name === "AuthRetryableFetchError") return true;
  if (errorCode(error) !== undefined) return false;
  const status = "status" in error ? error.status : undefined;
  return status === undefined || status === 0;
}

/**
 * Awaria dostawcy: transport (GoTrue nieosiągalny) albo odpowiedź 5xx (GoTrue działa,
 * ale sam ma problem, np. bez bazy). Obie mówią użytkownikowi "chwilowy problem".
 */
export function isProviderOutage(error: unknown): boolean {
  if (isTransportError(error)) return true;
  if (typeof error !== "object" || error === null) return false;
  const status = "status" in error ? error.status : undefined;
  return typeof status === "number" && status >= 500;
}

/** Kody limitu prób GoTrue - błąd użytkownika, ale logowany bez treści jako sygnał nadużycia. */
export function isRateLimited(code: string | undefined): boolean {
  return code !== undefined && (RATE_LIMITED as readonly string[]).includes(code);
}

/** Błąd, który użytkownik wywołał sam (złe hasło, istniejące konto, zły adres, limit) - nie incydent, bez wpisu w logu. */
export function isExpectedUserError(code: string | undefined): boolean {
  return code !== undefined && USER_ERROR_CODES.has(code);
}

/**
 * Rejestracja z linku zaproszenia (#75): stany zaproszenia, w których link nie działa
 * (`public.invitation_by_token`), i zdania, które strona rejestracji pokazuje dla każdego z nich.
 */
export type InvitationRefusal = "expired" | "revoked" | "accepted" | "inactive" | "has_account";

export const INVITATION_REFUSED_HEADING = "Link zaproszenia nie działa";

const ASK_OWNER = "Poproś właściciela ośrodka o nowy link.";

/** Nieznany token (także stan, którego aplikacja nie zna). */
export const INVITATION_INVALID_MESSAGE = `Ten link zaproszenia jest nieprawidłowy — sprawdź, czy skopiowano go w całości. ${ASK_OWNER}`;

export const INVITATION_REFUSAL_MESSAGES: Record<InvitationRefusal, string> = {
  expired: `Ten link zaproszenia wygasł — zaproszenie jest ważne 7 dni. ${ASK_OWNER}`,
  revoked: `Ten link zaproszenia został wycofany albo zastąpiony nowszym. ${ASK_OWNER}`,
  accepted:
    "Ten link zaproszenia został już wykorzystany. Jeśli to Twoje konto, zaloguj się; jeśli nie, poproś właściciela ośrodka o nowy link.",
  inactive: `Instruktor z tego zaproszenia jest nieaktywny w ośrodku. ${ASK_OWNER}`,
  has_account:
    "Instruktor z tego zaproszenia ma już konto. Jeśli to Ty, zaloguj się; jeśli nie, poproś właściciela ośrodka o nowy link.",
};

/**
 * Przyjęcie zaproszenia przez zalogowane konto (#171, `public.accept_instructor_invitation`). Odmowy bazy
 * SB016–SB022 są te same co przy rejestracji z linku, ale tam chowa je GoTrue — tutaj pierwszy raz wracają do
 * aplikacji jako kody. Dochodzą dwie odmowy dla samego konta: SB092 i SB093.
 */

/** Adres zalogowanego konta inny niż adres zaproszenia (SB020). */
export const INVITATION_OTHER_ADDRESS_MESSAGE =
  "To zaproszenie wystawiono na inny adres e-mail niż adres Twojego konta. Zaloguj się na konto z tym adresem albo poproś właściciela ośrodka o zaproszenie na adres swojego konta.";

/** Konto założone do prowadzenia ośrodka, także właściciel, nie przyjmuje zaproszenia (SB092). */
export const INVITATION_FOUNDER_ACCOUNT = "SB092";
export const INVITATION_FOUNDER_ACCOUNT_MESSAGE =
  "To konto zostało założone do prowadzenia ośrodka i nie przyjmuje zaproszeń. Poproś właściciela ośrodka o zaproszenie na adres innego konta.";

/**
 * Konto powiązane już z innym instruktorem, a przyjęcie przyszło bez potwierdzenia zmiany ośrodka (SB093, #172).
 * Strona zaproszenia pokazuje takiemu kontu ekran potwierdzenia, więc zdanie odsyła do niego.
 */
export const INVITATION_LINKED_ELSEWHERE = "SB093";
export const INVITATION_LINKED_ELSEWHERE_MESSAGE =
  "Twoje konto uczy już w innym ośrodku. Zmianę ośrodka trzeba potwierdzić — otwórz link zaproszenia jeszcze raz.";

/** Nagłówek ekranu, gdy link działa, ale zalogowane konto zaproszenia nie przyjmie (SB092, SB093). */
export const INVITATION_ACCOUNT_REFUSED_HEADING = "To konto nie może przyjąć zaproszenia";

/** Przyjęcie nie powiodło się z przyczyny spoza reguł (awaria). */
export const INVITATION_ACCEPT_FAILED = "Nie udało się przyjąć zaproszenia. Spróbuj ponownie.";

const INVITATION_ACCEPT_REFUSALS = new Map<string, string>([
  ["SB016", INVITATION_INVALID_MESSAGE],
  ["SB017", INVITATION_REFUSAL_MESSAGES.expired],
  ["SB018", INVITATION_REFUSAL_MESSAGES.revoked],
  ["SB019", INVITATION_REFUSAL_MESSAGES.accepted],
  ["SB020", INVITATION_OTHER_ADDRESS_MESSAGE],
  ["SB021", INVITATION_REFUSAL_MESSAGES.inactive],
  ["SB022", INVITATION_REFUSAL_MESSAGES.has_account],
  [INVITATION_FOUNDER_ACCOUNT, INVITATION_FOUNDER_ACCOUNT_MESSAGE],
  [INVITATION_LINKED_ELSEWHERE, INVITATION_LINKED_ELSEWHERE_MESSAGE],
]);

/** Zdanie dla odmowy przyjęcia zaproszenia z sesji; nieznany kod daje wariant awarii. */
export function invitationAcceptErrorMessage(code: string | undefined): string {
  return (code === undefined ? undefined : INVITATION_ACCEPT_REFUSALS.get(code)) ?? INVITATION_ACCEPT_FAILED;
}

/** Odmowa wynikająca z reguł zaproszeń, nie awaria — endpoint jej nie loguje. */
export function isExpectedInvitationAcceptRefusal(code: string | undefined): boolean {
  return code !== undefined && INVITATION_ACCEPT_REFUSALS.has(code);
}
