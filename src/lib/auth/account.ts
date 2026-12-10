import { STABLE_LABEL } from "@/lib/auth/constants";
import { OUTAGE_MESSAGE } from "@/lib/auth/errors";
import {
  ACCOUNT_ROUTE,
  FORMER_INACTIVE_ACCOUNT_ROUTE,
  INSTRUCTOR_HOME_ROUTE,
  INSTRUCTOR_MONTH_SUMMARY_ROUTE,
  INSTRUCTOR_PENDING_BOOKINGS_ROUTE,
  INSTRUCTOR_SCHEDULE_ROUTE,
  NEW_STABLE_ROUTE,
  NOTIFICATIONS_ROUTE,
  OWNER_SCHEDULE_ROUTE,
  PENDING_BOOKINGS_ROUTE,
  RIDER_BOOKINGS_ROUTE,
  RIDER_MONTH_SUMMARY_ROUTE,
  ROLE_HOME,
  SIGN_IN_ROUTE,
  STABLE_DAY_BOOKINGS_ROUTE,
  isLegacyHomeRoute,
  isStableSetupPath,
  matchesPrefix,
  pendingBookingsRouteOf,
  type StableViewer,
} from "@/lib/auth/roles";
import { MY_HORSES_ROUTE } from "@/lib/boarding/redirect";
import { INSTRUCTORS_ROUTE } from "@/lib/instructors/redirect";
import { RIDER_PLACE_OCCUPANCY_ROUTE } from "@/lib/place-occupancy/routes";
import type { ScheduleCaller } from "@/lib/schedule/errors";
import type { UserRole } from "@/types";

/**
 * Stan konta (#164, ADR-0007): jedyne miejsce, które odpowiada, jakie przestrzenie ma konto i co z nich
 * wynika — zakładki, strona startowa, straże tras. Middleware liczy stan przy każdym żądaniu z danych w bazie
 * (`accountStateOf` → `locals.account`); strony, komponenty i endpointy pytają ten moduł zamiast rozgałęziać
 * się po rodzaju konta.
 */

/**
 * Przestrzeń konta: „Jeżdżę” (`riding`) — zapisy, konie w pensjonacie, podsumowanie miesiąca; „Uczę”
 * (`teaching`) — moje sloty, zapisy do przyjęcia, grafik z uprawnieniem; „Ośrodek” (`stable`) — panel właściciela.
 */
export type Space = "riding" | "teaching" | "stable";

/** Wynik odczytu powiązania konta z instruktorem, gdy odczyt się nie powiódł (awaria bazy). */
export const LINK_UNKNOWN = "unknown";

/**
 * Kim konto jest w ośrodku — wynika z powiązania z instruktorem, nie z rodzaju konta:
 * `none` — konto bez instruktora, `owner` — instruktor właściciel ośrodka, `instructor` — instruktor z kontem
 * bez praw właściciela, `arranging-instructor` — taki instruktor z uprawnieniem do układania grafiku (#79),
 * `inactive` — instruktor zdezaktywowany przez właściciela (#73): baza odcina kontu wszystko, co instruktorskie,
 * a konto osoby działa dalej w „Jeżdżę” (#170),
 * `unknown` — powiązania nie udało się wczytać: konto ma tylko to, co nie zależy od powiązania.
 */
export type InstructorStanding =
  | "none"
  | "owner"
  | "instructor"
  | "arranging-instructor"
  | "inactive"
  | typeof LINK_UNKNOWN;

/**
 * Powiązanie konta z instruktorem, tak jak widzi je sesja (`my_instructor`): `null` — konto bez instruktora;
 * `active` — czy instruktor jest aktywny (swój wiersz konto widzi także po dezaktywacji);
 * `stableOwnerId` — właściciel jego ośrodka, `null`, gdy baza nie pokazuje ośrodka (instruktor zdezaktywowany);
 * `arrangesSchedule` — uprawnienie do układania grafiku.
 */
export interface InstructorLink {
  active: boolean;
  stableOwnerId: string | null;
  arrangesSchedule: boolean;
}

