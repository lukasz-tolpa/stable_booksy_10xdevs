import { expect, test, type Locator, type Page } from "@playwright/test";
import { RIDER_A_STATE, STABLE_NAME, openStable } from "./helpers";

/**
 * Pasek dni na stronie ośrodka wyróżnia wybrany dzień (#213, spec #206, historyjka 43): dokładnie jeden dzień
 * paska niesie `aria-current="date"` — ten z adresu — i wygląda inaczej niż pozostałe; po kliknięciu innego dnia
 * wyróżnienie przechodzi na niego. Usterka z badania: każdy dzień paska był oznaczony jako wybrany.
 *
 * Scenariusz tylko czyta stronę ośrodka z seeda — niczego nie zapisuje.
 */
test.use({ storageState: RIDER_A_STATE });

function dayStrip(page: Page): Locator {
  return page.getByRole("navigation", { name: "Wybór dnia", exact: true }).getByRole("list");
}

function selectedDays(page: Page): Locator {
  return dayStrip(page).locator('a[aria-current="date"]');
}

function background(link: Locator): Promise<string> {
  return link.evaluate((element) => getComputedStyle(element).backgroundColor);
}

test("pasek dni wyróżnia tylko wybrany dzień — po wejściu i po kliknięciu innego dnia", async ({ page }) => {
  const stable = await openStable(page, STABLE_NAME);

  await test.step("po wejściu wyróżniony jest dzień z adresu", async () => {
    await expect(selectedDays(page)).toHaveCount(1);
    await expect(selectedDays(page)).toHaveAttribute("href", `${stable.path}?dzien=${stable.day}`);

    const other = dayStrip(page).locator("a:not([aria-current])").first();
    expect(await background(selectedDays(page))).not.toBe(await background(other));
  });

  await test.step("po kliknięciu innego dnia wyróżnienie przechodzi na niego", async () => {
    const other = dayStrip(page).locator("a:not([aria-current])").last();
    const href = await other.getAttribute("href");
    expect(href).not.toBeNull();
    await other.click();
    await page.waitForURL((url) => `${url.pathname}${url.search}` === href);

    await expect(selectedDays(page)).toHaveCount(1);
    await expect(selectedDays(page)).toHaveAttribute("href", href ?? "");
    await expect(dayStrip(page).locator(`a[href="${stable.path}?dzien=${stable.day}"]`)).not.toHaveAttribute(
      "aria-current",
    );
  });
});
