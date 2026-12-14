import { expect, type Locator, type Page } from "@playwright/test";
import { runLocalSql } from "../scripts/db-demo.mjs";

/**
 * Wspólne lokatory i kroki scenariuszy e2e. Wyłącznie role / etykiety / tekst —
 * strony nie mają `data-testid` i mają go nie potrzebować (test-plan §6.3).
 */

/**
 * Ośrodek z seeda używany przez oba scenariusze (jutro: 10–16, Bella + Kasztan; Joanna Wrona
 * z 1 miejscem w każdej godzinie, Karol Jasny bez grafiku).
 */
export const STABLE_NAME = "Stadnina Pod Dębem";
/** Hasło wszystkich kont z seeda i kont zakładanych przez setup. */
export const PASSWORD = "sekret123";
export const STABLE_EMAIL = "osrodek.debem@example.com";
/**
 * Instruktorka z seeda (nie właścicielka) w Stadninie Pod Dębem — „Moje sloty” (#72).
 * Jutro 1 miejsce w każdej godzinie 10–15; Anna Kowalska zapisana o 11 bez konia. Jej konto jest kontem osoby
 * powiązanym z instruktorką (#168): ma „Jeżdżę” i „Uczę”, a bez zapamiętanej przestrzeni loguje się do „Jeżdżę” —
 * do „Uczę” scenariusze wchodzą przez `signInToTeaching`.
 */
export const INSTRUCTOR_EMAIL = "joanna.wrona@example.com";
/** Imię i nazwisko instruktorki z seeda — tak nazywa się jej instruktor i jej konto. */
export const INSTRUCTOR_NAME = "Joanna Wrona";

export const AUTH_DIR = "playwright/.auth";
export const RIDER_A_STATE = `${AUTH_DIR}/rider-a.json`;
export const RIDER_B_STATE = `${AUTH_DIR}/rider-b.json`;
export const STABLE_STATE = `${AUTH_DIR}/stable.json`;

/**
 * Imiona jeźdźców zakładanych przez setup. Stałe, a nie wartość zwracana z setupu:
 * projekt `setup` i projekty scenariuszy to osobne uruchomienia, które dzielą tylko
 * pliki na dysku, a stan sesji niesie ciasteczka, nie imię. Scenariusz asercjonuje
 * imię na liście „Zapisy dnia" ośrodka (FR-005), więc musi je znać z tego samego źródła.
 * Celowo różne od imion z seeda — `supabase/tests/rls_isolation.sql` wyszukuje
 * jeźdźców po `full_name`, więc kolizja dałaby tam dwa wiersze zamiast jednego.
 */
export const RIDER_A_NAME = "Alicja E2E";
export const RIDER_B_NAME = "Bartek E2E";

export const SEED_HINT = "Seed nieaktualny albo stack nie działa — uruchom: npx supabase db reset";

/** Rzucona wartość jako `Error` — reguła `only-throw-error` przy ponownym rzucie po sprzątaniu. */
export function asError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

/**
 * Formularze logowania i rejestracji to wyspy React z kontrolowanymi polami.
 * `fill` wykonany przed hydracją zostaje nadpisany pustym stanem Reacta, gdy
 * wyspa się hydratuje — pole „wypełnia się", po czym znika. Astro zdejmuje
 * atrybut `ssr` z `<astro-island>` dokładnie po hydracji, więc czekamy na to,
 * zamiast na czas albo na `networkidle`.
 */
