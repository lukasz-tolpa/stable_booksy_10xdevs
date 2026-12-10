import { expect, test, type Locator, type Page } from "@playwright/test";
import { RIDER_A_STATE, RIDING_HOME, STABLE_NAME } from "./helpers";

/**
 * Wyszukiwarka ośrodków bez polskich znaków (#211, spec #206, historyjki 40–42): jeździec wpisuje nazwę albo
 * miejscowość tak, jak ma pod palcem na telefonie — „pod debem” znajduje Stadninę Pod Dębem, „krakow” ośrodek
 * w Krakowie — a pisownia z polskimi znakami działa jak dotąd. Fraza, która nie pasuje do żadnego ośrodka, daje
 * pusty stan.
 *
 * Scenariusz tylko czyta katalog z seeda: Stadnina Pod Dębem (Kraków) i Stajnia Nad Rzeką (Wieliczka). Samo
 * dopasowanie — wszystkie polskie litery, „lodz” ↔ „Łódź”, znaki wzorca — dowodzi `supabase/tests/stable_search.sql`.
 */
test.use({ storageState: RIDER_A_STATE });

const OTHER_STABLE_NAME = "Stajnia Nad Rzeką";

function tile(page: Page, name: string): Locator {
  return page.getByRole("link", { name });
}

async function search(page: Page, phrase: string): Promise<void> {
  await page.getByLabel("Szukaj ośrodka").fill(phrase);
  await page.getByRole("button", { name: "Szukaj" }).click();
  await expect(page).toHaveURL(new RegExp(`${RIDING_HOME}\\?q=`));
  await expect(page.getByLabel("Szukaj ośrodka")).toHaveValue(phrase);
}

test("jeździec znajduje ośrodek, wpisując nazwę albo miejscowość bez polskich znaków", async ({ page }) => {
  await page.goto(RIDING_HOME);
  await expect(page.getByRole("heading", { level: 2, name: "Ośrodki", exact: true })).toBeVisible();
  await expect(tile(page, STABLE_NAME)).toBeVisible();
  await expect(tile(page, OTHER_STABLE_NAME)).toBeVisible();

  for (const phrase of ["pod debem", "Pod Dębem", "POD DEBEM"]) {
    await test.step(`nazwa: „${phrase}” znajduje Stadninę Pod Dębem`, async () => {
      await search(page, phrase);
      await expect(tile(page, STABLE_NAME)).toBeVisible();
      await expect(tile(page, OTHER_STABLE_NAME)).toHaveCount(0);
    });
  }

  for (const phrase of ["krakow", "Kraków"]) {
    await test.step(`miejscowość: „${phrase}” znajduje ośrodek w Krakowie`, async () => {
      await search(page, phrase);
      await expect(tile(page, STABLE_NAME)).toBeVisible();
      await expect(tile(page, OTHER_STABLE_NAME)).toHaveCount(0);
    });
  }

  await test.step("„rzeka” znajduje Stajnię Nad Rzeką i prowadzi na jej stronę", async () => {
    await search(page, "rzeka");
    await expect(tile(page, STABLE_NAME)).toHaveCount(0);
    await tile(page, OTHER_STABLE_NAME).click();
    await expect(page.getByRole("heading", { level: 1, name: OTHER_STABLE_NAME })).toBeVisible();
  });

  await test.step("fraza, która nie pasuje do żadnego ośrodka, daje pusty stan", async () => {
    await page.goto(RIDING_HOME);
    await search(page, "nie ma takiego osrodka");
    await expect(page.getByText(/Żaden ośrodek/)).toBeVisible();
    await expect(tile(page, STABLE_NAME)).toHaveCount(0);
    await expect(tile(page, OTHER_STABLE_NAME)).toHaveCount(0);
    await page.getByRole("link", { name: "Pokaż wszystkie ośrodki" }).click();
    await expect(tile(page, STABLE_NAME)).toBeVisible();
    await expect(tile(page, OTHER_STABLE_NAME)).toBeVisible();
  });
});
