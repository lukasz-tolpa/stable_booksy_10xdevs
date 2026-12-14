import { expect, test } from "@playwright/test";
import {
  PASSWORD,
  instructorCard,
  inviteInstructorByEmail,
  pendingInvitation,
  signUpOwnerWithStable,
  spaceSwitcher,
  spaceTabs,
  switchSpace,
  waitForIslands,
} from "./helpers";
import { emailsTo, invitationLinkIn } from "./mailbox";

/**
 * Osoba bez konta zakłada je z linku z e-maila z zaproszeniem (#75, #181, #185, US 14–16): właściciel świeżego ośrodka zaprasza samym
 * adresem e-mail, nowa sesja otwiera link z wiadomości w Mailpit, widzi formularz bez wyboru rodzaju konta z zablokowanym adresem i nazwą
 * ośrodka, zakłada konto i trafia do „Moje sloty”. Przyjęcie tworzy instruktora, którego nazwą jest imię i nazwisko
 * z formularza rejestracji (#179) — właściciel widzi go na liście z adresem konta, a zaproszenie znika
 * z oczekujących. Konto z zaproszenia jest kontem osoby (#168): ma przełącznik przestrzeni i w „Jeżdżę” Start
 * z katalogiem ośrodków. Wejście do przestrzeni ośrodka przenosi z powrotem do „Moje sloty”, a wykorzystany link
 * pokazuje powód.
 *
 * Powtarzalność bez `db reset`: świeży ośrodek i świeży adres per uruchomienie — nic w seedzie się nie zmienia.
 */

test("osoba zakłada konto z linku zaproszenia i zostaje instruktorem z nazwą z konta", async ({ page, browser }) => {
  const stamp = String(Date.now());
  const owner = `Właściciel Rejestracji ${stamp}`;
  const stable = `Ośrodek ${owner}`;
  const email = `e2e-instructor-${stamp}@example.com`;
  const fullName = `Nowa Instruktorka ${stamp}`;
  let link = "";

  await test.step("właściciel świeżego ośrodka zaprasza samym adresem", async () => {
    await signUpOwnerWithStable(page, owner, `e2e-signup-owner-${stamp}@example.com`);
    await page.goto("/osrodek/instruktorzy");
    await inviteInstructorByEmail(page, email);
    const [received] = await emailsTo(email, 1);
    link = invitationLinkIn(received);
  });

  const invitee = await browser.newContext();
  try {
    const instructorPage = await invitee.newPage();

    await test.step("link z e-maila otwiera rejestrację bez wyboru roli, z adresem i nazwą ośrodka", async () => {
      await instructorPage.goto(link);
      await waitForIslands(instructorPage);
      await expect(instructorPage.getByRole("heading", { level: 1, name: stable })).toBeVisible();
      const address = instructorPage.getByLabel("Adres e-mail");
      await expect(address).toHaveValue(email);
      await expect(address).not.toBeEditable();
      await expect(instructorPage.getByRole("radio")).toHaveCount(0);
    });

    await test.step("założenie konta prowadzi do „Moje sloty”", async () => {
      await instructorPage.getByLabel("Imię i nazwisko").fill(fullName);
      await instructorPage.getByLabel("Hasło", { exact: true }).fill(PASSWORD);
      await instructorPage.getByLabel("Powtórz hasło").fill(PASSWORD);
      await instructorPage.getByRole("button", { name: "Załóż konto" }).click();
      await instructorPage.waitForURL("**/instruktor");
      await expect(instructorPage.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
    });

    await test.step("konto z zaproszenia jest kontem osoby: ma „Uczę” i „Jeżdżę”", async () => {
      await expect(spaceSwitcher(instructorPage).getByRole("link")).toHaveText(["Jeżdżę", "Uczę"]);
      await expect(spaceSwitcher(instructorPage).getByRole("link", { name: "Uczę", exact: true })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await switchSpace(instructorPage, "Jeżdżę");
      await expect(
        spaceTabs(instructorPage, "Jeżdżę").getByRole("link", { name: "Start i ośrodki", exact: true }),
      ).toHaveAttribute("aria-current", "page");
      await expect(instructorPage.getByRole("heading", { level: 2, name: "Ośrodki", exact: true })).toBeVisible();
      await switchSpace(instructorPage, "Uczę");
    });

    await test.step("wejście do przestrzeni ośrodka przenosi do „Moje sloty”", async () => {
      await instructorPage.goto("/osrodek/instruktorzy");
      await instructorPage.waitForURL("**/instruktor");
      await expect(instructorPage.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
    });
  } finally {
    await invitee.close();
  }

  await test.step("właściciel widzi instruktora z nazwą i adresem konta, zaproszenie nie czeka", async () => {
    await page.goto("/osrodek/instruktorzy");
    const card = instructorCard(page, fullName);
    await expect(card.getByText(email, { exact: true })).toBeVisible();
    await expect(pendingInvitation(page, email)).toHaveCount(0);
  });

  await test.step("wykorzystany link pokazuje powód i prośbę o nowy link", async () => {
    const stranger = await browser.newContext();
    try {
      const strangerPage = await stranger.newPage();
      await strangerPage.goto(link);
      await expect(strangerPage.getByRole("heading", { level: 1, name: "Link zaproszenia nie działa" })).toBeVisible();
      await expect(
        strangerPage.getByText(
          "Ten link zaproszenia został już wykorzystany. Jeśli to Twoje konto, zaloguj się; jeśli nie, poproś właściciela ośrodka o nowy link.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(strangerPage.getByRole("button", { name: "Załóż konto" })).toHaveCount(0);
    } finally {
      await stranger.close();
    }
  });
});
