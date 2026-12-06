import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  DEMO_HINT,
  INSTRUCTOR_EMAIL,
  INSTRUCTOR_NAME,
  RIDER_SETTLEMENT_URL,
  RIDING_HOME,
  SETTLEMENTS_ROUTE,
  STABLE_NAME,
  STABLE_STATE,
  acceptPendingBooking,
  boarderInstructorDay,
  bookButton,
  clearStableRatesAndCosts,
  dayBookingRow,
  grosze,
  hourSection,
  openStable,
  riderBreakdown,
  runSql,
  setTrainingRate,
  settlementCard,
  settlementRiders,
  signIn,
  slotItem,
  spaceSwitcher,
  spaceTabs,
  switchSpace,
} from "./helpers";

/**
 * Instruktorka jest pensjonariuszką (#169, spec #162, ADR-0007): konto Joanny Wrony z seeda to konto osoby
 * powiązane z instruktorką, więc właściciel dodaje jej konia pensjonatowego po adresie e-mail jak każdemu
 * jeźdźcowi. O tym, co widzi, decyduje koń, nie rodzaj konta: w „Jeżdżę” dostaje „Moje konie” i „Zajętość
 * placów”, zapisuje się na slot treningowy innego instruktora na swoim koniu (przy własnym slocie ma
 * wyjaśnienie zamiast zapisu), a w rozliczeniach i w Podsumowaniu miesiąca jest pensjonariuszką — osobno od
 * jazd, które sama prowadzi. Dowodem są strony wyrenderowane z bazy, nie baner sukcesu.
 *
 * Sloty: dzień `current_date + 5` w Stadninie Pod Dębem (seed, blok #169) — sloty treningowe Karola Jasnego
 * o 16:00 i Joanny Wrony o 17:00, po 1 miejscu, bez zapisów. Miniona jazda Joanny (drugi test): slot treningowy
 * właściciela o 11:00 w ostatnim dniu historii demo ze slotami treningowymi — w historii ma limit 0, scenariusz
 * podnosi go na 1 i wraca do 0.
 *
 * W seedzie Joanna NIE jest pensjonariuszką (dowody bazy i inne scenariusze liczą na instruktorkę bez konia),
 * dlatego konia zakłada scenariusz, a superuser usuwa przed każdym testem i po wszystkich: zapisy na tym koniu
 * i zapisy Joanny w dniu scenariusza, stawki, opłaty i koszty ośrodka, wreszcie samego konia (kaskada usuwa
 * właściciela i pobyt) — także po przerwanym biegu.
 */
test.use({ storageState: STABLE_STATE });

const JOANNA_KEY = "99999999-9999-9999-9999-999999999999";
const HORSE = "E2E Iskierka";
const OWNER = "Marek Dębowski";
const OTHER_INSTRUCTOR = "Karol Jasny";
const PLACE = "Duży plac";
const RIDE_HOUR = 16;
const OWN_HOUR = 17;
const PAST_RIDE_HOUR = 11;
const BOARDERS_ROUTE = "/osrodek/pensjonariusze";
const TRAINING_RATE = 15050;
const INDIVIDUAL_RATE = 8000;
const FEE = 120000;

/** Sloty właściciela w minionych dniach ze slotami treningowymi, o godzinie minionej jazdy scenariusza. */
const PAST_RIDE_SLOTS = `
  from public.schedule_slots sl
  join public.schedule_days sd on sd.id = sl.schedule_day_id
  join public.stables s on s.id = sd.stable_id and s.name = '${STABLE_NAME}'
  join public.instructors i on i.id = sl.instructor_id and i.account_id = s.owner_id
  where sd.day < current_date and sl.kind = 'training' and sl.hour = ${String(PAST_RIDE_HOUR)}`;

const SCENARIO_HORSES = `
  select h.id from public.horses h join public.stables s on s.id = h.stable_id
  where s.name = '${STABLE_NAME}' and h.name = '${HORSE}'`;

