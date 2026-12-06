import { expect, test, type Page } from "@playwright/test";
import {
  INSTRUCTOR_EMAIL,
  INSTRUCTOR_NAME,
  INSTRUCTOR_PENDING_BOOKINGS_ROUTE,
  RIDER_B_NAME,
  RIDER_B_STATE,
  RIDING_HOME,
  STABLE_NAME,
  STABLE_STATE,
  acceptPendingBooking,
  asError,
  bookButton,
  bothSpacesDay,
  dayBookingRow,
  openStable,
  pendingBookingRow,
  setInstructorActive,
  signIn,
  spaceSwitcher,
  spaceTabs,
  upcomingRow,
} from "./helpers";

/**
 * Spec #162, AC #166 i #168: powiadomienia według rodzaju, nie konta. Wyrocznia: konto, które i jeździ, i uczy, ma
 * jeden dzwonek z liczbą nowych z obu przestrzeni i jedną listę — przy każdym powiadomieniu plakietka przestrzeni,
 * nad listą filtr „Wszystkie | Jeżdżę | Uczę” z liczbami. Powiadomienie o zapisie na swój slot prowadzi do „Zapisów
 * do przyjęcia” w „Uczę”, powiadomienie o własnym zapisie — do tego zapisu w „Moich zapisach”, także gdy stoi
 * w „Historii” (zapis odwołany przez ośrodek). Konto z jedną przestrzenią plakietek ani filtra nie widzi, a po
 * utracie „Uczę” znikają powiadomienia tej przestrzeni.
 *
 * Konto po obu stronach: Joanna Wrona z seeda — konto osoby powiązane z instruktorką (#168); loguje się
 * formularzem, jak osoba. Konto z jedną przestrzenią: jeździec B. „Uczę” konto traci drogą, którą ma aplikacja:
 * właściciel dezaktywuje instruktorkę (baza kasuje wtedy jej powiadomienia o slotach) i aktywuje ją w sprzątaniu.
 *
 * Sloty: dzień `current_date + 4` w Stadninie Pod Dębem (seed, blok #168) — Joanna Wrona o 9:00 (jeździec B
 * zapisuje się na jej slot — zapis zostaje oczekujący) i Karol Jasny o 8:00 (własny zapis Joanny: ośrodek go
 * przyjmuje i odwołuje). Te same sloty co `instructor-both-spaces.spec.ts`, który po sobie sprząta.
 *
 * Liczby są dokładne i względne: Joanna otwiera „Powiadomienia” na starcie (dzwonek od zera), a lista i filtr
 * liczą się względem tego, co miała przed scenariuszem — jej konto jest z seeda i zbiera powiadomienia innych
 * scenariuszy.
 *
 * Sprzątanie: właściciel aktywuje Joannę, jeśli ją zdezaktywował, B odwołuje swój zapis, Joanna — swój, jeśli
 * ośrodek nie zdążył go odwołać; błąd sprzątania nigdy nie przykrywa błędu scenariusza. Przebieg przerwany po
 * dezaktywacji zostawia Joannę nieaktywną — naprawa: `npx supabase db reset`.
 */
const OWN_HOUR = 9;
const RIDING_INSTRUCTOR = "Karol Jasny";
const RIDING_HOUR = 8;
const NOTIFICATIONS_ROUTE = "/powiadomienia";

function bell(page: Page) {
  return page.getByRole("link", { name: /^Powiadomienia/ });
}

/** Filtr przestrzeni nad listą — ma go tylko konto z więcej niż jedną przestrzenią. */
function spaceFilter(page: Page) {
  return page.getByRole("navigation", { name: "Pokaż powiadomienia", exact: true });
}

/** Opcja filtra: nazwa i liczba powiadomień, które pokazuje — np. „Uczę (1)”. */
function filterOption(page: Page, label: string, count: number) {
  return spaceFilter(page).getByRole("link", { name: `${label} (${String(count)})`, exact: true });
}

