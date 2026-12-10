import { spaceLabel, spacesOf, type AccountState, type Space } from "@/lib/auth/account";
import {
  INSTRUCTOR_HOME_ROUTE,
  INSTRUCTOR_PENDING_BOOKINGS_ROUTE,
  NOTIFICATIONS_ROUTE,
  PENDING_BOOKINGS_ROUTE,
  STABLE_DAY_BOOKINGS_ROUTE,
} from "@/lib/auth/roles";
import { MY_HORSES_ROUTE } from "@/lib/boarding/redirect";
import { UNKNOWN_RIDER } from "@/lib/bookings/pending";
import { riderBookingHref } from "@/lib/bookings/rider-list";
import { slotStartsAt } from "@/lib/bookings/slots";
import { bookingStateAt } from "@/lib/bookings/status";
import { formatBadgeCount, formatCount, type PluralForms } from "@/lib/format";

/**
 * Lista powiadomień (#129, GLOSSARY „Powiadomienie”): powiadomienia zapisane w bazie
 * (`get_my_notifications`) i — w „Jeżdżę” — wyprowadzone wygaśnięcia: zapis oczekujący, którego slot się
 * zaczął (`bookingStateAt`), z czasem startu slotu. Najnowsze na górze. Nieprzeczytane = nowsze od
 * ostatniego otwarcia strony „Powiadomienia” (jedna data na użytkownika). `now` jest wstrzykiwane.
 *
 * Nie każde powiadomienie dotyczy zapisu (#208): o wpisaniu konia pensjonatowego niesie konia i ośrodek zamiast
 * slotu (`StoredHorseNotification`), a jego tytuł, link i przestrzeń wylicza ten sam moduł.
 *
 * Jedna lista i jeden dzwonek na konto (#166, ADR-0007): konto po obu stronach ma w nich powiadomienia o zapisach
 * na swoje sloty i o własnych zapisach. Przestrzeń powiadomienia wynika z jego rodzaju (`spaceOf`), nie z konta;
 * konto z więcej niż jedną przestrzenią widzi przy powiadomieniu plakietkę przestrzeni i filtr listy
 * (`composeNotificationList`), konto z jedną przestrzenią — listę jak dotąd.
 */

/** Rodzaje zapisywane przez wyzwalacz `bookings_notifications` — powiadomienia o zapisie. */
export type StoredBookingNotificationKind =
  | "booking_pending"
  | "booking_cancelled_by_rider"
  | "booking_accepted"
  | "booking_rejected"
  | "booking_cancelled_by_stable";

/** Rodzaj zapisywany przez `add_boarding_horse` (#208): ośrodek wpisał konia pensjonatowego konta. Bez zapisu. */
export type StoredHorseNotificationKind = "boarding_horse_added";

/** Rodzaje zapisywane w bazie. */
export type StoredNotificationKind = StoredBookingNotificationKind | StoredHorseNotificationKind;

const STORED_KINDS: readonly StoredNotificationKind[] = [
  "booking_pending",
  "booking_cancelled_by_rider",
  "booking_accepted",
  "booking_rejected",
  "booking_cancelled_by_stable",
  "boarding_horse_added",
];

/** Zawężenie kolumny `kind` do unii; wartość spoza niej — schemat wie o rodzaju, którego aplikacja nie zna. */
export function toStoredNotificationKind(kind: string): StoredNotificationKind {
  const known = STORED_KINDS.find((entry) => entry === kind);
  if (known !== undefined) return known;
  throw new Error(`Nieznany rodzaj powiadomienia: ${kind}`);
}

/** Powiadomienie o zapisie z `get_my_notifications` — ze slotem zapisu i jeźdźcem. */
export interface StoredBookingNotification {
  id: number;
  kind: StoredBookingNotificationKind;
  bookingId: number;
  /** Powód odrzucenia — tylko przy `booking_rejected`. */
  reason: string | null;
  createdAt: string;
  day: string;
  hour: number;
  instructorName: string;
  stableName: string;
  /** `null` — jeździec anonimizowany (ADR 0001). */
  riderName: string | null;
}

