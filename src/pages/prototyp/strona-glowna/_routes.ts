// PROTOTYP — do wyrzucenia. Podstrony wariantu D: planowane adresy produkcyjne (`PLANNED` w `_content.ts`)
// → trasy prototypu obok strony głównej. Mapa działa tylko w wariancie D i na jego podstronach,
// więc warianty A–C dalej pokazują te linki jako „w przygotowaniu”.
import { PLANNED } from "./_content";

export const PROTO_BASE = "/prototyp/strona-glowna";
/** Strona główna wariantu D — dokąd prowadzą logo, okruszki i kotwice z podstron. Wariant D stoi pod „/”. */
export const PROTO_HOME = "/";
/** Trasa, na którą `index.astro` przepisuje `?variant=D` (adres w przeglądarce zostaje ten sam). */
export const D_HOME_ROUTE = `${PROTO_BASE}/wariant-d`;

/** Warianty strony głównej: klucz w `?variant=` i nazwa w przełączniku. */
export const VARIANTS = [
  { key: "A", name: "Produkt na pierwszym planie" },
  { key: "B", name: "Treść na pierwszym planie" },
  { key: "C", name: "Konwersja na pierwszym planie" },
  { key: "D", name: "Dzień jako zegar (Awwwards)" },
] as const;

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

/** Czy to podstrona prototypu (a nie strona główna z wariantami ani jej trasa wariantu D). */
export const onSubpage = (url: URL): boolean => {
  const current = path(url);
  return current.startsWith(`${PROTO_BASE}/`) && current !== D_HOME_ROUTE;
};

/** Czy linki do planowanych stron mają prowadzić do podstron prototypu: wariant D i jego podstrony. */
export const routesActive = (url: URL): boolean =>
  onSubpage(url) ||
  path(url) === "" ||
  path(url) === D_HOME_ROUTE ||
  url.searchParams.get("variant")?.toUpperCase() === "D";

/** Czy `href` (już zmapowany) wskazuje bieżącą stronę — do `aria-current`. */
export const isCurrent = (href: string, url: URL): boolean => href.replace(/\/$/, "") === path(url);

/** Planowane strony, których prototyp nadal nie ma — w wariancie D lista powinna być pusta. */
export const missingSubpages = (): string[] =>
  Object.values(PLANNED)
    .map((link) => link.href)
    .filter((href) => !subpageFor(href));