/** Wszystkie powiadomienia na stronie, od najnowszego (grupa „Nowe” stoi nad „Wcześniej”). */
function notifications(page: Page) {
  return page.getByRole("list", { name: "Powiadomienia", exact: true }).getByRole("listitem");
}

function newNotifications(page: Page) {
  return page
    .getByRole("region", { name: "Nowe", exact: true })
    .getByRole("list", { name: "Powiadomienia", exact: true })
    .getByRole("listitem");
}

async function openNotifications(page: Page) {
  await page.goto(NOTIFICATIONS_ROUTE);
  await expect(page.getByRole("heading", { level: 1, name: "Powiadomienia" })).toBeVisible();
}

/** Powiadomienia z plakietką danej przestrzeni. */
function badged(page: Page, space: "Jeżdżę" | "Uczę") {
  return notifications(page).filter({ has: page.getByText(space, { exact: true }) });
}

/** Lista konta z jedną przestrzenią: bez przełącznika, filtra i plakietek. */
async function expectSingleSpaceList(page: Page): Promise<void> {
  await expect(spaceSwitcher(page)).toHaveCount(0);
  await expect(spaceFilter(page)).toHaveCount(0);
  await expect(page.getByRole("main").getByText("Jeżdżę", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("main").getByText("Uczę", { exact: true })).toHaveCount(0);
}

test("konto, które jeździ i uczy, ma jedną listę powiadomień z plakietkami przestrzeni i filtrem", async ({
  page,
  browser,
}) => {
  const riderContext = await browser.newContext({ storageState: RIDER_B_STATE });
  const riderPage = await riderContext.newPage();
  const stableContext = await browser.newContext({ storageState: STABLE_STATE });
  const stablePage = await stableContext.newPage();
  // Obiekt, nie `let`: przypisania wewnątrz callbacków `test.step` są niewidoczne dla analizy przepływu TS.
  const state = { deactivated: false, ownBooked: false, slotBooked: false };
  let failure: Error | undefined;

  try {
    // Stan sprzed scenariusza: wszystkie powiadomienia Joanny i ich podział na przestrzenie.
    const before = { all: 0, riding: 0, teaching: 0 };

    await test.step("konto z jedną przestrzenią: lista bez filtra i bez plakietek", async () => {
      await openNotifications(riderPage);
      await expect(bell(riderPage)).toHaveAccessibleName("Powiadomienia");
      await expectSingleSpaceList(riderPage);
    });

    await test.step("konto instruktorki ma dwie przestrzenie: plakietka przy każdym powiadomieniu, filtr z liczbami", async () => {
      await signIn(page, INSTRUCTOR_EMAIL, RIDING_HOME);
      await openNotifications(page);
      await expect(bell(page)).toHaveAccessibleName("Powiadomienia");
      await expect(spaceSwitcher(page)).toBeVisible();

      before.all = await notifications(page).count();
      before.riding = await badged(page, "Jeżdżę").count();
      before.teaching = await badged(page, "Uczę").count();
      expect(before.riding + before.teaching, "każde powiadomienie ma plakietkę jednej przestrzeni").toBe(before.all);

      await expect(filterOption(page, "Wszystkie", before.all)).toHaveAttribute("aria-current", "page");
      await expect(filterOption(page, "Jeżdżę", before.riding)).toBeVisible();
      await expect(filterOption(page, "Uczę", before.teaching)).toBeVisible();
    });

    await test.step("zapis na slot konta — dzwonek w „Jeżdżę” liczy powiadomienie z „Uczę”", async () => {
      await openStable(riderPage, STABLE_NAME, bothSpacesDay());
      await bookButton(riderPage, OWN_HOUR, INSTRUCTOR_NAME).click();
      await riderPage.waitForURL(/sukces=1/);
      state.slotBooked = true;

      await page.goto("/jezdziec");
      await expect(spaceTabs(page, "Jeżdżę")).toBeVisible();
      await expect(bell(page)).toHaveAccessibleName("Powiadomienia (1 nieprzeczytane)");
    });

    await test.step("własny zapis konta: ośrodek go przyjmuje i odwołuje — dzwonek ma trzy nowe z obu przestrzeni", async () => {
      await openStable(page, STABLE_NAME, bothSpacesDay());
      await bookButton(page, RIDING_HOUR, RIDING_INSTRUCTOR).click();
      await page.waitForURL(/sukces=1/);
      state.ownBooked = true;

      await acceptPendingBooking(stablePage, {
        hour: RIDING_HOUR,
        instructor: RIDING_INSTRUCTOR,
        rider: INSTRUCTOR_NAME,
      });
      await stablePage.goto(`/osrodek/zapisy?dzien=${bothSpacesDay()}`);
      const row = dayBookingRow(stablePage, "Aktywne", RIDING_HOUR, RIDING_INSTRUCTOR).filter({
        hasText: INSTRUCTOR_NAME,
      });
      await row.getByText("Odwołaj zapis", { exact: true }).click();
      await row.getByRole("button", { name: "Potwierdź odwołanie" }).click();
      await stablePage.waitForURL(/sukces=odwolanie/);
      state.ownBooked = false;

      await page.goto("/jezdziec");
      await expect(bell(page)).toHaveAccessibleName("Powiadomienia (3 nieprzeczytane)");
    });

    await test.step("jedna lista: nowe z obu przestrzeni, każde z plakietką, filtr z liczbami", async () => {
      await openNotifications(page);
      await expect(bell(page)).toHaveAccessibleName("Powiadomienia");

      await expect(filterOption(page, "Wszystkie", before.all + 3)).toHaveAttribute("aria-current", "page");
      await expect(filterOption(page, "Jeżdżę", before.riding + 2)).toBeVisible();
      await expect(filterOption(page, "Uczę", before.teaching + 1)).toBeVisible();
      await expect(notifications(page)).toHaveCount(before.all + 3);

      const fresh = newNotifications(page);
      await expect(fresh).toHaveCount(3);
      await expect(fresh.nth(0)).toContainText("Ośrodek odwołał Twój zapis");
      await expect(fresh.nth(0)).toContainText(STABLE_NAME);
      await expect(fresh.nth(0).getByText("Jeżdżę", { exact: true })).toBeVisible();
      await expect(fresh.nth(1)).toContainText("Ośrodek przyjął Twój zapis");
      await expect(fresh.nth(1).getByText("Jeżdżę", { exact: true })).toBeVisible();
      await expect(fresh.nth(2)).toContainText("Nowy zapis czeka na przyjęcie");
      await expect(fresh.nth(2)).toContainText(RIDER_B_NAME);
      await expect(fresh.nth(2).getByText("Uczę", { exact: true })).toBeVisible();
    });

    await test.step("filtr „Uczę”: zapis na swój slot prowadzi do „Zapisów do przyjęcia” w „Uczę”", async () => {
      await filterOption(page, "Uczę", before.teaching + 1).click();
      await page.waitForURL(/\/powiadomienia\?filtr=ucze&widziane=/);
      await expect(filterOption(page, "Uczę", before.teaching + 1)).toHaveAttribute("aria-current", "page");
      // Otwarcie strony zapisało datę ostatniego otwarcia, ale wybór filtra to ta sama wizyta: nowy zapis na swój
      // slot dalej stoi w „Nowych”.
      await expect(newNotifications(page)).toHaveCount(1);
      await expect(newNotifications(page).first()).toContainText("Nowy zapis czeka na przyjęcie");
      await expect(filterOption(page, "Wszystkie", before.all + 3)).not.toHaveAttribute("aria-current");

      await expect(notifications(page)).toHaveCount(before.teaching + 1);
      const item = notifications(page).first();
      await expect(item).toContainText("Nowy zapis czeka na przyjęcie");
      await expect(item).toContainText(RIDER_B_NAME);
      await expect(item).toContainText(`${String(OWN_HOUR)}:00`);

      await item.getByRole("link").click();
      await page.waitForURL(new RegExp(`${INSTRUCTOR_PENDING_BOOKINGS_ROUTE}$`));
      await expect(spaceTabs(page, "Uczę")).toBeVisible();
      await expect(pendingBookingRow(page, OWN_HOUR, INSTRUCTOR_NAME, RIDER_B_NAME)).toBeVisible();
    });

    await test.step("filtr „Jeżdżę”: zapis odwołany przez ośrodek otwiera się w „Historii” „Moich zapisów”", async () => {
      await openNotifications(page);
      await filterOption(page, "Jeżdżę", before.riding + 2).click();
      await page.waitForURL(/\/powiadomienia\?filtr=jezdze&widziane=/);
      // Nowa wizyta (strona otwarta od nowa): to, co było nowe przy poprzedniej, jest już przeczytane.
      await expect(newNotifications(page)).toHaveCount(0);
      await expect(notifications(page)).toHaveCount(before.riding + 2);
      await expect(notifications(page).getByText("Uczę", { exact: true })).toHaveCount(0);

      const item = notifications(page).first();
      await expect(item).toContainText("Ośrodek odwołał Twój zapis");
      await expect(item).toContainText(`${String(RIDING_HOUR)}:00`);

      await item.getByRole("link").click();
      await page.waitForURL(/\/jezdziec\/zapisy\?zapis=\d+#zapis-\d+$/);
      await expect(spaceTabs(page, "Jeżdżę")).toBeVisible();
      // „Moje zapisy” otwierają się zwykle na „Nadchodzących”; zapis z powiadomienia stoi w „Historii”.
      await expect(page.getByRole("radio", { name: /^Historia/ })).toBeChecked();
      // Wiersz po kotwicy z adresu, nie po treści: konto z seeda ma w historii zapisy wcześniejszych przebiegów.
      const row = page.locator(`[id="${new URL(page.url()).hash.slice(1)}"]`);
      await expect(row).toBeVisible();
      await expect(row).toBeInViewport();
      await expect(row).toContainText("przez ośrodek");
      await expect(row).toContainText(STABLE_NAME);
      await expect(row).toContainText(RIDING_INSTRUCTOR);
      await expect(row).toContainText(`${String(RIDING_HOUR)}:00`);
    });

    await test.step("konto traci „Uczę” — znikają powiadomienia tej przestrzeni, filtr i plakietki", async () => {
      await setInstructorActive(stablePage, INSTRUCTOR_NAME, false);
      state.deactivated = true;

      await openNotifications(page);
      await expectSingleSpaceList(page);
      await expect(notifications(page)).toHaveCount(before.riding + 2);
      await expect(notifications(page).filter({ hasText: "Nowy zapis czeka na przyjęcie" })).toHaveCount(0);
    });
  } catch (error: unknown) {
    failure = asError(error);
  }

  const cleanups: [boolean, () => Promise<void>][] = [
    [state.deactivated, () => setInstructorActive(stablePage, INSTRUCTOR_NAME, true)],
    [
      state.slotBooked,
      async () => {
        await riderPage.goto("/jezdziec/zapisy");
        await upcomingRow(riderPage, STABLE_NAME, INSTRUCTOR_NAME)
          .filter({ hasText: `${String(OWN_HOUR)}:00` })
          .getByRole("button", { name: "Odwołaj" })
          .click();
        await riderPage.waitForURL(/sukces=1/);
      },
    ],
    [
      state.ownBooked,
      async () => {
        await page.goto("/jezdziec/zapisy");
        await upcomingRow(page, STABLE_NAME, RIDING_INSTRUCTOR).getByRole("button", { name: "Odwołaj" }).click();
        await page.waitForURL(/sukces=1/);
      },
    ],
  ];
  for (const [needed, cleanup] of cleanups) {
    if (!needed) continue;
    try {
      await cleanup();
    } catch (cleanupError: unknown) {
      test.info().annotations.push({ type: "cleanup-failed", description: String(cleanupError) });
      failure ??= asError(cleanupError);
    }
  }

  await riderContext.close();
  await stableContext.close();

  if (failure !== undefined) {
    throw failure;
  }
});
