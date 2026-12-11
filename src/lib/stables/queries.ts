import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";
import { HORSE_KIND, toHorseKind, type HorseKind } from "@/lib/stables/kind";
import type { Horse, Stable } from "@/types";

type Client = SupabaseClient<Database>;

/** Pola ośrodka pokazywane w katalogu. */
export type StableListItem = Pick<Stable, "id" | "name" | "city" | "description">;

/** Pola konia pokazywane na liście stada. */
export type HorseListItem = Pick<Horse, "id" | "name" | "notes" | "active">;

/** Koń z rodzajem — koń ośrodka albo pensjonatowy (`@/lib/stables/kind`, #114). */
export type StableHorseItem = HorseListItem & { kind: HorseKind };

const LIST_COLUMNS = "id, name, city, description";
const HORSE_COLUMNS = "id, name, notes, active";
const HORSE_KIND_COLUMNS = `${HORSE_COLUMNS}, kind`;

/**
 * Lista ośrodków, opcjonalnie zawężona frazą przygotowaną przez `prepareSearchTerm`.
 *
 * Z frazą katalog czyta `public.search_stables` (#211): baza dopasowuje nazwę ALBO miejscowość bez polskich
 * znaków diakrytycznych w obie strony (także „ł” ↔ „l”) i bez wielkości liter — „pod debem” znajduje „Pod Dębem”.
 * Funkcja działa prawami konta z sesji, więc RLS katalogu obowiązuje jak przy odczycie tabeli.
 */
export async function listStables(client: Client, term: string | null): Promise<StableListItem[]> {
  const source = term ? client.rpc("search_stables", { p_term: term }) : client.from("stables");
  const { data, error } = await source.select(LIST_COLUMNS).order("name");

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Pojedynczy ośrodek albo `null`, gdy nie istnieje.
 *
 * Brak wiersza to normalny wynik, nie błąd — strona zamienia go na stan „nie znaleziono".
 * Błąd zapytania nadal leci wyjątkiem i jest łapany po stronie widoku.
 */
export async function getStableById(client: Client, id: number): Promise<StableListItem | null> {
  const { data, error } = await client.from("stables").select(LIST_COLUMNS).eq("id", id).maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Identyfikator stadniny należącej do podanego właściciela albo `null`.
 *
 * Konto ośrodka zawsze ma stadninę — wymusza to middleware od S-01 — ale endpointy
 * i tak muszą ją odczytać, żeby wiedzieć, do czego przypiąć konia.
 */
export async function getOwnedStableId(client: Client, ownerId: string): Promise<number | null> {
  return (await getOwnedStable(client, ownerId))?.id ?? null;
}

/** Ośrodek właściciela w nagłówku panelu ośrodka. */
export type OwnedStable = Pick<Stable, "id" | "name" | "city">;

/**
 * Ośrodek podanego właściciela (identyfikator, nazwa, miasto) albo `null`. Filtr po właścicielu
 * jest konieczny: polityka odczytu na `stables` pokazuje katalog wszystkim zalogowanym.
 */
export async function getOwnedStable(client: Client, ownerId: string): Promise<OwnedStable | null> {
  const { data, error } = await client.from("stables").select("id, name, city").eq("owner_id", ownerId).maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Wszystkie konie stadniny — konie ośrodka i pensjonatowe (źródło nazw dla zapisów, statystyk, rozliczeń;
 * konie pracujące to tylko konie ośrodka, `isStableHorse`), posortowane: najpierw aktywne, potem wycofane,
 * w obu grupach po imieniu.
 *
 * Filtr po `stable_id` jest KONIECZNY: polityka odczytu na `horses` jest otwarta dla
 * każdego zalogowanego (jeździec musi widzieć imię konia w slocie), więc bez niego
 * ośrodek zobaczyłby konie cudzych stadnin.
 */
export async function listStableHorses(client: Client, stableId: number): Promise<StableHorseItem[]> {
  const { data, error } = await client
    .from("horses")
    .select(HORSE_KIND_COLUMNS)
    .eq("stable_id", stableId)
    .order("active", { ascending: false })
    .order("name");

  if (error) {
    throw error;
  }

  return data.map((horse) => ({ ...horse, kind: toHorseKind(horse.kind) }));
}

/**
 * Konie ośrodka (bez koni pensjonatowych, #114) — kandydaci na konie pracujące w formularzu grafiku i stado
 * na stronie „Konie”. Ta sama kolejność co `listStableHorses`; filtr po `stable_id` konieczny jak tam.
 */
export async function listStableOwnedHorses(client: Client, stableId: number): Promise<HorseListItem[]> {
  const { data, error } = await client
    .from("horses")
    .select(HORSE_COLUMNS)
    .eq("stable_id", stableId)
    .eq("kind", HORSE_KIND.stable)
    .order("active", { ascending: false })
    .order("name");

  if (error) {
    throw error;
  }

  return data;
}
