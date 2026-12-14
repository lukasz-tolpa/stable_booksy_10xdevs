import type { AccountState, LinkNames } from "@/lib/auth/account";
import { INVITATION_TOKEN_PATTERN } from "@/lib/auth/constants";
import {
  INVITATION_ACCOUNT_REFUSED_HEADING,
  INVITATION_FOUNDER_ACCOUNT_MESSAGE,
  INVITATION_INVALID_MESSAGE,
  INVITATION_LINKED_ELSEWHERE_MESSAGE,
  INVITATION_REFUSAL_MESSAGES,
  INVITATION_REFUSED_HEADING,
  type InvitationRefusal,
} from "@/lib/auth/errors";
import { SIGN_IN_ROUTE } from "@/lib/auth/roles";
import { RETURN_PARAM, invitationRoute } from "@/lib/instructors/invitations";

/**
 * Rejestracja z linku zaproszenia (#75): co strona rejestracji pokazuje dla tokenu z adresu.
 *
 * Stan zaproszenia podaje baza (`public.invitation_by_token`, dostępna anonimowo): nazwa
 * ośrodka, adres i stan. Żywe zaproszenie otwiera formularz w trybie zaproszenia; każdy inny
 * stan (i nieznany token) to jasny powód z prośbą o nowy link od właściciela. Zdania są
 * zamkniętym zbiorem w `@/lib/auth/errors` — kod stanu ani tekst bazy nie trafiają do interfejsu.
 */

/** Stan zaproszenia: żywe albo jeden z powodów, dla których link nie działa. */
export type InvitationState = "live" | InvitationRefusal;

/**
 * Wiersz `invitation_by_token` ze stanem, który aplikacja zna. `email_registered` — adres żywego zaproszenia
 * ma już konto (#171); o zaproszeniu, które nie jest żywe, baza tego nie mówi. `own_stable` — zalogowane konto jest
 * już powiązane z instruktorem tego ośrodka, więc przyjęcie nie zmienia ośrodka (#182).
 */
export interface InvitationRow {
  stable_name: string;
  email: string;
  state: InvitationState;
  email_registered: boolean;
  own_stable: boolean;
}

/**
 * Co strona zaproszenia pokazuje osobie bez sesji: `open` — formularz zakładania konta na adres zaproszenia;
 * `sign-in` — adres ma już konto, więc logowanie na nie z powrotem do tego zaproszenia (#171); `refused` —
 * powód, dla którego link nie działa.
 */
export type SignupInvitation =
  | { kind: "open"; token: string; stableName: string; email: string }
  | { kind: "sign-in"; token: string; stableName: string; email: string }
  | { kind: "refused"; heading: string; message: string; href: string; linkText: string };

/** Powody, po których ktoś ma już konto — karta prowadzi do logowania zamiast na stronę główną. */
const SIGN_IN_REFUSALS: ReadonlySet<InvitationRefusal> = new Set<InvitationRefusal>(["accepted"]);

function isInvitationState(value: string): value is InvitationState {
  return value === "live" || Object.hasOwn(INVITATION_REFUSAL_MESSAGES, value);
}

/**
 * Wiersz z bazy (stan to tekst) jako `InvitationRow`; brak wiersza albo stan, którego aplikacja
 * nie zna, daje `null` — strona traktuje to jak nieznany token.
 */
export function toInvitationRow(row: (Omit<InvitationRow, "state"> & { state: string }) | null): InvitationRow | null {
  if (!row || !isInvitationState(row.state)) {
    return null;
  }
  return {
    stable_name: row.stable_name,
    email: row.email,
    state: row.state,
    email_registered: row.email_registered,
    own_stable: row.own_stable,
  };
}

/** Czy wartość parametru `zaproszenie` ma postać tokenu z linku (przed zapytaniem do bazy). */
export function isInvitationToken(value: string | null | undefined): value is string {
  return typeof value === "string" && INVITATION_TOKEN_PATTERN.test(value);
}

/**
 * Token zaproszenia z adresu powrotu po zalogowaniu; `null` — adres nie jest adresem zaproszenia w aplikacji
 * (adres spoza aplikacji, inna strona, dopisany parametr), więc logowanie go porzuca. Wartość przychodzi
 * z przeglądarki, dlatego nigdy nie staje się celem przekierowania: wołający składa adres sam z tokenu
 * (`invitationRoute`).
 */
