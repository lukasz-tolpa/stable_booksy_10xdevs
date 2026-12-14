import { homeRouteOf, type AccountState, type Space } from "@/lib/auth/account";
import { SIGN_IN_ROUTE, SIGN_UP_ROUTE } from "@/lib/auth/roles";

/**
 * Wejścia do aplikacji na stronie głównej i jej podstronach zależnie od tego, kto je ogląda. Gość widzi linki
 * z treści bez zmian. Zalogowany nie jest zapraszany do rejestracji ani logowania: w miejscu głównego wezwania
 * (pasek, hero, zamknięcie) ma jedno wejście „Mój panel” — stronę startową konta ze stanu konta
 * (`homeRouteOf`, ADR-0007) — a pozostałe wejścia rejestracji i logowanie znikają. Strony tylko rysują wynik.
 */

/** Napis wejścia zalogowanego na stronie głównej. */
export const PANEL_LABEL = "Mój panel";

/** Link strony głównej w zakresie, którego potrzebuje reguła; pozostałe pola linku przechodzą bez zmian. */
export interface LandingLink {
  label: string;
  href: string;
}

/**
 * Kto ogląda stronę: `null` — gość; zalogowany niesie stronę startową konta (`home`), a `null` w jej miejscu
 * oznacza konto bez ustalonego stanu (profil bez rozpoznanego rodzaju konta) — takie konto nie ma „Mój panel”.
 */
export type LandingVisitor = { home: string | null } | null;

/** Odwiedzający z `Astro.locals`: brak sesji to gość, sesja niesie stan konta i ostatnio używaną przestrzeń. */
export function landingVisitor(locals: {
  user: unknown;
  account: AccountState | null;
  rememberedSpace: Space | null;
}): LandingVisitor {
  if (!locals.user) return null;
  return { home: locals.account ? homeRouteOf(locals.account, locals.rememberedSpace) : null };
}

/**
 * Główne wezwanie (pasek, hero, zamknięcie): gość dostaje link z treści, zalogowany „Mój panel” swojego konta
 * w tym samym miejscu — cokolwiek wezwanie zapraszało — a konto bez ustalonego stanu nic (`null`).
 */
export function landingMainLink<T extends LandingLink>(link: T, visitor: LandingVisitor): T | null {
  if (visitor === null) return link;
  return visitor.home === null ? null : { ...link, label: PANEL_LABEL, href: visitor.home };
}

/**
 * Każdy inny link z treści: gość dostaje go bez zmian; zalogowanemu znikają (`null`) wejścia rejestracji
 * i logowanie — konto już ma i jest zalogowany — a linki niezwiązane z kontem zostają.
 */
export function landingLink<T extends LandingLink>(link: T, visitor: LandingVisitor): T | null {
  if (visitor === null) return link;
  return isAccountEntry(link.href) ? null : link;
}

/** Czy adres prowadzi do logowania albo rejestracji — któregokolwiek wejścia, także z dawnym parametrem. */
function isAccountEntry(href: string): boolean {
  const path = href.split(/[?#]/, 1)[0];
  return path === SIGN_IN_ROUTE || path === SIGN_UP_ROUTE;
}