function removeScenario(): void {
  // Najpierw stawki i opłaty: obowiązującej opłaty nie usunie kaskada z konia (SB061).
  clearStableRatesAndCosts();
  runSql(
    `delete from public.bookings b using public.schedule_days sd, public.stables s
     where sd.id = b.schedule_day_id and s.id = sd.stable_id and s.name = '${STABLE_NAME}'
       and (b.horse_id in (${SCENARIO_HORSES})
            or (b.rider_id = '${JOANNA_KEY}' and sd.day = '${boarderInstructorDay()}'));
     update public.schedule_slots set seats = 0
     where (schedule_day_id, instructor_id, hour) in (select sl.schedule_day_id, sl.instructor_id, sl.hour ${PAST_RIDE_SLOTS});
     delete from public.horses where id in (${SCENARIO_HORSES});`,
    "usunąć konia pensjonatowego i zapisów scenariusza instruktorki-pensjonariuszki",
  );
}

/** Ostatni dzień historii demo ze slotem treningowym właściciela — dzień minionej jazdy Joanny. */
function pastRideDay(): string {
  const day = runSql(`select max(sd.day) ${PAST_RIDE_SLOTS};`, "odczytać dnia historii demo ze slotem treningowym", [
    "-At",
  ]).trim();
  expect(day, DEMO_HINT).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  return day;
}

/**
 * Stan, którego przeglądarka nie utworzy: koń pensjonatowy Joanny z pobytem od tygodnia przed minioną jazdą
 * i sama jazda — aktywny zapis na slot treningowy właściciela (konia przydziela wyzwalacz, jak przy zapisie).
 */
function addBoardingHorseWithPastRide(day: string): void {
  runSql(
    `insert into public.horses (stable_id, name, kind)
     select s.id, '${HORSE}', 'boarding' from public.stables s where s.name = '${STABLE_NAME}';
     insert into public.horse_owners (horse_id, stable_id, rider_id)
     select h.id, h.stable_id, '${JOANNA_KEY}' from public.horses h where h.id in (${SCENARIO_HORSES});
     insert into public.horse_stays (horse_id, stable_id, arrival_day)
     select h.id, h.stable_id, date '${day}' - 7 from public.horses h where h.id in (${SCENARIO_HORSES});
     update public.schedule_slots set seats = 1
     where (schedule_day_id, instructor_id, hour) in
       (select sl.schedule_day_id, sl.instructor_id, sl.hour ${PAST_RIDE_SLOTS} and sd.day = '${day}');
     insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
     select sl.schedule_day_id, sl.instructor_id, sl.hour, '${JOANNA_KEY}', 'active' ${PAST_RIDE_SLOTS} and sd.day = '${day}';`,
    "założyć konia pensjonatowego instruktorki z minioną jazdą",
  );
}

/** Id konia scenariusza — wartość pozycji listy „Koń” w Zapisach dnia. */
function scenarioHorseId(): string {
  return runSql(`${SCENARIO_HORSES};`, "odczytać konia scenariusza", ["-At"]).trim();
}

/** Bieżący miesiąc bazy `RRRR-MM` (`private.warsaw_month_start()`) — ten, od którego działa „Od tego miesiąca”. */
function currentMonth(): string {
  return runSql("select to_char(private.warsaw_month_start(), 'YYYY-MM');", "odczytać miesiąca", ["-At"]).trim();
}

/** Dziś w strefie ośrodka, tak jak pisze go strona: `22 listopada 2026`. */
function todayText(): string {
  return new Intl.DateTimeFormat("pl-PL", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Warsaw",
  }).format(new Date());
}

function horseCard(page: Page): Locator {
  return page.getByRole("article", { name: HORSE });
}

function boarderTab(page: Page, name: "Moje konie" | "Zajętość placów"): Locator {
  return spaceTabs(page, "Jeżdżę").getByRole("link", { name, exact: true });
}

