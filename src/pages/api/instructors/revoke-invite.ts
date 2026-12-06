import type { APIRoute } from "astro";
import { errorCode } from "@/lib/db-errors";
import { formValue } from "@/lib/form-data";
import {
  INSTRUCTOR_FORM_INVALID,
  INVITATION_INSTRUCTOR_NOT_FOUND,
  INVITATION_NOTHING_TO_REVOKE,
  INVITATION_REVOKE_FAILED,
  PENDING_INVITATION_GONE,
  revokeInvitationErrorMessage,
} from "@/lib/instructors/errors";
import { ownerRequest } from "@/lib/stables/owner-request";
import { revokeInvitation, revokePendingInvitation } from "@/lib/instructors/queries";
import { backToInstructors } from "@/lib/instructors/redirect";
import { instructorIdSchema, invitationIdSchema } from "@/lib/instructors/schemas";
import { logError } from "@/lib/log";

export const prerender = false;

/**
 * Wycofanie zaproszenia — wysłany link przestaje działać. Z `invitationId` to „Wycofaj” zaproszenie oczekujące
 * (#181); z `instructorId` — żywe zaproszenie instruktora (#74, znika w #182).
 */
export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();

  if (form.has("invitationId")) {
    return revokePending(context, form);
  }

  const parsed = instructorIdSchema.safeParse({ instructorId: formValue(form, "instructorId") });

  if (!parsed.success) {
    return backToInstructors(context, INSTRUCTOR_FORM_INVALID);
  }

  const owner = await ownerRequest(context, "api:instructors/revoke-invite", (error) =>
    backToInstructors(context, error),
  );
  if (owner instanceof Response) {
    return owner;
  }

  const { revoked, error } = await revokeInvitation(owner.supabase, parsed.data.instructorId);

  if (error) {
    const code = errorCode(error);
    if (code !== INVITATION_INSTRUCTOR_NOT_FOUND) {
      logError("api:instructors/revoke-invite", error);
    }
    return backToInstructors(context, revokeInvitationErrorMessage(code));
  }

  // `false` od bazy: zaproszenie wygasło albo wycofano je wcześniej (np. w drugiej karcie).
  if (!revoked) {
    return backToInstructors(context, INVITATION_NOTHING_TO_REVOKE);
  }

  return backToInstructors(context);
};

async function revokePending(context: Parameters<APIRoute>[0], form: FormData): Promise<Response> {
  const parsed = invitationIdSchema.safeParse({ invitationId: formValue(form, "invitationId") });

  if (!parsed.success) {
    return backToInstructors(context, INSTRUCTOR_FORM_INVALID);
  }

  const owner = await ownerRequest(context, "api:instructors/revoke-invite", (error) =>
    backToInstructors(context, error),
  );
  if (owner instanceof Response) {
    return owner;
  }

  const { revoked, error } = await revokePendingInvitation(owner.supabase, parsed.data.invitationId);

  if (error) {
    logError("api:instructors/revoke-invite", error);
    return backToInstructors(context, INVITATION_REVOKE_FAILED);
  }

  // `false` od bazy: zaproszenie przyjęto albo wycofano wcześniej (np. w drugiej karcie).
  if (!revoked) {
    return backToInstructors(context, PENDING_INVITATION_GONE);
  }

  return backToInstructors(context);
}
