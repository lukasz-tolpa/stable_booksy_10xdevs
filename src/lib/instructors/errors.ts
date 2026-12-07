/**
 * Tłumaczenie kodów błędu bazy na komunikaty dla właściciela na stronie Instruktorzy: przełączenie stanu,
 * zaproszenie, uprawnienie do układania grafiku. Instruktora się nie dodaje — powstaje z przyjęcia zaproszenia (#182).
 */

/** Formularz z ukrytymi polami (przełączenie stanu, wycofanie zaproszenia) z nieczytelnym polem. */
export const INSTRUCTOR_FORM_INVALID = "Nieprawidłowe dane formularza";
/**
 * Pole adresu w formularzu zaproszenia — `inviteByEmailSchema` i `InviteForm` (bez JavaScriptu
 * i z nim ośrodek widzi to samo zdanie); także odmowa 23514 z bazy.
 */
export const INVITE_EMAIL_MESSAGE = "Podaj poprawny adres e-mail instruktora";
/** Cudzy albo nieistniejący instruktor — jeden komunikat, bez wyroczni istnienia. */
export const INSTRUCTOR_NOT_FOUND = "Nie znaleziono instruktora w Twojej stadninie.";
/** Przełączenie stanu nie powiodło się z przyczyny spoza reguł (awaria). */
export const INSTRUCTOR_TOGGLE_FAILED = "Nie udało się zmienić stanu instruktora. Spróbuj ponownie.";

/** Dezaktywacja instruktora właściciela — wyzwalacz `instructors_owner_stays_active` (#71). */
export const INSTRUCTOR_OWNER_STAYS_ACTIVE = "SB012";

/** Aktywacja instruktora, którego konto ma aktywnego instruktora w innym ośrodku — `instructors_activation_by_account` (#180). */
export const INSTRUCTOR_TEACHES_ELSEWHERE = "SB102";
/** Aktywacja instruktora, od którego osoba odłączyła konto („Przestań uczyć”, zmiana ośrodka) — (#180). */
export const INSTRUCTOR_DETACHED = "SB103";

/**
 * Odmowy przełączenia stanu instruktora. Strona nie pokazuje właścicielowi przełącznika, więc SB012 dociera tu
 * tylko ze starej strony albo spreparowanego formularza; SB102 i SB103 to odmowy aktywacji z reguł konta (#180).
 */
const TOGGLE_REFUSALS = new Map<string, string>([
  [INSTRUCTOR_OWNER_STAYS_ACTIVE, "Właściciela ośrodka nie można dezaktywować."],
  [
    INSTRUCTOR_TEACHES_ELSEWHERE,
    "Nie można aktywować: ta osoba uczy już w innym ośrodku. Zaproś ją ponownie, gdy skończy tam uczyć.",
  ],
  [
    INSTRUCTOR_DETACHED,
    "Nie można aktywować: ta osoba przestała uczyć w Twoim ośrodku. Do uczenia wraca z nowego zaproszenia.",
  ],
]);

export function instructorToggleErrorMessage(code: string | undefined): string {
  return (code === undefined ? undefined : TOGGLE_REFUSALS.get(code)) ?? INSTRUCTOR_TOGGLE_FAILED;
}

/** Odmowa przełączenia stanu wynikająca z reguł, nie awaria — endpoint jej nie loguje. */
export function isExpectedToggleRefusal(code: string | undefined): boolean {
  return code !== undefined && TOGGLE_REFUSALS.has(code);
}

/** Zaproszenie na adres konta aktywnego instruktora ośrodka — `public.invite_instructor` (#181). */
export const INVITATION_ACTIVE_INSTRUCTOR = "SB104";
/** Zaproszenie na adres właściciela ośrodka — `public.invite_instructor` (#181). */
export const INVITATION_OWNER_ADDRESS = "SB105";

/**
 * Odmowy wystawienia zaproszenia (`public.invite_instructor`, #181); 23514 (adres) zwykle odpada już w schemacie.
 */
