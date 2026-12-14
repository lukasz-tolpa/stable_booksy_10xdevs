import type { APIContext, APIRoute } from "astro";
import { RIDER_BOOKINGS_ROUTE, SIGN_IN_ROUTE } from "@/lib/auth/roles";
import { firstErrorMessage } from "@/lib/auth/schemas";
import { cancelBooking, getRiderBookingForCancel } from "@/lib/bookings/queries";
import { cancelSchema } from "@/lib/bookings/schema";
import { hasSlotStarted } from "@/lib/bookings/slots";
import { isPendingOrActive } from "@/lib/bookings/status";
import { formValue } from "@/lib/form-data";
import { SUPABASE_NOT_CONFIGURED, createClient } from "@/lib/supabase";

const NOT_FOUND_MESSAGE = "Nie znaleziono zapisu do odwołania.";

function backToMyBookings(context: APIContext, outcome: { error?: string; success?: boolean } = {}) {
  const params = new URLSearchParams();
  if (outcome.error) {
    params.set("error", outcome.error);
  } else if (outcome.success) {
    params.set("sukces", "1");
  }

  const query = params.toString();
  return context.redirect(query ? `${RIDER_BOOKINGS_ROUTE}?${query}` : RIDER_BOOKINGS_ROUTE);
}

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();

  const parsed = cancelSchema.safeParse({ bookingId: formValue(form, "bookingId") });
  if (!parsed.success) {
    return backToMyBookings(context, { error: firstErrorMessage(parsed.error) });
  }

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return backToMyBookings(context, { error: SUPABASE_NOT_CONFIGURED });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return context.redirect(SIGN_IN_ROUTE);
  }

  try {
    // Odczyt PRZED mutacją: guard progu potrzebuje dnia i godziny slotu, a tym
    // danym nie może być źródłem formularz. Rozróżnia też "nie znaleziono"
    // (cudzy/nieistniejący zapis) od "jazda już się zaczęła".
    const booking = await getRiderBookingForCancel(supabase, parsed.data.bookingId, user.id);

    // Drugie kliknięcie „Odwołaj” (#214) trafia na zapis, który jeździec właśnie odwołał: to ten sam wynik,
    // nie błąd. Zapis odwołany przez ośrodek zostaje odmową.
    if (booking?.cancelledByRider) {
      return backToMyBookings(context, { success: true });
    }

    // Jeździec odwołuje zapis aktywny i oczekujący (#124); odrzucony i odwołany są końcowe.
    if (!booking || !isPendingOrActive(booking)) {
      return backToMyBookings(context, { error: NOT_FOUND_MESSAGE });
    }

    // Ten sam próg co przy zapisie (S-04). RLS pozwala na UPDATE także wstecz,
    // więc to jedyna linia obrony.
    if (hasSlotStarted(booking.day, booking.hour)) {
      return backToMyBookings(context, { error: "Nie można odwołać jazdy, która już się zaczęła." });
    }

    // `false` = wyścig (ktoś już odwołał w międzyczasie) albo RLS - z punktu
    // widzenia użytkownika to ten sam przypadek "nie znaleziono". Wyjątek: wyścig z własnym drugim
    // kliknięciem (#214) — zapis odwołał ten sam jeździec, więc odpowiedzią jest sukces.
    const cancelled = await cancelBooking(supabase, parsed.data.bookingId, user.id);
    if (!cancelled) {
      const after = await getRiderBookingForCancel(supabase, parsed.data.bookingId, user.id);
      if (!after?.cancelledByRider) {
        return backToMyBookings(context, { error: NOT_FOUND_MESSAGE });
      }
    }
  } catch {
    return backToMyBookings(context, { error: "Nie udało się odwołać zapisu. Spróbuj ponownie." });
  }

  return backToMyBookings(context, { success: true });
};
