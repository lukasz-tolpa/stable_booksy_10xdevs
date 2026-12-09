/**
 * Wybór placu w oknie slotu grafiku dnia (#196, spec #192): czym okno pokazuje place do wyboru i jak je podpisuje.
 */
import type { PlaceListItem } from "@/lib/places/queries";

/** Najwięcej placów do wyboru pokazywanych jako pola wyboru; powyżej — lista rozwijana, żeby okno nie rosło. */
export const PLACE_RADIO_LIMIT = 6;

export type PlaceChoiceControl = "radios" | "select";

/** Kontrolka wyboru placu dla podanej liczby placów do wyboru. */
export function placeChoiceControl(placeCount: number): PlaceChoiceControl {
  return placeCount > PLACE_RADIO_LIMIT ? "select" : "radios";
}

/**
 * Podpis placu w wyborze. Plac nieaktywny jest do wyboru tylko w dniu, który już go używa (`placeDefaults`)
 * — dopisek mówi, dlaczego nie ma go w innych dniach.
 */
export function placeChoiceLabel(place: PlaceListItem): string {
  return place.active ? place.name : `${place.name} (nieaktywny)`;
}
