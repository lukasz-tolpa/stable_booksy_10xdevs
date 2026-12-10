import { expect, test, type Page } from "@playwright/test";
import { addHorse, signUpOwnerWithStable, waitForIslands } from "./helpers";

/**
 * Niepowtarzalne imię konia ośrodka (#210, spec #206, GLOSSARY „Koń ośrodka”): formularz „Dodaj konia”
 * pokazuje odmowę z podpowiedzią dopisku, gdy imię nosi już koń w służbie — także inną wielkością liter;
 * imię konia wycofanego ze służby jest wolne, a przywrócenie go na zajęte imię dostaje odmowę.
 *
 * Świeży właściciel per uruchomienie: konie nie gromadzą się w ośrodku z seeda (konia się nie usuwa).
 */

/** Koń w służbie ma nagłówek poziomu 2, wycofany — poziomu 3 (`/osrodek/konie`). */
function horseInService(page: Page, name: string) {
  return page.getByRole("heading", { level: 2, name, exact: true });
}

function withdrawnHorse(page: Page, name: string) {
  return page.getByRole("heading", { level: 3, name, exact: true });
}

async function submitHorse(page: Page, name: string): Promise<void> {
  await waitForIslands(page);
  await page.getByLabel("Imię konia").fill(name);
  await page.getByRole("button", { name: "Dodaj konia" }).click();
  await page.waitForURL(/\/osrodek\/konie(\?|$)/);
}

test("druga „Iskra” w służbie dostaje odmowę w formularzu, a wycofana zwalnia imię", async ({ page }) => {
  const stamp = String(Date.now());

  await signUpOwnerWithStable(page, `Właściciel Imion ${stamp}`, `e2e-imie-konia-${stamp}@example.com`);
  await page.goto("/osrodek/konie");
  await addHorse(page, "Iskra");

  await test.step("„iskra” przy „Iskrze” w służbie: odmowa z podpowiedzią dopisku, koń nie powstaje", async () => {
    await submitHorse(page, "  iskra ");

    await expect(page.getByText("Masz już w służbie konia o tym imieniu")).toBeVisible();
    await expect(page.getByText("Dodaj do imienia dopisek")).toBeVisible();
    await expect(horseInService(page, "Iskra")).toHaveCount(1);
    await expect(horseInService(page, "iskra")).toHaveCount(0);
  });

  await test.step("imię z dopiskiem przechodzi", async () => {
    await submitHorse(page, "Iskra II");

    await expect(horseInService(page, "Iskra II")).toBeVisible();
    await expect(page.getByText("Masz już w służbie konia o tym imieniu")).toHaveCount(0);
  });

  await test.step("po wycofaniu „Iskry” ze służby jej imię dostaje nowy koń", async () => {
    await page
      .locator("article")
      .filter({ has: horseInService(page, "Iskra") })
      .getByRole("button", { name: "Wycofaj ze służby" })
      .click();
    await page.waitForURL("**/osrodek/konie");
    await expect(withdrawnHorse(page, "Iskra")).toBeVisible();

    await submitHorse(page, "iskra");
    await expect(horseInService(page, "iskra")).toBeVisible();
  });

  await test.step("przywrócenie „Iskry” na zajęte imię: odmowa, koń zostaje wycofany", async () => {
    await page
      .locator("article")
      .filter({ has: withdrawnHorse(page, "Iskra") })
      .getByRole("button", { name: "Przywróć" })
      .click();
    await page.waitForURL(/\/osrodek\/konie(\?|$)/);

    await expect(page.getByText("Imię tego konia nosi już inny koń w służbie")).toBeVisible();
    await expect(withdrawnHorse(page, "Iskra")).toBeVisible();
    await expect(horseInService(page, "Iskra")).toHaveCount(0);
  });
});
