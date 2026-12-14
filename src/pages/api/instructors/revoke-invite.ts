import type { APIRoute } from "astro";
import { formValue } from "@/lib/form-data";
import { INSTRUCTOR_FORM_INVALID, INVITATION_REVOKE_FAILED, PENDING_INVITATION_GONE } from "@/lib/instructors/errors";
import { ownerRequest } from "@/lib/stables/owner-request";
import { revokePendingInvitation } from "@/lib/instructors/queries";
import { backToInstructors } from "@/lib/instructors/redirect";
import { invitationIdSchema } from "@/lib/instructors/schemas";
import { logError } from "@/lib/log";

export const prerender = false;

/** „Wycofaj” zaproszenie oczekujące (#181) — wysłany link przestaje działać. */
export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();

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
};
