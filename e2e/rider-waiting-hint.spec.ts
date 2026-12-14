import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  BOARDER,
  INSTRUCTOR_EMAIL,
  PASSWORD,
  RIDING_HOME,
  STABLE_NAME,
  expectDocumentOrder,
  signIn,
  signInToTeaching,
  switchSpace,
  waitForIslands,
} from "./helpers";

/**
 * Wskazówka „czekam na ośrodek” w pustym stanie Startu (#209, spec #206, historyjki 14–16): konto, które nie ma
 * instruktora ani konia pensjonatowego, czyta, że ma podać ośrodkowi adres e-mail tego konta. Wskazówka stoi pod
 * przyciskiem „Wybierz ośrodek”, więc wyboru ośrodka nie zasłania ani nie odsuwa. Konto z instruktorem i konto
 * pensjonariusza jej nie widzą.
 *
 * Świeże konto (`e2e-hint-…@example.com`) niczego nie zapisuje w danych seeda; pensjonariuszka i instruktorka
 * z seeda tylko czytają swój Start. To, że wskazówka ustępuje banerowi zaproszenia i znika po przyjęciu zaproszenia,
 * sprawdza `instructor-invitation-banner.spec.ts`.
 */
const HINT =
  "Uczysz jazdy albo masz konia w pensjonacie? Podaj ośrodkowi adres e-mail tego konta — sloty lub konie pojawią się po jego ruchu.";

function hint(page: Page): Locator {
  return page.getByText(/Uczysz jazdy albo masz konia/);
}

/** Start jest wczytany: sekcja „Ośrodki” stoi na stronie. */
async function expectStart(page: Page): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`${RIDING_HOME}$`));
  await expect(page.getByRole("heading", { level: 2, name: "Ośrodki", exact: true })).toBeVisible();
}

test("świeże konto czyta na Starcie wskazówkę „czekam na ośrodek”, a wybór ośrodka zostaje tam, gdzie był", async ({
  browser,
}) => {
  const stamp = String(Date.now());
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();

  try {
    await test.step("rejestracja nie pyta o rolę i prowadzi prosto na Start", async () => {
      await page.goto("/auth/signup");
      await waitForIslands(page);
      await expect(page.getByRole("radio")).toHaveCount(0);
      await page.getByLabel("Imię i nazwisko").fill(`Czekająca ${stamp}`);
      await page.getByLabel("Adres e-mail").fill(`e2e-hint-${stamp}@example.com`);
      await page.getByLabel("Hasło", { exact: true }).fill(PASSWORD);
      await page.getByLabel("Powtórz hasło").fill(PASSWORD);
      await page.getByRole("button", { name: "Załóż konto" }).click();
      await page.waitForURL(`**${RIDING_HOME}`);
      await expectStart(page);
    });

    await test.step("pusty stan mówi uczącym i pensjonariuszom, co mają zrobić", async () => {
      await expect(page.getByRole("heading", { level: 2, name: "Nie masz zaplanowanych jazd" })).toBeVisible();
      await expect(hint(page)).toHaveCount(1);
      // Skład tekstu (`tidy`) wstawia twarde spacje i niełamliwy łącznik w „e-mail” — zdanie porównujemy bez nich.
      const text = (await hint(page).innerText())
        .replace(/\u2011/g, "-")
        .replace(/\s+/g, " ")
        .trim();
      expect(text).toBe(HINT);
    });

    await test.step("wskazówka stoi pod „Wybierz ośrodek” — pierwszy zapis zaczyna się tak samo jak dotąd", async () => {
      const choose = page.getByRole("link", { name: "Wybierz ośrodek", exact: true });
      const stables = page.getByRole("heading", { level: 2, name: "Ośrodki", exact: true });
      await expectDocumentOrder(page, [choose, hint(page), stables]);
      await expect(choose).toHaveAttribute("href", "#osrodki");

      // Ze Startu jedno kliknięcie w kafelek prowadzi na stronę ośrodka z jazdami — bez kroku pośredniego.
      await page.getByRole("link").filter({ hasText: STABLE_NAME }).click();
      await page.waitForURL(/\/jezdziec\/osrodki\/\d+$/);
      await expect(page.getByRole("heading", { level: 1, name: STABLE_NAME })).toBeVisible();
    });
  } finally {
    await context.close();
  }
});

test("konto z koniem pensjonatowym i konto z instruktorem wskazówki nie widzą", async ({ browser }) => {
  await test.step("pensjonariuszka", async () => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    try {
      await signIn(page, BOARDER.email, RIDING_HOME);
      await expectStart(page);
      await expect(hint(page)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  await test.step("instruktorka w „Jeżdżę”", async () => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    try {
      await signInToTeaching(page, INSTRUCTOR_EMAIL);
      await switchSpace(page, "Jeżdżę");
      await expectStart(page);
      await expect(page.getByRole("heading", { level: 2, name: "Nie masz zaplanowanych jazd" })).toBeVisible();
      await expect(hint(page)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});
