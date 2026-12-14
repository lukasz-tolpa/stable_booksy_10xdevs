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
 * Baner odmowy „za mało koni” znika, gdy szkic przestaje naruszać tę regułę — bez zapisywania (B-09 z badania
 * person 2026-12-09). Zmiana, która reguły nie naprawia, banera nie zdejmuje.
 */
test("baner odmowy „za mało koni” znika po poprawieniu limitu, bez zapisywania", async ({ page }) => {
  test.slow();
  const stamp = String(Date.now());
  const owner = `Właściciel Banera ${stamp}`;
  const day = seedDay();
  const refusal = page
    .getByRole("form", { name: "Grafik dnia" })
    .getByText("przekracza liczbę koni pracujących tego dnia");

  await signUpOwnerWithStable(page, owner, `e2e-refusal-banner-${stamp}@example.com`);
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
  await expect(refusal).toBeVisible();
  // Którą odmową jest baner, formularz poznaje po kodzie z adresu, nie po treści komunikatu.
  expect(new URL(page.url()).searchParams.get("odmowa"), "kod odmowy obok komunikatu").toBe("SB007");
  await waitForIslands(page);
  await expectSlot(page, { instructor: owner, hour: 10, seats: 2, kind: "rekreacyjny" });

  await test.step("zmiana, która nie naprawia reguły, zostawia baner", async () => {
    await page.getByLabel("Do", { exact: true }).selectOption("15");
    await expect(refusal).toBeVisible();
  });

  await test.step("po obniżeniu limitu do liczby koni baner znika bez zapisywania", async () => {
    await setSlot(page, { instructor: owner, hour: 10, seats: 1 });
    await expectSlot(page, { instructor: owner, hour: 10, seats: 1, kind: "rekreacyjny" });
    await expect(refusal).toBeHidden();
    expect(new URL(page.url()).searchParams.get("error"), "strona nie została przeładowana").not.toBeNull();
  });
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
