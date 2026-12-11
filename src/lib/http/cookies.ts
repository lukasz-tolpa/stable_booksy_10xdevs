import type { AstroCookieSetOptions } from "astro";

/**
 * Opcje ciasteczka aplikacji na całą witrynę: tylko serwer je czyta (`httpOnly`), idzie też za zwykłym linkiem
 * z zewnątrz (`lax`), a pod https — tylko szyfrowanym połączeniem. Tak zapisane są zapamiętana przestrzeń (#167)
 * i jednorazowe zdanie o odłączeniu od instruktora (#173).
 */
export function siteCookieOptions(url: URL, maxAge: number): AstroCookieSetOptions {
  return { path: "/", httpOnly: true, sameSite: "lax", secure: url.protocol === "https:", maxAge };
}

/**
 * Opcje ciasteczka jednorazowego (flash): endpoint odkłada w nim to, co po przekierowaniu ma pokazać jedna strona
 * (`path` — jej adres), a ta czyta je raz i kasuje. Tylko serwer je czyta, nie idzie za żądaniem z innej witryny
 * (`strict`), a pod https — tylko szyfrowanym połączeniem. Tak wracają link zaproszenia instruktora (#74) i pola
 * formularza konia pensjonatowego po odmowie (zadanie 215).
 */
export function flashCookieOptions(url: URL, path: string, maxAge: number): AstroCookieSetOptions {
  return { path, httpOnly: true, sameSite: "strict", secure: url.protocol === "https:", maxAge };
}