export async function waitForIslands(page: Page): Promise<void> {
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

/** Wypełnia i wysyła prawdziwy formularz logowania; na trasę startową czeka wołający. */
async function submitSignIn(page: Page, email: string): Promise<void> {
  await page.goto("/auth/signin");
  await waitForIslands(page);
  await page.getByLabel("Adres e-mail").fill(email);
  await page.getByLabel("Hasło", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Zaloguj się" }).click();
}

/**
 * Logowanie przez prawdziwy formularz w świeżym kontekście — dla scenariuszy, które grają drugą
 * osobą obok sesji z `storageState`. Czeka na trasę startową konta (`home`, np. `/jezdziec`).
 */
export async function signIn(page: Page, email: string, home: string): Promise<void> {
  await submitSignIn(page, email);
  await page.waitForURL(`**${home}`);
}

/** Ekran startowy „Jeżdżę” (Start) i „Uczę” („Moje sloty”). */
export const RIDING_HOME = "/jezdziec";
export const TEACHING_HOME = "/instruktor";

/**
 * Przejście przełącznikiem przestrzeni w górnym pasku ramy konta — tak, jak robi to osoba po obu stronach.
 * Czeka na ekran startowy wybranej przestrzeni.
 */
export async function switchSpace(page: Page, space: "Jeżdżę" | "Uczę"): Promise<void> {
  await spaceSwitcher(page).getByRole("link", { name: space, exact: true }).click();
  await page.waitForURL(`**${space === "Uczę" ? TEACHING_HOME : RIDING_HOME}`);
  await expect(spaceSwitcher(page).getByRole("link", { name: space, exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
}

/**
 * Logowanie konta po obu stronach do „Uczę” (#168). Świeży kontekst nie pamięta przestrzeni, więc konto ląduje
 * na Starcie w „Jeżdżę” i przechodzi do „Uczę” przełącznikiem; kontekst, który „Uczę” już pamięta (ciasteczko
 * `przestrzen`), ląduje od razu na „Moich slotach”.
 */
export async function signInToTeaching(page: Page, email: string): Promise<void> {
  await submitSignIn(page, email);
  await page.waitForURL((url) => url.pathname === RIDING_HOME || url.pathname === TEACHING_HOME);
  if (new URL(page.url()).pathname !== TEACHING_HOME) {
    await switchSpace(page, "Uczę");
  }
}

/** Wylogowanie z menu konta we wspólnej ramie („Konto” → „Wyloguj się”); kończy na stronie głównej. */
export async function signOutFromFrame(page: Page): Promise<void> {
  await page.getByLabel("Konto", { exact: true }).click();
  await page.getByRole("button", { name: "Wyloguj się", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
}

/**
 * Zakładki bieżącej przestrzeni we wspólnej ramie konta (#167): `navigation` „Sekcje: Jeżdżę” albo „Sekcje: Uczę”.
 * Dokładna nazwa — na stronach właściciela jest osobny pasek „Sekcje ośrodka”. Link zakładki nazywa się pełną
 * nazwą sekcji („Moje sloty”, „Zapisy do przyjęcia”); liczba przy zakładce jest jego opisem, nie częścią nazwy.
 */
export function spaceTabs(page: Page, space: "Jeżdżę" | "Uczę"): Locator {
  return page.getByRole("navigation", { name: `Sekcje: ${space}`, exact: true });
}

/** Przełącznik przestrzeni „Jeżdżę | Uczę” w górnym pasku ramy konta — ma go tylko konto z dwiema przestrzeniami. */
export function spaceSwitcher(page: Page): Locator {
  return page.getByRole("navigation", { name: "Przestrzeń", exact: true });
}

/**
 * Sekcja godziny na stronie ośrodka (lista „Wolne miejsca") albo wiersz godziny na
 * liście „Zapisy dnia" ośrodka. Godzina siedzi we własnym elemencie, więc zawężamy do
 * `<li>` z dokładnym tekstem godziny („1:00" jest podciągiem „11:00" — stąd `exact`).
 * Na stronie ośrodka pasuje tylko zewnętrzny `<li>` godziny: sloty instruktorów to
 * zagnieżdżone `<li>` bez osobnego elementu z godziną.
 */
export function hourSection(page: Page, hour: number): Locator {
  return page.getByRole("listitem").filter({ has: page.getByText(`${String(hour)}:00`, { exact: true }) });
}

/** Slot instruktora w danej godzinie na stronie ośrodka: nazwa, wolne miejsca, akcja albo stan. */
export function slotItem(page: Page, hour: number, instructor: string): Locator {
  return hourSection(page, hour).getByRole("listitem").filter({ hasText: instructor });
}

/**
 * Liczba w nagłówku dnia na stronie ośrodka (#213): „25 jazd z wolnym miejscem” — jazdy z wolnym miejscem
 * niezależnie od zapisów oglądającego; zero — „brak jazd z wolnym miejscem”.
 */
export function ridesWithFreeSeat(page: Page): Locator {
  return page.getByText(/^(\d+ (jazda|jazdy|jazd)|brak jazd) z wolnym miejscem$/);
}

/** Dopisek przy liczbie wolnych miejsc slotu, w którym oglądający ma zapis oczekujący (#213). */
export const OWN_PENDING_NOTE = "Twój zapis czeka na przyjęcie i jeszcze nie zajmuje miejsca";

/** Przycisk „Zapisz się" w slocie instruktora o danej godzinie. */
export function bookButton(page: Page, hour: number, instructor: string): Locator {
  return slotItem(page, hour, instructor).getByRole("button", { name: "Zapisz się", exact: true });
}

/**
 * Wiersz zapisu na liście „Zapisy dnia" ośrodka w sekcji „Aktywne" albo „Odwołane"
 * (`<section>` z nagłówkiem = region). Sekcja jest konieczna: ten sam slot bywa w obu.
 */
export function dayBookingRow(page: Page, section: "Aktywne" | "Odwołane", hour: number, instructor: string): Locator {
  return page
    .getByRole("region", { name: section, exact: true })
    .getByRole("listitem")
    .filter({ has: page.getByText(`${String(hour)}:00`, { exact: true }) })
    .filter({ hasText: instructor });
}

/** „Zapisy do przyjęcia” ośrodka (#124) — zapisy oczekujące jeźdźców. */
export const PENDING_BOOKINGS_ROUTE = "/osrodek/zapisy-do-przyjecia";

/** „Zapisy do przyjęcia” instruktora (#126) — zapisy oczekujące na jego sloty. */
export const INSTRUCTOR_PENDING_BOOKINGS_ROUTE = "/instruktor/zapisy-do-przyjecia";

/** Wiersz zapisu oczekującego na „Zapisach do przyjęcia”: godzina, instruktor i jeździec. */
export function pendingBookingRow(page: Page, hour: number, instructor: string, rider: string): Locator {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByText(`${String(hour)}:00`, { exact: true }) })
    .filter({ hasText: instructor })
    .filter({ hasText: rider });
}

/**
 * Ośrodek przyjmuje zapis oczekujący jeźdźca (#124) — wspólny krok każdego scenariusza, w którym jeździec
 * zapisuje się na jazdę i potrzebuje zapisu aktywnego (zapis jeźdźca zawsze czeka na przyjęcie). Dowód
 * z bazy: po przekierowaniu strona jest wyrenderowana z bazy i wiersza już na niej nie ma. `route` —
 * czyje „Zapisy do przyjęcia”: domyślnie właściciela, instruktor ma swoje (#126).
 */
export async function acceptPendingBooking(
  stablePage: Page,
  booking: { hour: number; instructor: string; rider: string },
  route: string = PENDING_BOOKINGS_ROUTE,
): Promise<void> {
  await stablePage.goto(route);
  await expect(stablePage.getByRole("heading", { level: 1, name: "Zapisy do przyjęcia" })).toBeVisible();
  const row = pendingBookingRow(stablePage, booking.hour, booking.instructor, booking.rider);
  await row.getByRole("button", { name: "Przyjmij", exact: true }).click();
  await stablePage.waitForURL(/sukces=przyjecie/);
  await expect(
    stablePage.getByRole("status").getByText("Zapis przyjęty. Jeździec ma miejsce w slocie.", { exact: true }),
  ).toBeVisible();
  await expect(pendingBookingRow(stablePage, booking.hour, booking.instructor, booking.rider)).toHaveCount(0);
}

/** Karta instruktora na stronie „Instruktorzy” ośrodka. */
export function instructorCard(owner: Page, instructor: string): Locator {
  return owner.getByRole("article").filter({ has: owner.getByRole("heading", { name: instructor, exact: true }) });
}

/** Link zaproszenia instruktora: strona rejestracji z tokenem. */
export const INVITATION_LINK_PATTERN = /\/auth\/signup\?zaproszenie=[0-9a-f]{64}$/;

/** Zaproszenie oczekujące na stronie „Instruktorzy” (#181) — karta z adresem. */
export function pendingInvitation(owner: Page, email: string): Locator {
  return owner
    .getByRole("region", { name: "Zaproszenia oczekujące" })
    .getByRole("article")
    .filter({ has: owner.getByRole("heading", { name: email, exact: true }) });
}

/**
 * Właściciel zaprasza instruktora samym adresem formularzem „Zaproś instruktora” (#181) i odczytuje link, który
 * strona pokazuje raz. Strona „Instruktorzy” musi być otwarta.
 */
export async function inviteInstructorByEmail(owner: Page, email: string): Promise<string> {
  await waitForIslands(owner);
  await owner.getByLabel("Adres e-mail instruktora").fill(email);
  await owner.getByRole("button", { name: "Zaproś instruktora" }).click();
  await owner.waitForURL("**/osrodek/instruktorzy");
  const field = owner.getByRole("region", { name: "Link zaproszenia" }).getByLabel("Link zaproszenia");
  await expect(field).toHaveValue(INVITATION_LINK_PATTERN);
  return field.inputValue();
}

/**
 * Postarza próby wysyłki na adres o 5 minut, żeby limit adresu (#187) przepuścił następny e-mail. Limit działa
 * w aplikacji jak zawsze — zmienia się tylko czas zapisany w lokalnej bazie.
 */
export function ageEmailAttempts(email: string): void {
  runSql(
    `
    update public.invitation_email_attempts set attempted_at = attempted_at - interval '5 minutes'
    where email_hash = sha256(convert_to('${email}', 'UTF8'));
  `,
    "postarzyć prób wysyłki na adres",
  );
}

/**
 * Właściciel dezaktywuje albo aktywuje instruktora na stronie „Instruktorzy” (#73). Dowód z bazy: po
 * przekierowaniu karta ma już przycisk odwrotnej akcji. Dezaktywacja odbiera kontu instruktora „Uczę”
 * i kasuje jego powiadomienia o slotach (#166) — scenariusz, który jej używa, aktywuje instruktora w sprzątaniu.
 */
export async function setInstructorActive(owner: Page, instructor: string, active: boolean): Promise<void> {
  await owner.goto("/osrodek/instruktorzy");
  await instructorCard(owner, instructor)
    .getByRole("button", { name: active ? "Aktywuj" : "Dezaktywuj", exact: true })
    .click();
  await owner.waitForURL("**/osrodek/instruktorzy");
  await expect(
    instructorCard(owner, instructor).getByRole("button", { name: active ? "Dezaktywuj" : "Aktywuj", exact: true }),
  ).toBeVisible();
}

/**
 * Nadchodzący zapis w „Moje zapisy" — wiersz z „Odwołaj". Przy zapisie oczekującym to przycisk, przy aktywnym
 * (#214) podpis `summary` kroku potwierdzenia, dlatego szukamy po tekście, nie po roli.
 */
export function upcomingRow(page: Page, stable: string, instructor: string): Locator {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByText("Odwołaj", { exact: true }) })
    .filter({ hasText: stable })
    .filter({ hasText: instructor });
}

/**
 * Jeździec odwołuje zapis z wiersza `upcomingRow` w dowolnym stanie — dla sprzątania, które nie wie, czy ośrodek
 * zdążył przyjąć zapis: oczekujący odwołuje „Odwołaj”, aktywny (#214) dopiero „Potwierdź odwołanie” w kroku, który
 * „Odwołaj” otwiera. Na przekierowanie (`/sukces=1/`) czeka wołający.
 */
export async function clickCancel(row: Locator): Promise<void> {
  await expect(row).toBeVisible();
  const confirm = row.getByRole("button", { name: "Potwierdź odwołanie", includeHidden: true });
  const needsConfirmation = (await confirm.count()) > 0;
  await row.getByText("Odwołaj", { exact: true }).click();
  if (needsConfirmation) await confirm.click();
}

/**
 * „Moje zapisy” jeźdźca otwierają się na „Nadchodzących”; minione i odwołane są pod przełącznikiem
 * „Historia (n)” i dopóki nie jest wybrany, lokatory po roli ich nie widzą (`display: none`). Przełącznik to
 * pola radio bez JavaScriptu, a samo pole jest niewidoczne — klikamy etykietę, tak jak jeździec. Wyrażenie bez
 * kotwic `^…$`: `getByText` z wyrażeniem regularnym czyta surowy tekst, razem z białymi znakami szablonu.
 */
export async function openBookingHistory(page: Page): Promise<void> {
  await page.getByText(/Historia\s*\(\d+\)/).click();
  await expect(page.getByRole("radio", { name: /^Historia/ })).toBeChecked();
}

/** Wiersz w „Minione i odwołane" oznaczony jako odwołany — widoczny po `openBookingHistory`. */
export function cancelledRow(page: Page, stable: string, instructor: string): Locator {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByText("odwołany", { exact: true }) })
    .filter({ hasText: stable })
    .filter({ hasText: instructor });
}

/**
 * Guard świeżości seeda: dni grafiku w seedzie to `current_date + 1` z chwili
 * załadowania, a strona ośrodka domyślnie pokazuje jutro. Po dobie bez `db reset`
 * jutro nie ma grafiku i każdy scenariusz padłby z niejasnym powodem — tu pada
 * z tą samą podpowiedzią, którą daje `npm run test:db`.
 */
export async function assertSlotsRendered(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { level: 2, name: "Wolne miejsca" })).toBeVisible();
  await expect(page.getByText("Ośrodek nie ułożył grafiku na ten dzień."), SEED_HINT).toHaveCount(0);
  await expect(page.getByText("Ośrodek nie wystawił miejsc na ten dzień."), SEED_HINT).toHaveCount(0);
  await expect(
    page
      .getByRole("listitem")
      .filter({ has: page.getByRole("button") })
      .first(),
    SEED_HINT,
  ).toBeVisible();
}

