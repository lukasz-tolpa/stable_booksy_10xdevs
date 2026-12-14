import { expect, test, type Page } from "@playwright/test";
import {
  PASSWORD,
  TEACHING_HOME,
  instructorCard,
  inviteInstructorByEmail,
  setInstructorActive,
  signUpOwnerWithStable,
  waitForIslands,
} from "./helpers";

/**
 * Zmiana ośrodka przez przyjęcie zaproszenia (#172, spec #162, historyjki 23, 24, 36): instruktor uczący w jednym
 * ośrodku dostaje link zaproszenia z drugiego. Przed przyjęciem widzi ekran z nazwami obu ośrodków („Zaczynasz
 * uczyć w …, przestajesz w …”), po potwierdzeniu trafia na „Moje sloty” nowego ośrodka. Właściciel dawnego ośrodka
 * widzi instruktora wśród nieaktywnych (#180), a „Aktywuj” daje odmowę — osoba uczy już w innym ośrodku.
 * Ponowne zaproszenie do tego samego ośrodka po dezaktywacji nie jest zmianą ośrodka (#182): osoba dostaje zwykłe
 * „Dołącz do ośrodka” i wraca jako ten sam instruktor.
 *
 * Wszystko powstaje świeże per uruchomienie: dwa ośrodki (`signUpOwnerWithStable`) i osoba, która zakłada konto
 * z linku pierwszego z nich. Seed zostaje nietknięty, więc scenariusz nie potrzebuje sprzątania.
 */

/** Właściciel zaprasza osobę samym adresem na stronie Instruktorzy; zwraca link. */
async function invite(owner: Page, email: string): Promise<string> {
  await owner.goto("/osrodek/instruktorzy");
  return inviteInstructorByEmail(owner, email);
}

async function expectMySlotsAt(page: Page, stable: string): Promise<void> {
  await page.waitForURL(`**${TEACHING_HOME}`);
  await expect(page.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
  await expect(page.getByText(`Twoje godziny w ośrodku ${stable}, od dziś.`)).toBeVisible();
}

test("instruktor zmienia ośrodek: link nowego ośrodka, potwierdzenie z nazwami obu, „Moje sloty” nowego", async ({
  page,
  browser,
}) => {
  // Trzy rejestracje i trzy osoby w jednym scenariuszu — domyślny limit testu jest na to za krótki.
  test.slow();
  const stamp = String(Date.now());
  const ownerA = `Właściciel Dawny ${stamp}`;
  const ownerB = `Właściciel Nowy ${stamp}`;
  const stableA = `Ośrodek ${ownerA}`;
  const stableB = `Ośrodek ${ownerB}`;
  // Po przyjęciu zaproszenia instruktor nazywa się tak jak konto (#179).
  const person = `Iga Zmienna ${stamp}`;
  const email = `e2e-change-${stamp}@example.com`;

  const personContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const second = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const personPage = await personContext.newPage();
    const ownerBPage = await second.newPage();

    await test.step("osoba uczy w pierwszym ośrodku: konto założone z jego zaproszenia", async () => {
      await signUpOwnerWithStable(page, ownerA, `e2e-change-owner-a-${stamp}@example.com`);
      const link = await invite(page, email);

      await personPage.goto(link);
      await waitForIslands(personPage);
      await personPage.getByLabel("Imię i nazwisko").fill(person);
      await personPage.getByLabel("Hasło", { exact: true }).fill(PASSWORD);
      await personPage.getByLabel("Powtórz hasło").fill(PASSWORD);
      await personPage.getByRole("button", { name: "Załóż konto" }).click();
      await expectMySlotsAt(personPage, stableA);
    });

    let linkB = "";
    await test.step("drugi ośrodek zaprasza tę samą osobę", async () => {
      await signUpOwnerWithStable(ownerBPage, ownerB, `e2e-change-owner-b-${stamp}@example.com`);
      linkB = await invite(ownerBPage, email);
    });

    await test.step("przed przyjęciem ekran potwierdzenia z nazwami obu ośrodków", async () => {
      await personPage.goto(linkB);
      await expect(personPage.getByText("Zmiana ośrodka", { exact: true })).toBeVisible();
      await expect(personPage.getByRole("heading", { level: 1, name: stableB, exact: true })).toBeVisible();
      const main = personPage.getByRole("main");
      await expect(main).toContainText(`Zaczynasz uczyć w ośrodku ${stableB}, przestajesz w ośrodku ${stableA}.`);
      await expect(main).toContainText(`Instruktor (${person}) zostaje w ośrodku ${stableA} jako nieaktywny`);
      await expect(personPage.getByRole("button", { name: "Przyjmij zaproszenie" })).toHaveCount(0);
      await expect(main.getByRole("link", { name: "Anuluj", exact: true })).toBeVisible();
    });

    await test.step("potwierdzenie prowadzi na „Moje sloty” nowego ośrodka", async () => {
      await personPage.getByRole("button", { name: "Zmień ośrodek", exact: true }).click();
      await expectMySlotsAt(personPage, stableB);
      await expect(personPage.getByText(stableA)).toHaveCount(0);
    });

    await test.step("nowy właściciel widzi instruktora", async () => {
      await ownerBPage.reload();
      await expect(instructorCard(ownerBPage, person).getByText(email, { exact: true })).toBeVisible();
    });

    await test.step("ponowne zaproszenie do tego samego ośrodka po dezaktywacji to zwykłe przyjęcie, nie zmiana ośrodka", async () => {
      await setInstructorActive(ownerBPage, person, false);
      const link = await invite(ownerBPage, email);

      await personPage.goto(link);
      await expect(personPage.getByRole("heading", { level: 1, name: stableB, exact: true })).toBeVisible();
      await expect(personPage.getByText("Zmiana ośrodka", { exact: true })).toHaveCount(0);
      await expect(personPage.getByRole("button", { name: "Zmień ośrodek", exact: true })).toHaveCount(0);
      await personPage.getByRole("button", { name: "Przyjmij zaproszenie" }).click();
      await expectMySlotsAt(personPage, stableB);

      // Ten sam instruktor jest znowu aktywny — nie powstał drugi o tej samej nazwie.
      await ownerBPage.reload();
      await expect(instructorCard(ownerBPage, person)).toHaveCount(1);
      await expect(
        instructorCard(ownerBPage, person).getByRole("button", { name: "Dezaktywuj", exact: true }),
      ).toBeVisible();
    });
  } finally {
    await personContext.close();
    await second.close();
  }

  await test.step("właściciel dawnego ośrodka widzi instruktora wśród nieaktywnych, a „Aktywuj” daje odmowę", async () => {
    await page.goto("/osrodek/instruktorzy");
    const card = instructorCard(page, person);
    await expect(card.getByRole("button", { name: "Dezaktywuj", exact: true })).toHaveCount(0);
    await card.getByRole("button", { name: "Aktywuj", exact: true }).click();
    await page.waitForURL(/\/osrodek\/instruktorzy\?error=/);
    await expect(
      page.getByText(
        "Nie można aktywować: ta osoba uczy już w innym ośrodku. Zaproś ją ponownie, gdy skończy tam uczyć.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(instructorCard(page, person).getByRole("button", { name: "Aktywuj", exact: true })).toBeVisible();
  });
});
