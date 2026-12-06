import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  INSTRUCTOR_EMAIL,
  INSTRUCTOR_NAME,
  RIDING_HOME,
  STABLE_NAME,
  STABLE_STATE,
  asError,
  bookButton,
  bothSpacesDay,
  hourSection,
  instructorCard,
  openStable,
  setInstructorActive,
  signIn,
  signInToTeaching,
  signOutFromFrame,
  slotItem,
  spaceSwitcher,
  spaceTabs,
  switchSpace,
  upcomingRow,
} from "./helpers";

/**
 * Dezaktywacja instruktora z kontem bez ekranu „Konto nieaktywne” (#170, spec #162, ADR-0007; wcześniej #73, #168):
 * właściciel z seeda dezaktywuje Joannę Wronę na stronie Instruktorzy. Jej konto jest kontem osoby, więc traci
 * tylko „Uczę”. Wyrocznia: choć ostatnio używała „Uczę”, po zalogowaniu trafia na Start w „Jeżdżę” — bez
 * przełącznika przestrzeni, z jednym zdaniem, które nazywa ośrodek i instruktora tak, jak są zapisani; adresy
 * „Uczę”, ośrodka i dawnego ekranu prowadzą na Start; konto dalej zapisuje się na jazdę. Ponowna aktywacja
 * przywraca przełącznik i „Moje sloty” bez nowego zaproszenia, zdanie znika, a uprawnienie do układania grafiku,
 * które miała przed dezaktywacją, nie wraca. Dowodem są strony wyrenderowane z bazy, nie banery sukcesu.
 *
 * Slot jazdy: Karol Jasny o 8:00 w dniu `current_date + 4` (seed, blok #168) — ten sam, którego używa
 * `instructor-both-spaces.spec.ts`; każdy scenariusz odwołuje to, co na nim założył.
 *
 * Sprzątanie przywraca stan seeda także po błędzie: właściciel aktywuje Joannę, gdy mogła zostać nieaktywna,
 * i wyłącza „Układa grafik”, gdy mógł zostać włączony; Joanna odwołuje swój zapis. Błąd sprzątania nigdy nie
 * przykrywa błędu scenariusza. Przerwany przebieg zostawia Joannę nieaktywną — naprawa: `npx supabase db reset`.
 */
const INSTRUCTORS = "/osrodek/instruktorzy";
const INSTRUCTOR_SCHEDULE = "/instruktor/grafik";
const OTHER_INSTRUCTOR = "Karol Jasny";
const RIDE_HOUR = 8;
const NOTICE = `Ośrodek ${STABLE_NAME} dezaktywował instruktora, z którym było powiązane Twoje konto (${INSTRUCTOR_NAME}). Konto działa dalej — do jazd.`;
// Przekierowania sprawdza `toHaveURL` (limit asercji), nie `waitForURL` (limit całego testu):
// przy złym przekierowaniu scenariusz pada od razu z adresem w komunikacie, a sprzątanie zdąży
// aktywować Joannę z powrotem.
const START_URL = /\/jezdziec$/;
const MY_SLOTS_URL = /\/instruktor$/;

/** Przełącznik „Układa grafik” na karcie instruktorki — ma go tylko aktywny instruktor z kontem. */
function permissionSwitch(owner: Page): Locator {
  return instructorCard(owner, INSTRUCTOR_NAME).getByRole("switch", {
    name: `Układa grafik — ${INSTRUCTOR_NAME}`,
    exact: true,
  });
}

async function togglePermission(owner: Page): Promise<void> {
  await permissionSwitch(owner).click();
  await expect(owner).toHaveURL((url) => url.pathname === INSTRUCTORS);
}

/** Zakładka „Grafik” w „Uczę” — tylko u instruktora z uprawnieniem do układania grafiku. */
function scheduleTab(page: Page): Locator {
  return spaceTabs(page, "Uczę").getByRole("link", { name: "Grafik", exact: true });
}

function notice(page: Page): Locator {
  return page.getByText(NOTICE, { exact: true });
}

