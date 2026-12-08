import {
  SIGN_IN_ROUTE,
  STABLE_DAY_BOOKINGS_ROUTE,
  homeRouteForRole,
  isUserRole,
  signupRouteForRole,
} from "@/lib/auth/roles";
import type { UserRole } from "@/types";

/** Przycisk połowy strony głównej: napis i adres. */
export interface LandingAction {
  label: string;
  href: string;
}

/** Przycisk zamknięcia sekcji „Jeden dzień”: wejście połowy razem z rolą, do której należy. */
export interface LandingClosingAction extends LandingAction {
  role: UserRole;
}

/**
 * Wejścia strony głównej: przycisk każdej połowy (`null` = połowa bez przycisku),
 * adres logowania dla linii „Masz już konto?” (`null` = linii nie ma) i przyciski
 * zamknięcia sekcji „Jeden dzień” - te same wejścia co w połowach, w ich kolejności
 * (pusta lista = zamknięcie bez przycisków).
 */
export type LandingEntries = Record<UserRole, LandingAction | null> & {
  signInRoute: string | null;
  closing: LandingClosingAction[];
  /** Dokąd prowadzi „Zapisz się” z ilustracji listy slotów (`null` = zostaje nieklikalne). */
  bookRoute: string | null;
};

/**
 * Cel „Zapisz się” z ilustracji dla zalogowanego: jeździec trafia tam, gdzie naprawdę
 * się zapisuje (lista ośrodków), ośrodek — do zapisów jeźdźców w swoim grafiku.
 */
const BOOK_ROUTES: Record<UserRole, string> = {
  rider: homeRouteForRole("rider"),
  instructor: STABLE_DAY_BOOKINGS_ROUTE,
};

/** Kolejność połów na stronie - w tej samej stoją przyciski zamknięcia. */
const HALVES = ["rider", "instructor"] as const satisfies readonly UserRole[];

const SIGNUP_LABELS: Record<UserRole, string> = {
  rider: "Załóż konto jeźdźca",
  instructor: "Załóż konto ośrodka",
};

const HOME_LABEL = "Mój panel";

/**
 * Odwiedzający stronę główną: `null` to gość, obiekt to zalogowany z rolą swojego
 * profilu (tekst z bazy; brak profilu albo nieznana wartość to brak rozpoznanej roli).
 */
export type LandingVisitor = { profileRole: string | null | undefined } | null;

/**
 * Co strona główna proponuje odwiedzającemu. Gość dostaje w każdej połowie rejestrację
 * jej roli i linię o logowaniu. Zalogowany dostaje „Mój panel” w połowie swojej roli,
 * pod adresem z tej samej tabeli ról co górny pasek; profil bez rozpoznanej roli nie
 * dostaje żadnego przycisku. Zamknięcie sekcji „Jeden dzień” powtarza przyciski połów:
 * połowa bez przycisku nie ma go też tam.
 */
export function landingEntries(visitor: LandingVisitor): LandingEntries {
  const halves = halfActions(visitor);
  const closing = HALVES.flatMap((role) => {
    const action = halves[role];
    return action ? [{ role, ...action }] : [];
  });
  return {
    ...halves,
    signInRoute: visitor === null ? SIGN_IN_ROUTE : null,
    closing,
    bookRoute: bookRoute(visitor),
  };
}

/** Odwiedzający z `Astro.locals`: brak sesji to gość, sesja niesie rolę profilu (może jej nie być). */
export function landingVisitor(locals: {
  user: unknown;
  profile: { role: string | null } | null | undefined;
}): LandingVisitor {
  return locals.user ? { profileRole: locals.profile?.role } : null;
}

/** „Mój panel” zalogowanego z rozpoznaną rolą; gość i profil bez roli nie mają panelu. */
export function landingPanel(visitor: LandingVisitor): LandingAction | null {
  if (visitor === null || !isUserRole(visitor.profileRole)) return null;
  return { label: HOME_LABEL, href: homeRouteForRole(visitor.profileRole) };
}

/**
 * Główne wezwanie strony (pasek, hero, zamknięcie) dla odwiedzającego: gość dostaje link
 * z treści, zalogowany — „Mój panel” swojej roli w tym samym miejscu, a profil bez
 * rozpoznanej roli nic. Pozostałe pola linku (np. oznaczenia treści) zostają.
 */
export function landingMainLink<T extends LandingAction>(link: T, visitor: LandingVisitor): T | null {
  if (visitor === null) return link;
  const panel = landingPanel(visitor);
  return panel ? { ...link, ...panel } : null;
}

/**
 * Link z treści strony dla odwiedzającego. Gość dostaje go bez zmian. Zalogowanemu
 * rejestracja jego roli zmienia się w „Mój panel”, a rejestracja drugiej roli i logowanie
 * znikają (`null`) — konta już nie zakłada i jest zalogowany. Inne linki zostają.
 */
export function landingLink<T extends LandingAction>(link: T, visitor: LandingVisitor): T | null {
  if (visitor === null) return link;
  if (link.href === SIGN_IN_ROUTE) return null;
  const signupRole = HALVES.find((role) => link.href === signupRouteForRole(role));
  if (signupRole === undefined) return link;
  const panel = landingPanel(visitor);
  return panel && visitor.profileRole === signupRole ? { ...link, ...panel } : null;
}

function bookRoute(visitor: LandingVisitor): string | null {
  if (visitor === null) return SIGN_IN_ROUTE;
  return isUserRole(visitor.profileRole) ? BOOK_ROUTES[visitor.profileRole] : null;
}

function halfActions(visitor: LandingVisitor): Record<UserRole, LandingAction | null> {
  if (visitor === null) {
    return {
      rider: { label: SIGNUP_LABELS.rider, href: signupRouteForRole("rider") },
      instructor: { label: SIGNUP_LABELS.instructor, href: signupRouteForRole("instructor") },
    };
  }

  const role = isUserRole(visitor.profileRole) ? visitor.profileRole : null;
  const home = (half: UserRole): LandingAction | null =>
    role === half ? { label: HOME_LABEL, href: homeRouteForRole(half) } : null;

  return { rider: home("rider"), instructor: home("instructor") };
}