/** Powiadomienie o wpisaniu konia pensjonatowego z `get_my_notifications` — z koniem i ośrodkiem, bez zapisu. */
export interface StoredHorseNotification {
  id: number;
  kind: StoredHorseNotificationKind;
  createdAt: string;
  horseName: string;
  stableName: string;
}

/** Powiadomienie zapisane w bazie: o zapisie albo o koniu pensjonatowym. */
export type StoredNotification = StoredBookingNotification | StoredHorseNotification;

/** Zapis oczekujący jeźdźca — źródło wyprowadzanych powiadomień o wygaśnięciu. */
export interface PendingRiderBooking {
  id: number;
  day: string;
  hour: number;
  instructorName: string | null;
  stableName: string;
}

/**
 * Czy konto ma powiadomienia — dzwonek i stronę: każde konto z choć jedną przestrzenią. Bez nich zostaje konto
 * założone do prowadzenia ośrodka bez ośrodka, ze zdezaktywowanym instruktorem albo z nieustalonym powiązaniem.
 */
export function receivesNotifications(account: AccountState | null): boolean {
  return spacesOf(account).length > 0;
}

export interface NotificationsInput {
  /** Stan konta: z jego przestrzeni wynika, które powiadomienia konto ogląda i dokąd prowadzą. */
  account: AccountState | null;
  stored: readonly StoredNotification[];
  /** Zapisy oczekujące konta — źródło wygaśnięć; liczą się tylko w „Jeżdżę”. */
  pendingBookings: readonly PendingRiderBooking[];
  /** Ostatnie otwarcie strony „Powiadomienia”; `null` — jeszcze nie otwierana. */
  seenAt: string | null;
}

/** Rodzaj powiadomienia o zapisie na liście: zapisany albo wyprowadzone wygaśnięcie. */
type BookingNotificationKind = StoredBookingNotificationKind | "booking_expired";

/** Rodzaj powiadomienia na liście: zapisany albo wyprowadzone wygaśnięcie. */
export type NotificationKind = StoredNotificationKind | "booking_expired";

export interface NotificationItem {
  key: string;
  kind: NotificationKind;
  /** Przestrzeń, do której powiadomienie należy — zawsze jedna z przestrzeni konta. */
  space: Space;
  /** Plakietka przestrzeni („Jeżdżę”, „Uczę”); `null` — konto z jedną przestrzenią plakietek nie ma. */
  spaceBadge: string | null;
  at: Date;
  unread: boolean;
  title: string;
  /** Kogo dotyczy: ośrodkowi — jeździec, jeźdźcowi — ośrodek. */
  subject: string;
  /** Slot zapisu; `null` — powiadomienie nie dotyczy zapisu. */
  slot: NotificationSlot | null;
  /** Zdanie w miejscu slotu, gdy powiadomienie nie dotyczy zapisu; `null` przy powiadomieniach o zapisie. */
  detail: string | null;
  /** Powód odrzucenia; `null` przy innych rodzajach. */
  reason: string | null;
  /** Dokąd prowadzi: do tego, czego dotyczy — zapisu albo „Moich koni”. */
  href: string;
}

/** Slot zapisu, którego dotyczy powiadomienie. */
export interface NotificationSlot {
  day: string;
  hour: number;
  instructorName: string | null;
}

const TITLES: Record<NotificationKind, string> = {
  booking_pending: "Nowy zapis czeka na przyjęcie",
  booking_cancelled_by_rider: "Jeździec odwołał zapis",
  booking_accepted: "Ośrodek przyjął Twój zapis",
  booking_rejected: "Ośrodek odrzucił Twój zapis",
  booking_cancelled_by_stable: "Ośrodek odwołał Twój zapis",
  booking_expired: "Twój zapis wygasł",
  boarding_horse_added: "Ośrodek wpisał Twojego konia",
};

/** Zdanie powiadomienia o koniu pensjonatowym: imię konia (bez odmiany) i zakładki, które konto właśnie dostało. */
function horseAddedDetail(horseName: string): string {
  return `Koń ${horseName}. Masz nowe zakładki „Moje konie” i „Zajętość placów”.`;
}

