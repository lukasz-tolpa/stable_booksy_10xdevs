import { SIGN_UP_ROUTE } from "@/lib/auth/roles";
import type { InstructorList } from "@/lib/instructors/list";
import type { EmailOutcome } from "@/lib/mail/send";

/**
 * Link zaproszenia instruktora (#74, #181) i jego jednorazowe pokazanie właścicielowi.
 *
 * Token (64 znaki [0-9a-f]) zwraca baza raz, przy wystawieniu — przechowuje tylko jego skrót.
 * Endpoint wystawienia odkłada go w krótkim ciasteczku (flash), strona Instruktorzy pokazuje
 * link jeden raz i ciasteczko kasuje; obok tokenu jedzie wynik wysyłki e-maila (#185). Zgubiony link zastępuje się nowym zaproszeniem.
 */

/** Parametr adresu rejestracji z tokenem zaproszenia — czyta go strona rejestracji (#75). */
export const INVITATION_PARAM = "zaproszenie";

/**
 * Parametr logowania z adresem, pod który konto wraca po zalogowaniu (#171) — pole formularza i parametr adresu
 * strony logowania. Jedyny adres, który logowanie przyjmuje, to adres zaproszenia w aplikacji
 * (`returnInvitationToken` w @/lib/auth/invitation).
 */
export const RETURN_PARAM = "powrot";

/**
 * Pole formularza „Dołącz do ośrodka” z jawną zgodą na zmianę ośrodka (#172). Wysyła je tylko ekran zmiany ośrodka,
 * z wartością `CHANGE_OF_STABLE_CONFIRMED`; bez niego baza odmawia kontu powiązanemu z innym instruktorem (SB093).
 */
export const CHANGE_OF_STABLE_FIELD = "zmiana_osrodka";
export const CHANGE_OF_STABLE_CONFIRMED = "tak";

/** Ciasteczko z linkiem do pokazania po wystawieniu (ścieżka strony Instruktorzy). */
export const INVITATION_FLASH_COOKIE = "zaproszenie_link";

/** Czas życia flasha w sekundach — tyle, ile trwa przekierowanie na stronę. */
export const INVITATION_FLASH_MAX_AGE = 120;

/** Link po wystawieniu: które zaproszenie oczekujące, jego token i co się stało z e-mailem. */
export interface InvitationFlash {
  invitationId: number;
  token: string;
  delivery: EmailOutcome;
}

const FLASH_PATTERN = /^([1-9]\d*)\.([0-9a-f]{64})\.(sent|failed|limited|off)$/;

/**
 * Adres zaproszenia w aplikacji: strona rejestracji z tokenem w parametrze `zaproszenie`. Pod tym jednym adresem
 * osoba bez konta zakłada konto, a osoba z kontem loguje się i przyjmuje zaproszenie (#171).
 */
export function invitationRoute(token: string): string {
  return `${SIGN_UP_ROUTE}?${INVITATION_PARAM}=${token}`;
}

/** Pełny adres linku z e-maila — ten sam właściciel może przekazać sam. */
export function invitationLink(origin: string, token: string): string {
  return `${origin}${invitationRoute(token)}`;
}

export function encodeInvitationFlash(flash: InvitationFlash): string {
  return `${String(flash.invitationId)}.${flash.token}.${flash.delivery}`;
}

/** Odczyt flasha; cokolwiek innego niż zapisał endpoint daje `null`. */
export function parseInvitationFlash(value: string | undefined): InvitationFlash | null {
  const match = value ? FLASH_PATTERN.exec(value) : null;
  return match?.[1] && match[2]
    ? { invitationId: Number(match[1]), token: match[2], delivery: match[3] as EmailOutcome }
    : null;
}

/** Karta tuż po wystawieniu zaproszenia: co się stało z e-mailem i link do skopiowania. */
export interface InvitationNotice {
  variant: "success" | "warning" | "info";
  message: string;
  hint: string;
  expiresLabel: string;
  link: string;
}

function deliveryNotice(delivery: EmailOutcome, email: string): Pick<InvitationNotice, "variant" | "message" | "hint"> {
  switch (delivery) {
    case "sent":
      return {
        variant: "success",
        message: `Wysłaliśmy zaproszenie na adres ${email}`,
        hint: "Jeśli e-mail nie dotrze, przekaż link sam.",
      };
    case "failed":
      return {
        variant: "warning",
        message: "Nie udało się wysłać e-maila. Przekaż link sam.",
        hint: `Zaproszenie dla adresu ${email} czeka na przyjęcie.`,
      };
    case "limited":
      // Bez podziału na limit adresu i ośrodka: limit adresu zdradzałby, że zaprosił go inny ośrodek (#187).
      return {
        variant: "warning",
        message: "Nie wysłaliśmy e-maila, bo osiągnięto limit wysyłki. Przekaż link sam.",
        hint: `Zaproszenie dla adresu ${email} czeka na przyjęcie.`,
      };
    case "off":
      return {
        variant: "info",
        message: `Zaproszenie dla adresu ${email} jest gotowe.`,
        hint: "Przekaż link tej osobie SMS-em, komunikatorem albo e-mailem.",
      };
  }
}

/**
 * Link pokazujemy tylko zaproszeniu, które nadal czeka wśród oczekujących — flash ze starego przekierowania
 * (zaproszenie od tego czasu wycofane) nie wyświetli martwego linku.
 */
export function invitationNotice(
  list: InstructorList,
  flash: InvitationFlash | null,
  origin: string,
): InvitationNotice | null {
  const pending = flash && list.pending.find((item) => item.id === flash.invitationId && !item.expired);
  return pending
    ? {
        ...deliveryNotice(flash.delivery, pending.email),
        expiresLabel: pending.expiresLabel,
        link: invitationLink(origin, flash.token),
      }
    : null;
}
