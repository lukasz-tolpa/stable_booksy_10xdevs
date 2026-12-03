// PROTOTYP — do wyrzucenia. Podstrony wariantu D: planowane adresy produkcyjne (`PLANNED` w `_content.ts`)
// → trasy prototypu obok strony głównej. Mapa działa tylko w wariancie D i na jego podstronach,
// więc warianty A–C dalej pokazują te linki jako „w przygotowaniu”.
import { PLANNED } from "./_content";

export const PROTO_BASE = "/prototyp/strona-glowna";
/** Strona główna wariantu D — dokąd prowadzą logo i kotwice z podstron. */
export const PROTO_HOME = `${PROTO_BASE}?variant=D`;

/** Adres produkcyjny → nazwa pliku trasy w tym katalogu. */
const SUBPAGES: Readonly<Record<string, string>> = {
  [PLANNED.forStables.href]: "dla-osrodkow",
  [PLANNED.forRiders.href]: "dla-jezdzcow",
  [PLANNED.guide.href]: "poradnik",
  [PLANNED.contact.href]: "kontakt",
  [PLANNED.terms.href]: "regulamin",
  [PLANNED.privacy.href]: "polityka-prywatnosci",
};

/** Trasa prototypu dla planowanego adresu produkcyjnego albo `null`, gdy podstrony nie ma. */
export const subpageFor = (href: string): string | null => {
  const file = SUBPAGES[href];
  return file ? `${PROTO_BASE}/${file}` : null;
};

const path = (url: URL): string => url.pathname.replace(/\/$/, "");

/** Czy to podstrona prototypu (a nie strona główna z wariantami). */
export const onSubpage = (url: URL): boolean => path(url).startsWith(`${PROTO_BASE}/`);

/** Czy linki do planowanych stron mają prowadzić do podstron prototypu: wariant D i jego podstrony. */
export const routesActive = (url: URL): boolean =>
  onSubpage(url) || url.searchParams.get("variant")?.toUpperCase() === "D";

/** Czy `href` (już zmapowany) wskazuje bieżącą stronę — do `aria-current`. */
export const isCurrent = (href: string, url: URL): boolean => href.replace(/\/$/, "") === path(url);

/** Planowane strony, których prototyp nadal nie ma — w wariancie D lista powinna być pusta. */
export const missingSubpages = (): string[] =>
  Object.values(PLANNED)
    .map((link) => link.href)
    .filter((href) => !subpageFor(href));
