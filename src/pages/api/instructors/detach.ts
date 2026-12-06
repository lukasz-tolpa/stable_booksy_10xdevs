import type { APIContext, APIRoute } from "astro";
import { OUTAGE_MESSAGE } from "@/lib/auth/errors";
import { ACCOUNT_ROUTE, ROLE_HOME, SIGN_IN_ROUTE } from "@/lib/auth/roles";
import { asSessionClient, currentUser } from "@/lib/auth/session";
import { errorCode } from "@/lib/db-errors";
import { siteCookieOptions } from "@/lib/http/cookies";
import {
  DETACHED_COOKIE,
  DETACHED_COOKIE_MAX_AGE,
  detachErrorMessage,
  detachMyInstructor,
  detachedCookieValue,
  isExpectedDetachRefusal,
} from "@/lib/instructors/detach";
import { logError } from "@/lib/log";
import { SUPABASE_NOT_CONFIGURED, createClient } from "@/lib/supabase";

export const prerender = false;

const SCOPE = "api:instructors/detach";

function backToAccount(context: APIContext, error: string) {
  return context.redirect(`${ACCOUNT_ROUTE}?error=${encodeURIComponent(error)}`);
}

/**
 * „Przestań uczyć w tym ośrodku” (#173): odłącza konto z sesji od jego instruktora. Formularz nie niesie żadnego
 * pola — baza odłącza tylko powiązanie konta z sesji (`public.detach_my_instructor`), także z nieaktywnym
 * instruktorem, i odmawia właścicielowi (SB096). Po odłączeniu konto ma tylko „Jeżdżę”: trafia na Start, który
 * z ciasteczka bierze nazwy do jednego zdania o odłączeniu.
 */
export const POST: APIRoute = async (context) => {
  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return backToAccount(context, SUPABASE_NOT_CONFIGURED);
  }

  const session = await currentUser(asSessionClient(supabase));
  switch (session.kind) {
    case "user":
      break;
    case "anonymous":
    case "expired":
      return context.redirect(SIGN_IN_ROUTE);
    case "outage":
      logError(SCOPE, session.error);
      return backToAccount(context, OUTAGE_MESSAGE);
  }

  try {
    const names = await detachMyInstructor(supabase);
    context.cookies.set(
      DETACHED_COOKIE,
      detachedCookieValue(names),
      siteCookieOptions(context.url, DETACHED_COOKIE_MAX_AGE),
    );
  } catch (error) {
    const code = errorCode(error);
    if (!isExpectedDetachRefusal(code)) {
      logError(SCOPE, error);
    }
    return backToAccount(context, detachErrorMessage(code));
  }

  return context.redirect(ROLE_HOME.rider);
};