/**
 * Stan konta: `person` — konto osoby (rodzaj `rider`; ma „Jeżdżę”, a powiązane z aktywnym instruktorem także
 * „Uczę” — instruktor z zaproszenia jest kontem osoby, #168), `false` — konto założone do prowadzenia ośrodka
 * (rodzaj `instructor`: właściciel albo konto przed założeniem ośrodka); `standing` — kim konto jest w ośrodku,
 * z powiązania z instruktorem.
 */
export interface AccountState {
  person: boolean;
  standing: InstructorStanding;
}

/**
 * Kim konto jest w ośrodku — właściciel to konto zapisane przy ośrodku jego instruktora. Uprawnienie do
 * układania grafiku liczy się tylko u aktywnego instruktora, który nie jest właścicielem (właściciel ma
 * wszystkie prawa, nieaktywnemu baza i tak je zeruje).
 */
export function instructorStandingOf(
  link: InstructorLink | null | typeof LINK_UNKNOWN,
  accountId: string,
): InstructorStanding {
  if (link === LINK_UNKNOWN) {
    return LINK_UNKNOWN;
  }
  if (!link) {
    return "none";
  }
  if (!link.active) {
    return "inactive";
  }
  if (link.stableOwnerId === accountId) {
    return "owner";
  }
  return link.arrangesSchedule ? "arranging-instructor" : "instructor";
}

/**
 * Stan konta z danych w bazie: rodzaj konta z profilu i powiązanie z instruktorem (`null` — konto bez instruktora,
 * `LINK_UNKNOWN` — odczyt powiązania się nie powiódł).
 */
export function accountStateOf(
  role: UserRole,
  link: InstructorLink | null | typeof LINK_UNKNOWN,
  accountId: string,
): AccountState {
  return { person: role === "rider", standing: instructorStandingOf(link, accountId) };
}

/** Ikona zakładki — klucz, który rama przestrzeni zamienia na obrazek (każda rama zna ikony swoich zakładek). */
export type TabIcon =
  | "start"
  | "my-bookings"
  | "my-slots"
  | "places"
  | "month"
  | "panel"
  | "schedule"
  | "bookings"
  | "pending-bookings"
  | "horses"
  | "instructors"
  | "stats";

/** Zakładka przestrzeni: pozycja nawigacji w „Jeżdżę” i „Uczę”, sekcja w „Ośrodku”. */
export interface SpaceTab {
  href: string;
  label: string;
  /** Krótszy podpis tam, gdzie pełny się nie mieści (pasek na telefonie). */
  shortLabel?: string;
  /** Ikona zakładki. */
  icon?: TabIcon;
  /**
   * Liczba przy zakładce: nadchodzące zapisy przy „Moich zapisach”, zapisy czekające na decyzję konta przy
   * „Zapisach do przyjęcia” (#128). Brak — liczby nie podano; zera rama nie pokazuje.
   */
  badge?: number;
}

/**
 * To, czego zakładki potrzebują poza stanem konta — strona wczytuje te dane i podaje je tutaj.
 * „Jeżdżę”: `boarder` — konto ma konia w pensjonacie („Moje konie”), `seesPlaceOccupancy` — jego koń stoi dziś
 * w ośrodku („Zajętość placów”), `upcomingCount` — liczba nadchodzących zapisów.
 * „Uczę” i „Ośrodek”: `pendingCount` — liczba zapisów do przyjęcia (`null` — nie udało się jej wczytać).
 */
export interface SpaceFacts {
  boarder?: boolean;
  seesPlaceOccupancy?: boolean;
  upcomingCount?: number;
  pendingCount?: number | null;
}

function withBadge(tab: SpaceTab, count: number | null | undefined): SpaceTab {
  return count === null || count === undefined ? tab : { ...tab, badge: count };
}

/** Zakładki „Jeżdżę” (historyjki 12–13 spec #162): „Moje konie” i „Zajętość placów” ma tylko pensjonariusz. */
function ridingTabs(facts: SpaceFacts): readonly SpaceTab[] {
  return [
    { href: ROLE_HOME.rider, label: "Start i ośrodki", shortLabel: "Start", icon: "start" },
    withBadge(
      { href: RIDER_BOOKINGS_ROUTE, label: "Moje zapisy", shortLabel: "Zapisy", icon: "my-bookings" },
      facts.upcomingCount,
    ),
    ...(facts.boarder
      ? [{ href: MY_HORSES_ROUTE, label: "Moje konie", shortLabel: "Konie", icon: "horses" } satisfies SpaceTab]
      : []),
    ...(facts.seesPlaceOccupancy
      ? [
          {
            href: RIDER_PLACE_OCCUPANCY_ROUTE,
            label: "Zajętość placów",
            shortLabel: "Place",
            icon: "places",
          } satisfies SpaceTab,
        ]
      : []),
    { href: RIDER_MONTH_SUMMARY_ROUTE, label: "Podsumowanie miesiąca", shortLabel: "Miesiąc", icon: "month" },
  ];
}

