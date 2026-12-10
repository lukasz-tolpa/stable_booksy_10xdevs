import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, RIDING_HOME, signUpOwnerWithStable, waitForIslands } from "./helpers";

/**
 * Powiadomienie o wpisaniu konia pensjonatowego (#208, spec #206, historyjki 8–11): gdy ośrodek wpisze konia,
 * pensjonariusz ma jedno nowe powiadomienie — dzwonek pokazuje licznik — z imieniem konia, nazwą ośrodka i zdaniem
 * o nowych zakładkach „Moje konie” i „Zajętość placów”; powiadomienie prowadzi do „Moich koni”. Kolejny pobyt tego
 * samego konia nie tworzy następnego.
 *
 * Wszystko jest świeże per uruchomienie: pensjonariusz (`e2e-kon-…@example.com`) i ośrodek
 * (`signUpOwnerWithStable`), więc w ośrodku z seeda nie przybywa koni ani powiadomień, liczby są dokładne,
 * a scenariusz nie wymaga sprzątania.
 */
const BOARDERS_ROUTE = "/osrodek/pensjonariusze";
const NOTIFICATIONS_ROUTE = "/powiadomienia";
const MY_HORSES_ROUTE = "/jezdziec/konie";

function bell(page: Page) {
  return page.getByRole("link", { name: /^Powiadomienia/ });
}

function myHorsesTab(page: Page) {
  return page.getByRole("link", { name: "Moje konie", exact: true });
}

/** Każde powiadomienie na stronie — „Nowe” i „Wcześniej” razem. */
function notifications(page: Page) {
  return page.getByRole("list", { name: "Powiadomienia", exact: true }).getByRole("listitem");
}

function newNotifications(page: Page) {
  return page
    .getByRole("region", { name: "Nowe", exact: true })
    .getByRole("list", { name: "Powiadomienia", exact: true })
    .getByRole("listitem");
}

test("pensjonariusz dostaje powiadomienie o wpisaniu konia i przechodzi z niego do „Moich koni”", async ({
  browser,
}) => {
  const stamp = String(Date.now());
  const boarderEmail = `e2e-kon-${stamp}@example.com`;
  const ownerName = `Właściciel Konia ${stamp}`;
  const stable = `Ośrodek ${ownerName}`;
  const horse = `Zefir ${stamp.slice(-6)}`;

  const boarderContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const boarder = await boarderContext.newPage();
  const ownerContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const owner = await ownerContext.newPage();

  try {
    await test.step("osoba zakłada konto — nie ma powiadomień ani „Moich koni”", async () => {
      await boarder.goto("/auth/signup");
      await waitForIslands(boarder);
      await boarder.getByLabel("Imię i nazwisko").fill(`Pensjonariusz ${stamp}`);
      await boarder.getByLabel("Adres e-mail").fill(boarderEmail);
      await boarder.getByLabel("Hasło", { exact: true }).fill(PASSWORD);
      await boarder.getByLabel("Powtórz hasło").fill(PASSWORD);
      await boarder.getByRole("button", { name: "Załóż konto" }).click();
      await boarder.waitForURL(`**${RIDING_HOME}`);

      await expect(bell(boarder)).toHaveAccessibleName("Powiadomienia");
      await expect(myHorsesTab(boarder)).toHaveCount(0);
    });

    await test.step("ośrodek wpisuje konia pensjonatowego na adres jej konta", async () => {
      await signUpOwnerWithStable(owner, ownerName, `e2e-kon-owner-${stamp}@example.com`);
      await owner.goto(BOARDERS_ROUTE);
      await owner.getByLabel("Imię konia").fill(horse);
      await owner.getByLabel("Adres e-mail pensjonariusza").fill(boarderEmail);
      await owner.getByRole("button", { name: "Dodaj konia pensjonatowego" }).click();
      await owner.waitForURL(/sukces=kon/);
      await expect(owner.getByRole("article", { name: horse })).toBeVisible();
    });

    await test.step("dzwonek pensjonariuszki pokazuje jedno nieprzeczytane, a konto ma zakładkę „Moje konie”", async () => {
      await boarder.goto(RIDING_HOME);
      await expect(bell(boarder)).toHaveAccessibleName("Powiadomienia (1 nieprzeczytane)");
      await expect(myHorsesTab(boarder)).toBeVisible();
    });

    await test.step("powiadomienie niesie imię konia, nazwę ośrodka i zdanie o nowych zakładkach", async () => {
      await bell(boarder).click();
      await boarder.waitForURL(`**${NOTIFICATIONS_ROUTE}`);
      await expect(boarder.getByRole("heading", { level: 1, name: "Powiadomienia" })).toBeVisible();

      await expect(newNotifications(boarder)).toHaveCount(1);
      await expect(notifications(boarder)).toHaveCount(1);
      const notification = newNotifications(boarder).first();
      await expect(notification.getByText("Ośrodek wpisał Twojego konia", { exact: true })).toBeVisible();
      await expect(notification.getByText(stable, { exact: true })).toBeVisible();
      await expect(
        notification.getByText(`Koń ${horse}. Masz nowe zakładki „Moje konie” i „Zajętość placów”.`, { exact: true }),
      ).toBeVisible();
      // Otwarcie strony oznacza powiadomienie jako przeczytane — dzwonek jest już bez liczby.
      await expect(bell(boarder)).toHaveAccessibleName("Powiadomienia");
    });

    await test.step("powiadomienie prowadzi do „Moich koni”, gdzie stoi wpisany koń", async () => {
      await newNotifications(boarder).first().getByRole("link").click();
      await boarder.waitForURL(`**${MY_HORSES_ROUTE}`);
      const card = boarder.getByRole("article", { name: horse });
      await expect(card.getByText(stable, { exact: true })).toBeVisible();
    });

    await test.step("kolejny pobyt tego samego konia nie tworzy następnego powiadomienia", async () => {
      await boarder
        .getByRole("form", { name: `Zakończ pobyt — ${horse}` })
        .getByRole("button", { name: "Zakończ pobyt" })
        .click();
      await boarder.waitForURL(/sukces=wyjazd/);

      await owner.goto(BOARDERS_ROUTE);
      await owner.getByRole("article", { name: horse }).getByText("Nowy pobyt", { exact: true }).click();
      await owner
        .getByRole("form", { name: `Nowy pobyt — ${horse}` })
        .getByRole("button", { name: "Dodaj pobyt" })
        .click();
      await owner.waitForURL(/sukces=/);
      await expect(owner.getByRole("list", { name: `Pobyty — ${horse}` }).getByRole("listitem")).toHaveCount(2);

      await boarder.goto(RIDING_HOME);
      await expect(bell(boarder)).toHaveAccessibleName("Powiadomienia");
      await boarder.goto(NOTIFICATIONS_ROUTE);
      await expect(notifications(boarder)).toHaveCount(1);
      await expect(newNotifications(boarder)).toHaveCount(0);
    });
  } finally {
    await boarderContext.close();
    await ownerContext.close();
  }
});
