/**
 * Tłumaczenie kodów błędu bazy na komunikaty dla ośrodka przy dodawaniu instruktora.
 *
 * Jedyną odmową osiągalną z formularza jest zajęta nazwa — pusta nazwa odpada wcześniej
 * w `newInstructorSchema`. Pozostałe kody (RLS, sieć) dostają wariant domyślny.
 */

/** Nazwa zajęta w ośrodku — indeks `instructors_stable_name_key` (także wśród nieaktywnych). */
export const INSTRUCTOR_NAME_TAKEN = "23505";

const FALLBACK = "Nie udało się dodać instruktora. Spróbuj ponownie.";

/** Formularz z ukrytymi polami (przełączenie stanu, wycofanie zaproszenia) z nieczytelnym polem. */
export const INSTRUCTOR_FORM_INVALID = "Nieprawidłowe dane formularza";
/**
 * Pole adresu w formularzu zaproszenia — `inviteInstructorSchema` i `InviteForm` (bez JavaScriptu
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

export function instructorErrorMessage(code: string | undefined): string {
  switch (code) {
    case INSTRUCTOR_NAME_TAKEN:
      return "Masz już instruktora o tej nazwie (wielkość liter nie ma znaczenia), być może wśród nieaktywnych. Nadaj inną nazwę albo aktywuj go ponownie.";
    default:
      return FALLBACK;
  }
}

/** Cudzy albo nieistniejący instruktor przy zaproszeniu — `owned_instructor_for_invitation` (#74). */
export const INVITATION_INSTRUCTOR_NOT_FOUND = "SB013";

/**
 * Odmowy wystawienia zaproszenia (`public.issue_instructor_invitation`, #74). Strona pokazuje
 * „Zaproś” tylko przy aktywnym instruktorze bez konta, więc SB014 i SB015 docierają tu ze
 * starej strony albo spreparowanego formularza; 23514 (adres) zwykle odpada już w schemacie.
 */
const INVITATION_REFUSALS = new Map<string, string>([
  [INVITATION_INSTRUCTOR_NOT_FOUND, INSTRUCTOR_NOT_FOUND],
  ["SB014", "Nie można zaprosić nieaktywnego instruktora. Najpierw go aktywuj."],
  ["SB015", "Ten instruktor ma już konto."],
  ["23514", INVITE_EMAIL_MESSAGE],
]);

/** Wystawienie zaproszenia nie powiodło się z przyczyny spoza reguł (awaria). */
export const INVITATION_FAILED = "Nie udało się utworzyć zaproszenia. Spróbuj ponownie.";
/** Wycofanie zaproszenia nie powiodło się z przyczyny spoza reguł (awaria). */
export const INVITATION_REVOKE_FAILED = "Nie udało się wycofać zaproszenia. Spróbuj ponownie.";
/** Wycofanie, gdy instruktor nie ma żywego zaproszenia (wygasło albo wycofano je wcześniej). */
export const INVITATION_NOTHING_TO_REVOKE = "Ten instruktor nie ma zaproszenia do wycofania.";

export function invitationErrorMessage(code: string | undefined): string {
  return (code === undefined ? undefined : INVITATION_REFUSALS.get(code)) ?? INVITATION_FAILED;
}

/** Odmowa wynikająca z reguł zaproszeń, nie awaria — endpoint jej nie loguje. */
export function isExpectedInvitationRefusal(code: string | undefined): boolean {
  return code !== undefined && INVITATION_REFUSALS.has(code);
}

export function revokeInvitationErrorMessage(code: string | undefined): string {
  return code === INVITATION_INSTRUCTOR_NOT_FOUND ? INSTRUCTOR_NOT_FOUND : INVITATION_REVOKE_FAILED;
}

/** Cudzy albo nieistniejący instruktor przy uprawnieniu — ten sam kod co przy zaproszeniu (#78). */
export const SCHEDULE_PERMISSION_INSTRUCTOR_NOT_FOUND = "SB013";

/**
 * Odmowy nadania i odebrania uprawnienia do układania grafiku (`public.set_schedule_permission`,
 * #78). Strona pokazuje przełącznik tylko przy aktywnym instruktorze z kontem, który nie jest
 * właścicielem, więc SB023–SB025 docierają tu ze starej strony albo spreparowanego formularza.
 */
const SCHEDULE_PERMISSION_REFUSALS = new Map<string, string>([
  [SCHEDULE_PERMISSION_INSTRUCTOR_NOT_FOUND, INSTRUCTOR_NOT_FOUND],
  [
    "SB023",
    "Ten instruktor nie ma konta. Uprawnienie do układania grafiku możesz nadać dopiero po przyjęciu zaproszenia.",
  ],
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