/** Czy konto układa grafik w „Uczę” — instruktor z uprawnieniem do układania grafiku (#79). */
function arrangesInTeaching(account: AccountState): boolean {
  return account.standing === "arranging-instructor";
}

/**
 * Zakładki „Uczę” (historyjki 14–15): „Moje sloty”, „Zapisy do przyjęcia” (#126) i „Podsumowanie miesiąca” (#90)
 * u każdego aktywnego instruktora z kontem; „Grafik” — tylko z uprawnieniem do układania grafiku.
 */
function teachingTabs(account: AccountState, facts: SpaceFacts): readonly SpaceTab[] {
  return [
    { href: INSTRUCTOR_HOME_ROUTE, label: "Moje sloty", shortLabel: "Sloty", icon: "my-slots" },
    withBadge(
      {
        href: INSTRUCTOR_PENDING_BOOKINGS_ROUTE,
        label: "Zapisy do przyjęcia",
        shortLabel: "Przyjęcia",
        icon: "pending-bookings",
      },
      facts.pendingCount,
    ),
    ...(arrangesInTeaching(account)
      ? [{ href: INSTRUCTOR_SCHEDULE_ROUTE, label: "Grafik", icon: "schedule" } satisfies SpaceTab]
      : []),
    { href: INSTRUCTOR_MONTH_SUMMARY_ROUTE, label: "Podsumowanie miesiąca", shortLabel: "Miesiąc", icon: "month" },
  ];
}

/**
 * Sekcje „Ośrodka” — dolny pasek nawigacji właściciela na telefonie (spec #83), żeby panel, Grafik, Zapisy,
 * Zapisy do przyjęcia (#124), Konie, Instruktorzy i Statystyki były pod ręką na każdej stronie ośrodka.
 */
function stableTabs(facts: SpaceFacts): readonly SpaceTab[] {
  return [
    { href: ROLE_HOME.instructor, label: "Panel", icon: "panel" },
    { href: OWNER_SCHEDULE_ROUTE, label: "Grafik", icon: "schedule" },
    { href: STABLE_DAY_BOOKINGS_ROUTE, label: "Zapisy", icon: "bookings" },
    withBadge(
      { href: PENDING_BOOKINGS_ROUTE, label: "Zapisy do przyjęcia", shortLabel: "Przyjęcia", icon: "pending-bookings" },
      facts.pendingCount,
    ),
    { href: `${ROLE_HOME.instructor}/konie`, label: "Konie", icon: "horses" },
    { href: INSTRUCTORS_ROUTE, label: "Instruktorzy", icon: "instructors" },
    { href: `${ROLE_HOME.instructor}/statystyki`, label: "Statystyki", icon: "stats" },
  ];
}

/**
 * Jedna tabela przestrzeni: nazwa w przełączniku (`label`), ekran startowy (`home` — pod nim leżą wszystkie trasy
 * przestrzeni), kiedy konto ją ma (`has`), na które jej trasy wchodzi (`admits`) i jakie ma w niej zakładki (`tabs`).
 * „Jeżdżę” ma konto osoby; „Uczę” — konto powiązane z aktywnym instruktorem, niezależnie od rodzaju konta, a grafik
 * w niej tylko z uprawnieniem do układania grafiku (#79); „Ośrodek” — właściciel, bez ekranu zakładania ośrodka.
 */
const SPACES: Record<
  Space,
  {
    label: string;
    home: string;
    has: (account: AccountState) => boolean;
    admits: (account: AccountState, pathname: string) => boolean;
    tabs: (account: AccountState, facts: SpaceFacts) => readonly SpaceTab[];
  }
