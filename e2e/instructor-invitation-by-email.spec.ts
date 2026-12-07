import { expect, test } from "@playwright/test";
import {
  INVITATION_LINK_PATTERN,
  ageEmailAttempts,
  instructorCard,
  inviteInstructorByEmail,
  pendingInvitation,
  runSql,
  signUpOwnerWithStable,
  waitForIslands,
} from "./helpers";
import { emailsTo, invitationLinkIn } from "./mailbox";

/**
 * Zaproszenie instruktora samym adresem e-mail (#181, spec #177, US 1–12): właściciel wpisuje tylko adres
 * w formularzu „Zaproś instruktora”, aplikacja wysyła na niego e-mail z linkiem (#185, odczyt z Mailpit), link jako
 * zapas widać raz, a zaproszenie czeka w sekcji „Zaproszenia oczekujące” z adresem i terminem ważności — nie jest
 * instruktorem. „Zaproś ponownie” wysyła nowy link i unieważnia poprzedni,
 * „Wycofaj” zamyka zaproszenie. Przy zaproszeniu stoi, czy i kiedy wysłano e-mail (#186). „Zaproś ponownie” przed upływem 5 minut
 * trafia na limit wysyłki (#187): zaproszenie powstaje bez e-maila; pozostałe scenariusze postarzają próby w bazie.
 * Adres właściciela jest odmawiany polskim komunikatem. Przyjęcie zaproszenia:
 * instructor-invitation-signup.spec.ts (rejestracja z linku) i instructor-invitation-existing-account.spec.ts
 * (istniejące konto, odmowa dla aktywnego instruktora, ponowne zaproszenie dawnego instruktora).
 *
 * Świeży właściciel per uruchomienie: zaproszenia nie gromadzą się w ośrodkach z seeda.
 */
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

