import type { APIRoute } from "astro";
import { firstErrorMessage } from "@/lib/auth/schemas";
import { errorCode } from "@/lib/db-errors";
import { formValue } from "@/lib/form-data";
import { INVITATION_FAILED, invitationErrorMessage, isExpectedInvitationRefusal } from "@/lib/instructors/errors";
import {
  encodeInvitationFlash,
  INVITATION_FLASH_COOKIE,
  INVITATION_FLASH_MAX_AGE,
} from "@/lib/instructors/invitations";
import { ownerRequest } from "@/lib/stables/owner-request";
import { inviteInstructor } from "@/lib/instructors/queries";
import { backToInstructors, INSTRUCTORS_ROUTE } from "@/lib/instructors/redirect";
import { inviteByEmailSchema } from "@/lib/instructors/schemas";
import { logError } from "@/lib/log";

export const prerender = false;

/**
 * „Zaproś instruktora” samym adresem (#181) — także „Zaproś ponownie”: baza wycofuje poprzednie otwarte zaproszenie
 * na ten adres. Zaproszenie należy do ośrodka i adresu; instruktor powstaje dopiero z jego przyjęcia. Token wraca
 * z bazy jeden raz; trafia do krótkiego ciasteczka na ścieżce strony Instruktorzy, która pokazuje link do skopiowania
 * i je kasuje. Aplikacja niczego nie wysyła — link przekazuje właściciel.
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

  const flash = encodeInvitationFlash({ invitationId: invitation.invitation_id, token: invitation.token });
  context.cookies.set(INVITATION_FLASH_COOKIE, flash, {
    path: INSTRUCTORS_ROUTE,
    httpOnly: true,
    sameSite: "strict",
    secure: context.url.protocol === "https:",
    maxAge: INVITATION_FLASH_MAX_AGE,
  });
  return backToInstructors(context);
};