> = {
  riding: {
    label: "Jeżdżę",
    home: ROLE_HOME.rider,
    has: (account) => account.person,
    admits: () => true,
    tabs: (_account, facts) => ridingTabs(facts),
  },
  teaching: {
    label: "Uczę",
    home: INSTRUCTOR_HOME_ROUTE,
    has: (account) => account.standing === "instructor" || account.standing === "arranging-instructor",
    admits: (account, pathname) => arrangesInTeaching(account) || !matchesPrefix(pathname, INSTRUCTOR_SCHEDULE_ROUTE),
    tabs: teachingTabs,
  },
  stable: {
    label: "Ośrodek",
    home: ROLE_HOME.instructor,
    has: (account) => account.standing === "owner",
    admits: (_account, pathname) => !isStableSetupPath(pathname),
    tabs: (_account, facts) => stableTabs(facts),
  },
};

/** Kolejność przestrzeni w przełączniku; pierwsza przestrzeń konta wyznacza jego stronę startową. */
const SPACE_ORDER: readonly Space[] = ["riding", "teaching", "stable"];

/**
 * Przestrzenie konta: „Jeżdżę” ma konto osoby, „Uczę” — konto powiązane z aktywnym instruktorem (niezależnie od
 * rodzaju konta), „Ośrodek” — właściciel. Pusta lista: konto do prowadzenia ośrodka bez ośrodka albo ze
 * zdezaktywowanym instruktorem, i stan nieustalony (`null`).
 */
export function spacesOf(account: AccountState | null): readonly Space[] {
  return account ? SPACE_ORDER.filter((space) => SPACES[space].has(account)) : [];
}

/** Ekran startowy przestrzeni: Start w „Jeżdżę”, „Moje sloty” w „Uczę”, panel w „Ośrodku”. */
export function spaceHomeRoute(space: Space): string {
  return SPACES[space].home;
}

/** Nazwa przestrzeni w interfejsie: „Jeżdżę”, „Uczę”, „Ośrodek”. */
export function spaceLabel(space: Space): string {
  return SPACES[space].label;
}

/** Segment przełącznika przestrzeni: nazwa, ekran startowy przestrzeni i czy konto właśnie w niej jest. */
export interface SpaceSwitch {
  space: Space;
  label: string;
  href: string;
  current: boolean;
}

/**
 * Przełącznik przestrzeni w górnym pasku ramy konta (#167): segment na każdą przestrzeń konta, bieżąca (`current`)
 * zaznaczona. Pusta lista — konto z jedną przestrzenią albo bez żadnej przełącznika nie ma.
 */
export function spaceSwitcherOf(account: AccountState | null, current: Space): readonly SpaceSwitch[] {
  const spaces = spacesOf(account);
  return spaces.length < 2
    ? []
    : spaces.map((space) => ({
        space,
        label: SPACES[space].label,
        href: SPACES[space].home,
        current: space === current,
      }));
}

/**
 * Ciasteczko z ostatnio używaną przestrzenią (#167) — zapisuje je middleware przy wejściu do przestrzeni
 * (`enteredSpaceOf`), czytają logowanie, „Mój panel” i rama konta. Przeżywa wylogowanie: po ponownym zalogowaniu
 * konto wraca tam, gdzie skończyło.
 */
export const SPACE_COOKIE = "przestrzen";

/** Jak długo przeglądarka pamięta przestrzeń — rok, w sekundach. */
export const SPACE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Zapamiętana przestrzeń z wartości ciasteczka; cokolwiek innego niż zapisała aplikacja daje `null`. */
export function rememberedSpaceOf(value: string | null | undefined): Space | null {
  return SPACE_ORDER.find((space) => space === value) ?? null;
}

/** Jedyny ekran konta bez żadnej przestrzeni: jego adres i trasy, na których konto zostaje. */
interface OnlyScreen {
  route: string;
  covers: (pathname: string) => boolean;
}

/**
 * Jedyny ekran konta bez żadnej przestrzeni — konta założonego do prowadzenia ośrodka, które ośrodka jeszcze nie
 * prowadzi: zakładanie ośrodka. Osobnego ekranu „Konto nieaktywne” nie ma (#170); konto tego rodzaju nie bywa
 * powiązane z cudzym ani nieaktywnym instruktorem (#168, #171). Gdy powiązania nie udało się wczytać, konto nie
 * zostaje nigdzie, a „Mój panel” prowadzi pod adres ośrodka, skąd straż tras odsyła z komunikatem o awarii.
 */
