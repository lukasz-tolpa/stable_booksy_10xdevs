import type { APIContext, APIRoute } from "astro";
import { ROLE_HOME, SIGN_IN_ROUTE } from "@/lib/auth/roles";
import { firstErrorMessage } from "@/lib/auth/schemas";
import { bookingErrorMessage } from "@/lib/bookings/errors";
import { createBooking } from "@/lib/bookings/queries";
import { bookingSchema } from "@/lib/bookings/schema";
import { hasSlotStarted, riderSlotHref } from "@/lib/bookings/slots";
import { errorCode, errorConstraint } from "@/lib/db-errors";
import { formValue } from "@/lib/form-data";
import { isPastDate, parseScheduleDate } from "@/lib/schedule/dates";
import { getScheduleDay } from "@/lib/schedule/queries";
import { parseStableId } from "@/lib/stables/search";
import { SUPABASE_NOT_CONFIGURED, createClient } from "@/lib/supabase";

function backToStable(
  context: APIContext,
  stableId: number | null,
  day: string | null,
  outcome: { error?: string } = {},
) {
  // Bez poprawnego identyfikatora ośrodka nie ma dokąd wrócić — katalog jest
  // jedynym sensownym miejscem docelowym.
  if (stableId === null) {
    return context.redirect(ROLE_HOME.rider);
  }

  const params = new URLSearchParams();
  if (day) {
    params.set("dzien", day);
  }
  if (outcome.error) {
    params.set("error", outcome.error);
  }

  const query = params.toString();
  const route = `/jezdziec/osrodki/${String(stableId)}`;
  return context.redirect(query ? `${route}?${query}` : route);
}

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const rawStableId = parseStableId(formValue(form, "stableId"));
  const rawDay = parseScheduleDate(formValue(form, "day"));

  const parsed = bookingSchema.safeParse({
    stableId: formValue(form, "stableId"),
    day: formValue(form, "day"),
    instructorId: formValue(form, "instructorId"),
    hour: formValue(form, "hour"),
    horseId: formValue(form, "horseId"),
  });

  if (!parsed.success) {
    return backToStable(context, rawStableId, rawDay, { error: firstErrorMessage(parsed.error) });
  }

  const { stableId, day, instructorId, hour, horseId } = parsed.data;

  // Guardy dat PRZED mutacją: baza nie pilnuje przeszłości (RLS przepuszcza INSERT
  // w miniony dzień), więc to jedyna linia obrony. Próg `hasSlotStarted`, ten sam co przy
  // odwołaniu; dzień miniony dostaje własny komunikat.
  if (isPastDate(day)) {
    return backToStable(context, stableId, day, { error: "Nie można zapisać się na miniony dzień." });
  }

  if (hasSlotStarted(day, hour)) {
    return backToStable(context, stableId, day, { error: "Ta godzina już minęła. Wybierz późniejszy slot." });
  }

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return backToStable(context, stableId, day, { error: SUPABASE_NOT_CONFIGURED });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return context.redirect(SIGN_IN_ROUTE);
  }

  try {
    // Dzień grafiku rozwiązywany po stronie serwera z pary (ośrodek, data) — formularzowi
    // nie ufamy tak samo, jak nie ufamy mu w sprawie rider_id (ten idzie z sesji,
    // co wymusza też polityka INSERT).
    const scheduleDay = await getScheduleDay(supabase, stableId, day);
    if (!scheduleDay) {
      return backToStable(context, stableId, day, { error: "Ośrodek nie ułożył grafiku na ten dzień." });
    }

    // Koń z formularza tylko przy slocie treningowym (#115); czy jest koniem jeźdźca, rozstrzyga baza (SB051).
    await createBooking(supabase, { scheduleDayId: scheduleDay.id, instructorId, hour, riderId: user.id, horseId });
  } catch (error) {
    // Guardraile żyją w bazie; tutaj wyłącznie tłumaczymy ich kody na komunikat.
    return backToStable(context, stableId, day, {
      error: bookingErrorMessage(errorCode(error), errorConstraint(error)),
    });
  }

  // Po zapisie strona staje na slocie, o którym mówi baner (#213) — kotwica w adresie, bez JavaScriptu.
  return context.redirect(riderSlotHref({ stableId, day, instructorId, hour }));
};
