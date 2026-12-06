import type { AstroCookieSetOptions } from "astro";

/**
 * Opcje ciasteczka aplikacji na całą witrynę: tylko serwer je czyta (`httpOnly`), idzie też za zwykłym linkiem
 * z zewnątrz (`lax`), a pod https — tylko szyfrowanym połączeniem. Tak zapisane są zapamiętana przestrzeń (#167)
 * i jednorazowe zdanie o odłączeniu od instruktora (#173).
 */
export function siteCookieOptions(url: URL, maxAge: number): AstroCookieSetOptions {
  return { path: "/", httpOnly: true, sameSite: "lax", secure: url.protocol === "https:", maxAge };
}