const STABLE_SETUP_SCREEN: OnlyScreen = { route: NEW_STABLE_ROUTE, covers: isStableSetupPath };
const UNSETTLED_SCREEN: OnlyScreen = { route: ROLE_HOME.instructor, covers: () => false };

function onlyScreenOf(account: AccountState): OnlyScreen {
  return account.standing === LINK_UNKNOWN ? UNSETTLED_SCREEN : STABLE_SETUP_SCREEN;
}

/**
 * Przestrzeń, w której konto zaczyna (#167): zapamiętana (`remembered` — ostatnio używana, z ciasteczka), jeśli
 * konto nadal ją ma; inaczej pierwsza z jego przestrzeni — „Jeżdżę”, a gdy konto jej nie ma, ta, którą ma.
 * `null` — konto bez żadnej przestrzeni.
 */
function startSpaceOf(account: AccountState, remembered: Space | null): Space | null {
  const spaces = spacesOf(account);
  return remembered !== null && spaces.includes(remembered) ? remembered : (spaces.at(0) ?? null);
}

/**
 * Strona startowa konta — tam prowadzi logowanie, „Mój panel” i straż tras: ekran startowy przestrzeni, w której
 * konto zaczyna (`startSpaceOf`). Konto bez żadnej przestrzeni ma jeden ekran (`onlyScreenOf`).
 */
export function homeRouteOf(account: AccountState, remembered: Space | null = null): string {
  const space = startSpaceOf(account, remembered);
  return space ? SPACES[space].home : onlyScreenOf(account).route;
}

/** Trasy wspólne dla wszystkich przestrzeni — wymagają sesji, ale do żadnej przestrzeni nie należą. */
const SHARED_ROUTES: readonly string[] = [NOTIFICATIONS_ROUTE, ACCOUNT_ROUTE];

/** Przestrzeń, do której należy trasa, albo `null` — trasa wspólna albo publiczna. */
function spaceOfPath(pathname: string): Space | null {
  return SPACE_ORDER.find((space) => matchesPrefix(pathname, SPACES[space].home)) ?? null;
}

/**
 * Przestrzeń, do której konto weszło trasą `pathname` — tę zapamiętuje ciasteczko (`SPACE_COOKIE`). `null`, gdy
 * trasa nie należy do żadnej przestrzeni (wspólna, publiczna) albo konto tej przestrzeni nie ma.
 */
export function enteredSpaceOf(account: AccountState | null, pathname: string): Space | null {
  const space = spaceOfPath(pathname);
  return space !== null && spacesOf(account).includes(space) ? space : null;
}

/**
 * Przestrzeń, w której ramie stoi strona `pathname` — jej zakładki i segment przełącznika rama zaznacza. Strona
 * przestrzeni stoi w jej ramie; strona wspólna („Powiadomienia”) — w ramie przestrzeni, w której konto zaczyna
 * (ostatnio używana `remembered`, inaczej pierwsza). `null` — konto bez żadnej przestrzeni.
 */
export function frameSpaceOf(account: AccountState | null, pathname: string, remembered: Space | null): Space | null {
  if (!account) {
    return null;
  }
  return enteredSpaceOf(account, pathname) ?? startSpaceOf(account, remembered);
}

/**
 * Czy wspólna strona (np. „Powiadomienia”, „Konto”) stoi we wspólnej ramie konta — w „Jeżdżę” albo w „Uczę” — czy
 * w górnym pasku „Ośrodka” (właściciel i konta bez przestrzeni konta).
 */
export function inAccountFrame(account: AccountState | null, pathname: string, remembered: Space | null): boolean {
  const frame = frameSpaceOf(account, pathname, remembered);
  return frame === "riding" || frame === "teaching";
}

/**
 * Czy trasa wymaga sesji: przestrzenie konta, trasy wspólne i stary adres panelu. Dopisanie trasy w istniejącej
 * przestrzeni niczego tu nie wymaga; nowa trasa wspólna to jeden wpis w `SHARED_ROUTES`.
 */