/** Komórka Zajętości placów: plac scenariusza o danej godzinie. */
function occupancyCell(page: Page, hour: number): Locator {
  return page
    .getByRole("list", { name: "Zajętość placów w godzinach" })
    .getByRole("listitem", { name: `${PLACE}, ${String(hour)}:00`, exact: true });
}

/**
 * Wiersz jeźdźca na liście sekcji Podsumowania miesiąca. Po początku tekstu wiersza, nie po samym nazwisku:
 * „Joanna Wrona” stoi też — jako instruktorka — przy jazdach innych jeźdźców, zwiniętych pod ich wierszami.
 */
function summaryRiderRow(list: Locator, rider: string): Locator {
  return list.getByRole("listitem").filter({ hasText: new RegExp(`^\\s*${rider}\\s+\\d+ jazd`) });
}

/** Jazdy na rozwijanych listach jeźdźców Podsumowania miesiąca (także zwiniętych) — jedna pozycja na jazdę. */
function rideItems(page: Page): Locator {
  return page
    .getByRole("list", { name: /^Jazdy — /, includeHidden: true })
    .getByRole("listitem", { includeHidden: true });
}

/** Wiersz „Jazdy: N × stawka = kwota” rozliczenia jeźdźca: liczba jazd, stawka i kwota w groszach. */
async function ridesLine(page: Page): Promise<{ rides: number; rate: number; amount: number }> {
  const text = await settlementCard(page)
    .getByText(/^Jazdy: \d+ × /)
    .innerText();
  const [, rides = "", rate = "", amount = ""] = /^Jazdy: (\d+) × (.+) = (.+)$/.exec(text) ?? [];
  return { rides: Number(rides), rate: grosze(rate), amount: grosze(amount) };
}

/** „Do zapłaty” rozliczenia jeźdźca — jedyny element karty z samą kwotą. */
async function dueOf(page: Page): Promise<number> {
  return grosze(
    await settlementCard(page)
      .getByText(/^\d[\d\s]*,\d{2}\szł$/)
      .innerText(),
  );
}

