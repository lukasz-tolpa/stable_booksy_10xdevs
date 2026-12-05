declare namespace App {
  interface Locals {
    user: import("@supabase/supabase-js").User | null;
    /** Profil zalogowanego użytkownika (rola, nazwa). `null` dla żądań anonimowych. */
    profile: import("@/types").Profile | null;
    /**
     * Stan konta (#164): rodzaj konta i powiązanie z instruktorem — ustala middleware z danych w bazie przy
     * każdym żądaniu, dla każdego zalogowanego konta. O przestrzenie, zakładki, stronę startową i straże tras
     * pyta się `@/lib/auth/account`. `null` dla anonima i konta bez rozpoznanego profilu.
     */
    account: import("@/lib/auth/account").AccountState | null;
    /**
     * Ostatnio używana przestrzeń konta (#167) — z ciasteczka `SPACE_COOKIE`; middleware czyta je przy każdym
     * żądaniu i zapisuje przy wejściu do przestrzeni. `null` — nic nie zapamiętano. Czy konto tę przestrzeń ma,
     * rozstrzyga `@/lib/auth/account` (`homeRouteOf`, `frameSpaceOf`).
     */
    rememberedSpace: import("@/lib/auth/account").Space | null;
  }
}