export function isProtectedRoute(pathname: string): boolean {
  return (
    spaceOfPath(pathname) !== null ||
    isLegacyHomeRoute(pathname) ||
    SHARED_ROUTES.some((route) => matchesPrefix(pathname, route))
  );
}

/** Dokąd trafia konto z trasy zależnej od powiązania, którego nie udało się wczytać: logowanie z przyczyną. */
const LINK_OUTAGE_ROUTE = `${SIGN_IN_ROUTE}?error=${encodeURIComponent(OUTAGE_MESSAGE)}`;

/** Straż tras bez wiedzy o awarii odczytu powiązania — patrz `routeRedirect`. */
function settledRedirect(account: AccountState, pathname: string, remembered: Space | null): string | null {
  const home = homeRouteOf(account, remembered);
  if (isLegacyHomeRoute(pathname)) {
    return home;
  }

  const spaces = spacesOf(account);
  if (spaces.length === 0) {
    return onlyScreenOf(account).covers(pathname) ? null : home;
  }
  // Pod dawnym adresem ekranu „Konto nieaktywne” nie ma strony: Start, a konto bez „Jeżdżę” — strona startowa.
  if (matchesPrefix(pathname, FORMER_INACTIVE_ACCOUNT_ROUTE)) {
    return spaces.includes("riding") ? SPACES.riding.home : home;
  }

  const space = spaceOfPath(pathname);
  if (space === null) {
    return null;
  }
  if (!spaces.includes(space)) {
    return home;
  }
  return SPACES[space].admits(account, pathname) ? null : SPACES[space].home;
}

/**
 * Straż tras: dokąd przenieść konto z chronionej trasy `pathname`, albo `null`, gdy może na niej zostać.
 * Stary adres panelu zawsze przenosi na stronę startową konta. Konto bez przestrzeni zostaje tylko na swoim
 * jedynym ekranie. Dawny adres ekranu „Konto nieaktywne” (#170) prowadzi na Start każde konto z „Jeżdżę”, także
 * aktywnego instruktora; konto bez niej — na swoją stronę startową. Poza tym: na trasie wspólnej konto zostaje;
 * spod adresu przestrzeni, której nie ma, trafia na swoją stronę startową (osoba bez „Uczę” — do „Jeżdżę”);
 * z trasy własnej przestrzeni, na którą nie wchodzi (grafik bez uprawnienia, zakładanie ośrodka przy istniejącym),
 * na ekran startowy tej przestrzeni.
 * Gdy powiązania nie udało się wczytać, konto zostaje tam, gdzie zostałoby bez powiązania, a z każdej innej trasy
 * trafia do logowania z komunikatem o awarii — zamiast cichego przeniesienia, które zależałoby od nieznanych danych.
 * Strona startowa uwzględnia ostatnio używaną przestrzeń (`remembered`, #167); samej straży ona nie zmienia —
 * zapamiętana przestrzeń, której konto nie ma, niczego nie otwiera.
 */
export function routeRedirect(account: AccountState, pathname: string, remembered: Space | null = null): string | null {
  const target = settledRedirect(account, pathname, remembered);
  return target !== null && account.standing === LINK_UNKNOWN ? LINK_OUTAGE_ROUTE : target;
}

/**
 * Zakładki konta w przestrzeni `space` — pusta lista, gdy konto tej przestrzeni nie ma (pasek się nie pokazuje).
 * Liczby przy zakładkach i zakładki pensjonariusza biorą się z `facts`.
 */
export function spaceTabs(account: AccountState | null, space: Space, facts: SpaceFacts = {}): readonly SpaceTab[] {
  return account && SPACES[space].has(account) ? SPACES[space].tabs(account, facts) : [];
}

/**
 * Adres bieżącej zakładki dla `pathname` (pasek ją zaznacza): najdłuższy pasujący adres, więc na stronie sekcji
 * wygrywa sekcja, a nie panel, pod którym leży. `null` — strona spoza zakładek.
 */
export function currentSection(pathname: string, tabs: readonly SpaceTab[]): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  let current: string | null = null;
  for (const tab of tabs) {
    if (matchesPrefix(path, tab.href) && tab.href.length > (current?.length ?? 0)) {
      current = tab.href;
    }
  }
  return current;
}

