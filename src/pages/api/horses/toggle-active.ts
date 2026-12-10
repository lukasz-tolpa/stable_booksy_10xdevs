import type { APIContext, APIRoute } from "astro";
import { SIGN_IN_ROUTE } from "@/lib/auth/roles";
import { errorCode } from "@/lib/db-errors";
import { formValue } from "@/lib/form-data";
import { logError } from "@/lib/log";
import { horseErrorMessage, isExpectedHorseRefusal } from "@/lib/stables/horse-errors";
import { getOwnedStableId } from "@/lib/stables/queries";
import { toggleHorseSchema } from "@/lib/stables/schemas";
import { SUPABASE_NOT_CONFIGURED, createClient } from "@/lib/supabase";

const HORSES_ROUTE = "/osrodek/konie";

function backToList(context: APIContext, message?: string) {
  return context.redirect(message ? `${HORSES_ROUTE}?error=${encodeURIComponent(message)}` : HORSES_ROUTE);
}

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();

  const parsed = toggleHorseSchema.safeParse({
    horseId: formValue(form, "horseId"),
    active: formValue(form, "active"),
  });

  if (!parsed.success) {
    return backToList(context, "Nieprawidłowe dane formularza");
  }

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return backToList(context, SUPABASE_NOT_CONFIGURED);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return context.redirect(SIGN_IN_ROUTE);
  }

  const stableId = await getOwnedStableId(supabase, user.id);
  if (stableId === null) {
    return backToList(context, "Twoje konto nie ma jeszcze stadniny");
  }

  // Jawny warunek po stadninie, mimo że polityka `horses_update_own_stable` i tak
  // odrzuciłaby cudzego konia - bez niego zapytanie wyglądałoby na szersze, niż jest.
  //
  // `.select().maybeSingle()` jest konieczne: UPDATE odfiltrowany przez RLS lub warunek
  // po stadninie kończy się bez błędu i z zerem wierszy - bez odczytu wyglądałby jak sukces
  // (ten sam wzorzec co `cancelBooking`). Cudzy, nieistniejący i już usunięty koń dostają
  // jeden komunikat - bez wyroczni istnienia.
  const { data, error } = await supabase
    .from("horses")
    .update({ active: parsed.data.active })
    .eq("id", parsed.data.horseId)
    .eq("stable_id", stableId)
    .select("id")
    .maybeSingle();

  // Przywrócenie do służby na imię, które zajął inny koń w służbie, baza odmawia kodem SB097 (#210).
  if (error) {
    const code = errorCode(error);
    if (!isExpectedHorseRefusal(code)) {
      logError("api:horses/toggle-active", error);
    }
    return backToList(context, horseErrorMessage(code, "toggle"));
  }

  if (data === null) {
    return backToList(context, "Nie znaleziono konia w Twojej stadninie.");
  }

  return backToList(context);
};
