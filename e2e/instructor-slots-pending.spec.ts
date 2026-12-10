import { expect, test, type Page } from "@playwright/test";
import {
  INSTRUCTOR_EMAIL,
  RIDER_B_STATE,
  STABLE_NAME,
  asError,
  bookButton,
  hourSection,
  openStable,
  signInToTeaching,
  slotItem,
  spaceTabs,
  upcomingRow,
} from "./helpers";

/**
 * Spec #206, AC #212: „Moje sloty” instruktora nazywają zapis oczekujący. Wyrocznia: po zapisie jeźdźca slot
 * Joanny Wrony pokazuje „zajęte 0 z 1” (miejsce zajmuje tylko zapis aktywny) i „1 czeka na przyjęcie”, a nie
 * „Nikt jeszcze się nie zapisał.”; suma liczb czekających przy slotach zgadza się z liczbą przy zakładce
 * „Zapisy do przyjęcia”; gdy jeździec wycofa zapis, slot znów mówi „Nikt jeszcze się nie zapisał.”. Dowodem są
 * strony wyrenderowane z bazy. Suma jest porównywana z zakładką, nie z liczbą wpisaną na sztywno — inne
 * scenariusze i historia demo mają własne zapisy oczekujące.
 *
 * Slot: Joanna Wrona o 10:00 w Stadninie Pod Dębem, dzień seeda — ten sam co `instructor-booking-acceptance`
 * (jeden worker, oba scenariusze po sobie sprzątają; test-plan §6.3).
 *
 * Sprzątanie: B wycofuje swój zapis, jeśli go założył, a scenariusz nie zrobił tego sam; błąd sprzątania nigdy
 * nie przykrywa błędu scenariusza.
 */
test.use({ storageState: RIDER_B_STATE });

const INSTRUCTOR = "Joanna Wrona";
const HOUR = 10;
const NOBODY = "Nikt jeszcze się nie zapisał.";

/** Suma liczb czekających przy slotach „Moich slotów” („1 czeka na przyjęcie”, „2 czekają na przyjęcie”). */
async function waitingOnSlots(instructorPage: Page): Promise<number> {
  const labels = await instructorPage
    .getByRole("main")
    .getByText(/^\d+ czek\S* na przyjęcie$/)
    .allInnerTexts();
  return labels.reduce((sum, label) => sum + Number.parseInt(label, 10), 0);
}

async function cancelOwnBooking(page: Page): Promise<void> {
  await page.goto("/jezdziec/zapisy");
  await upcomingRow(page, STABLE_NAME, INSTRUCTOR).getByRole("button", { name: "Odwołaj" }).click();
  await page.waitForURL(/sukces=1/);
  await expect(page.getByText("Zapis został odwołany.")).toBeVisible();
}

test("instruktorka widzi przy swoim slocie zapis oczekujący, a nie „Nikt jeszcze się nie zapisał”", async ({
  page,
  browser,
}) => {
  const instructorContext = await browser.newContext();
  const instructorPage = await instructorContext.newPage();
  const state = { booked: false };
  let failure: Error | undefined;

  try {
    await openStable(page, STABLE_NAME);

    await test.step("jeździec zapisuje się na slot instruktorki — zapis czeka na przyjęcie", async () => {
      await expect(slotItem(page, HOUR, INSTRUCTOR)).toContainText("1 z 1 wolne");
      await bookButton(page, HOUR, INSTRUCTOR).click();
      await page.waitForURL(/sukces=1/);
      state.booked = true;
    });

    await test.step("slot pokazuje „zajęte 0 z 1” i „1 czeka na przyjęcie”", async () => {
      await signInToTeaching(instructorPage, INSTRUCTOR_EMAIL);
      await expect(instructorPage.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();

      const slot = hourSection(instructorPage, HOUR);
      await expect(slot).toHaveCount(1);
      await expect(slot.getByText("zajęte 0 z 1", { exact: true })).toBeVisible();
      await expect(slot.getByText("1 czeka na przyjęcie", { exact: true })).toBeVisible();
      await expect(slot.getByText(NOBODY, { exact: true })).toHaveCount(0);
    });

    await test.step("liczby przy slotach zgadzają się z liczbą przy zakładce „Zapisy do przyjęcia”", async () => {
      const waiting = await waitingOnSlots(instructorPage);
      expect(waiting).toBeGreaterThan(0);
      await expect(
        spaceTabs(instructorPage, "Uczę").getByRole("link", { name: "Zapisy do przyjęcia", exact: true }),
      ).toHaveAccessibleDescription(new RegExp(`^${String(waiting)} czek`));
    });

    await test.step("po wycofaniu zapisu slot znów mówi „Nikt jeszcze się nie zapisał.”", async () => {
      await cancelOwnBooking(page);
      state.booked = false;

      await instructorPage.reload();
      const slot = hourSection(instructorPage, HOUR);
      await expect(slot.getByText("zajęte 0 z 1", { exact: true })).toBeVisible();
      await expect(slot.getByText(NOBODY, { exact: true })).toBeVisible();
      await expect(slot.getByText(/czek\S* na przyjęcie/)).toHaveCount(0);
    });
  } catch (error: unknown) {
    failure = asError(error);
  }

  if (state.booked) {
    try {
      await cancelOwnBooking(page);
    } catch (cleanupError: unknown) {
      test.info().annotations.push({ type: "cleanup-failed", description: String(cleanupError) });
      failure ??= asError(cleanupError);
    }
  }

  await instructorContext.close();

  if (failure !== undefined) {
    throw failure;
  }
});