/** Powiadomienia strony ośrodka — o zapisie na slot; pozostałe są o własnym zapisie konta. */
const STABLE_SIDE_KINDS: readonly NotificationKind[] = ["booking_pending", "booking_cancelled_by_rider"];

/**
 * Przestrzeń powiadomienia (#166): wynika z jego rodzaju. Powiadomienie o własnym zapisie (przyjęcie, odrzucenie,
 * wygaśnięcie, odwołanie przez ośrodek) i o własnym koniu pensjonatowym (#208) należy do „Jeżdżę”; powiadomienie o zapisie na slot (nowy zapis oczekujący,
 * odwołanie przez jeźdźca) — do „Uczę”, a u właściciela, który dostaje je za cały ośrodek, do „Ośrodka”.
 * `null` — konto tej przestrzeni nie ma, więc powiadomienia nie ogląda: nazwiska jeźdźców zostają po stronie ośrodka
 * (baza kasuje takie wiersze przy dezaktywacji i utracie powiązania; tu także wtedy, gdy powiązania nie udało się
 * wczytać).
 */
function spaceOf(kind: NotificationKind, spaces: readonly Space[]): Space | null {
  const stableSide: Space = spaces.includes("stable") ? "stable" : "teaching";
  const space = STABLE_SIDE_KINDS.includes(kind) ? stableSide : "riding";
  return spaces.includes(space) ? space : null;
}

/**
 * Dokąd prowadzi powiadomienie o zapisie — do zapisu, którego dotyczy, w jego przestrzeni: „Jeżdżę” — ten zapis na „Moich
 * zapisach” (`riderBookingHref`: strona otwiera listę, na której zapis stoi, także „Historię”); „Ośrodek” — „Zapisy
 * do przyjęcia” (nowy zapis oczekujący) albo zapisy dnia slotu (odwołanie); „Uczę” — swoje „Zapisy do przyjęcia”
 * (#126) albo „Moje sloty” (odwołanie).
 */
function hrefOf(kind: BookingNotificationKind, space: Space, booking: { id: number; day: string }): string {
  if (space === "riding") return riderBookingHref(booking.id);
  if (kind === "booking_pending")
    return space === "stable" ? PENDING_BOOKINGS_ROUTE : INSTRUCTOR_PENDING_BOOKINGS_ROUTE;
  if (space === "teaching") return INSTRUCTOR_HOME_ROUTE;
  return `${STABLE_DAY_BOOKINGS_ROUTE}?${new URLSearchParams({ dzien: booking.day }).toString()}`;
}

type DraftItem = Omit<NotificationItem, "unread" | "spaceBadge">;

function storedItems(stored: readonly StoredNotification[], spaces: readonly Space[]): DraftItem[] {
  return stored.flatMap((notification): DraftItem[] => {
    const space = spaceOf(notification.kind, spaces);
    if (space === null) return [];
    if (notification.kind === "boarding_horse_added") {
      return [
        {
          key: `n${String(notification.id)}`,
          kind: notification.kind,
          space,
          at: new Date(notification.createdAt),
          title: TITLES[notification.kind],
          subject: notification.stableName,
          slot: null,
          detail: horseAddedDetail(notification.horseName),
          reason: null,
          href: MY_HORSES_ROUTE,
        },
      ];
    }
    return [
      {
        key: `n${String(notification.id)}`,
        kind: notification.kind,
        space,
        at: new Date(notification.createdAt),
        title: TITLES[notification.kind],
        subject: space === "riding" ? notification.stableName : (notification.riderName ?? UNKNOWN_RIDER),
        slot: { day: notification.day, hour: notification.hour, instructorName: notification.instructorName },
        detail: null,
        reason: notification.kind === "booking_rejected" ? notification.reason : null,
        href: hrefOf(notification.kind, space, { id: notification.bookingId, day: notification.day }),
      },
    ];
  });
}

