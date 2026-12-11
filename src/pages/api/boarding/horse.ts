import type { APIRoute } from "astro";
import { firstErrorMessage } from "@/lib/auth/schemas";
import { BOARDING_HORSE_FAILED, boardingHorseErrorMessage, isExpectedBoardingRefusal } from "@/lib/boarding/errors";
import { addBoardingHorse } from "@/lib/boarding/queries";
import { BOARDING_OUTCOME, STABLE_BOARDERS_ROUTE, backTo } from "@/lib/boarding/redirect";
import {
  REFUSED_BOARDING_HORSE_COOKIE,
  REFUSED_BOARDING_HORSE_MAX_AGE,
  encodeRefusedBoardingHorse,
} from "@/lib/boarding/refused-form";
import { ownerRequest } from "@/lib/stables/owner-request";
import { boardingHorseSchema } from "@/lib/boarding/schemas";
import { errorCode } from "@/lib/db-errors";
import { formValue } from "@/lib/form-data";
import { flashCookieOptions } from "@/lib/http/cookies";
import { logError } from "@/lib/log";

export const prerender = false;

const SCOPE = "api:boarding/horse";

/**
 * „Dodaj konia pensjonatowego” (#114): imię, adres e-mail konta pensjonariusza i dzień przyjazdu.
 * Koń, jego właściciel i pierwszy pobyt powstają razem w `public.add_boarding_horse`; brak konta osoby
 * pod adresem to odmowa SB040 z polskim komunikatem. Pensjonariuszem może być każda osoba z kontem, także
 * instruktor (#169). Odmowa odkłada właścicielowi wpisane pola w krótkim ciasteczku na ścieżce strony
 * „Pensjonariusze”, która wypełnia nimi formularz i je kasuje (zadanie 215) — adres e-mail nie jedzie adresem
 * strony. Dlatego właściciela ustalamy przed walidacją: żądanie bez sesji albo konta bez ośrodka wraca z samym
 * komunikatem, bez ciasteczka.
 */
export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const typed = {
    name: formValue(form, "name"),
    email: formValue(form, "email"),
    arrival: formValue(form, "arrival"),
  };
  const refuse = (error: string) => backTo(context, STABLE_BOARDERS_ROUTE, { error });

  const owner = await ownerRequest(context, SCOPE, refuse);
  if (owner instanceof Response) {
    return owner;
  }
  const { supabase } = owner;

  /** Odmowa dla właściciela: komunikat i wpisane pola z powrotem w formularzu. */
  const back = (error: string) => {
    const refused = encodeRefusedBoardingHorse(typed);
    if (refused !== null) {
      context.cookies.set(
        REFUSED_BOARDING_HORSE_COOKIE,
        refused,
        flashCookieOptions(context.url, STABLE_BOARDERS_ROUTE, REFUSED_BOARDING_HORSE_MAX_AGE),
      );
    }
    return refuse(error);
  };

  const parsed = boardingHorseSchema.safeParse(typed);
  if (!parsed.success) {
    return back(firstErrorMessage(parsed.error));
  }

  const { horseId, error } = await addBoardingHorse(supabase, parsed.data);
  if (error) {
    const code = errorCode(error);
    if (!isExpectedBoardingRefusal(code)) {
      logError(SCOPE, error);
    }
    return back(boardingHorseErrorMessage(code));
  }
  if (horseId === null) {
    logError(SCOPE, new Error("add_boarding_horse nie zwrocil konia"));
    return back(BOARDING_HORSE_FAILED);
  }

  return backTo(context, STABLE_BOARDERS_ROUTE, { outcome: BOARDING_OUTCOME.horse });
};
