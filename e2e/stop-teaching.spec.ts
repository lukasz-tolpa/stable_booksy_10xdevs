import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  RIDING_HOME,
  asError,
  instructorCard,
  runSql,
  setInstructorActive,
  signIn,
  spaceSwitcher,
  spaceTabs,
  upcomingRow,
} from "./helpers";

/**
 * „Przestań uczyć w tym ośrodku” (#173, spec #162, ADR-0007): osoba sama odłącza konto od instruktora, bez
 * udziału właściciela. Konto: Wiktor Sowa z seeda (blok #173) — konto osoby powiązane z instruktorem Wiktor Sowa
 * w Stajni Nad Rzeką, pensjonariusz z koniem Wicher i zapisem na slot treningowy Ewy Rzeckiej za pięć dni.
 * Zarezerwowane dla tego pliku: odłączenia nic w aplikacji nie cofa.
 *
 * Wyrocznia: strony wyrenderowane z bazy. Menu konta prowadzi na stronę „Konto” z ramy konta osoby i z ramy
 * właściciela; karta „Uczysz” nazywa ośrodek i instruktora, ekran potwierdzenia — co znika i co zostaje. Po
 * odłączeniu konto ma tylko „Jeżdżę” (bez przełącznika, adresy „Uczę” prowadzą na Start), a zapis, koń
 * i podsumowanie zostają; właściciel widzi instruktora wśród nieaktywnych (#180), a „Aktywuj” daje odmowę — do
 * uczenia wraca się tylko z nowego zaproszenia. Drugi
 * scenariusz odłącza konto od instruktora zdezaktywowanego: zdanie o dezaktywacji na Starcie znika razem
 * z powiązaniem.
 *
 * Sprzątanie przywraca powiązanie i aktywność instruktora jako superuser (`runSql`) — w aplikacji do uczenia wraca
 * się tylko z nowego zaproszenia, a scenariusz ma dać się powtórzyć bez `db reset`.
 */
const OWNER_EMAIL = "osrodek.rzeka@example.com";
const OWNER_HOME = "/osrodek";
const EMAIL = "wiktor.sowa@example.com";
const NAME = "Wiktor Sowa";
const STABLE = "Stajnia Nad Rzeką";
const OWNER_INSTRUCTOR = "Ewa Rzecka";
const HORSE = "Wicher";
const START_URL = /\/jezdziec$/;
const DETACHED = `Konto nie jest już powiązane z instruktorem w ośrodku ${STABLE}. Instruktor ${NAME} jest tam teraz nieaktywny. Do uczenia wraca się tylko z nowego zaproszenia.`;
const ACTIVATION_REFUSED =
  "Nie można aktywować: ta osoba przestała uczyć w Twoim ośrodku. Do uczenia wraca z nowego zaproszenia.";
const DEACTIVATED = `Ośrodek ${STABLE} dezaktywował instruktora, z którym było powiązane Twoje konto (${NAME}). Konto działa dalej — do jazd i pensjonatu.`;

/** Przywraca stan seeda: instruktor Wiktor Sowa aktywny, powiązany z kontem Wiktora (odłączenie zdjęte). */
function relinkInstructor(): void {
  runSql(
    `update public.instructors i
        set account_id = '73737373-7373-7373-7373-737373737373', active = true, detached_at = null
       from public.stables s
      where s.id = i.stable_id and s.name = '${STABLE}' and i.name = '${NAME}';`,
    "przywrócić powiązania konta Wiktora Sowy z instruktorem",
  );
}

