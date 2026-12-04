/**
 * Co widzą roboty (#65, decyzje SEO z audytu `docs/seo/audyt-2026-11-13.md`).
 * Publiczna jest tylko strona główna; reszta to logowanie, rejestracja i przestrzenie
 * ról, które bez sesji przekierowują do logowania.
 *
 * Plik nie importuje aliasu `@/`, bo czyta go także `astro.config.mjs`.
 */

/** Ścieżki wpuszczane do mapy strony. */
const SITEMAP_PATHS: readonly string[] = [
  "/",
  "/dla-osrodkow",
  "/dla-jezdzcow",
  "/poradnik",
  "/kontakt",
  "/regulamin",
  "/polityka-prywatnosci",
];

/**
 * Przestrzenie zamknięte dla robotów: ośrodek, instruktor, jeździec (`@/lib/auth/roles`)
 * i API. `/auth/` celowo nie — robot musi wejść na logowanie, żeby zobaczyć `noindex`.
 * Prefiksy bez ukośnika na końcu, bo strony startowe ról to `/osrodek` i `/jezdziec`.
 */
const DISALLOWED_PREFIXES: readonly string[] = ["/osrodek", "/instruktor", "/jezdziec", "/api"];

/** Na co zgadzamy się wobec robotów AI (contentsignals.org): wyszukiwanie i odpowiedzi tak, trening nie. */
const CONTENT_SIGNAL = "search=yes, ai-input=yes, ai-train=no";

/** Treść `/robots.txt`; adres mapy strony budowany z `site` z konfiguracji Astro. */
export function robotsTxt(site: URL): string {
  return [
    "User-agent: *",
    `Content-Signal: ${CONTENT_SIGNAL}`,
    ...DISALLOWED_PREFIXES.map((prefix) => `Disallow: ${prefix}`),
    "",
    `Sitemap: ${new URL("sitemap-index.xml", site).href}`,
    "",
  ].join("\n");
}

/** Reguła mapy strony — `filter` integracji `@astrojs/sitemap` dostaje pełny adres strony. */
export function isInSitemap(pageUrl: string): boolean {
  // Mapa strony podaje podstrony z ukośnikiem na końcu (`/kontakt/`); stronę główną zostawiamy jako `/`.
  const path = new URL(pageUrl).pathname.replace(/(.)\/$/, "$1");
  return SITEMAP_PATHS.includes(path);
}

/** Adres w mapie strony = adres kanoniczny strony: podstrony bez ukośnika na końcu (`/kontakt`), główna jako `/`. */
export function sitemapUrl(pageUrl: string): string {
  const url = new URL(pageUrl);
  url.pathname = url.pathname.replace(/(.)\/$/, "$1");
  return url.href;
}