export function returnInvitationToken(value: string | null | undefined): string | null {
  const prefix = invitationRoute("");
  if (typeof value !== "string" || !value.startsWith(prefix)) {
    return null;
  }
  const token = value.slice(prefix.length);
  return isInvitationToken(token) ? token : null;
}

/** Logowanie, po którym konto wraca do zaproszenia o tym tokenie. */
export function signInRouteForInvitation(token: string): string {
  return `${SIGN_IN_ROUTE}?${RETURN_PARAM}=${encodeURIComponent(invitationRoute(token))}`;
}

/**
 * Widok zaproszenia dla osoby bez sesji: formularz zakładania konta, logowanie na konto, które adres
 * zaproszenia już ma, albo powód, dla którego link nie działa.
 */
export function signupInvitation(token: string, invitation: InvitationRow | null): SignupInvitation {
  if (invitation?.state === "live") {
    return {
      kind: invitation.email_registered ? "sign-in" : "open",
      token,
      stableName: invitation.stable_name,
      email: invitation.email,
    };
  }
  const refusal = invitation?.state;
  const signIn = refusal !== undefined && SIGN_IN_REFUSALS.has(refusal);
  return {
    kind: "refused",
    heading: INVITATION_REFUSED_HEADING,
    message: linkRefusalMessage(refusal),
    href: signIn ? SIGN_IN_ROUTE : "/",
    linkText: signIn ? "Przejdź do logowania" : "Wróć na stronę główną",
  };
}

/** Powód, dla którego link nie działa; `undefined` — baza nie zna tokenu. */
function linkRefusalMessage(refusal: InvitationRefusal | undefined): string {
  return refusal === undefined ? INVITATION_INVALID_MESSAGE : INVITATION_REFUSAL_MESSAGES[refusal];
}

/** Instruktor, z którym konto jest już powiązane (`my_instructor()`): nazwy do ekranu zmiany ośrodka. */
export interface CurrentLink extends LinkNames {
  active: boolean;
}

/**
 * Zalogowane konto przy zaproszeniu: adres i stan konta z sesji, strona startowa jako wyjście z ekranu odmowy.
 * `link` — instruktor, z którym konto jest już powiązane; strona czyta go tylko dla konta z powiązaniem (#172).
 */
export interface InvitationSession {
  email: string;
  account: AccountState;
  home: string;
  link?: CurrentLink | null;
}

/**
 * Co strona zaproszenia pokazuje zalogowanemu kontu (#171): `join` — „Dołącz do ośrodka” z jednym przyciskiem;
 * `change` — zmiana ośrodka z nazwami obu ośrodków i przyciskiem zgody (#172);
 * `other-address` — zaproszenie wystawiono na inny adres niż adres konta, z wejściem do logowania na tamto konto;
 * `refused` — powód, dla którego link nie działa albo dla którego to konto zaproszenia nie przyjmie.
 */
export type SessionInvitation =
  | { kind: "join"; token: string; stableName: string; email: string }
  | {
      kind: "change";
      token: string;
      stableName: string;
      previousStableName: string;
      lead: string;
      note: string;
      homeHref: string;
    }
  | {
      kind: "other-address";
      stableName: string;
      invitationEmail: string;
      accountEmail: string;
      signInHref: string;
      homeHref: string;
    }
  | { kind: "refused"; heading: string; message: string; href: string; linkText: string };

const BACK_TO_ACCOUNT = "Wróć do swojego konta";

/**
 * Konto osoby powiązane już z instruktorem — aktywnym albo zdezaktywowanym (#172). Przyjęcie zaproszenia zmienia mu
 * ośrodek, więc strona pokazuje ekran potwierdzenia i czyta do niego nazwy dawnego ośrodka. Stan `unknown` nie
 * jest powiązaniem: rozstrzyga baza (SB093).
 */
export function isLinkedPerson(account: AccountState): boolean {
  return account.person && account.standing !== "none" && account.standing !== "unknown";
}