export interface OpenedStable {
  /** Ścieżka strony ośrodka bez query — do powrotu z jawnym `?dzien=`. */
  path: string;
  /** Dzień z grafikiem w seedzie (jutro wg reguły seeda), ISO `YYYY-MM-DD`. */
  day: string;
}

/**
 * Dzień seeda `current_date + offsetDays`, liczony w strefie kontenera Postgresa (UTC) — tak jak w seedzie.
 */
export function seedDayAt(offsetDays: number, now: Date = new Date()): string {
  const day = new Date(now);
  day.setUTCDate(day.getUTCDate() + offsetDays);
  return day.toISOString().slice(0, 10);
}

/**
 * Dzień, na który seed układa grafik: `current_date + 1` liczone w strefie
 * kontenera Postgresa (UTC). Strona ośrodka domyślnie pokazuje jutro w
 * Europe/Warsaw, a to między 22:00 a 24:00 UTC jest o dzień dalej niż dzień
 * seeda — test nie może więc polegać na domyślnym dniu strony i podaje go jawnie.
 * UTC-jutro nigdy nie jest dla aplikacji dniem minionym (Warszawa wyprzedza UTC).
 */
export function seedDay(now: Date = new Date()): string {
  return seedDayAt(1, now);
}

/**
 * Dzień instruktorki po obu stronach (#168): `current_date + 4` w Stadninie Pod Dębem, 8–10 — Karol Jasny
 * o 8:00 i Joanna Wrona o 9:00, po 1 miejscu, bez zapisów. Sloty `instructor-both-spaces.spec.ts`.
 */
export function bothSpacesDay(now: Date = new Date()): string {
  return seedDayAt(4, now);
}

/**
 * Dzień instruktorki, która jest pensjonariuszką (#169): `current_date + 5` w Stadninie Pod Dębem, 16–18, same
 * sloty treningowe — Karol Jasny o 16:00 i Joanna Wrona o 17:00, po 1 miejscu, bez zapisów. Sloty
 * `instructor-boarder.spec.ts`; konia pensjonatowego Joanny dodaje i usuwa sam scenariusz.
 */
