import { expect, test, type Page } from "@playwright/test";
import { RIDER_A_STATE, RIDING_HOME, STABLE_NAME, openStable } from "./helpers";

/**
 * Słownictwo widoków jeźdźca (#213, spec #206, historyjka 24): jeździec czyta „jazda” i „wolne miejsce”, nie „slot”
 * — tak, jak obiecuje strona „Dla jeźdźców”. Zostają nazwy rodzaju („slot rekreacyjny”, „slot treningowy”),
 * a na Starcie zdanie wskazówki z #209 o slotach instruktora („sloty lub konie pojawią się po jego ruchu”).
 * Słowa „termin” w miejscu slotu też nie ma (GLOSSARY „Slot”).
 *
 * Scenariusz tylko czyta Start, stronę ośrodka z seeda i „Moje zapisy” — niczego nie zapisuje. Teksty odmów zapisu
 * pilnuje `src/lib/bookings/errors.test.ts`.
 */
test.use({ storageState: RIDER_A_STATE });

/** Tekst treści strony bez dozwolonych wystąpień słowa „slot”. */
async function riderCopy(page: Page): Promise<string> {
  const text = await page.locator("main").innerText();
  return text.replace(/slot\s(rekreacyjny|treningowy)/gi, "").replace(/sloty\slub\skonie/g, "");
}

test("Start, strona ośrodka i „Moje zapisy” nie mówią do jeźdźca „slot”", async ({ page }) => {
  await test.step("Start", async () => {
    await page.goto(RIDING_HOME);
    await expect(page.getByRole("heading", { level: 2, name: "Ośrodki", exact: true })).toBeVisible();
    expect(await riderCopy(page)).not.toMatch(/slo[tc]/i);
  });

  await test.step("strona ośrodka: nagłówek dnia liczy jazdy z wolnym miejscem", async () => {
    await openStable(page, STABLE_NAME);
    await expect(page.getByRole("heading", { level: 2, name: "Wolne miejsca", exact: true })).toBeVisible();
    await expect(page.getByText(/^\d+ (jazda|jazdy|jazd) z wolnym miejscem$/)).toBeVisible();

    const copy = await riderCopy(page);
    expect(copy).not.toMatch(/slo[tc]/i);
    expect(copy).not.toMatch(/termin/i);
  });

  await test.step("„Moje zapisy”", async () => {
    await page.goto("/jezdziec/zapisy");
    await expect(page.getByRole("heading", { level: 1, name: "Moje zapisy", exact: true })).toBeVisible();
    expect(await riderCopy(page)).not.toMatch(/slo[tc]/i);
  });
});
