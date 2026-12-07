import { spaceTabs, spaceLabel, type AccountState, type LinkNames } from "@/lib/auth/account";
import type { OwnInstructor } from "@/lib/instructors/queries";
import type { createClient } from "@/lib/supabase";

/**
 * „Przestań uczyć w tym ośrodku” (#173, ADR-0007, GLOSSARY „Instruktor”, „Konto”): osoba sama odłącza swoje konto
 * od instruktora, bez udziału właściciela. Odłącza baza (`public.detach_my_instructor`, tylko własne powiązanie,
 * także z nieaktywnym instruktorem, odmowa dla właściciela; instruktor staje się nieaktywny, #180); ten moduł mówi, co pokazać na stronie „Konto” i na
 * ekranie potwierdzenia, i tłumaczy odmowy. Nazwy instruktora i ośrodka stoją tak, jak zapisał je właściciel —
 * po rzeczowniku, z którym nic się nie odmienia (historyjka 61 spec #162).
 */

type Client = NonNullable<ReturnType<typeof createClient>>;

/** Karta „Uczysz”: ośrodek, nazwa instruktora i uprawnienie do układania grafiku. */
export interface TeachingCard {
  stableName: string;
  instructorName: string;
  arrangesSchedule: boolean;
}

/** Karty strony „Konto”: `teaching` — „Uczysz” (z przyciskiem odłączenia), `owns` — nazwa ośrodka właściciela. */
export interface AccountCards {
  teaching: TeachingCard | null;
  owns: string | null;
}

/**
 * Karty strony „Konto” ze stanu konta i jego powiązania (`getOwnInstructor`). Konto osoby powiązane z instruktorem
 * — także nieaktywnym — ma kartę „Uczysz”; właściciel ma kartę „Prowadzisz ośrodek” bez przycisku, bo konta nie da
 * się od niego odłączyć. Konto bez powiązania (albo bez wczytanego powiązania) nie ma żadnej z nich.
 */
export function accountCardsOf(account: AccountState | null, link: OwnInstructor | null): AccountCards {
  if (!account || !link) {
    return { teaching: null, owns: null };
  }
  if (account.standing === "owner") {
    return { teaching: null, owns: link.stableName };
  }
  return {
    teaching: { stableName: link.stableName, instructorName: link.name, arrangesSchedule: link.arrangesSchedule },
    owns: null,
  };
}

/** Listy ekranu potwierdzenia: `gone` — „Znika z konta”, `stays` — „Zostaje”. */
export interface DetachLists {
  gone: string[];
  stays: string[];
}

/**
 * Co odłączenie zabiera kontu, a co mu zostawia. Sekcje „Uczę” bierzemy z zakładek przestrzeni konta, więc lista
 * nie rozjedzie się z ramą. Przy nieaktywnym instruktorze „Uczę”, uprawnienie i powiadomienia odebrała już
 * dezaktywacja — znika samo powiązanie. Pensjonariuszowi (`boarder`) zostają też konie w pensjonacie.
 */
export function detachLists(account: AccountState, facts: { boarder: boolean }): DetachLists {
  const teachingTabs = spaceTabs(account, "teaching").map((tab) => tab.label);
  const gone =
    account.standing === "inactive"
      ? ["powiązanie z instruktorem, którego ośrodek dezaktywował"]
      : [
          ...(teachingTabs.length > 0 ? [`przestrzeń ${spaceLabel("teaching")}: ${teachingTabs.join(", ")}`] : []),
          ...(account.standing === "arranging-instructor" ? ["uprawnienie do układania grafiku"] : []),
          "powiadomienia ośrodka o Twoich slotach",
        ];
  return {
    gone,
    stays: [
      "konto i logowanie",
      "Twoje zapisy i jazdy",
      ...(facts.boarder ? ["konie w pensjonacie"] : []),
      "podsumowania i rozliczenia jazd",
    ],
  };
}

/** Ekran potwierdzenia: tytuł, listy i powiązanie do dopisku o instruktorze. */
export interface DetachScreen extends DetachLists {
  link: OwnInstructor;
  title: string;
}

/**
 * Ekran potwierdzenia „Przestać uczyć w ośrodku …?” — tylko dla konta z kartą „Uczysz” (`accountCardsOf`); `null`
 * — konta nie ma od czego odłączyć (bez powiązania, właściciel, powiązanie niewczytane), więc strona wraca na
 * „Konto”. `boardingHorses` — konie konta w pensjonacie: pensjonariuszowi lista „Zostaje” wymienia też pensjonat
 * (pusta, gdy listy nie udało się wczytać — odłączenie i tak pensjonatu nie rusza).
 */
