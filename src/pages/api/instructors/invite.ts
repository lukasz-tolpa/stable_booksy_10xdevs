import type { APIRoute } from "astro";
import { firstErrorMessage } from "@/lib/auth/schemas";
import { errorCode } from "@/lib/db-errors";
import { formValue } from "@/lib/form-data";
import { INVITATION_FAILED, invitationErrorMessage, isExpectedInvitationRefusal } from "@/lib/instructors/errors";
import { invitationEmail } from "@/lib/instructors/invitation-email";
import {
  encodeInvitationFlash,
  INVITATION_FLASH_COOKIE,
  INVITATION_FLASH_MAX_AGE,
  invitationLink,
} from "@/lib/instructors/invitations";
import { ownerRequest } from "@/lib/stables/owner-request";
import { getStableById } from "@/lib/stables/queries";
import { inviteInstructor, markInvitationEmailSent, reserveInvitationEmail } from "@/lib/instructors/queries";
import { backToInstructors, INSTRUCTORS_ROUTE } from "@/lib/instructors/redirect";
import { inviteByEmailSchema } from "@/lib/instructors/schemas";
import { logError } from "@/lib/log";
import { mailConfig } from "@/lib/mail/config";
import { sendEmail } from "@/lib/mail/send";

export const prerender = false;

/**
 * „Zaproś instruktora” samym adresem (#181) — także „Zaproś ponownie”: baza wycofuje poprzednie otwarte zaproszenie
 * na ten adres. Zaproszenie należy do ośrodka i adresu; instruktor powstaje dopiero z jego przyjęcia. Token wraca
 * z bazy jeden raz: idzie w linku e-mailem na zaproszony adres (#185) i do krótkiego ciasteczka na ścieżce strony
 * Instruktorzy, która pokazuje link jako zapas i je kasuje. Najpierw powstaje zaproszenie, potem idzie e-mail, więc
 * awaria poczty zaproszenia nie kasuje — właściciel przekazuje wtedy link sam.
 * Limitu wysyłki pilnuje baza (#187): przed wysłaniem rezerwujemy w niej prawo do e-maila; bez niego zostaje sam link.
 * Przyjęcie e-maila przez dostawcę zapisujemy przy zaproszeniu (#186).
 */
export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();

  const parsed = inviteByEmailSchema.safeParse({ email: formValue(form, "email") });

  if (!parsed.success) {
    return backToInstructors(context, firstErrorMessage(parsed.error));
  }

  // Jawne sprawdzenie właściciela obok bazy, która i tak bierze ośrodek z sesji (42501).
  const owner = await ownerRequest(context, "api:instructors/invite", (error) => backToInstructors(context, error));
  if (owner instanceof Response) {
    return owner;
  }

  // Nazwa ośrodka do e-maila — przed wystawieniem, żeby po nim mogła zawieść już tylko poczta.
  let stable;
  try {
    stable = await getStableById(owner.supabase, owner.stableId);
  } catch (error) {
    logError("api:instructors/invite", error);
  }
  if (!stable) {
    return backToInstructors(context, INVITATION_FAILED);
  }

  const { invitation, error } = await inviteInstructor(owner.supabase, parsed.data.email);

  if (error) {
    const code = errorCode(error);
    if (!isExpectedInvitationRefusal(code)) {
      logError("api:instructors/invite", error);
    }
    return backToInstructors(context, invitationErrorMessage(code));
  }

  // Sukces dopiero, gdy baza oddała token — bez niego nie ma linku do pokazania.
  if (!invitation?.token) {
    logError("api:instructors/invite", new Error("invite_instructor bez tokenu"));
    return backToInstructors(context, INVITATION_FAILED);
  }

  const delivery = await sendEmail(
    mailConfig,
    invitationEmail({
      to: parsed.data.email,
      stableName: stable.name,
      ownerName: context.locals.profile?.full_name ?? "Właściciel ośrodka",
      link: invitationLink(context.url.origin, invitation.token),
      expiresAt: invitation.expires_at,
    }),
    {
      reserve: async () => {
        const { reserved, error } = await reserveInvitationEmail(owner.supabase, invitation.invitation_id);
        if (error) {
          logError("api:instructors/invite", error);
          return "failed";
        }
        return reserved ? "granted" : "limited";
      },
    },
  );

  if (delivery === "sent") {
    // Nieudany zapis stanu tylko logujemy: zaproszenie działa, a właściciel musi dostać link. Na liście zostaje wtedy
    // „E-mail niewysłany — przekaż link”.
    const { marked, error: markError } = await markInvitationEmailSent(owner.supabase, invitation.invitation_id);
    if (!marked) {
      logError("api:instructors/invite", markError ?? new Error("mark_invitation_email_sent bez zaproszenia"));
    }
  }

  const flash = encodeInvitationFlash({ invitationId: invitation.invitation_id, token: invitation.token, delivery });
  context.cookies.set(INVITATION_FLASH_COOKIE, flash, {
    path: INSTRUCTORS_ROUTE,
    httpOnly: true,
    sameSite: "strict",
    secure: context.url.protocol === "https:",
    maxAge: INVITATION_FLASH_MAX_AGE,
  });
  return backToInstructors(context);
};
