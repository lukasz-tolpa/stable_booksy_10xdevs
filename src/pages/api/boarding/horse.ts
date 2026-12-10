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
import { logError } from "@/lib/log";

export const prerender = false;

const SCOPE = "api:boarding/horse";

/**
 * „Dodaj konia pensjonatowego” (#114): imię, adres e-mail konta pensjonariusza i dzień przyjazdu.
 * Koń, jego właściciel i pierwszy pobyt powstają razem w `public.add_boarding_horse`; brak konta osoby
 * pod adresem to odmowa SB040 z polskim komunikatem. Pensjonariuszem może być każda osoba z kontem, także
 * instruktor (#169). Każda odmowa odkłada wpisane pola w krótkim ciasteczku na ścieżce strony „Pensjonariusze”,
 * która wypełnia nimi formularz i je kasuje (zadanie 215) — adres e-mail nie jedzie adresem strony.
 */
export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const typed = {
    name: formValue(form, "name"),
    email: formValue(form, "email"),
    arrival: formValue(form, "arrival"),
  };
  const back = (error: string) => {
    const refused = encodeRefusedBoardingHorse(typed);
    if (refused !== null) {
      context.cookies.set(REFUSED_BOARDING_HORSE_COOKIE, refused, {
        path: STABLE_BOARDERS_ROUTE,
        httpOnly: true,
        sameSite: "strict",
        secure: context.url.protocol === "https:",
        maxAge: REFUSED_BOARDING_HORSE_MAX_AGE,
      });
    }
    return backTo(context, STABLE_BOARDERS_ROUTE, { error });
  };

  const parsed = boardingHorseSchema.safeParse(typed);
  if (!parsed.success) {
    return back(firstErrorMessage(parsed.error));
  }

  const owner = await ownerRequest(context, SCOPE, back);
  if (owner instanceof Response) {
    return owner;
  }
  const { supabase } = owner;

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