function expiries(pendingBookings: readonly PendingRiderBooking[], spaces: readonly Space[], now: Date): DraftItem[] {
  const space = spaceOf("booking_expired", spaces);
  if (space === null) return [];
  return pendingBookings
    .filter((booking) => bookingStateAt({ status: "pending", day: booking.day, hour: booking.hour }, now) === "expired")
    .map((booking) => ({
      key: `e${String(booking.id)}`,
      kind: "booking_expired",
      space,
      at: slotStartsAt(booking.day, booking.hour),
      title: TITLES.booking_expired,
      subject: booking.stableName,
      slot: { day: booking.day, hour: booking.hour, instructorName: booking.instructorName },
      detail: null,
      reason: null,
      href: hrefOf("booking_expired", space, booking),
    }));
}

/** Wszystkie powiadomienia konta, z każdej jego przestrzeni, najnowsze na górze. */
export function composeNotifications(input: NotificationsInput, now: Date = new Date()): NotificationItem[] {
  const spaces = spacesOf(input.account);
  const tagged = spaces.length > 1;
  const seenAt = input.seenAt === null ? null : new Date(input.seenAt).getTime();
  const items: DraftItem[] = [...storedItems(input.stored, spaces), ...expiries(input.pendingBookings, spaces, now)];
  return items
    .map((item) => ({
      ...item,
      spaceBadge: tagged ? spaceLabel(item.space) : null,
      unread: seenAt === null || item.at.getTime() > seenAt,
    }))
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Liczba na dzwonku: nieprzeczytane powiadomienia ze wszystkich przestrzeni konta. */
export function countUnread(input: NotificationsInput, now: Date = new Date()): number {
  return composeNotifications(input, now).filter((item) => item.unread).length;
}

/** Parametr adresu „Powiadomień” z wybraną opcją filtra (`FILTER_VALUES`); bez niego — „Wszystkie”. */
export const NOTIFICATIONS_FILTER_PARAM = "filtr";

/** Wartość parametru filtra dla każdej przestrzeni. */
const FILTER_VALUES: Record<Space, string> = { riding: "jezdze", teaching: "ucze", stable: "osrodek" };

/** Opcja filtra listy: „Wszystkie” albo jedna z przestrzeni konta. */
export interface NotificationFilterOption {
  /** Przestrzeń, do której opcja zawęża listę; `null` — „Wszystkie”. */
  space: Space | null;
  label: string;
  /** Liczba powiadomień, które opcja pokazuje. */
  count: number;
  href: string;
  current: boolean;
}

/** Strona „Powiadomienia”: lista po zawężeniu filtrem, sam filtr i dopowiedzenie pustej listy. */
export interface NotificationList {
  /** Powiadomienia, które pokazuje wybrana opcja filtra, najnowsze na górze. */
  items: NotificationItem[];
  /** Filtr „Wszystkie | Jeżdżę | Uczę” z liczbami; `null` — konto z jedną przestrzenią filtra nie ma. */
  filter: NotificationFilterOption[] | null;
  /** O czym konto dostaje powiadomienia w tym, co lista pokazuje — zdanie na przestrzeń; do pustej listy. */
  emptyHints: string[];
  /** Czy lista pokazuje powiadomienia z więcej niż jednej przestrzeni („Wszystkie”) — po zawężeniu filtrem już nie. */
  bothSpaces: boolean;
}

const EMPTY_HINTS: Record<Space, string> = {
  riding: "Gdy ośrodek przyjmie, odrzuci albo odwoła Twój zapis, zobaczysz to tutaj.",
  teaching: "Gdy jeździec zapisze się na Twój slot albo odwoła przyjęty zapis, zobaczysz to tutaj.",
  stable: "Gdy jeździec zapisze się na jazdę albo odwoła przyjęty zapis, zobaczysz to tutaj.",
};

/**
 * Parametr adresu z początkiem wizyty: data ostatniego otwarcia sprzed tej wizyty (pusta — strona nie była
 * otwierana). Niosą go linki filtra, bo otwarcie strony ustawia datę ostatniego otwarcia na teraz, a powiadomienia
 * nowe na początku wizyty mają zostać w „Nowych”, gdy konto filtruje listę (historyjka 57 spec #162).
 */
export const NOTIFICATIONS_SEEN_PARAM = "widziane";

/**
 * Od kiedy liczyć nowe: od początku wizyty z adresu, ale nigdy później niż od ostatniego otwarcia — adres może
 * tylko zatrzymać powiadomienia w „Nowych”, nie ukryć ich. Wartość, która nie jest datą, nic nie zmienia.
 */
function visitSeenAt(stored: string | null, carried: string | null): string | null {
  if (carried === null || stored === null) return stored;
  if (carried === "") return null;
  const at = new Date(carried).getTime();
  if (Number.isNaN(at)) return stored;
  return at < new Date(stored).getTime() ? carried : stored;
}

function filterHref(space: Space | null, seenAt: string | null): string {
  const params = new URLSearchParams(space === null ? {} : { [NOTIFICATIONS_FILTER_PARAM]: FILTER_VALUES[space] });
  params.set(NOTIFICATIONS_SEEN_PARAM, seenAt ?? "");
  return `${NOTIFICATIONS_ROUTE}?${params.toString()}`;
}

/**
 * Lista strony „Powiadomienia” (#166). Konto z więcej niż jedną przestrzenią dostaje filtr — „Wszystkie” i opcja na
 * każdą jego przestrzeń, z liczbą powiadomień — a `selected` (wartość parametru `NOTIFICATIONS_FILTER_PARAM`)
 * zawęża listę do przestrzeni; wartość nieznana albo przestrzeni, której konto nie ma, niczego nie zawęża. Konto
 * z jedną przestrzenią filtra nie ma i widzi całą listę, cokolwiek niesie adres. `address` — parametry adresu
 * strony: filtr (`NOTIFICATIONS_FILTER_PARAM`) i początek wizyty (`NOTIFICATIONS_SEEN_PARAM`), który linki filtra
 * niosą dalej, żeby nowe z początku wizyty zostały w „Nowych”.
 */
export function composeNotificationList(
  stored: NotificationsInput,
  address: URLSearchParams,
  now: Date = new Date(),
): NotificationList {
  const input = { ...stored, seenAt: visitSeenAt(stored.seenAt, address.get(NOTIFICATIONS_SEEN_PARAM)) };
  const selected = address.get(NOTIFICATIONS_FILTER_PARAM);
  const spaces = spacesOf(input.account);
  const all = composeNotifications(input, now);
  if (spaces.length < 2) {
    return { items: all, filter: null, emptyHints: spaces.map((space) => EMPTY_HINTS[space]), bothSpaces: false };
  }

  const chosen = spaces.find((space) => FILTER_VALUES[space] === selected) ?? null;
  const shown = (space: Space | null) => (space === null ? all : all.filter((item) => item.space === space));
  const options: readonly (Space | null)[] = [null, ...spaces];
  return {
    items: shown(chosen),
    filter: options.map((space) => ({
      space,
      label: space === null ? "Wszystkie" : spaceLabel(space),
      count: shown(space).length,
      href: filterHref(space, input.seenAt),
      current: space === chosen,
    })),
    emptyHints: (chosen === null ? spaces : [chosen]).map((space) => EMPTY_HINTS[space]),
    bothSpaces: chosen === null,
  };
}

const UNREAD_FORMS: PluralForms = { one: "nieprzeczytane", few: "nieprzeczytane", many: "nieprzeczytanych" };

/**
 * Podpis dzwonka dla czytników ekranu, np. „Powiadomienia (3 nieprzeczytane)”. Liczba w nawiasie, żeby nazwa
 * linku nie wyglądała jak data „dzień liczba miesiąc” (e2e podsumowania miesiąca zbiera linki dat po tym wzorze).
 */
export function bellLabel(unread: number): string {
  return unread === 0 ? "Powiadomienia" : `Powiadomienia (${formatCount(unread, UNREAD_FORMS)})`;
}

/** Liczba na dzwonku; `null` — nic nieprzeczytanego (bez znaczka). */
export function bellBadge(unread: number): string | null {
  return unread === 0 ? null : formatBadgeCount(unread);
}
