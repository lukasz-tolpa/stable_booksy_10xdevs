import type { APIContext, MiddlewareNext } from "astro";
import { defineMiddleware } from "astro:middleware";
import { BROKEN_SESSION_MESSAGE, OUTAGE_MESSAGE, SESSION_EXPIRED_MESSAGE } from "@/lib/auth/errors";
import {
  LINK_UNKNOWN,
  SPACE_COOKIE,
  SPACE_COOKIE_MAX_AGE,
  accountStateOf,
  enteredSpaceOf,
  isProtectedRoute,
  rememberedSpaceOf,
  routeRedirect,
} from "@/lib/auth/account";
import { SIGN_IN_ROUTE } from "@/lib/auth/roles";
import { currentUser, resolveRole, signOutUser } from "@/lib/auth/session";
import { withSecurityHeaders } from "@/lib/http/security-headers";
import { getOwnInstructor } from "@/lib/instructors/queries";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase";

function signInWithMessage(message: string): string {
  return `${SIGN_IN_ROUTE}?error=${encodeURIComponent(message)}`;
}

/** Strażnik sesji i tras: ustala użytkownika i stan konta, przekierowuje spod adresu przestrzeni, której konto nie ma. */
async function guardSessionAndRoute(context: APIContext, next: MiddlewareNext): Promise<Response> {
  const supabase = createClient(context.request.headers, context.cookies);
  context.locals.user = null;
  context.locals.profile = null;
  context.locals.account = null;
  // Ostatnio używana przestrzeń (#167) — samo ciasteczko, bez bazy; czy konto ją ma, rozstrzyga stan konta.
  context.locals.rememberedSpace = rememberedSpaceOf(context.cookies.get(SPACE_COOKIE)?.value);

  // Powód, dla którego zalogowany użytkownik jest traktowany jak anonim (wygasła sesja,
  // GoTrue nieosiągalny) albo bez stanu konta mimo profilu (awaria bazy). Trafia do ?error=
  // tylko na trasach chronionych - strona główna nie ma go komu pokazać.
  let sessionProblem: string | null = null;

  if (supabase) {
    const session = await currentUser(supabase);

    if (session.kind === "user") {
      context.locals.user = session.user;

      // Profil i powiązanie z instruktorem dociągamy wyłącznie dla zalogowanych - bez tego warunku każde
      // żądanie anonimowe, łącznie ze stroną główną, płaciłoby za dodatkowe zapytania do bazy. Oba odczyty
      // idą razem, dla każdego konta i na każdej trasie, nie tylko chronionej: górny pasek pokazuje „Mój
      // panel” i pigułkę według tego, kim konto jest. Strony czytają z profilu `id`, więc bierzemy cały
      // wiersz, a klasyfikację (rola / brak roli / awaria) robi ten sam helper co przy logowaniu.
      // Swojego instruktora konto widzi zawsze (`my_instructor`), także zdezaktywowanego (#73) - odróżnia
      // go `active`; właściciela jego ośrodka - tylko gdy instruktor jest aktywny.
      const [loaded, link] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", session.user.id).maybeSingle(),
        getOwnInstructor(supabase),
      ]);
      const role = await resolveRole(() => Promise.resolve(loaded), session.user.id);

      if (role.kind === "role") {
        context.locals.profile = loaded.data;
        // Stan konta - z danych w bazie, nie z samego rodzaju konta (ADR-0004, ADR-0007). Awaria odczytu
        // powiązania zostawia konto z tym, co od powiązania nie zależy (`LINK_UNKNOWN`).
        if (link.error) {
          logError("auth:session", link.error);
        }
        context.locals.account = accountStateOf(
          role.role,
          link.error ? LINK_UNKNOWN : link.instructor,
          session.user.id,
        );
      } else if (role.kind === "outage") {
        logError("auth:session", role.error);
        sessionProblem = OUTAGE_MESSAGE;
      }
    } else if (session.kind !== "anonymous") {
      logError("auth:session", session.error);
      sessionProblem = session.kind === "outage" ? OUTAGE_MESSAGE : SESSION_EXPIRED_MESSAGE;
    }
  }

  // Cała wiedza o tym, które trasy wymagają sesji i na które konto wchodzi, siedzi w @/lib/auth/account.
  // Middleware jej nie powiela - dopisanie trasy w istniejącej przestrzeni niczego tu nie wymaga.
  if (isProtectedRoute(context.url.pathname)) {
    if (!context.locals.user) {
      return context.redirect(sessionProblem ? signInWithMessage(sessionProblem) : SIGN_IN_ROUTE);
    }

    const { account } = context.locals;

    if (!account) {
      // Awaria bazy przy odczycie profilu: sesja zostaje, użytkownik dostaje prawdziwą
      // przyczynę i może spróbować za chwilę. Nie wylogowujemy za chwilowy problem.
      if (sessionProblem) {
        return context.redirect(signInWithMessage(sessionProblem));
      }

      // Zalogowany bez profilu albo z rolą, której aplikacja nie zna: zamiast pokazywać
      // zepsuty widok, zamykamy sesję i odsyłamy do logowania z czytelnym komunikatem.
      if (supabase) {
        const signOut = await signOutUser(supabase);
        if (!signOut.ok) logError("auth:session", signOut.error);
      }
      return context.redirect(signInWithMessage(BROKEN_SESSION_MESSAGE));
    }

    // Straż tras (`routeRedirect`): stary adres panelu przenosi na stronę startową konta; spod adresu
    // przestrzeni, której konto nie ma, konto trafia na swoją stronę startową (jeździec z „Ośrodka” na
    // Start, instruktor z „Ośrodka” na „Moje sloty”, #72; zdezaktywowany instruktor spod adresów „Uczę”
    // na Start, #170); konto bez przestrzeni nie wychodzi poza swój jedyny ekran - zakładanie ośrodka.
    // Reguła mieszka tutaj, a nie w plikach stron, bo cały routing według stanu konta jest w jednym
    // miejscu (i bo `return Astro.redirect()` we frontmatterze wywala ESLinta).
    const target = routeRedirect(account, context.url.pathname, context.locals.rememberedSpace);
    if (target) {
      return context.redirect(target);
    }

    // Wejście do przestrzeni zapamiętuje ją (#167): po zalogowaniu konto wraca tam, gdzie skończyło. Ciasteczko
    // zapisujemy tylko przy zmianie przestrzeni, a `locals` od razu dostaje nową wartość - rama tej samej strony
    // pyta już o bieżącą przestrzeń.
    const entered = enteredSpaceOf(account, context.url.pathname);
    if (entered && entered !== context.locals.rememberedSpace) {
      context.cookies.set(SPACE_COOKIE, entered, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: context.url.protocol === "https:",
        maxAge: SPACE_COOKIE_MAX_AGE,
      });
      context.locals.rememberedSpace = entered;
    }
  }

  return next();
}

// Każda odpowiedź strony (także przekierowania) wychodzi z nagłówkami bezpieczeństwa.
// Pliki statyczne nie przechodzą przez worker — dla nich te same nagłówki są w public/_headers.
export const onRequest = defineMiddleware(async (context, next) =>
  withSecurityHeaders(await guardSessionAndRoute(context, next)),
);