const INVITATION_REFUSALS = new Map<string, string>([
  ["23514", INVITE_EMAIL_MESSAGE],
  [INVITATION_ACTIVE_INSTRUCTOR, "Ten adres należy do aktywnego instruktora Twojego ośrodka."],
  [INVITATION_OWNER_ADDRESS, "To Twój adres — jako właściciel jesteś już instruktorem w swoim ośrodku."],
]);

/** Wystawienie zaproszenia nie powiodło się z przyczyny spoza reguł (awaria). */
export const INVITATION_FAILED = "Nie udało się utworzyć zaproszenia. Spróbuj ponownie.";
/** Zaproszenie powstało, ale e-mail nie wyszedł: awaria poczty albo rezerwacji wysyłki (#185). */
export const INVITATION_EMAIL_FAILED = "Nie udało się wysłać e-maila. Przekaż link sam.";
/**
 * Zaproszenie powstało, ale limit wysyłki nie pozwolił wysłać e-maila. Bez podziału na limit adresu i ośrodka:
 * limit adresu zdradzałby, że zaprosił go inny ośrodek (#187).
 */
export const INVITATION_EMAIL_LIMITED = "Nie wysłaliśmy e-maila, bo osiągnięto limit wysyłki. Przekaż link sam.";
/** Wycofanie zaproszenia nie powiodło się z przyczyny spoza reguł (awaria). */
export const INVITATION_REVOKE_FAILED = "Nie udało się wycofać zaproszenia. Spróbuj ponownie.";
/** „Wycofaj” zaproszenie oczekujące, którego już nie ma — przyjęte albo wycofane wcześniej (#181). */
export const PENDING_INVITATION_GONE = "To zaproszenie nie czeka już na przyjęcie.";

export function invitationErrorMessage(code: string | undefined): string {
  return (code === undefined ? undefined : INVITATION_REFUSALS.get(code)) ?? INVITATION_FAILED;
}

/** Odmowa wynikająca z reguł zaproszeń, nie awaria — endpoint jej nie loguje. */
export function isExpectedInvitationRefusal(code: string | undefined): boolean {
  return code !== undefined && INVITATION_REFUSALS.has(code);
}

/** Cudzy albo nieistniejący instruktor przy uprawnieniu (#78). */
export const SCHEDULE_PERMISSION_INSTRUCTOR_NOT_FOUND = "SB013";

/**
 * Odmowy nadania i odebrania uprawnienia do układania grafiku (`public.set_schedule_permission`,
 * #78). Strona pokazuje przełącznik przy każdym aktywnym instruktorze poza właścicielem, więc SB024 i SB025
 * docierają tu ze starej strony albo spreparowanego formularza.
 */
const SCHEDULE_PERMISSION_REFUSALS = new Map<string, string>([
  [SCHEDULE_PERMISSION_INSTRUCTOR_NOT_FOUND, INSTRUCTOR_NOT_FOUND],
  [
    "SB024",
    "Ten instruktor jest nieaktywny — dezaktywacja odebrała mu uprawnienie do układania grafiku. Aktywuj go, żeby nadać je ponownie.",
  ],
  ["SB025", "Jako właściciel masz już wszystkie uprawnienia, także do układania grafiku."],
]);

/** Zmiana uprawnienia nie powiodła się z przyczyny spoza reguł (awaria). */
export const SCHEDULE_PERMISSION_FAILED = "Nie udało się zmienić uprawnienia do układania grafiku. Spróbuj ponownie.";

export function schedulePermissionErrorMessage(code: string | undefined): string {
  return (code === undefined ? undefined : SCHEDULE_PERMISSION_REFUSALS.get(code)) ?? SCHEDULE_PERMISSION_FAILED;
}

/** Odmowa wynikająca z reguł uprawnienia, nie awaria — endpoint jej nie loguje. */
export function isExpectedSchedulePermissionRefusal(code: string | undefined): boolean {
  return code !== undefined && SCHEDULE_PERMISSION_REFUSALS.has(code);
}
