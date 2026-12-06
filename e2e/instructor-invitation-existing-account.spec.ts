import { expect, test, type Page } from "@playwright/test";
import {
  PASSWORD,
  RIDER_B_STATE,
  RIDING_HOME,
  TEACHING_HOME,
  instructorCard,
  runSql,
  signUpOwnerWithStable,
  spaceSwitcher,
  spaceTabs,
  switchSpace,
  upcomingRow,
  waitForIslands,
} from "./helpers";

/**
 * Zaproszenie przyjmuje konto, które już istnieje (#171, spec #162, historyjki 21–24): właściciel zaprasza
 * instruktora na adres osoby, która ma konto i zapisy. Ta osoba nie zakłada drugiego konta — link prowadzi do
 * logowania, po zalogowaniu wraca do tego samego zaproszenia, przyjmuje je jednym przyciskiem („Dołącz do
 * ośrodka”) i trafia na „Moje sloty”: ma odtąd „Uczę” obok „Jeżdżę”, a jej zapisy zostają. Konto o innym adresie
 * czyta pod tym samym linkiem, na jaki adres wystawiono zaproszenie. Adres powrotu po zalogowaniu działa tylko
 * dla adresu zaproszenia w aplikacji.
 *
 * Zaproszona osoba: Piotr Nowak z seeda (`piotr.nowak@example.com`) — konto osoby z zapisem u Tomasza Lisa
 * o 10:00 w Stajni Nad Rzeką; scenariusz ten zapis tylko czyta. Ośrodek zapraszający jest świeży per uruchomienie
 * (`signUpOwnerWithStable`), więc w ośrodkach z seeda nie przybywa instruktorów ani zaproszeń. Konto o innym
 * adresie to jeździec B z setupu — pod linkiem tylko czyta.
 *
 * Powtarzalność bez `db reset`: konto powiązane nie przyjmie następnego zaproszenia (SB093), więc scenariusz kończy
 * się tak, jak zaczął — Piotr odłącza konto od instruktora drogą aplikacji („Przestań uczyć w tym ośrodku”, #173)
 * i znów jest samym jeźdźcem. Odłączenie jako superuser zostaje tylko na wypadek przerwanego przebiegu: przed
 * scenariuszem zawsze, po nim — gdy scenariusz nie doszedł do odłączenia.
 */
const INVITEE_EMAIL = "piotr.nowak@example.com";
/** Imię i nazwisko konta z seeda — po przyjęciu to nazwa instruktora (#179). */
const INVITEE_NAME = "Piotr Nowak";
const BOOKED_STABLE = "Stajnia Nad Rzeką";
const BOOKED_INSTRUCTOR = "Tomasz Lis";
const LINK_PATTERN = /\/auth\/signup\?zaproszenie=[0-9a-f]{64}$/;

function releaseInvitee(): void {
  runSql(
    `
    update public.instructors i set account_id = null
    from auth.users u
    where u.id = i.account_id and u.email = '${INVITEE_EMAIL}';
  `,
    "odłączyć konta zaproszonej osoby od instruktora",
  );
}

/** Czy scenariusz odłączył konto drogą aplikacji — wtedy sprzątanie po nim nie pisze do bazy. */
const state = { detached: false };

test.beforeAll(releaseInvitee);
test.afterAll(() => {
  if (!state.detached) {
    releaseInvitee();
  }
});

/** Adres strony to adres tego zaproszenia — bez dopisków. */
function onInvitation(link: string) {
  const expected = new URL(link);
  return (url: URL) => url.pathname === expected.pathname && url.search === expected.search;
}