/**
 * Sekcje dolnego paska „Ośrodka” na stronie `pathname`: tylko u właściciela i tylko na stronach „Ośrodka” (na
 * stronie głównej i innych stronach spoza sekcji pasek się nie pokazuje). Pusta lista — bez paska.
 * `pendingCount` (#128) trafia na plakietkę „Zapisów do przyjęcia”.
 */
export function stableTabBarSections(
  account: AccountState | null,
  pathname: string,
  pendingCount: number | null = null,
): readonly SpaceTab[] {
  const sections = spaceTabs(account, "stable", { pendingCount });
  return currentSection(pathname, sections) === null ? [] : sections;
}

/**
 * To, co wynika z samego powiązania z instruktorem, niezależnie od rodzaju konta: strona grafiku dnia (`schedule`,
 * `null` — konto grafiku nie układa), czyje komunikaty grafiku dostaje (`scheduleCaller`; instruktor także po
 * utracie uprawnienia) i strona ośrodka, z której ogląda zapisy (`stableViewer`; `null` — żadna).
 */
const STANDINGS: Record<
  InstructorStanding,
  { schedule: string | null; scheduleCaller: ScheduleCaller; stableViewer: StableViewer | null }
> = {
  none: { schedule: null, scheduleCaller: "owner", stableViewer: null },
  owner: { schedule: OWNER_SCHEDULE_ROUTE, scheduleCaller: "owner", stableViewer: "owner" },
  instructor: { schedule: null, scheduleCaller: "instructor", stableViewer: "instructor" },
  "arranging-instructor": {
    schedule: INSTRUCTOR_SCHEDULE_ROUTE,
    scheduleCaller: "instructor",
    stableViewer: "instructor",
  },
  inactive: { schedule: null, scheduleCaller: "instructor", stableViewer: null },
  unknown: { schedule: null, scheduleCaller: "owner", stableViewer: null },
};

/** Strona grafiku dnia konta albo `null`, gdy konto grafiku nie układa (endpoint zapisu wraca na nią). */
export function scheduleRouteFor(account: AccountState | null): string | null {
  return account ? STANDINGS[account.standing].schedule : null;
}

/**
 * Czyje komunikaty dostaje konto przy zapisie grafiku: konto powiązane z instruktorem, który nie jest właścicielem
 * (z uprawnieniem, po jego utracie albo zdezaktywowanym) — instruktora; właściciel i konto bez powiązania — właściciela.
 */
export function scheduleCallerFor(account: AccountState | null): ScheduleCaller {
  return account ? STANDINGS[account.standing].scheduleCaller : "owner";
}

/** Przestrzenie, w których układa się grafik — w kolejności, w jakiej konto do nich wraca. */
const SCHEDULE_SPACES: readonly Space[] = ["stable", "teaching"];

/**
 * Dokąd wraca konto, które nie ma (już) strony grafiku: na ekran startowy przestrzeni, w której grafik się układa
 * („Ośrodek” właściciela, „Uczę” instruktora — także u konta osoby, którego strona startowa leży w „Jeżdżę”);
 * konto bez tych przestrzeni — na swoją stronę startową.
 */
export function scheduleHomeRoute(account: AccountState): string {
  const spaces = spacesOf(account);
  const space = SCHEDULE_SPACES.find((candidate) => spaces.includes(candidate));
  return space ? SPACES[space].home : homeRouteOf(account);
}

/** Strona ośrodka, z której konto ogląda zapisy; `null` — konto bez niej (jeździec, konto bez ośrodka, zdezaktywowany). */
export function stableViewerOf(account: AccountState | null): StableViewer | null {
  return account ? STANDINGS[account.standing].stableViewer : null;
}

/**
 * Czyje „Zapisy do przyjęcia” — cel powrotu z przyjęcia i odrzucenia: konto powiązane z aktywnym instruktorem — jego
 * strona w „Uczę”; właściciel i konta bez strony ośrodka — strona „Ośrodka”.
 */
export function pendingBookingsRouteFor(account: AccountState | null): string {
  return pendingBookingsRouteOf(stableViewerOf(account) ?? "owner");
}