export function boarderInstructorDay(now: Date = new Date()): string {
  return seedDayAt(5, now);
}

/**
 * Z katalogu przez filtr do strony ośrodka, potem jawnie na dzień seeda (`day` — inny dzień z grafikiem w seedzie).
 */
export async function openStable(page: Page, name: string, day: string = seedDay()): Promise<OpenedStable> {
  await page.goto("/jezdziec");
  await expect(page.getByRole("heading", { level: 2, name: "Ośrodki", exact: true })).toBeVisible();
  await page.getByLabel("Szukaj ośrodka").fill(name);
  await page.getByRole("button", { name: "Szukaj" }).click();
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  const path = new URL(page.url()).pathname;
  await page.goto(`${path}?dzien=${day}`);
  await expect(page.getByLabel("Wybierz dzień")).toHaveValue(day);
  await assertSlotsRendered(page);

  return { path, day };
}

/**
 * Świeży właściciel przez prawdziwe formularze: rejestracja z wejścia „Załóż ośrodek”, potem
 * założenie ośrodka z domyślną nazwą instruktora (imię i nazwisko). Własny ośrodek per
 * uruchomienie — scenariusz nie zostawia instruktorów ani zaproszeń w ośrodku z seeda.
 */
export async function signUpOwnerWithStable(page: Page, fullName: string, email: string): Promise<void> {
  await page.goto("/auth/signup?wejscie=osrodek");
  await waitForIslands(page);
  await page.getByLabel("Imię i nazwisko").fill(fullName);
  await page.getByLabel("Adres e-mail").fill(email);
  await page.getByLabel("Hasło", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Powtórz hasło").fill(PASSWORD);
  await page.getByRole("button", { name: "Załóż konto" }).click();
  await page.waitForURL("**/osrodek/nowa-stadnina");

  await waitForIslands(page);
  await page.getByLabel("Nazwa ośrodka").fill(`Ośrodek ${fullName}`);
  await page.getByLabel("Miejscowość").fill("Testowo");
  await page.getByRole("button", { name: "Załóż ośrodek", exact: true }).click();
  await page.waitForURL("**/osrodek");
}

/** Zakłada plac na stronie „Place” (`/osrodek/place`); odmowę (powtórzona nazwa) sprawdza scenariusz. */
export async function addPlace(page: Page, name: string): Promise<void> {
  await waitForIslands(page);
  await page.getByLabel("Nazwa placu").fill(name);
  await page.getByRole("button", { name: "Dodaj plac" }).click();
  await page.waitForURL(/\/osrodek\/place(\?|$)/);
}

/** Dodaje konia ośrodka na stronie „Konie” (`/osrodek/konie`). */
export async function addHorse(page: Page, name: string): Promise<void> {
  await waitForIslands(page);
  await page.getByLabel("Imię konia").fill(name);
  await page.getByRole("button", { name: "Dodaj konia" }).click();
  await page.waitForURL("**/osrodek/konie");
  await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
}

// ---------------------------------------------------------------------------
// Grafik dnia (#193, #194, spec #192): jedyne miejsce, które zna pole siatki i okno slotu na ekranie grafiku
// ---------------------------------------------------------------------------

/** Rodzaj slotu tak, jak nazywa go ekran grafiku. */
export type SlotKindLabel = "rekreacyjny" | "treningowy";

/** Slot na ekranie grafiku dnia: instruktor dnia (nazwa kolumny) i godzina rozpoczęcia. */
export interface SlotRef {
  instructor: string;
  hour: number;
}

/**
 * Slot z wartościami. `seats: 0` — instruktor nie ma slotu w tej godzinie. `place` to nazwa placu, tak jak na
 * liście (wybór placu jest tylko w ośrodku z więcej niż jednym placem); pominięte `place` i `kind` zostają
 * takie, jakie proponuje ekran. W oknie slotu plac nieaktywny ma dopisek — „Lonżownik (nieaktywny)”; pole
 * siatki (`expectSlot`) pokazuje samą nazwę.
 */
export interface SlotValues extends SlotRef {
  seats: number;
  place?: string;
  kind?: SlotKindLabel;
}

/** Okno całego dnia instruktora („Ustaw cały dzień” w nagłówku kolumny) zamiast okna jednej godziny (#195). */
export const WHOLE_DAY = "cały dzień";

/** Cel okna slotu: godzina instruktora albo jego cały dzień. */
export type SlotDialogTarget = SlotRef | (Omit<SlotRef, "hour"> & { hour: typeof WHOLE_DAY });

/**
 * Wartości ustawiane w oknie slotu. `everyHour` zaznacza w oknie jednej godziny „Ustaw tak samo we wszystkich
 * godzinach tego instruktora”; w oknie całego dnia `seats: 0` to „Usuń wszystkie sloty”.
 */
export type SlotDialogValues = SlotDialogTarget & Omit<SlotValues, "hour"> & { everyHour?: boolean };

function slotLabel({ instructor, hour }: SlotDialogTarget): string {
  return hour === WHOLE_DAY ? `${instructor}, ${WHOLE_DAY}` : `${instructor}, ${String(hour)}:00`;
}

/** Przycisk usuwania w oknie slotu: jedna godzina albo wszystkie sloty instruktora. */
function removeButton(slot: SlotDialogTarget): "Usuń slot" | "Usuń wszystkie sloty" {
  return slot.hour === WHOLE_DAY ? "Usuń wszystkie sloty" : "Usuń slot";
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Limit miejsc słowami, tak jak w polu siatki: „1 miejsce”, „2 miejsca”, „5 miejsc”. */
function seatsText(seats: number): string {
  const few = seats % 10 >= 2 && seats % 10 <= 4 && (seats % 100 < 12 || seats % 100 > 14);
  return `${String(seats)} ${seats === 1 ? "miejsce" : few ? "miejsca" : "miejsc"}`;
}

/**
 * Pole siatki kalendarza: przycisk o nazwie „{instruktor}, {h}:00: {limit}[, {plac}], {rodzaj}” albo
 * „{instruktor}, {h}:00: dodaj slot”. Dwukropek po godzinie odróżnia 1:00 od 11:00.
 */
export function slotCell(page: Page, slot: SlotRef): Locator {
  return page.getByRole("button", { name: new RegExp(`^${escapeRegExp(slotLabel(slot))}: `) });
}

/** Okno slotu (natywny `<dialog>`) — otwarte kliknięciem w pole siatki. */
export function slotDialog(page: Page): Locator {
  return page.getByRole("dialog");
}

/** Liczba w oknie slotu między „−” a „+”. */
function slotSeatsField(page: Page): Locator {
  return slotDialog(page).getByLabel("Limit miejsc", { exact: true });
}

/** Pola wyboru placu w oknie slotu; w ośrodku z jednym placem grupy nie ma. `checked` zawęża do (nie)zaznaczonych. */
function slotPlaceField(page: Page, checked?: boolean): Locator {
  return slotDialog(page).getByRole("group", { name: "Plac", exact: true }).getByRole("radio", { checked });
}

/** Lista rozwijana placu w oknie slotu — zamiast pól wyboru, gdy placów do wyboru jest więcej niż sześć (#196). */
function slotPlaceList(page: Page): Locator {
  return slotDialog(page).getByRole("combobox", { name: "Plac", exact: true });
}

/** Czy otwarte okno slotu pokazuje place listą rozwijaną. Okno jest już widoczne, więc liczenie nie czeka. */
async function hasSlotPlaceList(page: Page): Promise<boolean> {
  return (await slotPlaceList(page).count()) > 0;
}

/** Pola wyboru rodzaju slotu w oknie slotu. `checked` zawęża do (nie)zaznaczonych. */
function slotKindField(page: Page, checked?: boolean): Locator {
  return slotDialog(page).getByRole("group", { name: "Rodzaj slotu", exact: true }).getByRole("radio", { checked });
}

/** Pola mają po kolei podane dostępne nazwy — i nie ma żadnego więcej. */
async function expectAccessibleNames(fields: Locator, names: string[]): Promise<void> {
  for (const [index, name] of names.entries()) {
    await expect(fields.nth(index)).toHaveAccessibleName(name);
  }
  await expect(fields).toHaveCount(names.length);
}

/**
 * Siatka kalendarza: przewijany w poziomie kontener tabeli slotów — tylko do pomiaru przewijania.
 * `xpath=..`: kontener nie ma roli ani nazwy (jest pudełkiem układu, nie treścią), a przewija się on, nie tabela.
 */
export function scheduleGrid(page: Page): Locator {
  return page.getByRole("table").locator("xpath=..");
}

/** „Ustaw cały dzień” w nagłówku kolumny instruktora — otwiera okno całego dnia (#195). */
export function wholeDayButton(page: Page, instructor: string): Locator {
  return page.getByRole("button", { name: `Ustaw cały dzień: ${instructor}`, exact: true });
}

/** Przycisk, z którego otwiera się okno slotu — po zamknięciu okna wraca na niego fokus (#198). */
export function slotOpener(page: Page, slot: SlotDialogTarget): Locator {
  return slot.hour === WHOLE_DAY
    ? wholeDayButton(page, slot.instructor)
    : slotCell(page, { instructor: slot.instructor, hour: slot.hour });
}

/** Otwiera okno slotu kliknięciem i zostawia je otwarte — dla scenariuszy, które oglądają samo okno. */
export async function openSlot(page: Page, slot: SlotDialogTarget): Promise<void> {
  await waitForIslands(page);
  await slotOpener(page, slot).click();
  await expect(slotDialog(page), `okno slotu: ${slotLabel(slot)}`).toBeVisible();
}

/** Zamyka okno slotu przyciskiem o podanej nazwie i czeka, aż zniknie. */
export async function closeSlot(
  page: Page,
  button: "Gotowe" | "Anuluj" | "Usuń slot" | "Usuń wszystkie sloty",
): Promise<void> {
  await slotDialog(page).getByRole("button", { name: button, exact: true }).click();
  await expect(slotDialog(page)).toBeHidden();
}

/**
 * Ustawia slot na otwartym ekranie grafiku dnia: otwiera okno slotu, ustawia limit miejsc oraz — gdy podane —
 * plac i rodzaj tej jednej godziny, i zatwierdza „Gotowe”. `seats: 0` to „Usuń slot” (albo nic, gdy godzina
 * jest już pusta). `hour: WHOLE_DAY` otwiera okno całego dnia, a `everyHour` zaznacza „Ustaw tak samo we
 * wszystkich godzinach tego instruktora” — wtedy „Gotowe” wpisuje wartości do wszystkich godzin pracy. Niczego nie zapisuje: do bazy idzie dopiero `saveSchedule` / `submitSchedule`. Instruktor
 * musi być zaznaczony w dniu, a godzina leżeć w godzinach pracy.
 */
export async function setSlot(page: Page, slot: SlotDialogValues): Promise<void> {
  await openSlot(page, slot);
  const dialog = slotDialog(page);

  if (slot.seats === 0) {
    const exists = (await dialog.getByRole("button", { name: removeButton(slot), exact: true }).count()) > 0;
    await closeSlot(page, exists ? removeButton(slot) : "Anuluj");
    return;
  }

  // Limit zmienia się tylko przyciskami − / +; okno startuje z limitem co najmniej 1.
  const current = Number(await slotSeatsField(page).innerText());
  const step = dialog.getByRole("button", {
    name: slot.seats > current ? "Limit miejsc: więcej" : "Limit miejsc: mniej",
    exact: true,
  });
  for (let clicks = Math.abs(slot.seats - current); clicks > 0; clicks -= 1) await step.click();
  await expect(slotSeatsField(page)).toHaveText(String(slot.seats));

  if (slot.place !== undefined) {
    if (await hasSlotPlaceList(page)) {
      await slotPlaceList(page).selectOption({ label: slot.place });
    } else {
      await dialog.getByRole("radio", { name: slot.place, exact: true }).check();
    }
  }
  if (slot.kind !== undefined) {
    await dialog.getByRole("radio", { name: slot.kind, exact: true }).check();
  }
  if (slot.everyHour) {
    await dialog
      .getByRole("checkbox", { name: "Ustaw tak samo we wszystkich godzinach tego instruktora", exact: true })
      .check();
  }
  await closeSlot(page, "Gotowe");
}

/**
 * Slot na ekranie grafiku dnia ma podany limit miejsc oraz — gdy podane — plac i rodzaj; czyta pole siatki,
 * okna nie otwiera. `seats: 0` — godzina bez slotu („Dodaj slot”). Po przeładowaniu strony to dowód z bazy:
 * ekran renderuje zapisany grafik.
 */
export async function expectSlot(page: Page, slot: SlotValues): Promise<void> {
  await waitForIslands(page);
  const cell = slotCell(page, slot);
  const label = slotLabel(slot);

  if (slot.seats === 0) {
    await expect(cell, `brak slotu: ${label}`).toHaveAccessibleName(`${label}: dodaj slot`);
    await expect(cell).toHaveText("Dodaj slot");
    return;
  }

  // Nazwa pola: „…: {limit}[, {plac}], {rodzaj}”; to samo pole pokazuje limit i plac tekstem.
  const part = (text: string) => new RegExp(`[:,] ${escapeRegExp(text)}(,|$)`);
  await expect(cell, `limit miejsc: ${label}`).toHaveAccessibleName(part(seatsText(slot.seats)));
  await expect(cell, `limit miejsc w polu: ${label}`).toContainText(seatsText(slot.seats));
  if (slot.place !== undefined) {
    await expect(cell, `plac: ${label}`).toHaveAccessibleName(part(slot.place));
    await expect(cell, `plac w polu: ${label}`).toContainText(slot.place);
  }
  if (slot.kind !== undefined) {
    await expect(cell, `rodzaj: ${label}`).toHaveAccessibleName(part(slot.kind));
  }
}

/**
 * Place i rodzaje, które okno slotu daje do wyboru — w kolejności z ekranu. `placeControl` — czym okno
 * pokazuje place: polami wyboru czy listą rozwijaną. Otwiera okno i zamyka je „Anuluj”, więc niczego nie zmienia.
 */
export async function expectSlotChoices(
  page: Page,
  slot: SlotRef,
  choices: { places?: string[]; placeControl?: "pola wyboru" | "lista"; kinds?: SlotKindLabel[] },
): Promise<void> {
  await openSlot(page, slot);
  if (choices.placeControl !== undefined) {
    const list = choices.placeControl === "lista";
    await expect(slotPlaceList(page), `plac jako ${choices.placeControl}`).toHaveCount(list ? 1 : 0);
    if (list) {
      await expect(slotPlaceField(page)).toHaveCount(0);
    } else {
      await expect(slotPlaceField(page).first()).toBeVisible();
    }
  }
  if (choices.places !== undefined) {
    if (await hasSlotPlaceList(page)) {
      await expect(slotPlaceList(page).getByRole("option")).toHaveText(choices.places);
    } else {
      await expectAccessibleNames(slotPlaceField(page), choices.places);
    }
  }
  if (choices.kinds !== undefined) {
    await expectAccessibleNames(slotKindField(page), choices.kinds);
  }
  await closeSlot(page, "Anuluj");
}

/**
 * Okno slotu po kliknięciu w pole siatki startuje z podanymi wartościami: limit, zaznaczony plac i rodzaj
 * (gdy podane) oraz — `removable` — czy ma „Usuń slot” (okno całego dnia: „Usuń wszystkie sloty”), a `title` —
 * czy nagłówek okna zawiera podany tekst. Zamyka okno „Anuluj”, więc niczego nie zmienia.
 */
export async function expectSlotDraft(
  page: Page,
  slot: SlotDialogValues & { removable?: boolean; title?: string },
): Promise<void> {
  await openSlot(page, slot);
  const dialog = slotDialog(page);
  const label = slotLabel(slot);

  await expect(slotSeatsField(page), `limit w oknie: ${label}`).toHaveText(String(slot.seats));
  if (slot.place !== undefined) {
    if (await hasSlotPlaceList(page)) {
      await expect(
        slotPlaceList(page).getByRole("option", { name: slot.place, exact: true, selected: true }),
        `plac w oknie: ${label}`,
      ).toHaveCount(1);
    } else {
      await expect(slotPlaceField(page, true), `plac w oknie: ${label}`).toHaveAccessibleName(slot.place);
    }
  }
  if (slot.kind !== undefined) {
    await expect(slotKindField(page, true), `rodzaj w oknie: ${label}`).toHaveAccessibleName(slot.kind);
  }
  if (slot.removable !== undefined) {
    await expect(
      dialog.getByRole("button", { name: removeButton(slot), exact: true }),
      `„${removeButton(slot)}” w oknie: ${label}`,
    ).toHaveCount(slot.removable ? 1 : 0);
  }
  if (slot.title !== undefined) {
    // Okno jest nazwane swoim nagłówkiem: zakresem godziny i instruktorem.
    await expect(dialog, `nagłówek okna: ${label}`).toHaveAccessibleName(new RegExp(escapeRegExp(slot.title)));
  }
  await closeSlot(page, "Anuluj");
}

/**
 * Okno slotu mieści swoją treść: nie jest szersze niż ekran i nic go nie rozpycha w poziomie (długa nazwa placu,
 * #196). Otwiera okno i zamyka je „Anuluj”, więc niczego nie zmienia.
 */
export async function expectSlotDialogFits(page: Page, slot: SlotRef): Promise<void> {
  await openSlot(page, slot);
  const fits = await slotDialog(page).evaluate(
    (dialog) =>
      dialog.scrollWidth <= dialog.clientWidth &&
      dialog.getBoundingClientRect().right <= document.documentElement.clientWidth,
  );
  expect(fits, `okno slotu mieści treść: ${slotLabel(slot)}`).toBe(true);
  await closeSlot(page, "Anuluj");
}

/**
 * Otwiera okno slotu, zmienia w nim limit miejsc (i rodzaj na drugi) i wychodzi bez „Gotowe”: przyciskiem
 * „Anuluj”, klawiszem Escape albo kliknięciem w tło.
 */
export async function abandonSlotChange(
  page: Page,
  slot: SlotDialogTarget,
  how: "Anuluj" | "Escape" | "tło",
): Promise<void> {
  await openSlot(page, slot);
  const dialog = slotDialog(page);
  await dialog.getByRole("button", { name: "Limit miejsc: więcej", exact: true }).click();
  await slotKindField(page, false).check();

  if (how === "Anuluj") {
    await closeSlot(page, "Anuluj");
    return;
  }
  if (how === "Escape") {
    await page.keyboard.press("Escape");
  } else {
    // Tło okna modalnego: róg ekranu, poza wyśrodkowanym oknem.
    await page.mouse.click(4, 4);
  }
  await expect(dialog).toBeHidden();
}

/**
 * Wysyła grafik dnia („Zapisz grafik”) i czeka na odpowiedź zapisu oraz stronę, na którą przeniósł. Nie
 * rozstrzyga, czy zapis przyjęto — dla scenariuszy, które sprawdzają odmowę.
 */
export async function submitSchedule(page: Page): Promise<void> {
  await waitForIslands(page);
  const saved = page.waitForResponse(
    (response) => response.url().endsWith("/api/schedule/save") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Zapisz grafik" }).click();
  await saved;
  await page.waitForLoadState();
}

/** Zapisuje grafik dnia i wymaga, żeby zapis został przyjęty (bez `?error=` po przekierowaniu). */
export async function saveSchedule(page: Page): Promise<void> {
  await submitSchedule(page);
  expect(new URL(page.url()).searchParams.get("error"), "zapis grafiku odrzucony").toBeNull();
}

// ---------------------------------------------------------------------------
// Rozliczenia (spec #93): `settlements-*.spec.ts`
// ---------------------------------------------------------------------------

export const SETTLEMENTS_ROUTE = "/osrodek/rozliczenia";
/** Adres rozliczenia jeźdźca po kliknięciu wiersza listy: konto w ścieżce, miesiąc w adresie. */
export const RIDER_SETTLEMENT_URL = /\/osrodek\/rozliczenia\/[0-9a-f-]{36}\?miesiac=\d{4}-\d{2}$/;
export const DEMO_HINT = "Brak minionej historii demo — uruchom: npm run db:demo";

/** SQL jako superuser na lokalnej bazie; `what` dokańcza komunikat „Nie udało się …”. Zwraca wyjście psql. */
export function runSql(sql: string, what: string, extraFlags: string[] = []): string {
  const result = runLocalSql(sql, extraFlags);
  if (result.status !== 0) {
    throw new Error(`Nie udało się ${what}:\n${result.stderr}`);
  }
  return result.stdout;
}

/** Pensjonariuszka z seeda (#114, #117) — jej jazdy na Hrabi liczą się po stawce treningowej z opłatą za pensjonat. */
export const BOARDER = {
  key: "12121212-1212-1212-1212-121212121212",
  email: "katarzyna.zajac@example.com",
  name: "Katarzyna Zając",
  slug: "katarzyna-zajac",
  horse: "Hrabia",
};

/**
 * Usuwa stawki ośrodka z seeda (obu rodzajów, także indywidualne) i opłaty za pensjonat jego koni (#117),
 * a z `costs` — również koszty dodatkowe ośrodka. Obowiązującej zmiany stawki ani opłaty nie usunie nikt poza
 * superuserem z wyłączonymi wyzwalaczami (`session_replication_role = replica`), bo reguły czasu SB027/SB061
 * dotyczą także jego. Specyfikacje biegną po kolei — każda zostawia bazę bez nich.
 */
function clearSettlementData(costs: boolean): void {
  runSql(
    `
    begin;
    set local session_replication_role = replica;
    delete from public.rates r using public.stables s where s.id = r.stable_id and s.name = '${STABLE_NAME}';
    delete from public.boarding_fees f using public.stables s where s.id = f.stable_id and s.name = '${STABLE_NAME}';
    ${costs ? `delete from public.extra_costs c using public.stables s where s.id = c.stable_id and s.name = '${STABLE_NAME}';` : ""}
    commit;
  `,
    costs ? "usunąć stawek i kosztów dodatkowych ośrodka" : "usunąć stawek ośrodka",
  );
}

export function clearStableRates(): void {
  clearSettlementData(false);
}

export function clearStableRatesAndCosts(): void {
  clearSettlementData(true);
}

/** Stawka ośrodka z seeda od bieżącego miesiąca bazy (`private.warsaw_month_start()` — ten sam co aplikacji). */
export function setStableRate(amount: number): void {
  runSql(
    `
    insert into public.rates (stable_id, rider_id, from_month, amount)
    select s.id, null, private.warsaw_month_start(), ${String(amount)} from public.stables s where s.name = '${STABLE_NAME}';
  `,
    "ustawić stawki ośrodka",
  );
}

/** Stawka treningowa ośrodka z seeda od bieżącego miesiąca bazy (#117) — jak `setStableRate`. */
export function setTrainingRate(amount: number): void {
  runSql(
    `
    insert into public.rates (stable_id, rider_id, kind, from_month, amount)
    select s.id, null, 'training', private.warsaw_month_start(), ${String(amount)} from public.stables s where s.name = '${STABLE_NAME}';
  `,
    "ustawić stawki treningowej ośrodka",
  );
}

/** Opłata za pensjonat konia pensjonariuszki `BOARDER` od bieżącego miesiąca bazy (#117; pierwsza działa wstecz). */
export function setBoarderFee(amount: number): void {
  runSql(
    `
    insert into public.boarding_fees (horse_id, stable_id, from_month, amount)
    select o.horse_id, o.stable_id, private.warsaw_month_start(), ${String(amount)}
    from public.horse_owners o join public.horses h on h.id = o.horse_id
    join public.stables s on s.id = o.stable_id
    where s.name = '${STABLE_NAME}' and h.name = '${BOARDER.horse}';
  `,
    "ustawić opłaty za pensjonat",
  );
}

/**
 * Stawka treningowa i opłata za pensjonat Hrabi po 0,00 zł. Pobyt Hrabi trwa zawsze, więc pensjonariuszka ma
 * kartę w sekcji „Pensjonariusze” każdego bieżącego miesiąca; bez jej „Do zapłaty” nie ma sumy sekcji ani
 * „Razem” (spec #112). Z zerami „Razem” = suma kart rekreacji — dla scenariuszy o stawce ośrodka.
 */
export function priceBoarderAtZero(): void {
  setTrainingRate(0);
  setBoarderFee(0);
}

/** Kwota z tekstu, np. `1 234,50 zł` (twarde spacje), w groszach. */
export function grosze(text: string): number {
  const match = /(\d[\d\s]*),(\d{2})\s*zł/.exec(text);
  if (!match) throw new Error(`Brak kwoty w „${text}”`);
  return Number(match[1].replace(/\s/g, "")) * 100 + Number(match[2]);
}

/** Sekcja listy rozliczeń (#118): `region` „Rekreacja” albo „Pensjonariusze” z kartami i sumą. */
export function settlementSection(page: Page, section: SettlementSectionName): Locator {
  return page.getByRole("region", { name: section, exact: true });
}

export type SettlementSectionName = "Rekreacja" | "Pensjonariusze";

/** Karty sekcji (domyślnie „Rekreacja”): lista „Rozliczenia jeźdźców — {sekcja}”, jeden `listitem` na jeźdźca. */
export function settlementRiders(page: Page, section: SettlementSectionName = "Rekreacja"): Locator {
  return page.getByRole("list", { name: `Rozliczenia jeźdźców — ${section}`, exact: true }).getByRole("listitem");
}

/**
 * Karty sekcji (domyślnie jeźdźców rekreacyjnych — ich kwota to jazdy × stawka ośrodka): tekst, liczba jazd
 * i „Do zapłaty” — pierwsza kwota karty (`null` — bez kwoty, sekcja bez stawki swojego rodzaju).
 */
export async function settlementRows(
  page: Page,
  section: SettlementSectionName = "Rekreacja",
): Promise<{ text: string; rides: number; amount: number | null }[]> {
  const texts = await settlementRiders(page, section).allInnerTexts();
  return texts.map((text) => ({
    text,
    rides: Number(/(\d+) jazd/.exec(text)?.[1] ?? Number.NaN),
    amount: text.includes("Do zapłaty") ? grosze(text) : null,
  }));
}

/** Suma sekcji „{sekcja} razem: {kwota}” w groszach; `null` — sekcja bez sumy (bez stawki swojego rodzaju). */
export async function settlementSectionTotal(page: Page, section: SettlementSectionName): Promise<number | null> {
  const total = settlementSection(page, section).getByText(new RegExp(`^${section} razem: `));
  return (await total.count()) === 0 ? null : grosze(await total.innerText());
}

/**
 * Lista rozliczeń z jazdami jeźdźców rekreacyjnych: bieżący miesiąc, a gdy jeszcze ich nie ma (pierwszy dzień
 * miesiąca; pensjonariuszka z pobytem konia ma kartę zawsze) — poprzedni.
 */
export async function goToMonthWithRecreationRides(page: Page): Promise<void> {
  if ((await settlementRiders(page).count()) === 0) {
    await page.getByRole("navigation", { name: "Wybór miesiąca" }).getByRole("link", { name: "Poprzedni" }).click();
    await page.waitForURL(/miesiac=\d{4}-\d{2}$/);
  }
}

/** Wiersze listy ośrodka ze stawką — każdy musi mieć kwotę. */
export async function pricedSettlementRows(page: Page): Promise<{ text: string; rides: number; amount: number }[]> {
  return (await settlementRows(page)).map((row) => ({ ...row, amount: grosze(row.text) }));
}

/** Karta rozliczenia jeźdźca: region „Rozliczenie za {miesiąc}”. */
export function settlementCard(page: Page): Locator {
  return page.getByRole("region", { name: /^Rozliczenie za / });
}

/**
 * Pełna lista jazd rozliczenia jeźdźca (#109): rozwija zwiniętą sekcję „Pokaż wszystkie jazdy (N)” i zwraca
 * listę „Jazdy — {jeździec}” (bez nazwy — listę jazd dowolnego jeźdźca). W miesiącu bez jazd sekcji nie ma.
 */
export async function showAllRides(page: Page, rider?: string): Promise<Locator> {
  const list = page.getByRole("list", { name: rider === undefined ? /^Jazdy — / : `Jazdy — ${rider}` });
  await expect(list, "lista jazd jest domyślnie zwinięta").toBeHidden();
  await page.getByText(/^Pokaż wszystkie jazdy \(\d+\)$/).click();
  await expect(list).toBeVisible();
  return list;
}

/** Koszty dodatkowe w rozliczeniu jeźdźca: region „Koszty dodatkowe” z listą kosztów i formularzami. */
export function riderCostsRegion(page: Page): Locator {
  return page.getByRole("region", { name: "Koszty dodatkowe" });
}

/** Kalendarz miesiąca w rozliczeniu jeźdźca (#110): region „Kalendarz”. */
export function riderCalendar(page: Page): Locator {
  return page.getByRole("region", { name: "Kalendarz", exact: true });
}

/** Zestawienie „Z kim i na czym” w rozliczeniu jeźdźca (#110). */
export function riderBreakdown(page: Page): Locator {
  return page.getByRole("region", { name: "Z kim i na czym", exact: true });
}

/**
 * Dni kalendarza z jazdami (#110): linki o nazwie „3 listopada: 4 jazdy” — opis, liczba jazd (widoczna
 * w polu) i adres zapisów dnia.
 */
export async function calendarRideDays(page: Page): Promise<{ label: string; rides: number; href: string }[]> {
  const links = riderCalendar(page).getByRole("link");
  const days = [];
  for (const link of await links.all()) {
    const label = (await link.getAttribute("aria-label")) ?? "";
    const rides = Number(/: (\d+) jazd/.exec(label)?.[1] ?? Number.NaN);
    await expect(link, `liczba jazd widoczna w polu „${label}”`).toContainText(String(rides));
    days.push({ label, rides, href: (await link.getAttribute("href")) ?? "" });
  }
  return days;
}

/** Nagłówek zwiniętej sekcji „Pozostali jeźdźcy ośrodka” (#106) — kliknięcie ją rozwija. */
export function otherRidersToggle(page: Page): Locator {
  return page.getByText("Pozostali jeźdźcy ośrodka", { exact: true });
}

/** Rozwinięta lista „Pozostali jeźdźcy ośrodka”: jedna pozycja na jeźdźca z linkiem „Dopisz koszt →”. */
export function otherRiders(page: Page): Locator {
  return page.getByRole("list", { name: "Pozostali jeźdźcy ośrodka" }).getByRole("listitem");
}

/**
 * Bloki strony w podanej kolejności dokumentu. Kolejność czytania (Tab, czytnik ekranu) to kolejność
 * w dokumencie — ma być tą samą co na ekranie (np. jedna kolumna na telefonie). Każdy blok musi być widoczny.
 */
export async function expectDocumentOrder(page: Page, blocks: Locator[]): Promise<void> {
  for (const block of blocks) await expect(block).toBeVisible();
  const handles = await Promise.all(blocks.map((block) => block.elementHandle()));
  const inOrder = await page.evaluate(
    (elements) =>
      elements
        .slice(1)
        .every((element, i) => (elements[i].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0),
    handles,
  );
  expect(inOrder, "kolejność bloków w dokumencie").toBe(true);
}

/** Strona mieści się w szerokości okna — bez przewijania w bok. */
export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const width = page.viewportSize()?.width ?? 0;
  expect(overflow, `strona jest szersza niż ekran ${String(width)} px`).toBeLessThanOrEqual(0);
}

/**
 * Lista „Rozliczenia” w najbliższym miesiącu wstecz (od bieżącego), w którym jest sekcja „Pozostali jeźdźcy
 * ośrodka” — jest w nim jeździec ośrodka bez jazd i kosztów. Warunek bierze się ze strony, nie z kolejności
 * specyfikacji: historia demo sięga 24 dni wstecz, więc najpóźniej miesiąc przed nią ma takich jeźdźców także
 * zaraz po `db reset` + `db:demo`, bez kont i zapisów z innych scenariuszy.
 */
export async function openSettlementsWithOtherRiders(page: Page): Promise<void> {
  await page.goto(SETTLEMENTS_ROUTE);
  for (let back = 0; (await otherRidersToggle(page).count()) === 0; back += 1) {
    expect(back, "żaden z 12 ostatnich miesięcy nie ma jeźdźca ośrodka bez jazd").toBeLessThan(12);
    const month = new URL(page.url()).searchParams.get("miesiac");
    await page.getByRole("navigation", { name: "Wybór miesiąca" }).getByRole("link", { name: "Poprzedni" }).click();
    await page.waitForURL(
      (url) => /^\d{4}-\d{2}$/.test(url.searchParams.get("miesiac") ?? "") && url.searchParams.get("miesiac") !== month,
    );
  }
}
