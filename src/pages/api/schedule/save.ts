import type { APIContext, APIRoute } from "astro";
import { scheduleCallerFor, scheduleHomeRoute, scheduleRouteFor } from "@/lib/auth/account";
import { SIGN_IN_ROUTE } from "@/lib/auth/roles";
import { firstErrorMessage } from "@/lib/auth/schemas";
import { errorCode, errorDetails } from "@/lib/db-errors";
import { formValue } from "@/lib/form-data";
import { isPastDate, parseScheduleDate } from "@/lib/schedule/dates";
import { logError } from "@/lib/log";
import {
  SCHEDULE_DAY_PAST,
  SCHEDULE_PERMISSION_MISSING,
  SCHEDULE_REFUSAL_PARAM,
  isScheduleRefusal,
  scheduleErrorMessage,
} from "@/lib/schedule/errors";
import { saveScheduleDay } from "@/lib/schedule/queries";
import { SCHEDULE_SAVED_PARAM } from "@/lib/schedule/saved";
import { parseScheduleDayForm } from "@/lib/schedule/schema";
import { SUPABASE_NOT_CONFIGURED, createClient } from "@/lib/supabase";

export const prerender = false;

/**
 * Zapis grafiku dnia — właściciela i instruktora z uprawnieniem do układania grafiku (#79). Ośrodek
 * wybiera baza z sesji (`save_schedule_day` → `private.schedule_stable_id()`), nigdy formularz.
 * Powrót na stronę grafiku konta (`scheduleRouteFor`); konto bez niej — instruktor, któremu
 * odebrano uprawnienie przy otwartym formularzu — wraca z odmową na ekran startowy przestrzeni,
 * w której grafik układał (`scheduleHomeRoute`: „Moje sloty”), bo middleware i tak przeniósłby je
 * ze strony grafiku, gubiąc komunikat.
 */
function backTo(
  context: APIContext,
  route: string,
  day: string | null,
  message?: string,
  saved = false,
  refusalCode?: string,
) {
  const params = new URLSearchParams();
  if (day) {
    params.set("dzien", day);
  }
  if (message) {
    params.set("error", message);
  }
  if (refusalCode) {
    params.set(SCHEDULE_REFUSAL_PARAM, refusalCode);
  }
  if (saved) {
    params.set(SCHEDULE_SAVED_PARAM, "1");
  }

  const query = params.toString();
  return context.redirect(query ? `${route}?${query}` : route);
}

export const POST: APIRoute = async (context) => {
  const { account } = context.locals;
  if (!context.locals.user || !account) {
    return context.redirect(SIGN_IN_ROUTE);
  }

  const home = scheduleHomeRoute(account);
  const scheduleRoute = scheduleRouteFor(account);
  // Instruktor (z uprawnieniem albo po jego utracie) dostaje komunikaty instruktora.
  const caller = scheduleCallerFor(account);
  const back = (day: string | null, message?: string, refusalCode?: string) =>
    scheduleRoute
      ? backTo(context, scheduleRoute, day, message, false, refusalCode)
      : backTo(context, home, null, message);

  const form = await context.request.formData();
  const rawDay = parseScheduleDate(formValue(form, "day"));

  const parsed = parseScheduleDayForm(form);

  if (!parsed.success) {
    return back(rawDay, firstErrorMessage(parsed.error));
  }

  // Blokada dat przeszłych po stronie serwera, nie tylko w interfejsie - historia
  // zapisów nie ma się zmieniać po fakcie.
  if (isPastDate(parsed.data.day)) {
    return back(parsed.data.day, scheduleErrorMessage(SCHEDULE_DAY_PAST, undefined, caller));
  }

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return back(parsed.data.day, SUPABASE_NOT_CONFIGURED);
  }

  try {
    await saveScheduleDay(supabase, parsed.data);
  } catch (error) {
    // Guardraile żyją w bazie; tutaj wyłącznie tłumaczymy ich kody (i liczby z DETAIL) na komunikat.
    const code = errorCode(error);
    const refused = isScheduleRefusal(code, caller);
    if (!refused) {
      logError("api:schedule/save", error);
    }
    const message = scheduleErrorMessage(code, errorDetails(error), caller);
    // Uprawnienie odebrane w chwili zapisu: strona grafiku już nie wpuści, odmowa idzie na „Moje sloty”.
    return code === SCHEDULE_PERMISSION_MISSING && caller === "instructor"
      ? backTo(context, home, null, message)
      : // Kod odmowy jedzie obok komunikatu: formularz po nim poznaje, czy szkic jeszcze narusza regułę.
        back(parsed.data.day, message, refused ? code : undefined);
  }

  // Przyjęty zapis wraca z potwierdzeniem; konto bez strony grafiku tu nie dochodzi (odmowa wyżej).
  return scheduleRoute ? backTo(context, scheduleRoute, parsed.data.day, undefined, true) : back(parsed.data.day);
};
