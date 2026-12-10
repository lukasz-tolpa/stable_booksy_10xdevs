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

/** Dni paska: odnośniki listy w nawigacji „Wybór dnia” (strzałki obok stoją poza listą). */
function stripDays(page: Page): Locator {
  return page.getByRole("navigation", { name: "Wybór dnia", exact: true }).getByRole("list").getByRole("link");
}

/** `aria-current` każdego dnia paska, w kolejności paska; `null` — dzień niewyróżniony. */
function currentMarks(page: Page): Promise<(string | null)[]> {
  return stripDays(page).evaluateAll((links) => links.map((link) => link.getAttribute("aria-current")));
}

/** Pozycja jedynego wyróżnionego dnia; asercja pilnuje, że jest dokładnie jeden i że niesie wartość `date`. */
async function selectedIndex(page: Page): Promise<number> {
  await expect.poll(async () => (await currentMarks(page)).filter((mark) => mark !== null)).toEqual(["date"]);
  return (await currentMarks(page)).indexOf("date");
}

function background(link: Locator): Promise<string> {
  return link.evaluate((element) => getComputedStyle(element).backgroundColor);
}

test("pasek dni wyróżnia tylko wybrany dzień — po wejściu i po kliknięciu innego dnia", async ({ page }) => {
  const stable = await openStable(page, STABLE_NAME);
  const days = stripDays(page);
  let first = -1;

  await test.step("po wejściu wyróżniony jest dzień z adresu", async () => {
    first = await selectedIndex(page);
    await expect(days.nth(first)).toHaveAttribute("href", `${stable.path}?dzien=${stable.day}`);

    const other = days.nth(first === 0 ? 1 : 0);
    expect(await background(days.nth(first))).not.toBe(await background(other));
  });

  await test.step("po kliknięciu innego dnia wyróżnienie przechodzi na niego", async () => {
    const last = (await days.count()) - 1;
    const target = last === first ? last - 1 : last;
    const href = await days.nth(target).getAttribute("href");
    expect(href).not.toBeNull();
    await days.nth(target).click();
    await page.waitForURL((url) => `${url.pathname}${url.search}` === href);

    const second = await selectedIndex(page);
    await expect(days.nth(second)).toHaveAttribute("href", href ?? "");
    expect(await days.nth(first).getAttribute("href")).toBe(`${stable.path}?dzien=${stable.day}`);
    expect(second).not.toBe(first);
  });
});
