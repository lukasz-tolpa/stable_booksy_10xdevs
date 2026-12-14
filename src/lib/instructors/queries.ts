import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";
import { toInvitationRow } from "@/lib/auth/invitation";
import type { OpenSeatRow } from "@/lib/instructors/open-seats";
import type { Instructor } from "@/types";

type Client = SupabaseClient<Database>;

/**
 * Pola instruktora na liście instruktorów ośrodka. Bez `account_id`: tej kolumny nikt z aplikacji
 * nie czyta wprost — konta instruktorów zna `listInstructorAccounts`, swojego instruktora konto
 * zna z `getOwnInstructor`.
 */
export type InstructorListItem = Pick<Instructor, "id" | "name" | "active">;

const INSTRUCTOR_COLUMNS = "id, name, active";

/**
 * Instruktorzy ośrodka, posortowani: najpierw aktywni, potem nieaktywni, w obu grupach po nazwie.
 *
 * Filtr po `stable_id` jest KONIECZNY: polityka odczytu na `instructors` jest otwarta dla
 * każdego zalogowanego (jeździec widzi nazwę instruktora przy slocie), więc bez niego
 * ośrodek zobaczyłby instruktorów cudzych stadnin.
 */
export async function listStableInstructors(client: Client, stableId: number): Promise<InstructorListItem[]> {
  const { data, error } = await client
    .from("instructors")
    .select(INSTRUCTOR_COLUMNS)
    .eq("stable_id", stableId)
    .order("active", { ascending: false })
    .order("name");

  if (error) {
    throw error;
  }

  return data;
}

type PendingInvitationRow = Database["public"]["Functions"]["list_instructor_invitations"]["Returns"][number];

/** Zaproszenie oczekujące ośrodka (#181), także wygasłe — bez tokenu i jego skrótu. */
export type PendingInvitation = Omit<PendingInvitationRow, "email_sent_at"> & {
  /** Kiedy dostawca przyjął e-mail (#186); `null` — niewysłany. Wygenerowane typy funkcji nie znają NULL. */
  email_sent_at: string | null;
};

/**
 * Zaproszenia oczekujące ośrodka właściciela: nieprzyjęte i niewycofane. Ośrodek wybiera baza z sesji
 * (`list_instructor_invitations`, 42501 dla nie-właściciela), więc filtra po stadninie nie ma tu czym podać.
 */
export async function listPendingInvitations(client: Client): Promise<PendingInvitation[]> {
  const { data, error } = await client.rpc("list_instructor_invitations");

  if (error) {
    throw error;
  }

  return data;
}

/**
 * „Zaproś instruktora” samym adresem (#181): id zaproszenia, token (jedyny raz) i wygaśnięcie. Poprzednie otwarte
 * zaproszenie na adres baza wycofuje. Odmowy (42501, SB104, SB105, 23514) wracają w `error` do tłumaczenia przez
 * `invitationErrorMessage`.
 */
export async function inviteInstructor(client: Client, email: string) {
  const { data, error } = await client.rpc("invite_instructor", { p_email: email }).single();
  return { invitation: data, error };
}

/**
 * Rezerwacja prawa do wysyłki e-maila z zaproszeniem (#187), przed wysłaniem. `reserved: false` — limit wysyłki (na
 * adres albo na ośrodek; baza nie mówi który) albo zaproszenie zamknięte w międzyczasie.
 */
export async function reserveInvitationEmail(client: Client, invitationId: number) {
  const { data, error } = await client.rpc("reserve_invitation_email", { p_invitation_id: invitationId });
  return { reserved: data === true, error };
}

/**
 * Zapis, że dostawca przyjął e-mail z zaproszeniem (#186) — chwilę bierze baza. `marked: false` — ośrodek właściciela
 * nie ma takiego zaproszenia.
 */
export async function markInvitationEmailSent(client: Client, invitationId: number) {
  const { data, error } = await client.rpc("mark_invitation_email_sent", { p_invitation_id: invitationId });
  return { marked: data === true, error };
}

/** „Wycofaj” zaproszenie oczekujące (#181); `revoked: false` — ośrodek nie ma takiego otwartego zaproszenia. */
export async function revokePendingInvitation(client: Client, invitationId: number) {
  const { data, error } = await client.rpc("revoke_invitation", { p_invitation_id: invitationId });
  return { revoked: data === true, error };
}

/**
 * Sloty z wystawionymi miejscami (limit > 0) w dniach stadniny od `today` włącznie — wejście
 * dla `countDaysWithOpenSeats`, który odrzuca godziny już rozpoczęte. Filtr po `stable_id`
 * konieczny, bo odczyt grafiku jest otwarty dla każdego zalogowanego.
 */
export async function listOpenSeatRows(client: Client, stableId: number, today: string): Promise<OpenSeatRow[]> {
  const { data, error } = await client
    .from("schedule_days")
    .select("day, schedule_day_instructors(instructor_id, schedule_slots(hour, seats))")
    .eq("stable_id", stableId)
    .gte("day", today)
    .gt("schedule_day_instructors.schedule_slots.seats", 0);

  if (error) {
    throw error;
  }

  return data.flatMap((day) =>
    day.schedule_day_instructors.flatMap((entry) =>
      entry.schedule_slots.map((slot) => ({ instructorId: entry.instructor_id, day: day.day, hour: slot.hour })),
    ),
  );
}

