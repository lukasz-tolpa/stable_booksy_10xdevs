import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  PASSWORD,
  RIDING_HOME,
  TEACHING_HOME,
  ageEmailAttempts,
  inviteInstructorByEmail,
  pendingInvitation,
  runSql,
  signUpOwnerWithStable,
  switchSpace,
  waitForIslands,
} from "./helpers";

/**
 * Baner zaproszenia w panelu jeźdźca (#207, spec #206, historyjki 1–6): konto, na którego adres ośrodek wystawił
 * zaproszenie, czyta na Starcie, który ośrodek je zaprosił i że ma poprosić o ponowne przesłanie linku — także gdy
 * link zgubiło. Baner nie ma przycisku: zaproszenie przyjmuje się wyłącznie linkiem. Znika po wycofaniu przez
 * właściciela, po przyjęciu linkiem i po wygaśnięciu; konto zaproszone przez dwa ośrodki widzi oba zaproszenia.
 *
 * Zaproszenie jest samym adresem (#181): właściciel wpisuje adres w „Zaproś instruktora”, zaproszenie czeka na
 * liście „Zaproszenia oczekujące” i stamtąd się je wycofuje — instruktora przed przyjęciem nie ma.
 *
 * Wszystko jest świeże per uruchomienie: zaproszona osoba (`e2e-banner-…@example.com`) i dwa ośrodki
 * (`signUpOwnerWithStable`), więc w ośrodkach z seeda nie przybywa instruktorów ani zaproszeń, a scenariusz nie
 * wymaga sprzątania. Wygaśnięcia nie da się wyklikać — jedyny zapis jako superuser przesuwa termin zaproszenia
 * drugiego ośrodka w przeszłość.
 */
function bannerText(stable: string): string {
  return `Ośrodek ${stable} zaprosił Cię jako instruktora. Poproś o ponowne przesłanie linku zaproszenia.`;
}

/** Każdy baner zaproszenia na stronie, bez względu na ośrodek. */
function banners(page: Page) {
  return page.getByText(/zaprosił Cię jako instruktora/);
}

/** Wskazówka „czekam na ośrodek” w pustym stanie Startu (#209) — ustępuje banerowi zaproszenia. */
function waitingHint(page: Page) {
  return page.getByText(/Uczysz jazdy albo masz konia/);
}

/** Start zaproszonej osoby po odświeżeniu: dokładnie te banery, w tej kolejności. */
async function expectBanners(page: Page, stables: string[]): Promise<void> {
  await page.goto(RIDING_HOME);
  await expect(page.getByRole("heading", { level: 2, name: "Ośrodki", exact: true })).toBeVisible();
  await expect(banners(page)).toHaveCount(stables.length);
  if (stables.length > 0) {
    await expect(banners(page)).toHaveText(stables.map(bannerText));
  }
}

/**
 * Właściciel na stronie Instruktorzy zaprasza adres; zwraca link zaproszenia. Ten sam adres zapraszają tu dwa
 * ośrodki jeden po drugim, więc próby wysyłki są postarzane — limit e-maili na adres (#187) nie jest tematem tego
 * scenariusza.
 */
async function invite(owner: Page, email: string): Promise<string> {
  ageEmailAttempts(email);
  await owner.goto("/osrodek/instruktorzy");
  const link = await inviteInstructorByEmail(owner, email);
  await expect(pendingInvitation(owner, email)).toBeVisible();
  return link;
}

/** Świeży ośrodek; zwraca stronę właściciela. Instruktorem jest w nim na razie tylko właściciel. */
async function openStable(
  browser: Browser,
  ownerName: string,
  email: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await signUpOwnerWithStable(page, ownerName, email);
  return { context, page };
}