async function expectStart(page: Page): Promise<void> {
  await expect(page).toHaveURL(START_URL);
  await expect(spaceTabs(page, "Jeżdżę").getByRole("link", { name: "Start i ośrodki", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("heading", { level: 1, name: "Konto nieaktywne" })).toHaveCount(0);
}

test("zdezaktywowany instruktor jeździ dalej ze zdaniem na Starcie, a ponowna aktywacja przywraca mu „Uczę” bez uprawnienia do grafiku", async ({
  page,
  browser,
}) => {
  // Cztery logowania i dwie osoby w jednym scenariuszu — domyślny limit testu jest na to za krótki.
  test.slow();
  const ownerContext = await browser.newContext({ storageState: STABLE_STATE });
  const owner = await ownerContext.newPage();
  // Obiekt, nie `let`: przypisanie wewnątrz callbacka `test.step` jest niewidoczne dla analizy
  // przepływu TS, która zwęziłaby zmienną do `false`.
  const state = { mayBeGranted: false, deactivated: false, booked: false };
  let failure: Error | undefined;

  try {
    await test.step("przed dezaktywacją instruktorka układa grafik i ostatnio używa „Uczę”", async () => {
      await owner.goto(INSTRUCTORS);
      await expect(permissionSwitch(owner)).toHaveAttribute("aria-checked", "false");
      state.mayBeGranted = true;
      await togglePermission(owner);
      await expect(permissionSwitch(owner)).toHaveAttribute("aria-checked", "true");

      await signInToTeaching(page, INSTRUCTOR_EMAIL);
      await expect(page.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
      await expect(scheduleTab(page)).toBeVisible();
      await expect(notice(page)).toHaveCount(0);
      // Wylogowanie zostawia zapamiętaną przestrzeń: następne logowanie aktywnej instruktorki prowadziłoby
      // do „Uczę” (dowodzi tego `instructor-both-spaces.spec.ts`).
      await signOutFromFrame(page);
    });

    await test.step("właściciel dezaktywuje instruktorkę z kontem", async () => {
      await setInstructorActive(owner, INSTRUCTOR_NAME, false);
      state.deactivated = true;
      await expect(instructorCard(owner, INSTRUCTOR_NAME).getByText("Z kontem", { exact: true })).toBeVisible();
    });

    await test.step("mimo zapamiętanej „Uczę” logowanie prowadzi na Start w „Jeżdżę”, bez przełącznika, ze zdaniem o dezaktywacji", async () => {
      await signIn(page, INSTRUCTOR_EMAIL, RIDING_HOME);
      await expectStart(page);
      await expect(page.getByRole("heading", { level: 1, name: "Cześć, Joanna." })).toBeVisible();
      // Konto ma już tylko „Jeżdżę” — rama nie pokazuje przełącznika ani zakładek „Uczę”.
      await expect(spaceSwitcher(page)).toHaveCount(0);
      await expect(spaceTabs(page, "Uczę")).toHaveCount(0);
      // Jedno zdanie: nazwa ośrodka i nazwa instruktora tak, jak są zapisane — bez odmiany.
      await expect(notice(page)).toBeVisible();
    });

    await test.step("adresy „Uczę”, ośrodka i dawnego ekranu „Konto nieaktywne” prowadzą na Start", async () => {
      for (const path of [
        "/instruktor",
        "/instruktor/zapisy-do-przyjecia",
        INSTRUCTOR_SCHEDULE,
        "/instruktor/konto-nieaktywne",
        "/osrodek",
        "/osrodek/nowa-stadnina",
        "/dashboard",
      ]) {
        await page.goto(path);
        await expectStart(page);
      }
      await expect(notice(page)).toBeVisible();
    });

    await test.step("konto działa dalej do jazd: zapisuje się u innego instruktora i zapis czeka na przyjęcie", async () => {
      await openStable(page, STABLE_NAME, bothSpacesDay());
      await expect(slotItem(page, RIDE_HOUR, OTHER_INSTRUCTOR)).toContainText("1 z 1 wolne");
      await bookButton(page, RIDE_HOUR, OTHER_INSTRUCTOR).click();
      await page.waitForURL(/sukces=1/);
      state.booked = true;

      await page.reload();
      await expect(
        slotItem(page, RIDE_HOUR, OTHER_INSTRUCTOR).getByText("Czekasz na przyjęcie", { exact: true }),
      ).toBeVisible();

      await page.goto("/jezdziec/zapisy");
      const row = upcomingRow(page, STABLE_NAME, OTHER_INSTRUCTOR);
      await expect(row).toContainText(`${String(RIDE_HOUR)}:00`);
      await expect(row.getByText("Czeka na przyjęcie", { exact: true })).toBeVisible();

      await signOutFromFrame(page);
      await page.goto("/instruktor");
      await expect(page).toHaveURL(/\/auth\/signin$/);
    });

    await test.step("ponowna aktywacja przywraca przełącznik i „Moje sloty” bez nowego zaproszenia, zdanie znika", async () => {
      await setInstructorActive(owner, INSTRUCTOR_NAME, true);
      state.deactivated = false;
      await expect(instructorCard(owner, INSTRUCTOR_NAME).getByText("Z kontem", { exact: true })).toBeVisible();

      // Ostatnio używana była „Jeżdżę” — konto wraca na Start, a przełącznik znów prowadzi do „Uczę”.
      await signIn(page, INSTRUCTOR_EMAIL, RIDING_HOME);
      await expect(page.getByRole("heading", { level: 1, name: "Cześć, Joanna." })).toBeVisible();
      await expect(spaceSwitcher(page).getByRole("link")).toHaveText(["Jeżdżę", "Uczę"]);
      await expect(notice(page)).toHaveCount(0);

      await switchSpace(page, "Uczę");
      await expect(page).toHaveURL(MY_SLOTS_URL);
      await expect(page.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
      await expect(hourSection(page, 11).getByText("zajęte 1 z 1", { exact: true })).toBeVisible();
    });

    await test.step("uprawnienie do układania grafiku nie wraca: bez zakładki „Grafik”, przełącznik właściciela wyłączony", async () => {
      await expect(scheduleTab(page)).toHaveCount(0);
      await page.goto(INSTRUCTOR_SCHEDULE);
      await expect(page).toHaveURL(MY_SLOTS_URL);

      await owner.goto(INSTRUCTORS);
      await expect(permissionSwitch(owner)).toHaveAttribute("aria-checked", "false");
      state.mayBeGranted = false;
    });

    await test.step("dawny adres ekranu „Konto nieaktywne” prowadzi na Start także po aktywacji", async () => {
      await page.goto("/instruktor/konto-nieaktywne");
      await expectStart(page);
      await expect(notice(page)).toHaveCount(0);
    });
  } catch (error: unknown) {
    failure = asError(error);
  }

  // Najpierw właściciel: aktywna Joanna z wyłączonym „Układa grafik”, potem jej własny zapis.
  if (state.deactivated || state.mayBeGranted) {
    try {
      await owner.goto(INSTRUCTORS);
      if (
        (await instructorCard(owner, INSTRUCTOR_NAME).getByRole("button", { name: "Aktywuj", exact: true }).count()) > 0
      ) {
        await setInstructorActive(owner, INSTRUCTOR_NAME, true);
      }
      if ((await permissionSwitch(owner).getAttribute("aria-checked")) === "true") {
        await togglePermission(owner);
      }
    } catch (cleanupError: unknown) {
      test.info().annotations.push({ type: "cleanup-failed", description: String(cleanupError) });
      failure ??= asError(cleanupError);
    }
  }

  if (state.booked) {
    try {
      await page.goto("/jezdziec/zapisy");
      if (new URL(page.url()).pathname !== "/jezdziec/zapisy") {
        // Scenariusz padł po wylogowaniu — sesja wraca formularzem, potem jeszcze raz „Moje zapisy”.
        await signInToTeaching(page, INSTRUCTOR_EMAIL);
        await page.goto("/jezdziec/zapisy");
      }
      await upcomingRow(page, STABLE_NAME, OTHER_INSTRUCTOR).getByRole("button", { name: "Odwołaj" }).click();
      await page.waitForURL(/sukces=1/);
      await expect(page.getByText("Zapis został odwołany.")).toBeVisible();
    } catch (cleanupError: unknown) {
      test.info().annotations.push({ type: "cleanup-failed", description: String(cleanupError) });
      failure ??= asError(cleanupError);
    }
  }

  await ownerContext.close().catch((closeError: unknown) => {
    failure ??= asError(closeError);
  });

  if (failure !== undefined) {
    throw failure;
  }
});