/**
 * Zaproszenie po tokenie z linku dla strony zaproszenia, logowania z zaproszenia i endpointu rejestracji (#75,
 * #171): nazwa ośrodka, adres, stan, to, czy adres żywego zaproszenia ma już konto, i to, czy zalogowane konto
 * jest już powiązane z tym ośrodkiem (#182) — `invitation_by_token` działa także bez sesji. `invitation: null` — baza nie zna tokenu (albo podała stan, którego aplikacja nie zna).
 */
export async function getInvitationByToken(client: Client, token: string) {
  const { data, error } = await client.rpc("invitation_by_token", { p_token: token }).maybeSingle();
  return { invitation: toInvitationRow(data), error };
}

/**
 * Przyjęcie zaproszenia przez zalogowane konto (#171). Konto i jego adres baza bierze z sesji — stąd idzie sam
 * token. `instructorId` to instruktor, z którym konto zostało powiązane; odmowy (42501, SB016–SB020, SB092,
 * SB093) wracają w `error` do tłumaczenia przez `invitationAcceptErrorMessage`. `confirmed` — zgoda na zmianę
 * ośrodka (#172): konto powiązane z innym instruktorem zostaje od niego odłączone w tej samej transakcji.
 */
export async function acceptInvitation(client: Client, token: string, confirmed = false) {
  const { data, error } = await client.rpc("accept_instructor_invitation", { p_token: token, p_confirmed: confirmed });
  return { instructorId: data, error };
}

/**
 * Nadanie (`granted: true`) albo odebranie uprawnienia do układania grafiku (#78). Ośrodek bierze
 * baza z sesji; odmowy (42501, SB013, SB024, SB025) wracają w `error` do tłumaczenia przez
 * `schedulePermissionErrorMessage`.
 */
export async function setSchedulePermission(client: Client, instructorId: number, granted: boolean) {
  const { error } = await client.rpc("set_schedule_permission", { p_instructor_id: instructorId, p_granted: granted });
  return { error };
}

/**
 * Konto instruktora ośrodka właściciela; `owner` — konto samego właściciela,
 * `arranges_schedule` — uprawnienie do układania grafiku, `email` — adres konta (#181; widzi go tylko właściciel).
 */
export type InstructorAccount = Database["public"]["Functions"]["list_instructor_accounts"]["Returns"][number];

/**
 * Konta instruktorów ośrodka właściciela: adres e-mail, uprawnienie do układania grafiku i to, który z nich to on —
 * bez identyfikatorów kont. Nie ma tu tylko instruktora, którego konto usunięto (#182). Ośrodek bierze baza z sesji
 * (`list_instructor_accounts`, 42501 dla nie-właściciela).
 */
export async function listInstructorAccounts(client: Client): Promise<InstructorAccount[]> {
  const { data, error } = await client.rpc("list_instructor_accounts");

  if (error) {
    throw error;
  }

  return data;
}

/** Instruktor powiązany z zalogowanym kontem, także nieaktywny. */
export interface OwnInstructor {
  id: number;
  name: string;
  active: boolean;
  /** Nazwa ośrodka instruktora — także nieaktywnego (#170: zdanie na Starcie, karta „Uczysz”). */
  stableName: string;
  /** Właściciel ośrodka instruktora; `null`, gdy instruktor jest nieaktywny — zdezaktywowanemu baza go nie pokazuje. */
  stableOwnerId: string | null;
  /** Uprawnienie do układania grafiku (#78); zawsze `false` u nieaktywnego i u właściciela. */
  arrangesSchedule: boolean;
}

/**
 * Instruktor powiązany z zalogowanym kontem (`my_instructor`, konto z sesji) — middleware ustala
 * z niego, kim konto jest w ośrodku, „Moje sloty” biorą nazwę instruktora i ośrodka, a Start — obie nazwy
 * do zdania o zdezaktywowanym instruktorze (#170). Nazwy są zapisane tak, jak wpisał je właściciel: teksty
 * ich nie odmieniają. `instructor: null` — konto bez instruktora.
 */
export async function getOwnInstructor(client: Client) {
  const { data, error } = await client.rpc("my_instructor").maybeSingle();
  const instructor: OwnInstructor | null = data
    ? {
        id: data.id,
        name: data.name,
        active: data.active,
        stableName: data.stable_name,
        // Wygenerowane typy obiecują identyfikator, ale funkcja zwraca NULL dla nieaktywnego.
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        stableOwnerId: data.stable_owner_id ?? null,
        arrangesSchedule: data.arranges_schedule,
      }
    : null;
  return { instructor, error };
}

/**
 * Id instruktora powiązanego z zalogowanym kontem — także nieaktywnego; `null` — konto bez instruktora. Strona
 * ośrodka oznacza nim własne sloty konta (#165: nikt nie zapisuje się na slot instruktora, z którym powiązane jest
 * jego konto). Błąd odczytu rzuca, jak pozostałe odczyty stron.
 */
export async function getOwnInstructorId(client: Client): Promise<number | null> {
  const { instructor, error } = await getOwnInstructor(client);

  if (error) {
    throw error;
  }

  return instructor?.id ?? null;
}
