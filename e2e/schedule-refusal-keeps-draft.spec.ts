import { expect, test } from "@playwright/test";
import {
  addHorse,
  expectSlot,
  saveSchedule,
  seedDay,
  setSlot,
  signUpOwnerWithStable,
  submitSchedule,
  waitForIslands,
} from "./helpers";

/**
 * Odmowa zapisu grafiku dnia nie może kasować tego, co właściciel ułożył (B-01 z badania person
 * 2026-12-09): po odmowie „za mało koni” strona grafiku ma pokazać komunikat i ten sam szkic dnia —
 * godziny, konie, instruktorów i sloty — żeby wystarczyło poprawić jedną liczbę.
 *
 * Świeży właściciel per uruchomienie: ośrodek z jednym koniem, a slot z limitem 2 przekracza liczbę koni.
 */
test("odmowa zapisu grafiku zostawia ułożony dzień na ekranie", async ({ page }) => {
  test.slow();
  const stamp = String(Date.now());
  const owner = `Właściciel Odmowy ${stamp}`;
  const day = seedDay();

  await signUpOwnerWithStable(page, owner, `e2e-refusal-owner-${stamp}@example.com`);
  await page.goto("/osrodek/konie");
  await addHorse(page, "Bella");

  await page.goto(`/osrodek/grafik?dzien=${day}`);
  await waitForIslands(page);
  await page.getByLabel("Od", { exact: true }).selectOption("10");
  await page.getByLabel("Do", { exact: true }).selectOption("14");
  await page.getByRole("checkbox", { name: "Bella" }).check();
  await page.getByRole("checkbox", { name: owner }).check();
  await setSlot(page, { instructor: owner, hour: 10, seats: 2 });

  await submitSchedule(page);

  await expect(
    page.getByRole("form", { name: "Grafik dnia" }).getByText("przekracza liczbę koni pracujących tego dnia"),
  ).toBeVisible();
  await waitForIslands(page);
  await expect(page.getByLabel("Od", { exact: true }), "godzina otwarcia ze szkicu").toHaveValue("10");
  await expect(page.getByLabel("Do", { exact: true }), "godzina zamknięcia ze szkicu").toHaveValue("14");
  await expect(page.getByRole("checkbox", { name: "Bella" }), "koń dnia ze szkicu").toBeChecked();
  await expect(page.getByRole("checkbox", { name: owner }), "instruktor dnia ze szkicu").toBeChecked();
  await expectSlot(page, { instructor: owner, hour: 10, seats: 2, kind: "rekreacyjny" });
});

/**
 * Przyjęty zapis grafiku strona potwierdza słowami (B-04 z badania person 2026-12-09) — bez tego właściciel
 * po „Zapisz grafik” widział tylko przeładowaną stronę i nie wiedział, czy dzień jest zapisany.
 */
test("przyjęty zapis grafiku strona potwierdza komunikatem", async ({ page }) => {
  test.slow();
  const stamp = String(Date.now());
  const owner = `Właściciel Zapisu ${stamp}`;
  const day = seedDay();

  await signUpOwnerWithStable(page, owner, `e2e-saved-owner-${stamp}@example.com`);
  await page.goto("/osrodek/konie");
  await addHorse(page, "Bella");

  await page.goto(`/osrodek/grafik?dzien=${day}`);
  await waitForIslands(page);
  await expect(page.getByRole("status").filter({ hasText: "Grafik dnia zapisany" })).toHaveCount(0);
  await page.getByLabel("Od", { exact: true }).selectOption("10");
  await page.getByLabel("Do", { exact: true }).selectOption("14");
  await page.getByRole("checkbox", { name: "Bella" }).check();
  await page.getByRole("checkbox", { name: owner }).check();
  await setSlot(page, { instructor: owner, hour: 10, seats: 1 });

  await saveSchedule(page);

  await expect(page.getByRole("status").filter({ hasText: "Grafik dnia zapisany" })).toBeVisible();
  await expectSlot(page, { instructor: owner, hour: 10, seats: 1, kind: "rekreacyjny" });
});
