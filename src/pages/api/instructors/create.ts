import type { APIRoute } from "astro";
import { firstErrorMessage } from "@/lib/auth/schemas";
import { errorCode } from "@/lib/db-errors";
import { formValue } from "@/lib/form-data";
import { instructorErrorMessage } from "@/lib/instructors/errors";
import { ownerRequest } from "@/lib/stables/owner-request";
import { backToInstructors } from "@/lib/instructors/redirect";
import { newInstructorSchema } from "@/lib/instructors/schemas";
import { logError } from "@/lib/log";

export const prerender = false;

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();

  const parsed = newInstructorSchema.safeParse({ name: formValue(form, "name") });

  if (!parsed.success) {
    return backToInstructors(context, firstErrorMessage(parsed.error));
  }

  // Stadnina z sesji, nigdy z formularza; polityka `instructors_insert_own_stable` i tak
  // odrzuciłaby cudzą.
  const owner = await ownerRequest(context, "api:instructors/create", (error) => backToInstructors(context, error));
  if (owner instanceof Response) {
    return owner;
  }

  // Nazwa nie musi być unikalna w ośrodku (#179). `.select().single()`: sukces dopiero, gdy baza oddała wstawiony wiersz.
  const { error } = await owner.supabase
    .from("instructors")
    .insert({ stable_id: owner.stableId, name: parsed.data.name })
    .select("id")
    .single();

  if (error) {
    logError("api:instructors/create", error);
    return backToInstructors(context, instructorErrorMessage(errorCode(error)));
  }

  return backToInstructors(context);
};