/** Adres konta w tej samej postaci, w jakiej baza trzyma adres zaproszenia: małe litery, bez spacji na brzegach. */
function sameAddress(invitationEmail: string, accountEmail: string): boolean {
  return accountEmail.trim().toLowerCase() === invitationEmail;
}

/**
 * Stan zaproszenia dla zalogowanego konta. Kolejność powodów jest ta sama co w bazie
 * (`public.accept_instructor_invitation`): link (SB016–SB019), adres (SB020), a na końcu samo konto — założone do
 * prowadzenia ośrodka (SB092). Konto powiązane już z instruktorem innego ośrodka, także zdezaktywowanym, dostaje
 * ekran zmiany ośrodka (`change`, #172) — baza bez tej zgody odmawia (SB093). Konto, które właściciel zdezaktywował
 * i zaprasza ponownie do tego samego ośrodka, przyjmuje zaproszenie zwyczajnie (#182). Widok tylko oszczędza
 * przycisku, który skończyłby się odmową: rozstrzyga baza, dlatego konto z nieustalonym powiązaniem (`unknown`)
 * przycisk dostaje.
 */
export function sessionInvitation(
  token: string,
  invitation: InvitationRow | null,
  session: InvitationSession,
): SessionInvitation {
  if (invitation?.state !== "live") {
    return {
      kind: "refused",
      heading: INVITATION_REFUSED_HEADING,
      message: linkRefusalMessage(invitation?.state),
      href: session.home,
      linkText: BACK_TO_ACCOUNT,
    };
  }
  if (!sameAddress(invitation.email, session.email)) {
    return {
      kind: "other-address",
      stableName: invitation.stable_name,
      invitationEmail: invitation.email,
      accountEmail: session.email,
      signInHref: signInRouteForInvitation(token),
      homeHref: session.home,
    };
  }

  const { person } = session.account;
  const linked = isLinkedPerson(session.account) && !invitation.own_stable;
  if (linked && session.link) {
    return changeOfStable(token, invitation.stable_name, session.link, session.home);
  }
  // Konto powiązane, ale bez nazw dawnego ośrodka: ekran zgody bez nich nie byłby świadomą zgodą.
  const accountRefusal = !person
    ? INVITATION_FOUNDER_ACCOUNT_MESSAGE
    : linked
      ? INVITATION_LINKED_ELSEWHERE_MESSAGE
      : null;
  if (accountRefusal) {
    return {
      kind: "refused",
      heading: INVITATION_ACCOUNT_REFUSED_HEADING,
      message: accountRefusal,
      href: session.home,
      linkText: BACK_TO_ACCOUNT,
    };
  }

  return { kind: "join", token, stableName: invitation.stable_name, email: invitation.email };
}

const WHAT_STAYS =
  "Z dawnego ośrodka nie zobaczysz już slotów, zapisów ani powiadomień. Twoje jazdy, konie i podsumowania zostają.";

/**
 * Ekran zmiany ośrodka (#172): konto uczy w najwyżej jednym ośrodku naraz, więc przyjęcie zaproszenia odłącza je od
 * dotychczasowego instruktora, który staje się tam nieaktywny (#180). Nazwy są pokazywane tak, jak je zapisano — po rzeczowniku albo w nawiasie, bez
 * odmiany. Zdezaktywowany instruktor przechodzi tą samą drogą; jego ośrodek już go nie prowadzi, więc zdanie mówi
 * tylko o końcu powiązania.
 */
function changeOfStable(token: string, stableName: string, link: CurrentLink, home: string): SessionInvitation {
  const lead = link.active
    ? `Zaczynasz uczyć w ośrodku ${stableName}, przestajesz w ośrodku ${link.stableName}. Konto uczy w jednym ośrodku naraz.`
    : `Zaczynasz uczyć w ośrodku ${stableName}. Konto przestaje być powiązane z instruktorem (${link.name}) dezaktywowanym w ośrodku ${link.stableName}.`;
  const note = link.active
    ? `Instruktor (${link.name}) zostaje w ośrodku ${link.stableName} jako nieaktywny; o zapisach na jego sloty decyduje ośrodek. ${WHAT_STAYS}`
    : WHAT_STAYS;
  return { kind: "change", token, stableName, previousStableName: link.stableName, lead, note, homeHref: home };
}
