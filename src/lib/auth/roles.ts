import { USER_ROLES } from "@/lib/auth/constants";
import type { UserRole } from "@/types";

/**
 * Adresy stron aplikacji i to, co wynika z samego rodzaju konta (rejestracja, logowanie). Kto ma którą
 * przestrzeń, jakie zakładki, stronę startową i na które trasy wchodzi — odpowiada stan konta
 * (@/lib/auth/account, #164); middleware, endpointy i nawigacja pytają tam, nie tutaj.
 */

/** Trasa startowa każdej roli. */
export const ROLE_HOME: Record<UserRole, string> = {
  instructor: "/osrodek",
  rider: "/jezdziec",
};

export const SIGN_IN_ROUTE = "/auth/signin";

/**
 * Adres panelu ze scaffolda. Nie ma już strony pod tym adresem - middleware przenosi
 * z niego do przestrzeni roli, żeby stare linki nie prowadziły donikąd i żeby nie
 * istniały dwa równoległe panele.
 */
export const LEGACY_HOME_ROUTE = "/dashboard";

/** Ekran zakładania stadniny — konto instruktora bez ośrodka nie wychodzi poza niego. */
export const NEW_STABLE_ROUTE = "/osrodek/nowa-stadnina";

/** Endpoint przyjmujący formularz stadniny; musi być wyłączony z wymuszenia, żeby nie zapętlić przekierowań. */
export const CREATE_STABLE_ENDPOINT = "/api/stables/create";

/**
 * Przestrzeń instruktora, który nie jest właścicielem — strona „Moje sloty” (#72). Właściciel
 * mieszka w przestrzeni ośrodka (`ROLE_HOME.instructor`).
 */
export const INSTRUCTOR_HOME_ROUTE = "/instruktor";

/**
 * Dawny adres ekranu „Konto nieaktywne” (#73). Ekranu już nie ma (#170): dezaktywacja instruktora odbiera kontu
 * tylko „Uczę”, a konto działa dalej w „Jeżdżę”. Adres zostaje wyłącznie po to, żeby stare zakładki i historia
 * przeglądarki prowadziły na Start, a nie na stronę 404 (straż tras w @/lib/auth/account).
 */
export const FORMER_INACTIVE_ACCOUNT_ROUTE = `${INSTRUCTOR_HOME_ROUTE}/konto-nieaktywne`;

/** Grafik dnia właściciela — w przestrzeni ośrodka. */
export const OWNER_SCHEDULE_ROUTE = `${ROLE_HOME.instructor}/grafik`;

/**
 * Zakładka „Grafik” instruktora z uprawnieniem do układania grafiku (#79) — ten sam formularz dnia
 * co u właściciela, w przestrzeni instruktora. Instruktora bez uprawnienia middleware przenosi
 * stąd do „Moje sloty”.
 */
export const INSTRUCTOR_SCHEDULE_ROUTE = `${INSTRUCTOR_HOME_ROUTE}/grafik`;

/**
 * Podsumowanie miesiąca (spec #87) — jedna strona w przestrzeni każdej roli, miesiąc w `?miesiac=RRRR-MM`.
 * Właściciel: wszyscy jeźdźcy ośrodka (#88), wejście z panelu i ze Statystyk.
 */
export const OWNER_MONTH_SUMMARY_ROUTE = `${ROLE_HOME.instructor}/podsumowanie`;

/**
 * Rozliczenia (spec #93) — strona właściciela w przestrzeni ośrodka, miesiąc w `?miesiac=RRRR-MM`.
 * Instruktor i jeździec tu nie wchodzą: przestrzeń ośrodka jest tylko dla właściciela (@/lib/auth/account).
 * Pod nią rozliczenie jeźdźca (#95): `/osrodek/rozliczenia/<konto jeźdźca>?miesiac=RRRR-MM`
 * (`riderSettlementHref`).
 */
export const OWNER_SETTLEMENTS_ROUTE = `${ROLE_HOME.instructor}/rozliczenia`;

/**
 * Zakładka „Podsumowanie miesiąca” instruktora z kontem (#90): jazdy z jego slotów. Ma ją każdy
 * aktywny instruktor, który nie jest właścicielem — z uprawnieniem do układania grafiku i bez.
 */
export const INSTRUCTOR_MONTH_SUMMARY_ROUTE = `${INSTRUCTOR_HOME_ROUTE}/podsumowanie`;

/** Podsumowanie miesiąca jeźdźca (#91): własne jazdy, osobno w każdym ośrodku. */
export const RIDER_MONTH_SUMMARY_ROUTE = `${ROLE_HOME.rider}/podsumowanie`;

/**
 * Strona „Powiadomienia” (#129) — wspólna dla każdej przestrzeni, poza przestrzeniami (dzwonek w górnym pasku).
 * Wymaga sesji; konto bez żadnej przestrzeni (założone dla ośrodka, którego jeszcze nie ma) przenosi middleware
 * jak z każdej trasy. Zdezaktywowany instruktor ma ją w „Jeżdżę” — jego konto jest kontem osoby (#168, #170).
 */
export const NOTIFICATIONS_ROUTE = "/powiadomienia";

/**
 * Strona „Konto” (#173) — wspólna jak „Powiadomienia”: menu konta prowadzi na nią z ramy konta osoby i z ramy
 * właściciela. Karta „Uczysz” z przyciskiem odłączenia albo karta „Prowadzisz ośrodek”.
 */
export const ACCOUNT_ROUTE = "/konto";

