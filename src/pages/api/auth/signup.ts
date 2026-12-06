import type { APIContext, APIRoute } from "astro";
import { OUTAGE_MESSAGE, SIGNUP_CONFIRM_MESSAGE, USER_ALREADY_EXISTS } from "@/lib/auth/errors";
import { signInRouteForInvitation, signupInvitation } from "@/lib/auth/invitation";
import { INSTRUCTOR_HOME_ROUTE, SIGN_IN_ROUTE, SIGN_UP_ROUTE } from "@/lib/auth/roles";
import { firstErrorMessage, invitedSignUpSchema, signUpSchema } from "@/lib/auth/schemas";
import { authFailureMessage, signUpOutcome, type SignUpResult } from "@/lib/auth/session";
import {
  SIGNUP_DOOR_PARAM,
  accountRoleOfDoor,
  homeAfterSignUp,
  signupDoorValue,
  signupRoute,
  type SignupDoor,
} from "@/lib/auth/signup-doors";
import { errorCode } from "@/lib/db-errors";
import { formValue } from "@/lib/form-data";
import { INVITATION_PARAM } from "@/lib/instructors/invitations";
import { getInvitationByToken } from "@/lib/instructors/queries";
import { logError } from "@/lib/log";
import { SUPABASE_NOT_CONFIGURED, createClient } from "@/lib/supabase";

export const prerender = false;

type Client = NonNullable<ReturnType<typeof createClient>>;

function backToForm(context: APIContext, message: string, token?: string) {
  const invitation = token === undefined ? "" : `${INVITATION_PARAM}=${encodeURIComponent(token)}&`;
  return context.redirect(`${SIGN_UP_ROUTE}?${invitation}error=${encodeURIComponent(message)}`);
}

/** Zwykła rejestracja wraca z błędem na to wejście, z którego przyszła („Załóż konto” albo „Załóż ośrodek”). */
function backToDoor(context: APIContext, door: SignupDoor, message: string) {
  const route = signupRoute(door);
  const glue = route.includes("?") ? "&" : "?";
  return context.redirect(`${route}${glue}error=${encodeURIComponent(message)}`);
}

/** Strona rejestracji z tokenem sama pokazuje powód, dla którego link nie działa. */
function backToInvitation(context: APIContext, token: string) {
  return context.redirect(`${SIGN_UP_ROUTE}?${INVITATION_PARAM}=${encodeURIComponent(token)}`);
}

function afterSignUp(context: APIContext, outcome: Exclude<SignUpResult, { kind: "error" }>, home: string) {
  // Potwierdzanie e-mail jest wyłączone po obu stronach (enable_confirmations lokalnie,
  // mailer_autoconfirm na zdalnym), więc gałąź `confirm` to zabezpieczenie: bez sesji nie ma
  // wejścia do panelu, tylko jasna informacja zamiast cichego odbicia na logowanie.
  return outcome.kind === "confirm"
    ? context.redirect(`${SIGN_IN_ROUTE}?error=${encodeURIComponent(SIGNUP_CONFIRM_MESSAGE)}`)
    : context.redirect(home);
}

/**
 * Rejestracja z linku zaproszenia (#75). Zaproszenie przyjmuje baza w transakcji zakładania konta
 * (trigger `handle_new_user` z metadanymi `invitation_token`): konto osoby (`rider`, #168 — bez względu
 * na rodzaj w metadanych), powiązanie z instruktorem i `accepted_at` albo odmowa bez konta. GoTrue nie
 * przekazuje kodu tej odmowy, więc powód bierzemy ze stanu zaproszenia - przed rejestracją i ponownie
 * po jej niepowodzeniu (link wycofany albo wykorzystany w międzyczasie). Adres konta to adres
 * zaproszenia, nie pole formularza. Adres, który ma już konto, nie zakłada drugiego (#171): osoba idzie do
 * logowania, po którym wraca do zaproszenia i przyjmuje je z sesji.
 */
