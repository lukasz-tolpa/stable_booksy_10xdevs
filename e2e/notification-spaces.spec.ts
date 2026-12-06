import { expect, test, type Page } from "@playwright/test";
import {
  INSTRUCTOR_PENDING_BOOKINGS_ROUTE,
  RIDER_A_NAME,
  RIDER_A_STATE,
  RIDER_B_NAME,
  RIDER_B_STATE,
  STABLE_NAME,
  STABLE_STATE,
  acceptPendingBooking,
  asError,
  bookButton,
  dayBookingRow,
  openStable,
  pendingBookingRow,
  runSql,
  seedDay,
  spaceSwitcher,
  spaceTabs,
  upcomingRow,
} from "./helpers";

/**
 * Spec #162, AC #166: powiadomienia według rodzaju, nie konta. Wyrocznia: konto, które i jeździ, i uczy, ma jeden
 * dzwonek z liczbą nowych z obu przestrzeni i jedną listę — przy każdym powiadomieniu plakietka przestrzeni, nad
 * listą filtr „Wszystkie | Jeżdżę | Uczę” z liczbami. Powiadomienie o zapisie na swój slot prowadzi do „Zapisów do
 * przyjęcia” w „Uczę”, powiadomienie o własnym zapisie — do tego zapisu w „Moich zapisach”, także gdy stoi
 * w „Historii” (zapis odwołany przez ośrodek). Konto z jedną przestrzenią plakietek ani filtra nie widzi, a po
 * utracie powiązania z instruktorem znikają powiadomienia „Uczę”.
 *
 * Konto po obu stronach: jeździec A powiązany jako superuser z Tomaszem Lisem ze Stajni Nad Rzeką — przed #168
 * aplikacja nie ma drogi, którą konto osoby zostaje instruktorem. Powiązanie żyje tylko w tym scenariuszu.
 *
 * Sloty: Tomasz Lis o 9:00 w Stajni Nad Rzeką (jeździec B zapisuje się na slot A — zapis zostaje oczekujący)
 * i Joanna Wrona o 15:00 w Stadninie Pod Dębem (własny zapis A: ośrodek go przyjmuje i odwołuje) — ten sam slot co
 * scenariusze przyjęcia i powiadomień, które po sobie sprzątają.
 *
 * Liczby są dokładne: A otwiera „Powiadomienia” na starcie (dzwonek od zera), a lista liczy się względem tego, co
 * A miał przed scenariuszem.
 *
 * Sprzątanie: B odwołuje swój zapis, A — swój, jeśli ośrodek nie zdążył go odwołać, a Tomasz wraca do konta sprzed
 * scenariusza (konto instruktora z zaproszenia e2e albo żadne); błąd sprzątania nigdy nie przykrywa błędu scenariusza.
 */
test.use({ storageState: RIDER_A_STATE });

const TEACHING_STABLE = "Stajnia Nad Rzeką";
const OWN_INSTRUCTOR = "Tomasz Lis";
const OWN_HOUR = 9;
const RIDING_INSTRUCTOR = "Joanna Wrona";
const RIDING_HOUR = 15;
const NOTIFICATIONS_ROUTE = "/powiadomienia";

/** Warunek wskazujący Tomasza: instruktor `i` w ośrodku `s`. */
const OWN_INSTRUCTOR_ROW = `s.id = i.stable_id and s.name = '${TEACHING_STABLE}' and i.name = '${OWN_INSTRUCTOR}'`;

/**
 * Konto, do którego Tomasz wraca po scenariuszu: konto instruktora z `instructor-invitation-signup.spec.ts`,
 * jeśli akurat je ma, inaczej żadne (powiązanie z kontem jeźdźca po przerwanym uruchomieniu nie wraca).
 */
function accountToRestore(): string {
  return runSql(
    `select coalesce((select u.id::text from auth.users u
                      where u.id = i.account_id and u.email like 'e2e-instructor-%@example.com'), '')
     from public.instructors i, public.stables s
     where ${OWN_INSTRUCTOR_ROW};`,
    "odczytać konta instruktora",
    ["-At"],
  ).trim();
}