test.describe("Instruktorka jest pensjonariuszką", () => {
  test.beforeEach(removeScenario);
  test.afterAll(removeScenario);

  test("właściciel dodaje konia pensjonatowego po adresie instruktorki, a ona zapisuje się na slot treningowy innego instruktora na swoim koniu", async ({
    page,
    browser,
  }) => {
    const day = boarderInstructorDay();
    const today = todayText();
    const joannaContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const joanna = await joannaContext.newPage();

    try {
      await test.step("bez konia pensjonatowego instruktorka nie ma „Moich koni” ani „Zajętości placów”", async () => {
        await signIn(joanna, INSTRUCTOR_EMAIL, RIDING_HOME);
        await expect(spaceSwitcher(joanna).getByRole("link")).toHaveText(["Jeżdżę", "Uczę"]);
        await expect(spaceTabs(joanna, "Jeżdżę").getByRole("link", { name: "Moje zapisy", exact: true })).toBeVisible();
        await expect(boarderTab(joanna, "Moje konie")).toHaveCount(0);
        await expect(boarderTab(joanna, "Zajętość placów")).toHaveCount(0);
      });

      await test.step("właściciel dodaje konia pensjonatowego po adresie e-mail instruktorki", async () => {
        await page.goto(BOARDERS_ROUTE);
        await expect(page.getByRole("heading", { level: 1, name: "Pensjonariusze" })).toBeVisible();
        await page.getByLabel("Imię konia").fill(HORSE);
        await page.getByLabel("Adres e-mail pensjonariusza").fill(INSTRUCTOR_EMAIL);
        await page.getByRole("button", { name: "Dodaj konia pensjonatowego" }).click();
        await page.waitForURL(/sukces=kon/);

        await page.goto(BOARDERS_ROUTE);
        const boarder = page
          .getByRole("list", { name: "Pensjonariusze" })
          .getByRole("listitem")
          .filter({ has: page.getByRole("heading", { level: 2, name: INSTRUCTOR_NAME }) });
        await expect(boarder.getByText(INSTRUCTOR_EMAIL, { exact: true })).toBeVisible();
        await expect(horseCard(page).getByText("w ośrodku", { exact: true })).toBeVisible();
      });

      await test.step("instruktorka widzi „Moje konie”: swojego konia w pobycie od dziś", async () => {
        await joanna.reload();
        await expect(spaceSwitcher(joanna).getByRole("link")).toHaveText(["Jeżdżę", "Uczę"]);
        // Zakładki pensjonariusza daje koń, nie rodzaj konta — także kontu, które ma „Uczę”.
        await expect(boarderTab(joanna, "Moje konie")).toBeVisible();
        await expect(boarderTab(joanna, "Zajętość placów")).toBeVisible();
        await boarderTab(joanna, "Moje konie").click();
        await joanna.waitForURL("**/jezdziec/konie");
        await expect(joanna.getByRole("heading", { level: 1, name: "Moje konie" })).toBeVisible();
        await expect(horseCard(joanna).getByText(STABLE_NAME, { exact: true })).toBeVisible();
        await expect(joanna.getByRole("list", { name: `Pobyty — ${HORSE}` }).getByRole("listitem")).toHaveText([
          `od ${today} — trwa`,
        ]);
      });

      await test.step("i „Zajętość placów”: w dniu scenariusza sloty treningowe Karola i jej własny", async () => {
        await boarderTab(joanna, "Zajętość placów").click();
        await expect(joanna.getByRole("heading", { level: 1, name: "Zajętość placów" })).toBeVisible();
        await expect(joanna.getByText(STABLE_NAME, { exact: true })).toBeVisible();
        await joanna.getByLabel("Wybierz dzień").fill(day);
        await joanna.getByRole("button", { name: "Pokaż" }).click();
        await expect(joanna.getByLabel("Wybierz dzień")).toHaveValue(day);

        const karol = occupancyCell(joanna, RIDE_HOUR).getByRole("listitem").filter({ hasText: OTHER_INSTRUCTOR });
        await expect(karol.getByText("slot treningowy", { exact: true })).toBeVisible();
        await expect(karol).toContainText(/0 zaj\S+ miejsc/);
        await expect(
          occupancyCell(joanna, OWN_HOUR).getByRole("listitem").filter({ hasText: INSTRUCTOR_NAME }),
        ).toBeVisible();
      });

      await test.step("zapisuje się na slot treningowy Karola na swoim koniu; przy własnym slocie ma wyjaśnienie", async () => {
        await openStable(joanna, STABLE_NAME, day);

        const own = slotItem(joanna, OWN_HOUR, INSTRUCTOR_NAME);
        await expect(own.getByText("slot treningowy", { exact: true })).toBeVisible();
        await expect(own.getByText("To Twój slot — nie zapisujesz się u siebie", { exact: true })).toBeVisible();
        await expect(bookButton(joanna, OWN_HOUR, INSTRUCTOR_NAME)).toHaveCount(0);

        const slot = slotItem(joanna, RIDE_HOUR, OTHER_INSTRUCTOR);
        await expect(slot.getByText("slot treningowy", { exact: true })).toBeVisible();
        await expect(slot.getByText(`na koniu ${HORSE}`, { exact: true })).toBeVisible();
        await bookButton(joanna, RIDE_HOUR, OTHER_INSTRUCTOR).click();
        await joanna.waitForURL(/sukces=1/);

        await joanna.reload();
        await expect(
          slotItem(joanna, RIDE_HOUR, OTHER_INSTRUCTOR).getByText("Czekasz na przyjęcie", { exact: true }),
        ).toBeVisible();
        await expect(bookButton(joanna, RIDE_HOUR, OTHER_INSTRUCTOR)).toHaveCount(0);
      });

      await test.step("właściciel przyjmuje zapis: w Zapisach dnia slot treningowy, instruktorka i jej koń", async () => {
        await acceptPendingBooking(page, { hour: RIDE_HOUR, instructor: OTHER_INSTRUCTOR, rider: INSTRUCTOR_NAME });

        await page.goto(`/osrodek/zapisy?dzien=${day}`);
        const row = dayBookingRow(page, "Aktywne", RIDE_HOUR, OTHER_INSTRUCTOR);
        await expect(row.getByText("slot treningowy", { exact: true })).toBeVisible();
        await expect(row.getByText(INSTRUCTOR_NAME, { exact: true })).toBeVisible();
        // Przy slocie treningowym do wyboru są tylko konie pensjonariuszki — tu jej jedyny koń, już przydzielony.
        const horse = row.getByLabel("Koń", { exact: true });
        await expect(horse).toHaveValue(scenarioHorseId());
        await expect(horse.getByRole("option")).toHaveText([HORSE]);
      });

      await test.step("instruktorka ma swój zapis, a Zajętość placów liczy go u Karola", async () => {
        await joanna.reload();
        await expect(
          slotItem(joanna, RIDE_HOUR, OTHER_INSTRUCTOR).getByText("Twój zapis", { exact: true }),
        ).toBeVisible();

        await joanna.goto(`/jezdziec/zajetosc-placow?dzien=${day}`);
        await expect(
          occupancyCell(joanna, RIDE_HOUR).getByRole("listitem").filter({ hasText: OTHER_INSTRUCTOR }),
        ).toContainText(/1 zaj\S+ miejsc/);
      });

      await test.step("w „Uczę” ma swój slot o 17:00; jazda u Karola to nie jej slot", async () => {
        await switchSpace(joanna, "Uczę");
        await expect(joanna.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
        const own = hourSection(joanna, OWN_HOUR);
        await expect(own).toHaveCount(1);
        await expect(own.getByText("zajęte 0 z 1", { exact: true })).toBeVisible();
        await expect(hourSection(joanna, RIDE_HOUR)).toHaveCount(0);
      });
    } finally {
      await joannaContext.close();
    }
  });

  test("instruktorka-pensjonariuszka jest w rozliczeniach z jazdą i opłatą za pensjonat, a Podsumowanie miesiąca liczy ją osobno w „Jeżdżę” i w „Uczę”", async ({
    page,
    browser,
  }) => {
    const day = pastRideDay();
    const rideMonth = day.slice(0, 7);
    const month = currentMonth();
    addBoardingHorseWithPastRide(day);
    setTrainingRate(TRAINING_RATE);

    await test.step("właściciel ustawia opłatę za pensjonat jej konia na „Pensjonariuszach”", async () => {
      await page.goto(BOARDERS_ROUTE);
      const form = horseCard(page).getByRole("form", { name: `Opłata za pensjonat — ${HORSE}` });
      await form.getByLabel("Nowa opłata (zł)").fill("1200");
      await form.getByRole("radio", { name: /^Od tego miesiąca/ }).check();
      await form.getByRole("button", { name: "Zapisz opłatę", exact: true }).click();
      await page.waitForURL(/sukces=oplata#horse-\d+$/);
      await expect(horseCard(page).getByText(/^1\s200,00\szł$/)).toBeVisible();
    });

    await test.step("lista rozliczeń: instruktorka w sekcji „Pensjonariusze” z jazdą i opłatą za pensjonat", async () => {
      await page.goto(`${SETTLEMENTS_ROUTE}?miesiac=${rideMonth}`);
      const card = settlementRiders(page, "Pensjonariusze").filter({ hasText: INSTRUCTOR_NAME });
      await expect(card).toHaveCount(1);
      await expect(card).toContainText("1 jazda");
      await expect(card).toContainText("stawka treningowa ośrodka");
      await expect(card).toContainText(/opłata za pensjonat 1\s200,00\szł/);
      expect(grosze(await card.innerText()), "„Do zapłaty” = jazda + opłata za pensjonat").toBe(TRAINING_RATE + FEE);
      await expect(settlementRiders(page, "Rekreacja").filter({ hasText: INSTRUCTOR_NAME })).toHaveCount(0);

      await card.getByRole("link").click();
      await page.waitForURL(RIDER_SETTLEMENT_URL);
    });

    await test.step("rozliczenie instruktorki: jazda u właściciela na jej koniu po stawce treningowej i opłata za pensjonat", async () => {
      await expect(page.getByRole("heading", { level: 1, name: INSTRUCTOR_NAME })).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(`${SETTLEMENTS_ROUTE}/${JOANNA_KEY}`);
      expect(await ridesLine(page)).toEqual({ rides: 1, rate: TRAINING_RATE, amount: TRAINING_RATE });
      await expect(settlementCard(page).getByText("stawka treningowa ośrodka", { exact: true })).toBeVisible();
      await expect(settlementCard(page).getByText(new RegExp(`^Opłata za pensjonat — ${HORSE}: `))).toHaveText(
        /: 1\s200,00\szł$/,
      );
      expect(await dueOf(page)).toBe(TRAINING_RATE + FEE);

      // „Z kim i na czym”: jedna jazda — u właściciela, na jej koniu pensjonatowym.
      const breakdown = riderBreakdown(page);
      const instructors = breakdown.getByRole("list", { name: "Instruktorzy" }).getByRole("listitem");
      await expect(instructors).toHaveCount(1);
      await expect(instructors.first()).toContainText(OWNER);
      const horses = breakdown.getByRole("list", { name: "Konie" }).getByRole("listitem");
      await expect(horses).toHaveCount(1);
      await expect(horses.first()).toContainText(HORSE);
    });

    await test.step("stawka indywidualna od tego miesiąca: jej jazdy liczą się po niej", async () => {
      // „Od tego miesiąca” dotyczy bieżącego miesiąca bazy; miniona jazda bywa w poprzednim (początek miesiąca).
      const ridesNow = rideMonth === month ? 1 : 0;
      await page.goto(`${SETTLEMENTS_ROUTE}/${JOANNA_KEY}?miesiac=${month}`);
      const rateRegion = page.getByRole("region", { name: "Stawka jeźdźca" });
      await expect(rateRegion.getByText("stawka treningowa ośrodka", { exact: true })).toBeVisible();

      const form = rateRegion.getByRole("form", { name: "Nowa stawka indywidualna" });
      await form.getByLabel("Nowa stawka indywidualna (zł)").fill("80");
      await form.getByRole("radio", { name: /^Od tego miesiąca/ }).check();
      await form.getByRole("button", { name: "Zapisz stawkę indywidualną", exact: true }).click();
      await page.waitForURL(/sukces=1/);

      await page.goto(`${SETTLEMENTS_ROUTE}/${JOANNA_KEY}?miesiac=${month}`);
      await expect(rateRegion.getByText(/^80,00\szł$/)).toBeVisible();
      await expect(rateRegion.getByText("stawka indywidualna", { exact: true })).toBeVisible();
      expect(await ridesLine(page)).toEqual({
        rides: ridesNow,
        rate: INDIVIDUAL_RATE,
        amount: ridesNow * INDIVIDUAL_RATE,
      });
      await expect(settlementCard(page).getByText("stawka indywidualna", { exact: true })).toBeVisible();
      expect(await dueOf(page)).toBe(ridesNow * INDIVIDUAL_RATE + FEE);

      await page.goto(`${SETTLEMENTS_ROUTE}?miesiac=${month}`);
      const card = settlementRiders(page, "Pensjonariusze").filter({ hasText: INSTRUCTOR_NAME });
      await expect(card).toContainText("stawka indywidualna");
      expect(grosze(await card.innerText())).toBe(ridesNow * INDIVIDUAL_RATE + FEE);
    });

    let taughtAtOwner = 0;
    await test.step("Podsumowanie miesiąca właściciela: instruktorka wśród pensjonariuszy, z jazdą u właściciela", async () => {
      await page.goto(`/osrodek/podsumowanie?miesiac=${rideMonth}`);
      const boarders = page.getByRole("list", { name: "Jeźdźcy — Pensjonariusze", exact: true });
      const recreation = page.getByRole("list", { name: "Jeźdźcy — Rekreacja", exact: true });
      await expect(summaryRiderRow(boarders, INSTRUCTOR_NAME)).toContainText(/^\s*Joanna Wrona\s+1 jazda/);
      await expect(recreation.getByRole("listitem").first(), DEMO_HINT).toBeVisible();
      await expect(summaryRiderRow(recreation, INSTRUCTOR_NAME)).toHaveCount(0);

      await summaryRiderRow(boarders, INSTRUCTOR_NAME).getByText(INSTRUCTOR_NAME, { exact: true }).click();
      const rides = page.getByRole("list", { name: `Jazdy — ${INSTRUCTOR_NAME}` }).getByRole("listitem");
      await expect(rides).toHaveCount(1);
      await expect(rides.first()).toContainText(`${String(PAST_RIDE_HOUR)}:00`);
      await expect(rides.first()).toContainText(OWNER);
      await expect(rides.first()).toContainText(HORSE);

      // Wyrocznia dla „Uczę”: jazdy z jej nazwiskiem jako instruktorki — u innych jeźdźców.
      taughtAtOwner = await rideItems(page).filter({ hasText: INSTRUCTOR_NAME }).count();
      expect(taughtAtOwner, DEMO_HINT).toBeGreaterThan(0);
    });

    const joannaContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const joanna = await joannaContext.newPage();
    try {
      await test.step("w „Jeżdżę” Podsumowanie miesiąca pokazuje jej własną jazdę — i tylko ją", async () => {
        await signIn(joanna, INSTRUCTOR_EMAIL, RIDING_HOME);
        await joanna.goto(`/jezdziec/podsumowanie?miesiac=${rideMonth}`);
        await expect(joanna.getByRole("heading", { level: 1, name: "Podsumowanie miesiąca" })).toBeVisible();
        const stable = joanna.getByRole("region", { name: STABLE_NAME });
        await expect(stable.getByText(/^\d+ jazd\S*$/)).toHaveText("1 jazda");
        const rides = stable.getByRole("list", { name: `Jazdy — ${STABLE_NAME}` }).getByRole("listitem");
        await expect(rides).toHaveCount(1);
        await expect(rides.first()).toContainText(`${String(PAST_RIDE_HOUR)}:00`);
        await expect(rides.first()).toContainText(OWNER);
        await expect(rides.first()).toContainText(HORSE);
      });

      await test.step("w „Uczę” — jazdy na jej slotach: tyle, ile u właściciela ma jej nazwisko, bez niej samej", async () => {
        await switchSpace(joanna, "Uczę");
        await joanna.goto(`/instruktor/podsumowanie?miesiac=${rideMonth}`);
        await expect(joanna.getByRole("heading", { level: 1, name: "Podsumowanie miesiąca" })).toBeVisible();
        await expect(rideItems(joanna)).toHaveCount(taughtAtOwner);
        // Jej własna jazda u właściciela nie jest jazdą na jej slocie — nie ma jej wśród jeźdźców.
        await expect(summaryRiderRow(joanna.getByRole("list", { name: /^Jeźdźcy — / }), INSTRUCTOR_NAME)).toHaveCount(
          0,
        );
        await expect(joanna.getByRole("list", { name: `Jazdy — ${INSTRUCTOR_NAME}`, includeHidden: true })).toHaveCount(
          0,
        );
      });
    } finally {
      await joannaContext.close();
    }
  });
});