test("zaproszone konto widzi na Starcie baner z nazwą ośrodka; baner znika po wycofaniu, przyjęciu linkiem i wygaśnięciu", async ({
  browser,
}) => {
  const stamp = String(Date.now());
  const inviteeEmail = `e2e-banner-${stamp}@example.com`;
  const ownerA = `Właściciel Banera A ${stamp}`;
  const ownerB = `Właściciel Banera B ${stamp}`;
  const stableA = `Ośrodek ${ownerA}`;
  const stableB = `Ośrodek ${ownerB}`;

  const invitee = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const inviteePage = await invitee.newPage();
  const a = await openStable(browser, ownerA, `e2e-banner-owner-a-${stamp}@example.com`);
  const b = await openStable(browser, ownerB, `e2e-banner-owner-b-${stamp}@example.com`);

  try {
    await test.step("osoba zakłada konto — bez zaproszenia Start nie ma banera", async () => {
      await inviteePage.goto("/auth/signup");
      await waitForIslands(inviteePage);
      await inviteePage.getByLabel("Imię i nazwisko").fill(`Zaproszona ${stamp}`);
      await inviteePage.getByLabel("Adres e-mail").fill(inviteeEmail);
      await inviteePage.getByLabel("Hasło", { exact: true }).fill(PASSWORD);
      await inviteePage.getByLabel("Powtórz hasło").fill(PASSWORD);
      await inviteePage.getByRole("button", { name: "Załóż konto" }).click();
      await inviteePage.waitForURL(`**${RIDING_HOME}`);
      await expectBanners(inviteePage, []);
      await expect(waitingHint(inviteePage)).toHaveCount(1);
    });

    await test.step("ośrodek zaprasza jej adres — Start mówi, który ośrodek, i nie daje przycisku", async () => {
      await invite(a.page, inviteeEmail);
      await expectBanners(inviteePage, [stableA]);
      // Zaproszone konto wie już, co zrobić — wskazówka „czekam na ośrodek” (#209) nie stoi obok banera.
      await expect(waitingHint(inviteePage)).toHaveCount(0);
      await expect(inviteePage.getByRole("button", { name: /Przyjmij|Odrzuć/ })).toHaveCount(0);
      await expect(inviteePage.getByRole("link", { name: /Przyjmij|Odrzuć/ })).toHaveCount(0);
    });

    await test.step("drugi ośrodek zaprasza ten sam adres — konto widzi oba zaproszenia", async () => {
      await invite(b.page, inviteeEmail);
      await expectBanners(inviteePage, [stableA, stableB]);
    });

    await test.step("właściciel wycofuje zaproszenie — jego baner znika, drugi zostaje", async () => {
      await pendingInvitation(a.page, inviteeEmail).getByRole("button", { name: "Wycofaj", exact: true }).click();
      await a.page.waitForURL("**/osrodek/instruktorzy");
      await expect(a.page.getByRole("region", { name: "Zaproszenia oczekujące" })).toHaveCount(0);
      await expectBanners(inviteePage, [stableB]);
    });

    await test.step("po przyjęciu zaproszenia linkiem baner tego ośrodka znika", async () => {
      const link = await invite(a.page, inviteeEmail);
      await expectBanners(inviteePage, [stableA, stableB]);

      await inviteePage.goto(link);
      await expect(inviteePage.getByRole("heading", { level: 1, name: stableA, exact: true })).toBeVisible();
      await inviteePage.getByRole("button", { name: "Przyjmij zaproszenie", exact: true }).click();
      await inviteePage.waitForURL(`**${TEACHING_HOME}`);
      await expect(inviteePage.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();

      await switchSpace(inviteePage, "Jeżdżę");
      await expectBanners(inviteePage, [stableB]);
    });

    await test.step("po wygaśnięciu zaproszenia baner znika", async () => {
      runSql(
        `
        update public.instructor_invitations inv
        set created_at = now() - interval '8 days', expires_at = now() - interval '1 day'
        from public.stables s
        where s.id = inv.stable_id and s.name = '${stableB}' and inv.revoked_at is null and inv.accepted_at is null;
      `,
        "przesunąć termin zaproszenia w przeszłość",
      );
      await expectBanners(inviteePage, []);
      // Bez żywych zaproszeń wskazówka nie wraca: konto ma już instruktora (#209).
      await expect(waitingHint(inviteePage)).toHaveCount(0);
    });
  } finally {
    await invitee.close();
    await a.context.close();
    await b.context.close();
  }
});
