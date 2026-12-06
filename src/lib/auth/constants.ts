import type { UserRole } from "@/types";

/**
 * Minimalna długość hasła. Jedno źródło dla walidacji po stronie klienta
 * (formularz rejestracji) i po stronie serwera (schemat zod) — użytkownik nie może
 * dostać dwóch różnych komunikatów o tym samym błędzie.
 */
export const MIN_PASSWORD_LENGTH = 6;

/**
 * Dozwolone role kont. `satisfies` wiąże tę listę z typem wyprowadzonym ze schematu
 * bazy, więc rozjazd z ograniczeniem `profiles_role_check` wyjdzie przy kompilacji,
 * a nie dopiero jako błąd Postgresa w czasie rejestracji.
 */
export const USER_ROLES = ["instructor", "rider"] as const satisfies readonly UserRole[];

/**
 * Etykieta strony ośrodka: pigułka w górnym pasku „Ośrodka” (`accountBadge`) i podpis momentów
 * ośrodka na stronie głównej.
 */
export const STABLE_LABEL = "Ośrodek";

/**
 * Podpisy stron w materiałach strony głównej („Jeden dzień”): moment ośrodka i moment jeźdźca.
 * Interfejs konta rodzaju konta nie nazywa — konto ma przestrzenie (@/lib/auth/account).
 */
export const ROLE_LABELS: Record<UserRole, string> = {
  instructor: STABLE_LABEL,
  rider: "Jeździec",
};

/**
 * Postać tokenu z linku zaproszenia (`/auth/signup?zaproszenie=<token>`, #74): 32 losowe bajty
 * zapisane szesnastkowo małymi literami — tak, jak zwraca je `issue_instructor_invitation`.
 */
export const INVITATION_TOKEN_PATTERN = /^[0-9a-f]{64}$/;

/**
 * Parametr adresu rejestracji z wejściem („Załóż konto” / „Załóż ośrodek”, #174); tą samą nazwą wejście jedzie
 * ukrytym polem formularza. Tu, nie w `signup-doors.ts`, bo czyta go też wyspa formularza.
 */
export const SIGNUP_DOOR_PARAM = "wejscie";