/** Menu konta we wspólnej ramie: „Konto” (summary) → link „Konto”. */
async function openAccountFromFrame(page: Page): Promise<void> {
  await page.getByLabel("Konto", { exact: true }).click();
  await page.getByRole("link", { name: "Konto", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/konto");
}

function teachingCard(page: Page): Locator {
  return page.getByRole("region", { name: "Uczysz", exact: true });
}

function stopButton(page: Page): Locator {
  return page.getByRole("link", { name: "Przestań uczyć w tym ośrodku", exact: true });
}

/**
 * Karta instruktora wśród nieaktywnych ośrodka (#180): ma „Aktywuj”, a „Aktywuj” kończy się odmową — osoba przestała
 * uczyć, więc wraca tylko z nowego zaproszenia.
 */
async function expectInactiveAndNotActivatable(owner: Page): Promise<void> {
  await owner.goto("/osrodek/instruktorzy");
  const card = instructorCard(owner, NAME);
  await expect(card.getByRole("button", { name: "Dezaktywuj", exact: true })).toHaveCount(0);
  await card.getByRole("button", { name: "Aktywuj", exact: true }).click();
  await owner.waitForURL(/\/osrodek\/instruktorzy\?error=/);
  await expect(owner.getByText(ACTIVATION_REFUSED, { exact: true })).toBeVisible();
  await expect(instructorCard(owner, NAME).getByRole("button", { name: "Aktywuj", exact: true })).toBeVisible();
}

/** Lista „Znika z konta” albo „Zostaje” na ekranie potwierdzenia. */
function confirmList(page: Page, heading: "Znika z konta" | "Zostaje"): Locator {
  // Lista tuż pod nagłówkiem kolumny — nie cała sekcja z obiema kolumnami.
  return page
    .getByRole("region", { name: "Co się zmieni", exact: true })
    .getByRole("heading", { name: heading, exact: true })
    .locator("xpath=following-sibling::ul[1]")
    .getByRole("listitem");
}

async function expectRidingOnly(page: Page): Promise<void> {
  await expect(page).toHaveURL(START_URL);
  await expect(spaceSwitcher(page)).toHaveCount(0);
  await expect(spaceTabs(page, "Uczę")).toHaveCount(0);
  await page.goto("/instruktor");
  await expect(page).toHaveURL(START_URL);
}

test.describe.configure({ mode: "serial" });

test("osoba przestaje uczyć w ośrodku: zostaje jej „Jeżdżę” z zapisem, koniem i podsumowaniem, a właściciel widzi instruktora wśród nieaktywnych", async ({
  page,
  browser,
}) => {
  test.slow();
  const ownerContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const state = { detached: false };
  let failure: Error | undefined;

  try {
    await test.step("właściciel: menu konta prowadzi na „Konto” z kartą „Prowadzisz ośrodek” bez przycisku", async () => {
      await signIn(owner, OWNER_EMAIL, OWNER_HOME);
      await owner.getByRole("link", { name: "Konto", exact: true }).click();
      await expect(owner).toHaveURL((url) => url.pathname === "/konto");
      await expect(owner.getByRole("heading", { level: 2, name: "Prowadzisz ośrodek" })).toBeVisible();
      await expect(owner.getByText(STABLE, { exact: true })).toBeVisible();
      await expect(teachingCard(owner)).toHaveCount(0);
      await expect(stopButton(owner)).toHaveCount(0);
    });

    await test.step("osoba po obu stronach: karta „Uczysz” nazywa ośrodek i instruktora", async () => {
      await signIn(page, EMAIL, RIDING_HOME);
      await expect(spaceSwitcher(page).getByRole("link")).toHaveText(["Jeżdżę", "Uczę"]);
      await openAccountFromFrame(page);
      await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
      await expect(teachingCard(page)).toContainText(`${STABLE} — instruktor ${NAME}.`);
      await expect(teachingCard(page)).not.toContainText("uprawnieniem do układania grafiku");
    });

    await test.step("przycisk otwiera potwierdzenie z listami „Znika z konta” i „Zostaje” oraz dopiskiem", async () => {
      await stopButton(page).click();
      await expect(page.getByRole("heading", { level: 1, name: `Przestać uczyć w ośrodku ${STABLE}?` })).toBeVisible();
      await expect(confirmList(page, "Znika z konta")).toHaveText([
        "przestrzeń Uczę: Moje sloty, Zapisy do przyjęcia, Podsumowanie miesiąca",
        "powiadomienia ośrodka o Twoich slotach",
      ]);
      await expect(confirmList(page, "Zostaje")).toHaveText([
        "konto i logowanie",
        "Twoje zapisy i jazdy",
        "konie w pensjonacie",
        "podsumowania i rozliczenia jazd",
      ]);
      await expect(
        page.getByText(
          `Instruktor ${NAME} zostaje w ośrodku jako nieaktywny — w ułożonych już dniach i przy dawnych zapisach; o zapisach na jego sloty decyduje ośrodek. Do uczenia wraca się tylko z nowego zaproszenia.`,
          { exact: true },
        ),
      ).toBeVisible();

      // „Anuluj” wraca na „Konto” bez zmian.
      await page.getByRole("link", { name: "Anuluj", exact: true }).click();
      await expect(teachingCard(page)).toBeVisible();
      await stopButton(page).click();
    });

    await test.step("po odłączeniu konto ma tylko „Jeżdżę”, ze zdaniem na Starcie", async () => {
      await page.getByRole("button", { name: "Przestań uczyć", exact: true }).click();
      state.detached = true;
      await expect(page).toHaveURL(START_URL);
      await expect(page.getByText(DETACHED, { exact: true })).toBeVisible();
      await expectRidingOnly(page);
      // Zdanie jest jednorazowe: kolejne wejście na Start go nie pokazuje.
      await expect(page.getByText(DETACHED, { exact: true })).toHaveCount(0);
    });

    await test.step("zapis, koń w pensjonacie i podsumowanie zostają; „Konto” nie ma już karty „Uczysz”", async () => {
      await page.goto("/jezdziec/zapisy");
      await expect(upcomingRow(page, STABLE, OWNER_INSTRUCTOR)).toBeVisible();

      await spaceTabs(page, "Jeżdżę").getByRole("link", { name: "Moje konie", exact: true }).click();
      await expect(page.getByText(HORSE, { exact: true }).first()).toBeVisible();

      await spaceTabs(page, "Jeżdżę").getByRole("link", { name: "Podsumowanie miesiąca", exact: true }).click();
      await expect(page).toHaveURL(/\/jezdziec\/podsumowanie/);

      await openAccountFromFrame(page);
      await expect(teachingCard(page)).toHaveCount(0);
      await page.goto("/konto/przestan-uczyc");
      await expect(page).toHaveURL((url) => url.pathname === "/konto");
    });

    await test.step("właściciel widzi instruktora wśród nieaktywnych, a „Aktywuj” daje odmowę", async () => {
      await expectInactiveAndNotActivatable(owner);
    });
  } catch (error: unknown) {
    failure = asError(error);
  }

  if (state.detached) {
    try {
      relinkInstructor();
    } catch (cleanupError: unknown) {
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

test("osoba odłącza się od zdezaktywowanego instruktora: zdanie o dezaktywacji znika razem z powiązaniem", async ({
  page,
  browser,
}) => {
  test.slow();
  const ownerContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const state = { changed: false };
  let failure: Error | undefined;

  try {
    await test.step("właściciel dezaktywuje instruktora; Start konta mówi o dezaktywacji", async () => {
      await signIn(owner, OWNER_EMAIL, OWNER_HOME);
      state.changed = true;
      await setInstructorActive(owner, NAME, false);

      await signIn(page, EMAIL, RIDING_HOME);
      await expect(page.getByText(DEACTIVATED, { exact: true })).toBeVisible();
    });

    await test.step("karta „Uczysz” zostaje przy nieaktywnym instruktorze, a potwierdzenie mówi o samym powiązaniu", async () => {
      await openAccountFromFrame(page);
      await expect(teachingCard(page)).toContainText(`${STABLE} — instruktor ${NAME}.`);
      await stopButton(page).click();
      await expect(confirmList(page, "Znika z konta")).toHaveText([
        "powiązanie z instruktorem, którego ośrodek dezaktywował",
      ]);
      await page.getByRole("button", { name: "Przestań uczyć", exact: true }).click();
      await expect(page).toHaveURL(START_URL);
      await expect(page.getByText(DETACHED, { exact: true })).toBeVisible();
    });

    await test.step("bez powiązania Start nie ma już zdania o dezaktywacji", async () => {
      await page.reload();
      await expect(page.getByText(DEACTIVATED, { exact: true })).toHaveCount(0);
      await expect(page.getByText(DETACHED, { exact: true })).toHaveCount(0);

      await expectInactiveAndNotActivatable(owner);
    });
  } catch (error: unknown) {
    failure = asError(error);
  }

  if (state.changed) {
    try {
      relinkInstructor();
    } catch (cleanupError: unknown) {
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
