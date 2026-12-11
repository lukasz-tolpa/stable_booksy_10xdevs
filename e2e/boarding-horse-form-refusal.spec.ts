import { expect, test } from "@playwright/test";
import { BOARDER, RIDER_A_STATE, STABLE_NAME, STABLE_STATE, runSql } from "./helpers";

/**
 * Formularz „Dodaj konia pensjonatowego” po odmowie (zadanie 215, spec #206, historyjka 13): odmowa — tu adres
 * e-mail bez konta — oddaje formularz z imieniem konia, adresem i dniem przyjazdu, które wpisał właściciel;
 * po udanym wpisie formularz jest pusty (dzień przyjazdu wraca do dzisiejszego).
 *
 * Koń scenariusza ma imię z prefiksem `E2E Formularz`; superuser usuwa takie konie przed i po scenariuszu
 * (kaskada usuwa właściciela, pobyt i powiadomienie pensjonariuszki), więc seed zostaje jak był.
 */
test.use({ storageState: STABLE_STATE });

const BOARDERS_ROUTE = "/osrodek/pensjonariusze";
const HORSE_PREFIX = "E2E Formularz";

function removeScenarioHorses(): void {
  runSql(
    `delete from public.horses h using public.stables s
     where s.id = h.stable_id and s.name = '${STABLE_NAME}' and h.name like '${HORSE_PREFIX}%';`,
    "usunąć koni pensjonatowych scenariusza",
  );
}

/** Dzień w strefie ośrodka jako `RRRR-MM-DD`, przesunięty o `offsetDays` od dziś. */
function warsawDay(offsetDays: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());
  const day = new Date(`${today}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offsetDays);
  return day.toISOString().slice(0, 10);
}

test.beforeAll(removeScenarioHorses);
test.afterAll(removeScenarioHorses);

test("po odmowie formularz konia pensjonatowego wraca z wpisanymi wartościami, a po udanym wpisie jest pusty", async ({
  page,
}) => {
  const horse = `${HORSE_PREFIX} ${String(Date.now()).slice(-6)}`;
  const strangerEmail = "nikt-taki@example.com";
  const arrival = warsawDay(-3);

  const name = page.getByLabel("Imię konia");
  const email = page.getByLabel("Adres e-mail pensjonariusza");
  // „Dzień przyjazdu” mają też zwinięte formularze „Nowy pobyt” przy koniach — to jest pole formularza dodawania.
  const arrivalField = page
    .getByRole("form", { name: "Dodaj konia pensjonatowego" })
    .getByLabel("Dzień przyjazdu", { exact: true });
  const submit = page.getByRole("button", { name: "Dodaj konia pensjonatowego" });

  await test.step("odmowa (adres bez konta) zostawia w formularzu imię, adres i dzień przyjazdu", async () => {
    await page.goto(BOARDERS_ROUTE);
    await expect(arrivalField).toHaveValue(warsawDay(0));
    await name.fill(horse);
    await email.fill(strangerEmail);
    await arrivalField.fill(arrival);
    await submit.click();
    await page.waitForURL(/error=/);
    await expect(page.getByRole("alert")).toContainText("Pod tym adresem e-mail nie ma konta");

    await expect(name).toHaveValue(horse);
    await expect(email).toHaveValue(strangerEmail);
    await expect(arrivalField).toHaveValue(arrival);
    // Wpisane wartości nie jadą adresem strony.
    expect(page.url()).not.toContain(encodeURIComponent(strangerEmail));
    expect(page.url()).not.toContain(strangerEmail);
  });

  await test.step("wartości po odmowie są jednorazowe — ponowne wejście na stronę daje pusty formularz", async () => {
    await page.goto(BOARDERS_ROUTE);
    await expect(name).toHaveValue("");
    await expect(email).toHaveValue("");
    await expect(arrivalField).toHaveValue(warsawDay(0));
  });

  await test.step("po poprawieniu adresu koń jest dodany, a formularz pusty", async () => {
    await name.fill(horse);
    await email.fill(strangerEmail);
    await arrivalField.fill(arrival);
    await submit.click();
    await page.waitForURL(/error=/);
    await expect(name).toHaveValue(horse);

    await email.fill(BOARDER.email);
    await submit.click();
    await page.waitForURL(/sukces=kon/);
    await expect(page.getByRole("status").getByText("Dodano konia pensjonatowego.", { exact: true })).toBeVisible();
    await expect(page.getByRole("article", { name: horse })).toBeVisible();

    await expect(name).toHaveValue("");
    await expect(email).toHaveValue("");
    await expect(arrivalField).toHaveValue(warsawDay(0));
  });
});

/**
 * Wpisane pola odkłada się tylko właścicielowi ośrodka (spec #206): żądanie bez sesji i żądanie konta bez ośrodka
 * nie dostają ciasteczka z imieniem konia i adresem e-mail. Takiego żądania nie wyśle żaden formularz aplikacji —
 * idzie wprost do endpointu.
 */
test("endpoint konia pensjonatowego nie odkłada wpisanych pól niezalogowanemu ani kontu bez ośrodka", async ({
  browser,
  baseURL,
}) => {
  const origin = new URL(baseURL ?? "").origin;

  for (const { who, storageState } of [
    { who: "bez sesji", storageState: { cookies: [], origins: [] } },
    { who: "konto bez ośrodka", storageState: RIDER_A_STATE },
  ]) {
    await test.step(who, async () => {
      const context = await browser.newContext({ storageState });
      try {
        // Raz z polami, które przechodzą walidację, raz z pustym imieniem — odmowa walidacji też nie odkłada pól.
        for (const name of [`${HORSE_PREFIX} obcy`, ""]) {
          const response = await context.request.post("/api/boarding/horse", {
            form: { name, email: BOARDER.email, arrival: warsawDay(0) },
            headers: { Origin: origin },
            maxRedirects: 0,
          });
          expect(response.status(), "endpoint odpowiada przekierowaniem").toBe(302);
          const cookies = response.headersArray().filter((header) => header.name.toLowerCase() === "set-cookie");
          expect(
            cookies.filter((cookie) => cookie.value.startsWith("kon_pensjonatowy_formularz=")),
            "ciasteczko z wpisanymi polami",
          ).toEqual([]);
        }
      } finally {
        await context.close();
      }
    });
  }
});
