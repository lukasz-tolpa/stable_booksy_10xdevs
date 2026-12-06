import type { APIContext, APIRoute } from "astro";
import {
  INVITATION_ACCEPT_FAILED,
  OUTAGE_MESSAGE,
  invitationAcceptErrorMessage,
  isExpectedInvitationAcceptRefusal,
} from "@/lib/auth/errors";
import { isInvitationToken, signInRouteForInvitation } from "@/lib/auth/invitation";
import { INSTRUCTOR_HOME_ROUTE, SIGN_UP_ROUTE } from "@/lib/auth/roles";
import { asSessionClient, currentUser } from "@/lib/auth/session";
import { errorCode } from "@/lib/db-errors";
import { formValue } from "@/lib/form-data";
import {
  CHANGE_OF_STABLE_CONFIRMED,
  CHANGE_OF_STABLE_FIELD,
  INVITATION_PARAM,
  invitationRoute,
} from "@/lib/instructors/invitations";
import { acceptInvitation } from "@/lib/instructors/queries";
import { logError } from "@/lib/log";
import { SUPABASE_NOT_CONFIGURED, createClient } from "@/lib/supabase";

export const prerender = false;

const SCOPE = "api:instructors/accept-invite";

/** Z powrotem na stronę zaproszenia — z powodem, dla którego przyjęcie się nie udało. */
function backToInvitation(context: APIContext, token: string, message: string) {
  return context.redirect(`${invitationRoute(token)}&error=${encodeURIComponent(message)}`);
}

/**
 * Przyjęcie zaproszenia instruktora przez zalogowane konto (#171, „Dołącz do ośrodka”). Formularz niesie wyłącznie
 * token: konto i jego adres baza bierze z sesji (`public.accept_instructor_invitation`) i sama powtarza każdą obronę
 * przyjęcia przy rejestracji. Odmowa wraca na stronę zaproszenia zdaniem z zamkniętego zbioru; sukces — dopiero gdy
 * baza oddała instruktora, z którym powiązała konto — prowadzi na „Moje sloty”. Formularz ekranu zmiany ośrodka
 * (#172) niesie dodatkowo zgodę: konto powiązane z innym instruktorem zostaje od niego odłączone; bez zgody baza
 * odmawia (SB093), a strona zaproszenia pokazuje ekran potwierdzenia.
 */
export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const token = formValue(form, INVITATION_PARAM);
  const confirmed = formValue(form, CHANGE_OF_STABLE_FIELD) === CHANGE_OF_STABLE_CONFIRMED;

  // Token o złej postaci nie idzie do bazy: strona zaproszenia sama mówi, że link jest nieprawidłowy.
  if (!isInvitationToken(token)) {
    return context.redirect(`${SIGN_UP_ROUTE}?${INVITATION_PARAM}=${encodeURIComponent(token)}`);
  }

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return backToInvitation(context, token, SUPABASE_NOT_CONFIGURED);
  }

  const session = await currentUser(asSessionClient(supabase));
  switch (session.kind) {
    case "user":
      break;
    case "anonymous":
    case "expired":
      // Bez sesji nie ma kto przyjąć: logowanie, po którym konto wraca do tego samego zaproszenia.
      return context.redirect(signInRouteForInvitation(token));
    case "outage":
      logError(SCOPE, session.error);
      return backToInvitation(context, token, OUTAGE_MESSAGE);
  }

  const { instructorId, error } = await acceptInvitation(supabase, token, confirmed);

  if (error) {
    const code = errorCode(error);
    if (!isExpectedInvitationAcceptRefusal(code)) {
      logError(SCOPE, error);
    }
    return backToInvitation(context, token, invitationAcceptErrorMessage(code));
  }

  // Baza potwierdza przyjęcie instruktorem, z którym powiązała konto. Odpowiedź bez niego nie jest sukcesem.
  if (typeof instructorId !== "number") {
    logError(SCOPE, new Error("accept_instructor_invitation nie oddało instruktora"));
    return backToInvitation(context, token, INVITATION_ACCEPT_FAILED);
  }

  // Konto ma od teraz przestrzeń „Uczę”; zaczyna na „Moich slotach”, tak jak po rejestracji z linku.
  return context.redirect(INSTRUCTOR_HOME_ROUTE);
};
