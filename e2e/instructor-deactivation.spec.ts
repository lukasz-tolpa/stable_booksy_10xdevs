import { expect, test, type Page } from "@playwright/test";
import {
  INSTRUCTOR_EMAIL,
  RIDING_HOME,
  STABLE_STATE,
  asError,
  hourSection,
  signIn,
  signOutFromFrame,
  spaceSwitcher,
  spaceTabs,
  switchSpace,
} from "./helpers";

/**
 * Dezaktywacja instruktora z kontem (#73, #168; US 13, 14, 30): właściciel z seeda dezaktywuje
 * Joannę Wronę na stronie Instruktorzy. Jej konto jest kontem osoby, więc dezaktywacja odbiera mu tylko
 * „Uczę”: po zalogowaniu Joanna trafia na Start w „Jeżdżę” — nie na ekran „Konto nieaktywne” — bez
 * przełącznika przestrzeni, a adresy „Uczę” i ośrodka odsyłają ją na Start. Ponowna aktywacja
 * przywraca jej „Uczę” z „Moimi slotami” bez nowego zaproszenia.
 *
 * Sprzątanie: właściciel aktywuje Joannę z powrotem tylko wtedy, gdy na pewno ją zdezaktywował
 * (`deactivated`), a błąd samego sprzątania nigdy nie przykrywa błędu scenariusza. Przerwany
 * przebieg zostawia Joannę nieaktywną — `instructor-slots.spec.ts` idzie wtedy na czerwono,
 * naprawa: `npx supabase db reset`.
 */
const INSTRUCTOR = "Joanna Wrona";
const INACTIVE_HEADING = "Konto nieaktywne";
// Przekierowania sprawdza `toHaveURL` (limit asercji), nie `waitForURL` (limit całego testu):
// przy złym przekierowaniu scenariusz pada od razu z adresem w komunikacie, a `finally` zdąży
// aktywować Joannę z powrotem.
const START_URL = /\/jezdziec$/;
const MY_SLOTS_URL = /\/instruktor$/;

function instructorCard(page: Page) {
  return page.getByRole("article").filter({ has: page.getByRole("heading", { name: INSTRUCTOR, exact: true }) });
}

async function setActive(owner: Page, active: boolean): Promise<void> {
  await owner.goto("/osrodek/instruktorzy");
  await instructorCard(owner)
    .getByRole("button", { name: active ? "Aktywuj" : "Dezaktywuj", exact: true })
    .click();
  await owner.waitForURL("**/osrodek/instruktorzy");
  await expect(
    instructorCard(owner).getByRole("button", { name: active ? "Dezaktywuj" : "Aktywuj", exact: true }),
  ).toBeVisible();
}

async function expectStart(page: Page): Promise<void> {
  await expect(page).toHaveURL(START_URL);
  await expect(spaceTabs(page, "Jeżdżę").getByRole("link", { name: "Start i ośrodki", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("heading", { level: 1, name: INACTIVE_HEADING })).toHaveCount(0);
}

test("zdezaktywowany instruktor trafia na Start w „Jeżdżę”, a ponowna aktywacja przywraca mu „Uczę”", async ({
  page,
  browser,
}) => {
  const ownerContext = await browser.newContext({ storageState: STABLE_STATE });
  const owner = await ownerContext.newPage();
  // Obiekt, nie `let`: przypisanie wewnątrz callbacka `test.step` jest niewidoczne dla analizy
  // przepływu TS, która zwęziłaby zmienną do `false`.
  const state = { deactivated: false };
  let failure: Error | undefined;

  try {
    await test.step("właściciel dezaktywuje instruktorkę z kontem", async () => {
      await setActive(owner, false);
      state.deactivated = true;
      await expect(instructorCard(owner).getByText("Z kontem", { exact: true })).toBeVisible();
    });

    await test.step("po zalogowaniu instruktorka trafia na Start w „Jeżdżę”, bez przełącznika przestrzeni", async () => {
      await signIn(page, INSTRUCTOR_EMAIL, RIDING_HOME);
      await expectStart(page);
      await expect(page.getByRole("heading", { level: 1, name: "Cześć, Joanna." })).toBeVisible();
      // Konto ma już tylko „Jeżdżę” — rama nie pokazuje przełącznika ani zakładek „Uczę”.
      await expect(spaceSwitcher(page)).toHaveCount(0);
      await expect(spaceTabs(page, "Uczę")).toHaveCount(0);
    });

    await test.step("adresy „Uczę”, ośrodka i ekranu nieaktywnego konta prowadzą na Start", async () => {
      for (const path of [
        "/instruktor",
        "/instruktor/zapisy-do-przyjecia",
        "/instruktor/konto-nieaktywne",
        "/osrodek",
        "/osrodek/zapisy",
        "/osrodek/nowa-stadnina",
        "/dashboard",
      ]) {
        await page.goto(path);
        await expectStart(page);
      }
    });

    await test.step("jako jeździec widzi katalog ośrodków, a wylogowanie z menu konta kończy sesję", async () => {
      await expect(page.getByRole("heading", { level: 2, name: "Ośrodki", exact: true })).toBeVisible();
      await signOutFromFrame(page);
      await expect(page.getByRole("banner").getByRole("link", { name: "Zaloguj się" })).toBeVisible();

      await page.goto("/instruktor");
      await expect(page).toHaveURL(/\/auth\/signin$/);
    });

    await test.step("ponowna aktywacja przywraca „Uczę” z „Moimi slotami” bez nowego zaproszenia", async () => {
      await setActive(owner, true);
      state.deactivated = false;

      // Ostatnio używana była „Jeżdżę” — konto wraca na Start, a przełącznik znów prowadzi do „Uczę”.
      await signIn(page, INSTRUCTOR_EMAIL, RIDING_HOME);
      await switchSpace(page, "Uczę");
      await expect(page).toHaveURL(MY_SLOTS_URL);
      await expect(page.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
      await expect(hourSection(page, 11).getByText("zajęte 1 z 1", { exact: true })).toBeVisible();

      await page.goto("/instruktor/konto-nieaktywne");
      await expect(page).toHaveURL(MY_SLOTS_URL);
    });
  } catch (error) {
    failure = asError(error);
  } finally {
    if (state.deactivated) {
      try {
        await setActive(owner, true);
      } catch (cleanupError) {
        failure ??= asError(cleanupError);
      }
    }
    await ownerContext.close().catch((closeError: unknown) => {
      failure ??= asError(closeError);
    });
  }

  if (failure) {
    throw failure;
  }
});