async function expectJoinScreen(page: Page, stable: string): Promise<void> {
  await expect(page.getByText("Dołącz do ośrodka", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: stable, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Przyjmij zaproszenie", exact: true })).toBeVisible();
}

test("osoba z kontem i zapisami przyjmuje zaproszenie: loguje się z linku, dołącza do ośrodka i zachowuje zapisy", async ({
  page,
  browser,
  baseURL,
}) => {
  const stamp = String(Date.now());
  const owner = `Właściciel Dołączeń ${stamp}`;
  const stable = `Ośrodek ${owner}`;
  const instructor = `Piotr Uczący ${stamp}`;
  let link = "";

  await test.step("właściciel świeżego ośrodka zaprasza instruktora na adres osoby, która ma konto", async () => {
    await signUpOwnerWithStable(page, owner, `e2e-join-owner-${stamp}@example.com`);
    await page.goto("/osrodek/instruktorzy");
    await waitForIslands(page);
    await page.getByLabel("Nazwa instruktora").fill(instructor);
    await page.getByRole("button", { name: "Dodaj instruktora" }).click();
    await page.waitForURL("**/osrodek/instruktorzy");
    await waitForIslands(page);

    const card = instructorCard(page, instructor);
    await expect(card.getByText("Bez konta", { exact: true })).toBeVisible();
    await card.getByText("Zaproś", { exact: true }).click();
    await card.getByLabel(`Adres e-mail — ${instructor}`).fill(INVITEE_EMAIL);
    await card.getByRole("button", { name: "Utwórz link zaproszenia" }).click();
    await page.waitForURL("**/osrodek/instruktorzy");

    const field = page.getByRole("region", { name: "Link zaproszenia" }).getByLabel("Link zaproszenia");
    await expect(field).toHaveValue(LINK_PATTERN);
    link = await field.inputValue();
  });

  await test.step("konto o innym adresie czyta, na jaki adres wystawiono zaproszenie, i co może zrobić", async () => {
    const other = await browser.newContext({ storageState: RIDER_B_STATE });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto(link);
      await expect(otherPage.getByRole("heading", { level: 1, name: "Zaproszenie na inny adres" })).toBeVisible();
      const main = otherPage.getByRole("main");
      await expect(main).toContainText(`Zaproszenie do ośrodka ${stable} wystawiono na adres ${INVITEE_EMAIL}`);
      await expect(main).toContainText("poproś właściciela ośrodka o zaproszenie na jego adres");
      await expect(main.getByRole("link", { name: "Zaloguj się na inne konto", exact: true })).toHaveAttribute(
        "href",
        /^\/auth\/signin\?powrot=/,
      );
      await expect(otherPage.getByRole("button", { name: "Przyjmij zaproszenie" })).toHaveCount(0);
      await expect(otherPage.getByRole("button", { name: "Załóż konto" })).toHaveCount(0);
    } finally {
      await other.close();
    }
  });

  const invitee = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const inviteePage = await invitee.newPage();

    await test.step("link nie kończy się ślepą uliczką: zamiast rejestracji jest logowanie na konto zaproszenia", async () => {
      await inviteePage.goto(link);
      await waitForIslands(inviteePage);
      await expect(inviteePage.getByRole("heading", { level: 1, name: stable, exact: true })).toBeVisible();
      await expect(inviteePage.getByLabel("Adres e-mail")).toHaveValue(INVITEE_EMAIL);
      await expect(inviteePage.getByRole("button", { name: "Zaloguj się", exact: true })).toBeVisible();
      await expect(inviteePage.getByRole("button", { name: "Załóż konto" })).toHaveCount(0);
      await expect(inviteePage.getByText(/Konto z tym adresem już istnieje/)).toHaveCount(0);
    });

    await test.step("złe hasło zostawia logowanie z zaproszenia — powrót nie przepada", async () => {
      await inviteePage.getByLabel("Hasło", { exact: true }).fill(`${PASSWORD}-nie-to`);
      await inviteePage.getByRole("button", { name: "Zaloguj się", exact: true }).click();
      await inviteePage.waitForURL((url) => url.pathname === "/auth/signin" && url.searchParams.has("error"));
      await waitForIslands(inviteePage);
      await expect(inviteePage.getByText("Zaproszenie do ośrodka", { exact: true })).toBeVisible();
      await expect(inviteePage.getByLabel("Adres e-mail")).toHaveValue(INVITEE_EMAIL);
    });

    await test.step("po zalogowaniu wraca do tego samego zaproszenia i widzi „Dołącz do ośrodka”", async () => {
      await inviteePage.getByLabel("Hasło", { exact: true }).fill(PASSWORD);
      await inviteePage.getByRole("button", { name: "Zaloguj się", exact: true }).click();
      await inviteePage.waitForURL(onInvitation(link));
      await expectJoinScreen(inviteePage, stable);
    });

    await test.step("jeden przycisk przyjmuje zaproszenie i prowadzi na „Moje sloty”", async () => {
      await inviteePage.getByRole("button", { name: "Przyjmij zaproszenie", exact: true }).click();
      await inviteePage.waitForURL(`**${TEACHING_HOME}`);
      await expect(inviteePage.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
      await expect(spaceSwitcher(inviteePage).getByRole("link")).toHaveText(["Jeżdżę", "Uczę"]);
      await expect(spaceSwitcher(inviteePage).getByRole("link", { name: "Uczę", exact: true })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });

    await test.step("zapisy konta zostają: zapis u Tomasza Lisa stoi w „Moich zapisach”", async () => {
      await switchSpace(inviteePage, "Jeżdżę");
      await spaceTabs(inviteePage, "Jeżdżę").getByRole("link", { name: "Moje zapisy", exact: true }).click();
      await inviteePage.waitForURL("**/jezdziec/zapisy");
      await expect(upcomingRow(inviteePage, BOOKED_STABLE, BOOKED_INSTRUCTOR)).toContainText("10:00");
    });

    await test.step("wykorzystany link mówi zalogowanemu kontu, dlaczego nie działa", async () => {
      await inviteePage.goto(link);
      await expect(inviteePage.getByRole("heading", { level: 1, name: "Link zaproszenia nie działa" })).toBeVisible();
      await expect(inviteePage.getByRole("main")).toContainText("Ten link zaproszenia został już wykorzystany.");
      await expect(inviteePage.getByRole("button", { name: "Przyjmij zaproszenie" })).toHaveCount(0);
      await expect(
        inviteePage.getByRole("main").getByRole("link", { name: "Wróć do swojego konta", exact: true }),
      ).toBeVisible();
    });
  } finally {
    await invitee.close();
  }

  await test.step("właściciel widzi na liście instruktorów, że instruktor ma konto i nazwę z konta", async () => {
    await page.reload();
    await expect(instructorCard(page, instructor)).toHaveCount(0);
    const card = instructorCard(page, INVITEE_NAME);
    await expect(card.getByText("Z kontem", { exact: true })).toBeVisible();
    await expect(card.getByText("Zaproś", { exact: true })).toHaveCount(0);
  });

  await test.step("powrót po zalogowaniu prowadzi tylko pod adres zaproszenia w aplikacji", async () => {
    const app = new URL(baseURL ?? "");
    const invitation = new URL(link);
    const inApp = `${invitation.pathname}${invitation.search}`;
    // Każde logowanie w świeżym kontekście: bez zapamiętanej przestrzeni konto po obu stronach trafia na Start.
    const signInWithReturn = async (powrot: string): Promise<URL> => {
      const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
      try {
        const response = await context.request.post("/api/auth/signin", {
          form: { email: INVITEE_EMAIL, password: PASSWORD, powrot },
          headers: { Origin: app.origin },
          maxRedirects: 0,
        });
        expect(response.status(), "logowanie odpowiada przekierowaniem").toBe(302);
        return new URL(response.headers().location, app);
      } finally {
        await context.close();
      }
    };

    const back = await signInWithReturn(inApp);
    expect(`${back.origin}${back.pathname}${back.search}`, "adres zaproszenia w aplikacji").toBe(
      `${app.origin}${inApp}`,
    );

    for (const outside of [
      `https://evil.example${inApp}`,
      `//evil.example${inApp}`,
      "/osrodek",
      `${inApp}&powrot=https://evil.example`,
    ]) {
      const target = await signInWithReturn(outside);
      expect(`${target.origin}${target.pathname}${target.search}`, `adres powrotu ${outside} przepada`).toBe(
        `${app.origin}${RIDING_HOME}`,
      );
    }
  });

  await test.step("konto przestaje uczyć w ośrodku i znów ma samą „Jeżdżę” — jak przed zaproszeniem", async () => {
    const app = new URL(baseURL ?? "");
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      const response = await context.request.post("/api/auth/signin", {
        form: { email: INVITEE_EMAIL, password: PASSWORD },
        headers: { Origin: app.origin },
        maxRedirects: 0,
      });
      expect(response.status(), "logowanie odpowiada przekierowaniem").toBe(302);
      const inviteePage = await context.newPage();
      await inviteePage.goto("/konto/przestan-uczyc");
      await inviteePage.getByRole("button", { name: "Przestań uczyć", exact: true }).click();
      state.detached = true;
      await inviteePage.waitForURL((url) => url.pathname === RIDING_HOME);
      await expect(
        inviteePage.getByText(`Konto nie jest już powiązane z instruktorem w ośrodku ${stable}.`, { exact: false }),
      ).toBeVisible();
      await expect(spaceSwitcher(inviteePage).getByRole("link")).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});
