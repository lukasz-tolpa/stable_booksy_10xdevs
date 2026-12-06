import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, waitForIslands } from "./helpers";

/**
 * Dwa wejścia rejestracji (#174, ADR-0007): strona logowania i rejestracja mają „Załóż konto” i „Załóż ośrodek”,
 * formularz nie pyta o rodzaj konta, a „Uczę jazdy” prowadzi do „Załóż konto” z dopiskiem o zaproszeniu od
 * właściciela. Dawne linki z `?rola=` trafiają do właściwego wejścia. Scenariusz gościa; zakłada jedno świeże konto
 * z wejścia „Uczę jazdy” i niczego nie zostawia w danych seeda.
 */

const TEACHING_NOTE =
  "Uczysz jazdy? Zakładasz zwykłe konto. Sloty pojawią się po zaproszeniu od właściciela ośrodka, wystawionym na adres tego konta.";

const doorSwitch = (page: Page) => page.getByRole("navigation", { name: "Wejście" });

async function expectDoor(page: Page, door: "Załóż konto" | "Załóż ośrodek"): Promise<void> {
  const other = door === "Załóż konto" ? "Załóż ośrodek" : "Załóż konto";
  await expect(page.getByRole("heading", { level: 1, name: door, exact: true })).toBeVisible();
  await expect(doorSwitch(page).getByRole("link", { name: door, exact: true })).toHaveAttribute("aria-current", "page");
  await expect(doorSwitch(page).getByRole("link", { name: other, exact: true })).not.toHaveAttribute("aria-current");
  // Formularz nie pyta o rodzaj konta: ani pól wyboru, ani zdania „Rodzaj konta”.
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByText("Rodzaj konta")).toHaveCount(0);
}

/** Nazwy kont z _Avoid_ słownika nie stoją na stronach logowania i rejestracji. */
async function expectNoAccountKindNames(page: Page): Promise<void> {
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/kont\w* jeźdźc/i);
  expect(text).not.toMatch(/kont\w* instruktor/i);
  expect(text).not.toMatch(/stajni/i);
}

test("strona logowania prowadzi do dwóch wejść, a „Uczę jazdy” do „Załóż konto” z dopiskiem", async ({ page }) => {
  await test.step("na logowaniu „Prowadzę ośrodek” prowadzi do „Załóż ośrodek”", async () => {
    await page.goto("/auth/signin");
    await expectNoAccountKindNames(page);
    await page.getByRole("link").filter({ hasText: "Prowadzę ośrodek" }).click();
    await page.waitForURL("**/auth/signup?wejscie=osrodek");
    await expectDoor(page, "Załóż ośrodek");
    await expect(page.getByText(TEACHING_NOTE, { exact: true })).toHaveCount(0);
  });

  await test.step("na logowaniu „Jeżdżę konno” prowadzi do „Załóż konto”", async () => {
    await page.goto("/auth/signin");
    await page.getByRole("link").filter({ hasText: "Jeżdżę konno" }).click();
    await page.waitForURL("**/auth/signup");
    await expectDoor(page, "Załóż konto");
    await expectNoAccountKindNames(page);
  });

  await test.step("„Uczę jazdy” nie jest już zdaniem bez linku: prowadzi do „Załóż konto” z dopiskiem", async () => {
    await page.goto("/auth/signin");
    const teaching = page.getByRole("link").filter({ hasText: "Uczę jazdy" });
    await expect(teaching).toContainText("Załóż konto");
    await teaching.click();
    await page.waitForURL("**/auth/signup?wejscie=ucze");
    await expectDoor(page, "Załóż konto");
    await expect(page.getByText(TEACHING_NOTE, { exact: true })).toHaveCount(1);
    await expectNoAccountKindNames(page);
  });

  await test.step("przełącznik nad formularzem zmienia wejście bez pytania o rodzaj konta", async () => {
    await doorSwitch(page).getByRole("link", { name: "Załóż ośrodek", exact: true }).click();
    await page.waitForURL("**/auth/signup?wejscie=osrodek");
    await expectDoor(page, "Załóż ośrodek");
    await doorSwitch(page).getByRole("link", { name: "Załóż konto", exact: true }).click();
    await page.waitForURL("**/auth/signup");
    await expectDoor(page, "Załóż konto");
  });
});

test("dawne linki rejestracji z rodzajem konta prowadzą do właściwego wejścia", async ({ page }) => {
  await page.goto("/auth/signup?rola=osrodek");
  await expectDoor(page, "Załóż ośrodek");
  await page.goto("/auth/signup?rola=jezdziec");
  await expectDoor(page, "Załóż konto");
});

test("konto założone z wejścia „Uczę jazdy” zaczyna na Starcie w „Jeżdżę”, bez slotów", async ({ page }) => {
  const email = `e2e-ucze-${String(Date.now())}@example.com`;

  await page.goto("/auth/signup?wejscie=ucze");
  await waitForIslands(page);
  await page.getByLabel("Imię i nazwisko").fill("Instruktorka Bez Zaproszenia");
  await page.getByLabel("Adres e-mail").fill(email);
  await page.getByLabel("Hasło", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Powtórz hasło").fill(PASSWORD);
  await page.getByRole("button", { name: "Załóż konto" }).click();

  await page.waitForURL("**/jezdziec");
  await expect(page.getByRole("heading", { level: 2, name: "Ośrodki", exact: true })).toBeVisible();
  // Bez zaproszenia konto ma jedną przestrzeń: ani przełącznika, ani „Uczę”.
  await expect(page.getByRole("navigation", { name: "Przestrzeń" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Sekcje: Uczę" })).toHaveCount(0);
});