/** Dzień i miesiąc za `days` dni, w strefie ośrodka. */
function dayMonth(days: number): string {
  const day = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", timeZone: "Europe/Warsaw" });
  return day.format(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
}

/** Termin zaproszenia wystawionego teraz: ważne 7 dni. */
function validUntil(): string {
  return `Ważne do ${dayMonth(7)}`;
}

/** Stan e-maila wysłanego dziś (#186); godzinę w czasie polskim sprawdza Vitest. */
function sentToday(): RegExp {
  return new RegExp(`^E-mail wysłany ${dayMonth(0)}, \\d{2}:\\d{2}$`);
}

const NOT_SENT = "E-mail niewysłany — przekaż link";

test("właściciel zaprasza instruktora samym adresem, zaprasza ponownie i wycofuje zaproszenie", async ({
  page,
  browser,
}) => {
  const stamp = String(Date.now());
  const owner = `Właściciel Adresów ${stamp}`;
  const ownerEmail = `e2e-email-owner-${stamp}@example.com`;
  const email = `nowy.instruktor.${stamp}@example.com`;

  await test.step("właściciel ma ośrodek, a lista nie ma zaproszeń oczekujących", async () => {
    await signUpOwnerWithStable(page, owner, ownerEmail);
    await page.goto("/osrodek/instruktorzy");
    await expect(page.getByRole("heading", { name: "Zaproś instruktora", exact: true })).toBeVisible();
    // Instruktora nie dodaje się z nazwy (#182): jedyny formularz z polem do wpisania to zaproszenie adresem.
    await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Dodaj instruktora" })).toHaveCount(0);
    await expect(
      instructorCard(page, owner).getByText(ownerEmail, { exact: true }),
      "właściciel jest instruktorem z adresem swojego konta",
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Zaproszenia oczekujące" })).toHaveCount(0);
  });

  let firstLink = "";
  await test.step("„Zaproś instruktora” — potwierdzenie wysłania i link do skopiowania jako zapas", async () => {
    firstLink = await inviteInstructorByEmail(page, `  Nowy.Instruktor.${stamp}@Example.com `);
    const notice = page.getByRole("region", { name: "Link zaproszenia" });
    await expect(
      notice.getByRole("status").getByText(`Wysłaliśmy zaproszenie na adres ${email}`, { exact: true }),
    ).toBeVisible();
    await expect(notice).toContainText("Jeśli e-mail nie dotrze, przekaż link sam.");
    await waitForIslands(page);
    await notice.getByRole("button", { name: "Kopiuj link" }).click();
    await expect(notice.getByRole("button", { name: "Skopiowano" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(firstLink);

    // Długi link nie rozpycha strony na telefonie (CODING_STANDARDS: 390 px bez poziomego przewijania).
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, "strona z linkiem zaproszenia jest szersza niż ekran 390 px").toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  await test.step("e-mail mówi, kto i dokąd zaprasza, ma ten sam link i nie zdradza adresu właściciela", async () => {
    const [received] = await emailsTo(email, 1);
    expect(received.Subject).toBe(`Ośrodek ${owner} zaprasza Cię do prowadzenia jazd`);
    expect(received.From).toMatchObject({ Name: "getona.horse", Address: "zaproszenia@getona.horse" });
    expect(received.ReplyTo.map((reply) => reply.Address)).toEqual(["hello@devtosky.com"]);
    expect(received.Text).toContain(
      `${owner} zaprasza Cię jako instruktora do ośrodka Ośrodek ${owner} w getona.horse.`,
    );
    expect(received.Text).toContain(`działa tylko dla adresu ${email}.`);
    expect(invitationLinkIn(received)).toBe(firstLink);
    expect(JSON.stringify(received)).not.toContain(ownerEmail);
  });

  await test.step("zaproszenie czeka w sekcji oczekujących z adresem i ważnością; nie jest instruktorem", async () => {
    const pending = pendingInvitation(page, email);
    await expect(pending.getByText(validUntil(), { exact: true })).toBeVisible();
    await expect(page.getByRole("article").filter({ hasText: email })).toHaveCount(1);
    // Instruktorem jest tylko właściciel — zaproszenie nie ma karty instruktora ani przełącznika.
    await expect(pending.getByRole("button", { name: "Dezaktywuj" })).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("region", { name: "Link zaproszenia" })).toHaveCount(0);
    await expect(pendingInvitation(page, email)).toBeVisible();
    await expect(
      pendingInvitation(page, email).getByText(sentToday()),
      "stan wysyłki zostaje po odświeżeniu",
    ).toBeVisible();
  });

  await test.step("„Zaproś ponownie” — e-mail z nowym linkiem, link z poprzedniego e-maila nie działa", async () => {
    ageEmailAttempts(email);
    await pendingInvitation(page, email).getByRole("button", { name: "Zaproś ponownie", exact: true }).click();
    await page.waitForURL("**/osrodek/instruktorzy");
    const field = page.getByRole("region", { name: "Link zaproszenia" }).getByLabel("Link zaproszenia");
    await expect(field).toHaveValue(INVITATION_LINK_PATTERN);
    const secondLink = await field.inputValue();
    expect(secondLink).not.toBe(firstLink);
    const links = (await emailsTo(email, 2)).map(invitationLinkIn);
    expect(links).toEqual([secondLink, firstLink]);
    await expect(page.getByRole("region", { name: "Zaproszenia oczekujące" }).getByRole("article")).toHaveCount(1);

    const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      const strangerPage = await stranger.newPage();
      await strangerPage.goto(firstLink);
      await expect(strangerPage.getByRole("heading", { level: 1, name: "Link zaproszenia nie działa" })).toBeVisible();
      await strangerPage.goto(secondLink);
      await expect(strangerPage.getByRole("button", { name: "Załóż konto" })).toBeVisible();
    } finally {
      await stranger.close();
    }
  });

  await test.step("adres właściciela — odmowa z komunikatem", async () => {
    await inviteRefused(page, ownerEmail);
    await expect(page.getByRole("alert")).toContainText(
      "To Twój adres — jako właściciel jesteś już instruktorem w swoim ośrodku.",
    );
  });

  await test.step("„Wycofaj” — zaproszenie znika z oczekujących", async () => {
    await pendingInvitation(page, email).getByRole("button", { name: "Wycofaj", exact: true }).click();
    await page.waitForURL("**/osrodek/instruktorzy");
    await expect(page.getByRole("region", { name: "Zaproszenia oczekujące" })).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});

test("bez zapisanej wysyłki właściciel ma link i „E-mail niewysłany”, a „Zaproś ponownie” pokazuje nową wysyłkę", async ({
  page,
}) => {
  const stamp = String(Date.now());
  const email = `stan.wysylki.${stamp}@example.com`;
  await signUpOwnerWithStable(page, `Właściciel Stanu ${stamp}`, `e2e-stan-owner-${stamp}@example.com`);
  await page.goto("/osrodek/instruktorzy");

  // Worker ma pocztę na stałe z `.dev.vars`, więc zawodzi tu zapis stanu po wysłaniu e-maila: dla listy to ten sam
  // brak chwili wysyłki co przy awarii poczty, a zaproszenie i link mają ten błąd przetrwać.
  setExecuteAllowed("mark_invitation_email_sent", false);
  try {
    await inviteInstructorByEmail(page, email);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(pendingInvitation(page, email).getByText(NOT_SENT, { exact: true })).toBeVisible();
  } finally {
    setExecuteAllowed("mark_invitation_email_sent", true);
  }

  await page.reload();
  await expect(pendingInvitation(page, email).getByText(NOT_SENT, { exact: true })).toBeVisible();

  ageEmailAttempts(email);
  await pendingInvitation(page, email).getByRole("button", { name: "Zaproś ponownie", exact: true }).click();
  await expect(pendingInvitation(page, email).getByText(sentToday())).toBeVisible();
  await expect(page.getByText(NOT_SENT, { exact: true })).toHaveCount(0);
});

test("„Zaproś ponownie” od razu trafia na limit: zaproszenie i link są, e-maila nie ma", async ({ page, browser }) => {
  const stamp = String(Date.now());
  const email = `limit.wysylki.${stamp}@example.com`;
  await signUpOwnerWithStable(page, `Właściciel Limitu ${stamp}`, `e2e-limit-owner-${stamp}@example.com`);
  await page.goto("/osrodek/instruktorzy");
  const firstLink = await inviteInstructorByEmail(page, email);
  await emailsTo(email, 1);

  await pendingInvitation(page, email).getByRole("button", { name: "Zaproś ponownie", exact: true }).click();
  const notice = page.getByRole("region", { name: "Link zaproszenia" });
  await expect(
    notice.getByText("Nie wysłaliśmy e-maila, bo osiągnięto limit wysyłki. Przekaż link sam.", { exact: true }),
  ).toBeVisible();
  const secondLink = await notice.getByLabel("Link zaproszenia").inputValue();
  expect(secondLink).toMatch(INVITATION_LINK_PATTERN);
  expect(secondLink).not.toBe(firstLink);
  await expect(pendingInvitation(page, email).getByText(NOT_SENT, { exact: true })).toBeVisible();
  expect((await emailsTo(email, 1)).map(invitationLinkIn)).toEqual([firstLink]);

  const invitee = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const inviteePage = await invitee.newPage();
    await inviteePage.goto(secondLink);
    await expect(inviteePage.getByRole("button", { name: "Załóż konto" })).toBeVisible();
  } finally {
    await invitee.close();
  }
});

test("dwa szybkie kliknięcia „Zaproś ponownie” wysyłają jeden e-mail i jego link działa", async ({ page, browser }) => {
  const stamp = String(Date.now());
  const email = `dwa.klikniecia.${stamp}@example.com`;
  await signUpOwnerWithStable(page, `Właściciel Kliknięć ${stamp}`, `e2e-klik-owner-${stamp}@example.com`);
  await page.goto("/osrodek/instruktorzy");
  const firstLink = await inviteInstructorByEmail(page, email);
  ageEmailAttempts(email);

  // Drugie kliknięcie pada, gdy e-mail z pierwszego już wyszedł, a odpowiedź jeszcze nie doszła do przeglądarki.
  // Samo `dblclick` tego nie odtwarza: Chromium porzuca pierwsze żądanie, zanim je wyśle.
  let respond = (): void => undefined;
  const secondClick = new Promise<void>((resolve) => {
    respond = resolve;
  });
  // Trasa zostaje do końca testu: `times: 1` zdejmowało przechwytywanie w trakcie przekierowania i strona czasem wisiała.
  let requests = 0;
  await page.route("**/api/instructors/invite", async (route) => {
    requests += 1;
    if (requests > 1) {
      await route.continue();
      return;
    }
    const response = await route.fetch({ maxRedirects: 0 });
    await secondClick;
    await route.fulfill({ response });
  });
  const resend = pendingInvitation(page, email).getByRole("button", { name: "Zaproś ponownie", exact: true });
  // Mysz zamiast lokatora: lokator czekałby z drugim kliknięciem na koniec trwającej nawigacji.
  await resend.hover();
  await page.mouse.down();
  await page.mouse.up();
  await emailsTo(email, 2);
  await page.mouse.down();
  await page.mouse.up();
  respond();
  const field = page.getByRole("region", { name: "Link zaproszenia" }).getByLabel("Link zaproszenia");
  await expect(field).not.toHaveValue(firstLink);
  await expect(pendingInvitation(page, email).getByText(sentToday())).toBeVisible();
  expect(requests, "drugie kliknięcie nic nie wysyła").toBe(1);

  const [resent] = await emailsTo(email, 2);
  const invitee = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const inviteePage = await invitee.newPage();
    await inviteePage.goto(invitationLinkIn(resent));
    await expect(inviteePage.getByRole("button", { name: "Załóż konto" })).toBeVisible();
  } finally {
    await invitee.close();
  }
});

test("formularze zaproszeń wysyłają się raz, a po powrocie przyciskiem Wstecz i bez JavaScriptu działają", async ({
  page,
  browser,
}) => {
  const stamp = String(Date.now());
  const email = `wstecz.${stamp}@example.com`;
  await signUpOwnerWithStable(page, `Właściciel Powrotu ${stamp}`, `e2e-wstecz-owner-${stamp}@example.com`);
  await page.goto("/osrodek/instruktorzy");
  const firstLink = await inviteInstructorByEmail(page, email);
  await waitForIslands(page);

  // Odpowiedź 204 zostawia przeglądarkę na stronie, jak przy żądaniu w toku: widać, co robi kolejne kliknięcie.
  let requests = 0;
  await page.route("**/api/instructors/invite", async (route) => {
    requests += 1;
    await route.fulfill({ status: 204 });
  });
  await page.getByLabel("Adres e-mail instruktora").fill(email);
  for (const button of [
    page.getByRole("button", { name: "Zaproś instruktora", exact: true }),
    pendingInvitation(page, email).getByRole("button", { name: "Zaproś ponownie", exact: true }),
  ]) {
    requests = 0;
    await button.click();
    await expect.poll(() => requests).toBe(1);
    await button.click();
    // Playwright wyłącza bfcache w Chromium, więc powrót do zachowanej strony odtwarza samo zdarzenie.
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await button.click();
    await expect.poll(() => requests, "drugie kliknięcie nic nie wysyła, trzecie (po powrocie) tak").toBe(2);
  }

  ageEmailAttempts(email);
  const withoutScripts = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  try {
    const plainPage = await withoutScripts.newPage();
    await plainPage.goto("/osrodek/instruktorzy");
    await pendingInvitation(plainPage, email).getByRole("button", { name: "Zaproś ponownie", exact: true }).click();
    const field = plainPage.getByRole("region", { name: "Link zaproszenia" }).getByLabel("Link zaproszenia");
    await expect(field).toHaveValue(INVITATION_LINK_PATTERN);
    expect(await field.inputValue()).not.toBe(firstLink);
  } finally {
    await withoutScripts.close();
  }
});

test("błąd bazy przy rezerwacji wysyłki: e-mail nie wychodzi, zaproszenie i link zostają", async ({ page }) => {
  const stamp = String(Date.now());
  const email = `blad.rezerwacji.${stamp}@example.com`;
  await signUpOwnerWithStable(page, `Właściciel Rezerwacji ${stamp}`, `e2e-rezerwacja-owner-${stamp}@example.com`);
  await page.goto("/osrodek/instruktorzy");

  setExecuteAllowed("reserve_invitation_email", false);
  try {
    await inviteInstructorByEmail(page, email);
  } finally {
    setExecuteAllowed("reserve_invitation_email", true);
  }
  await expect(page.getByText("Nie udało się wysłać e-maila. Przekaż link sam.", { exact: true })).toBeVisible();
  await expect(pendingInvitation(page, email).getByText(NOT_SENT, { exact: true })).toBeVisible();
  await emailsTo(email, 0);
});

/** Prawo aplikacji do funkcji wysyłki; po przebiegu przerwanym w środku przywraca je `npx supabase db reset`. */
function setExecuteAllowed(fn: "mark_invitation_email_sent" | "reserve_invitation_email", allowed: boolean): void {
  const [verb, preposition] = allowed ? ["grant", "to"] : ["revoke", "from"];
  runSql(
    `${verb} execute on function public.${fn}(bigint) ${preposition} authenticated;`,
    `zmienić prawa do funkcji ${fn}`,
  );
}

async function inviteRefused(page: import("@playwright/test").Page, email: string): Promise<void> {
  await waitForIslands(page);
  await page.getByLabel("Adres e-mail instruktora").fill(email);
  await page.getByRole("button", { name: "Zaproś instruktora" }).click();
  await page.waitForURL((url) => url.pathname === "/osrodek/instruktorzy" && url.searchParams.has("error"));
  await expect(page.getByRole("region", { name: "Link zaproszenia" })).toHaveCount(0);
}