/** Powiązanie Tomasza z kontem — `accountSql` to wyrażenie SQL dające id konta albo `null`. */
function linkOwnInstructor(accountSql: string): void {
  runSql(
    `update public.instructors i set account_id = ${accountSql} from public.stables s where ${OWN_INSTRUCTOR_ROW};`,
    "zmienić konta instruktora",
  );
}

function isLinkedTo(email: string): boolean {
  return (
    runSql(
      `select count(*) from public.instructors i, public.stables s, auth.users u
       where ${OWN_INSTRUCTOR_ROW} and u.id = i.account_id and u.email = '${email}';`,
      "odczytać powiązania instruktora",
      ["-At"],
    ).trim() === "1"
  );
}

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

/** Adres konta z menu „Konto” w górnym pasku — po nim scenariusz znajduje konto w bazie. */
async function accountEmail(page: Page): Promise<string> {
  await page.getByLabel("Konto", { exact: true }).click();
  const email = (await page.getByText(/^e2e-rider-a-\d+@example\.com$/).textContent())?.trim() ?? "";
  expect(email, "adres konta jeźdźca A w menu „Konto”").toMatch(/^e2e-rider-a-\d+@example\.com$/);
  return email;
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
  const state = { linked: false, ownBooked: false, slotBooked: false, restore: "" };
  let failure: Error | undefined;

  try {
    let before = 0;

    await test.step("konto z jedną przestrzenią: lista bez filtra i bez plakietek", async () => {
      await openNotifications(page);
      await expect(bell(page)).toHaveAccessibleName("Powiadomienia");
      await expect(spaceSwitcher(page)).toHaveCount(0);
      await expect(spaceFilter(page)).toHaveCount(0);
      await expect(page.getByRole("main").getByText("Jeżdżę", { exact: true })).toHaveCount(0);
      before = await notifications(page).count();
    });

    await test.step("konto zostaje instruktorem — ma dwie przestrzenie i filtr z liczbami", async () => {
      const email = await accountEmail(page);
      state.restore = accountToRestore();
      state.linked = true;
      linkOwnInstructor(`(select u.id from auth.users u where u.email = '${email}')`);
      expect(isLinkedTo(email), "konto A powiązane z instruktorem").toBe(true);

      await openNotifications(page);
      await expect(spaceSwitcher(page)).toBeVisible();
      await expect(filterOption(page, "Wszystkie", before)).toHaveAttribute("aria-current", "page");
      await expect(filterOption(page, "Jeżdżę", before)).toBeVisible();
      await expect(filterOption(page, "Uczę", 0)).toBeVisible();
    });

    await test.step("zapis na slot konta — dzwonek w „Jeżdżę” liczy powiadomienie z „Uczę”", async () => {
      await openStable(riderPage, TEACHING_STABLE);
      await bookButton(riderPage, OWN_HOUR, OWN_INSTRUCTOR).click();
      await riderPage.waitForURL(/sukces=1/);
      state.slotBooked = true;

      await page.goto("/jezdziec");
      await expect(spaceTabs(page, "Jeżdżę")).toBeVisible();
      await expect(bell(page)).toHaveAccessibleName("Powiadomienia (1 nieprzeczytane)");
    });

    await test.step("własny zapis konta: ośrodek go przyjmuje i odwołuje — dzwonek ma trzy nowe z obu przestrzeni", async () => {
      await openStable(page, STABLE_NAME);
      await bookButton(page, RIDING_HOUR, RIDING_INSTRUCTOR).click();
      await page.waitForURL(/sukces=1/);
      state.ownBooked = true;

      await acceptPendingBooking(stablePage, {
        hour: RIDING_HOUR,
        instructor: RIDING_INSTRUCTOR,
        rider: RIDER_A_NAME,
      });
      await stablePage.goto(`/osrodek/zapisy?dzien=${seedDay()}`);
      const row = dayBookingRow(stablePage, "Aktywne", RIDING_HOUR, RIDING_INSTRUCTOR).filter({
        hasText: RIDER_A_NAME,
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

      await expect(filterOption(page, "Wszystkie", before + 3)).toHaveAttribute("aria-current", "page");
      await expect(filterOption(page, "Jeżdżę", before + 2)).toBeVisible();
      await expect(filterOption(page, "Uczę", 1)).toBeVisible();
      await expect(notifications(page)).toHaveCount(before + 3);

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
      await filterOption(page, "Uczę", 1).click();
      await page.waitForURL(/\/powiadomienia\?filtr=ucze$/);
      await expect(filterOption(page, "Uczę", 1)).toHaveAttribute("aria-current", "page");
      await expect(filterOption(page, "Wszystkie", before + 3)).not.toHaveAttribute("aria-current");

      await expect(notifications(page)).toHaveCount(1);
      const item = notifications(page).first();
      await expect(item).toContainText("Nowy zapis czeka na przyjęcie");
      await expect(item).toContainText(RIDER_B_NAME);
      await expect(item).toContainText(`${String(OWN_HOUR)}:00`);

      await item.getByRole("link").click();
      await page.waitForURL(new RegExp(`${INSTRUCTOR_PENDING_BOOKINGS_ROUTE}$`));
      await expect(spaceTabs(page, "Uczę")).toBeVisible();
      await expect(pendingBookingRow(page, OWN_HOUR, OWN_INSTRUCTOR, RIDER_B_NAME)).toBeVisible();
    });

    await test.step("filtr „Jeżdżę”: zapis odwołany przez ośrodek otwiera się w „Historii” „Moich zapisów”", async () => {
      await openNotifications(page);
      await filterOption(page, "Jeżdżę", before + 2).click();
      await page.waitForURL(/\/powiadomienia\?filtr=jezdze$/);
      await expect(notifications(page)).toHaveCount(before + 2);
      await expect(notifications(page).getByText("Uczę", { exact: true })).toHaveCount(0);

      const item = notifications(page).first();
      await expect(item).toContainText("Ośrodek odwołał Twój zapis");
      await expect(item).toContainText(`${String(RIDING_HOUR)}:00`);

      await item.getByRole("link").click();
      await page.waitForURL(/\/jezdziec\/zapisy\?zapis=\d+#zapis-\d+$/);
      await expect(spaceTabs(page, "Jeżdżę")).toBeVisible();
      // „Moje zapisy” otwierają się zwykle na „Nadchodzących”; zapis z powiadomienia stoi w „Historii”.
      await expect(page.getByRole("radio", { name: /^Historia/ })).toBeChecked();
      const row = page
        .getByRole("listitem")
        .filter({ hasText: "przez ośrodek" })
        .filter({ hasText: STABLE_NAME })
        .filter({ hasText: `${String(RIDING_HOUR)}:00` });
      await expect(row).toBeVisible();
      await expect(row).toBeInViewport();
      await expect(row).toHaveAttribute("id", new URL(page.url()).hash.slice(1));
    });

    await test.step("konto traci powiązanie — znikają powiadomienia „Uczę”, filtr i plakietki", async () => {
      linkOwnInstructor(state.restore === "" ? "null" : `'${state.restore}'`);
      state.linked = false;

      await openNotifications(page);
      await expect(spaceSwitcher(page)).toHaveCount(0);
      await expect(spaceFilter(page)).toHaveCount(0);
      await expect(notifications(page)).toHaveCount(before + 2);
      await expect(notifications(page).filter({ hasText: "Nowy zapis czeka na przyjęcie" })).toHaveCount(0);
      await expect(page.getByRole("main").getByText("Jeżdżę", { exact: true })).toHaveCount(0);
    });
  } catch (error: unknown) {
    failure = asError(error);
  }

  const cleanups: [boolean, () => Promise<void>][] = [
    [
      state.slotBooked,
      async () => {
        await riderPage.goto("/jezdziec/zapisy");
        await upcomingRow(riderPage, TEACHING_STABLE, OWN_INSTRUCTOR).getByRole("button", { name: "Odwołaj" }).click();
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
    [
      state.linked,
      () => {
        linkOwnInstructor(state.restore === "" ? "null" : `'${state.restore}'`);
        return Promise.resolve();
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