/**
 * Pigułka konta w górnym pasku aplikacji (`RoleBadge`: `role` — wygląd, `label` — podpis). Górny pasek jest ramą
 * „Ośrodka” i ekranu zakładania ośrodka, więc pigułka mówi „Ośrodek”. Konto osoby pigułki nie ma
 * (`null`, #167): jego „Jeżdżę” i „Uczę” stoją we wspólnej ramie konta, gdzie przestrzeń nazywa przełącznik —
 * rodzaju konta interfejs nie nazywa.
 */
export function accountBadge(account: AccountState): { role: UserRole; label: string } | null {
  return account.person ? null : { role: "instructor", label: STABLE_LABEL };
}

/**
 * Nazwy z powiązania konta z instruktorem, tak jak stoją w bazie (`my_instructor` / `getOwnInstructor` — także
 * przy instruktorze nieaktywnym): `name` — nazwa instruktora, `stableName` — nazwa jego ośrodka. Teksty ich nie
 * odmieniają (historyjka 61 spec #162): nazwa stoi w mianowniku albo w nawiasie.
 */
export interface LinkNames {
  name: string;
  stableName: string;
}

/**
 * Czy konto osoby jest powiązane z nieaktywnym instruktorem (#170): dezaktywacja odebrała mu „Uczę”, konto działa
 * dalej w „Jeżdżę”, a Start mówi mu dlaczego (`inactiveInstructorNotice`) — strona wczytuje wtedy nazwy powiązania.
 */
export function hasInactiveInstructor(account: AccountState | null): boolean {
  return account?.standing === "inactive";
}

/**
 * Zdanie na Starcie konta powiązanego z nieaktywnym instruktorem (#170, w miejscu dawnego ekranu „Konto
 * nieaktywne”): dlaczego konto nie ma „Uczę” i że działa dalej — do jazd, a u pensjonariusza (`facts.boarder`) także
 * do pensjonatu. Nazwa ośrodka stoi po słowie „Ośrodek”, z którym zgadza się orzeczenie, nazwa instruktora
 * w nawiasie — żadnej z nich zdanie nie odmienia. `null` — konto zdania nie ma: instruktor jest aktywny, konto nie
 * jest powiązane albo nazw powiązania nie udało się wczytać. Nic tego zdania nie pamięta: wynika z samego powiązania,
 * więc znika po ponownej aktywacji i po utracie powiązania.
 */
export function inactiveInstructorNotice(
  account: AccountState | null,
  link: LinkNames | null,
  facts: Pick<SpaceFacts, "boarder"> = {},
): string | null {
  if (!hasInactiveInstructor(account) || !link) {
    return null;
  }
  return `Ośrodek ${link.stableName} dezaktywował instruktora, z którym było powiązane Twoje konto (${link.name}). Konto działa dalej — do jazd${facts.boarder ? " i pensjonatu" : ""}.`;
}

/**
 * Co o koncie wie Start, gdy rozstrzyga o wskazówce „czekam na ośrodek”: `boarder` — czy konto ma konia
 * w pensjonacie (`null` — koni nie udało się wczytać), `invited` — czy na adres konta stoi żywe zaproszenie (#207).
 */
export interface WaitingFacts {
  boarder: boolean | null;
  invited: boolean;
}

/**
 * Wskazówka w pustym stanie Startu (#209, historyjki 14–16 spec #206): uczący i pensjonariusz zaraz po rejestracji
 * są zwykłym jeźdźcem i czekają na ruch ośrodka — zdanie mówi im, co mają zrobić. Rejestracja nie pyta o rolę
 * i niczego nie zapamiętuje, więc zdanie czyta każde konto osoby bez instruktora i bez konia pensjonatowego;
 * znika samo, gdy konto zyska instruktora (także później zdezaktywowanego) albo konia w pensjonacie. Konto z żywym
 * zaproszeniem ma na Starcie baner zaproszenia, który mówi mu, co zrobić — wskazówka mu ustępuje. `null` także
 * wtedy, gdy stanu nie da się ustalić (powiązanie albo konie się nie wczytały): wskazówka nie zgaduje.
 */
export function waitingForStableHint(account: AccountState | null, facts: WaitingFacts): string | null {
  if (!account?.person || account.standing !== "none" || facts.boarder !== false || facts.invited) {
    return null;
  }
  return "Uczysz jazdy albo masz konia w pensjonacie? Podaj ośrodkowi adres e-mail tego konta — sloty lub konie pojawią się po jego ruchu.";
}