async function signUpWithInvitation(context: APIContext, form: FormData, supabase: Client): Promise<Response> {
  const token = formValue(form, INVITATION_PARAM);
  const parsed = invitedSignUpSchema.safeParse({
    fullName: formValue(form, "fullName"),
    password: formValue(form, "password"),
    confirmPassword: formValue(form, "confirmPassword"),
    token,
  });

  if (!parsed.success) {
    return backToForm(context, firstErrorMessage(parsed.error), token);
  }

  const { fullName, password } = parsed.data;

  const before = await getInvitationByToken(supabase, token);
  if (before.error) {
    logError("auth:signup", before.error);
    return backToForm(context, OUTAGE_MESSAGE, token);
  }
  const invitation = signupInvitation(token, before.invitation);
  if (invitation.kind === "refused") {
    return backToInvitation(context, token);
  }
  // Adres zaproszenia ma już konto (#171): drugiego nie zakładamy — osoba loguje się na to, które ma, i wraca
  // do zaproszenia.
  if (invitation.kind === "sign-in") {
    return context.redirect(signInRouteForInvitation(token));
  }

  const outcome = await signUpOutcome(supabase, {
    email: invitation.email,
    password,
    role: "rider",
    fullName,
    invitationToken: token,
  });

  if (outcome.kind !== "error") {
    // Konto osoby powiązane z instruktorem ma obie przestrzenie; po przyjęciu zaproszenia zaczyna
    // w „Uczę”, na „Moich slotach” — wejście zapamiętuje przestrzeń (ciasteczko, #167).
    return afterSignUp(context, outcome, INSTRUCTOR_HOME_ROUTE);
  }

  // Konto na ten adres powstało między odczytem zaproszenia a rejestracją: ta sama droga co wyżej — logowanie
  // z powrotem do zaproszenia. „Konto z tym adresem już istnieje” nie jest już ślepą uliczką, tylko powodem,
  // dla którego osoba widzi logowanie.
  if (errorCode(outcome.error) === USER_ALREADY_EXISTS) {
    const reason = authFailureMessage("auth:signup", outcome.error, "signup");
    return context.redirect(`${signInRouteForInvitation(token)}&error=${encodeURIComponent(reason)}`);
  }

  const after = await getInvitationByToken(supabase, token);
  if (after.error) {
    // Powodu nie znamy — zostaje komunikat błędu rejestracji niżej.
    logError("auth:signup", after.error);
  } else if (signupInvitation(token, after.invitation).kind === "refused") {
    return backToInvitation(context, token);
  }
  return backToForm(context, authFailureMessage("auth:signup", outcome.error, "signup"), token);
}

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();

  const supabase = createClient(context.request.headers, context.cookies);

  if (form.has(INVITATION_PARAM)) {
    if (!supabase) {
      return backToForm(context, SUPABASE_NOT_CONFIGURED, formValue(form, INVITATION_PARAM));
    }
    return signUpWithInvitation(context, form, supabase);
  }

  // Wejście, na które wraca formularz z błędem: to z ukrytego pola, a gdy jest nieznane — „Załóż konto”.
  const door: SignupDoor = formValue(form, SIGNUP_DOOR_PARAM) === signupDoorValue("stable") ? "stable" : "account";

  const parsed = signUpSchema.safeParse({
    fullName: formValue(form, "fullName"),
    email: formValue(form, "email"),
    password: formValue(form, "password"),
    confirmPassword: formValue(form, "confirmPassword"),
    door: formValue(form, SIGNUP_DOOR_PARAM),
  });

  if (!parsed.success) {
    return backToDoor(context, door, firstErrorMessage(parsed.error));
  }

  const { fullName, email, password } = parsed.data;

  if (!supabase) {
    return backToDoor(context, door, SUPABASE_NOT_CONFIGURED);
  }

  // Rodzaj konta wynika z wejścia, nie z pytania w formularzu: „Załóż konto” zakłada konto osoby, „Załóż ośrodek”
  // konto do prowadzenia ośrodka. Jedzie w metadanych użytkownika; profil zakłada trigger bazy.
  const outcome = await signUpOutcome(supabase, {
    email,
    password,
    role: accountRoleOfDoor(parsed.data.door),
    fullName,
  });

  if (outcome.kind === "error") {
    return backToDoor(context, door, authFailureMessage("auth:signup", outcome.error, "signup"));
  }
  return afterSignUp(context, outcome, homeAfterSignUp(parsed.data.door));
};