export function detachScreenOf(
  account: AccountState | null,
  link: OwnInstructor | null,
  boardingHorses: readonly unknown[],
): DetachScreen | null {
  const { teaching } = accountCardsOf(account, link);
  if (!account || !link || !teaching) return null;
  return {
    link,
    title: `Przestać uczyć w ośrodku ${teaching.stableName}?`,
    ...detachLists(account, { boarder: boardingHorses.length > 0 }),
  };
}

/**
 * Dopisek pod listami: odłączenie dezaktywuje instruktora (#180, ADR-0008) — zostaje w ośrodku jako nieaktywny,
 * przy ułożonych dniach i dawnych zapisach, tak samo po aktywnym i po zdezaktywowanym przez właściciela.
 */
export function stayingInstructorNote(link: Pick<OwnInstructor, "name">): string {
  return `Instruktor ${link.name} zostaje w ośrodku jako nieaktywny — w ułożonych już dniach i przy dawnych zapisach; o zapisach na jego sloty decyduje ośrodek. Do uczenia wraca się tylko z nowego zaproszenia.`;
}

/** Zdanie na Starcie tuż po odłączeniu — nazwy z odpowiedzi bazy, bo powiązania już nie ma. */
export function detachedNotice(link: LinkNames): string {
  return `Konto nie jest już powiązane z instruktorem w ośrodku ${link.stableName}. Instruktor ${link.name} jest tam teraz nieaktywny. Do uczenia wraca się tylko z nowego zaproszenia.`;
}

/**
 * Ciasteczko, którym endpoint odłączenia przekazuje Startowi nazwy do `detachedNotice` — po odłączeniu baza już ich
 * kontu nie oddaje. Krótkie, `httpOnly`; Start czyta je raz i kasuje.
 */
export const DETACHED_COOKIE = "odlaczono";
/** Ile sekund ciasteczko czeka na Start (przekierowanie przychodzi od razu). */
export const DETACHED_COOKIE_MAX_AGE = 120;

export function detachedCookieValue(link: LinkNames): string {
  return JSON.stringify({ name: link.name, stableName: link.stableName });
}

/** Nazwy z ciasteczka albo `null`, gdy go nie ma albo jest nieczytelne — Start jest wtedy bez zdania. */
export function detachedNamesOf(value: string | undefined): LinkNames | null {
  if (!value) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "name" in parsed &&
      "stableName" in parsed &&
      typeof parsed.name === "string" &&
      typeof parsed.stableName === "string"
    ) {
      return { name: parsed.name, stableName: parsed.stableName };
    }
  } catch {
    // Nieczytelne ciasteczko — bez zdania.
  }
  return null;
}

/** Konto bez powiązania z instruktorem — `public.detach_my_instructor` (#173). */
export const DETACH_NOT_LINKED = "SB095";
/** Właściciel ośrodka — konta nie da się od niego odłączyć (#173). */
export const DETACH_OWNER = "SB096";

/**
 * Odmowy odłączenia. Strona pokazuje przycisk tylko przy karcie „Uczysz”, więc obie docierają tu z drugiej karty
 * przeglądarki (konto już odłączone) albo ze spreparowanego formularza.
 */
const DETACH_REFUSALS = new Map<string, string>([
  [DETACH_NOT_LINKED, "Konto nie jest już powiązane z instruktorem — nie ma czego odłączać."],
  [DETACH_OWNER, "Konta nie da się odłączyć od właściciela ośrodka — ośrodek ma zawsze właściciela."],
]);

/** Odłączenie nie powiodło się z przyczyny spoza reguł (awaria). */
export const DETACH_FAILED = "Nie udało się przestać uczyć w tym ośrodku. Spróbuj ponownie.";

export function detachErrorMessage(code: string | undefined): string {
  return (code === undefined ? undefined : DETACH_REFUSALS.get(code)) ?? DETACH_FAILED;
}

/** Odmowa wynikająca z reguł odłączenia, nie awaria — endpoint jej nie loguje. */
export function isExpectedDetachRefusal(code: string | undefined): boolean {
  return code !== undefined && DETACH_REFUSALS.has(code);
}

/**
 * Odłącza konto z sesji od jego instruktora; zwraca nazwy instruktora i ośrodka do zdania na Starcie. Błąd bazy
 * (odmowa albo awaria) rzuca — endpoint tłumaczy jego kod.
 */
export async function detachMyInstructor(client: Client): Promise<LinkNames> {
  const { data, error } = await client.rpc("detach_my_instructor").single();
  if (error) {
    throw error;
  }
  return { name: data.instructor_name, stableName: data.stable_name };
}