/** Ekran potwierdzenia „Przestać uczyć w ośrodku …?” (#173) — pod stroną „Konto”. */
export const STOP_TEACHING_ROUTE = `${ACCOUNT_ROUTE}/przestan-uczyc`;

/** Endpoint odłączenia konta od jego instruktora (#173). */
export const STOP_TEACHING_ENDPOINT = "/api/instructors/detach";

/** „Moje zapisy” jeźdźca — nadchodzące, odrzucone, wygasłe i historia. */
export const RIDER_BOOKINGS_ROUTE = `${ROLE_HOME.rider}/zapisy`;

/** Lista zapisów dnia ośrodka — cel powrotu z przydziału konia i odwołania zapisu. */
export const STABLE_DAY_BOOKINGS_ROUTE = `${ROLE_HOME.instructor}/zapisy`;

/** „Zapisy do przyjęcia” ośrodka (#124) — zapisy oczekujące; cel powrotu z przyjęcia zapisu. */
export const PENDING_BOOKINGS_ROUTE = `${ROLE_HOME.instructor}/zapisy-do-przyjecia`;

/** „Zapisy do przyjęcia” instruktora z kontem (#126) — zapisy oczekujące na jego sloty, w jego przestrzeni. */
export const INSTRUCTOR_PENDING_BOOKINGS_ROUTE = `${INSTRUCTOR_HOME_ROUTE}/zapisy-do-przyjecia`;

/**
 * Strona ośrodka, z której konto ogląda zapisy: właściciel (cały ośrodek) albo instruktor z kontem (swoje sloty,
 * z uprawnieniem do układania grafiku i bez). Rozstrzyga ją stan konta (`stableViewerOf` w @/lib/auth/account).
 */
export type StableViewer = "owner" | "instructor";

/** „Zapisy do przyjęcia” każdej strony ośrodka — jedyna tabela (powrót z decyzji, powiadomienia, zakładki). */
const PENDING_BOOKINGS_ROUTES: Record<StableViewer, string> = {
  owner: PENDING_BOOKINGS_ROUTE,
  instructor: INSTRUCTOR_PENDING_BOOKINGS_ROUTE,
};

/** „Zapisy do przyjęcia” strony ośrodka `viewer`. */
export function pendingBookingsRouteOf(viewer: StableViewer): string {
  return PENDING_BOOKINGS_ROUTES[viewer];
}

/**
 * Trasa startowa samego rodzaju konta — bez wiedzy o powiązaniu z instruktorem (logowanie, rejestracja,
 * strona główna). Konto rodzaju `instructor` trafia pod adres przestrzeni ośrodka, a middleware przenosi
 * stamtąd konto, które tej przestrzeni nie ma (`routeRedirect`). Gdy stan konta jest znany — `homeRouteOf`
 * w @/lib/auth/account.
 */
export function homeRouteForRole(role: UserRole): string {
  return ROLE_HOME[role];
}

/**
 * Kolumna `profiles.role` jest w bazie zwykłym tekstem z ograniczeniem CHECK, więc
 * wygenerowany typ to `string`. Ta straż zamienia go w rolę bez rzutowania i daje
 * miejsce na obsługę wartości, której aplikacja nie zna.
 */
export function isUserRole(value: string | null | undefined): value is UserRole {
  return USER_ROLES.some((role) => role === value);
}

/** Nazwa parametru adresu rejestracji, który wstępnie zaznacza rodzaj konta. */
export const SIGNUP_ROLE_PARAM = "rola";

/**
 * Wartość parametru `rola` każdej roli — polska, bo to ona jest widoczna w adresie.
 * Jedyna tabela: adres rejestracji czyta ją wprost, odczyt parametru szuka w niej roli.
 */
const SIGNUP_ROLE_PARAM_VALUES: Record<UserRole, string> = {
  rider: "jezdziec",
  instructor: "osrodek",
};

export const SIGN_UP_ROUTE = "/auth/signup";

/** Adres rejestracji z wstępnie zaznaczonym rodzajem konta — odwrotność `signupRoleFromParam`. */
export function signupRouteForRole(role: UserRole): string {
  return `${SIGN_UP_ROUTE}?${SIGNUP_ROLE_PARAM}=${SIGNUP_ROLE_PARAM_VALUES[role]}`;
}

/**
 * Rola wstępnie zaznaczona w formularzu rejestracji, z parametru `rola` w adresie.
 * `null` = formularz bez zaznaczenia: brak parametru, pusta albo nieznana wartość.
 * Dopasowanie jest dokładne, także co do wielkości liter.
 */
export function signupRoleFromParam(value: string | null | undefined): UserRole | null {
  return USER_ROLES.find((role) => SIGNUP_ROLE_PARAM_VALUES[role] === value) ?? null;
}

/**
 * Dopasowanie po granicy segmentu, nie po samym `startsWith` — inaczej `/osrodekxyz`
 * zostałby uznany za część przestrzeni ośrodka.
 */
export function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Czy to stary adres panelu, z którego trzeba przenieść użytkownika do jego przestrzeni. */
export function isLegacyHomeRoute(pathname: string): boolean {
  return matchesPrefix(pathname, LEGACY_HOME_ROUTE);
}

/**
 * Czy na tej ścieżce wolno pominąć wymuszenie założenia stadniny. Obejmuje sam ekran
 * zakładania i endpoint przyjmujący formularz — bez tego middleware przekierowywałby
 * na cel, który sam blokuje.
 */
export function isStableSetupPath(pathname: string): boolean {
  return matchesPrefix(pathname, NEW_STABLE_ROUTE) || matchesPrefix(pathname, CREATE_STABLE_ENDPOINT);
}
