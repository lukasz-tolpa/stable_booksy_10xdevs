import { expect, test, type Page } from "@playwright/test";
import {
  RIDER_A_NAME,
  RIDER_A_STATE,
  STABLE_NAME,
  STABLE_STATE,
  acceptPendingBooking,
  asError,
  assertSlotsRendered,
  bookButton,
  cancelledRow,
  clickCancel,
  dayBookingRow,
  expectSlot,
  hourSection,
  openBookingHistory,
  openStable,
  saveSchedule,
  seedDay,
  setSlot,
  slotItem,
  upcomingRow,
  waitForIslands,
} from "./helpers";

/**
 * Ryzyko #6 (pętla jeźdźca przestaje działać w przeglądarce) i połowa #3 (sukces
 * bez zapisu w bazie), w modelu „zapis na miejsce u instruktora" (ADR-0002, #41).
 * Wyrocznia: ośrodek wystawia miejsce w grafiku, jeździec zapisuje się na nie bez
 * wyboru konia, zapis czeka na przyjęcie (#124), ośrodek go przyjmuje, zapis pojawia się
 * na liście dnia ośrodka jako „bez konia", ośrodek
 * przydziela konia (jeździec go widzi) i odwołuje zapis (#42), jeździec zapisuje się
 * ponownie na zwolnione miejsce i sam odwołuje. Dowodem trwałości jest plakietka
 * „Twój zapis", wiersz w „Moje zapisy" i lista dnia ośrodka — nigdy baner sukcesu ani
 * samo przekierowanie.
 *
 * Slot: Karol Jasny o 13:00 w Stadninie Pod Dębem, dzień seeda. Karol nie pracuje
 * w seedzie — dodaje go ośrodek przez formularz grafiku z 1 miejscem o 13:00 (suma
 * limitów o 13: Joanna 1 + Karol 1 = 2 konie dnia). Inny niż Joanna@11 Anny, Joanna@14
 * scenariusza odmowy i Joanna@12 skryptu współbieżności.
 *
 * Sprzątanie: jeśli scenariusz padnie między zapisem a odwołaniem, zapis zostaje
 * odwołany, a Karol wraca poza grafik dnia, żeby powtórka (retry w CI) i następne
 * uruchomienie zaczynały od stanu seeda; błąd sprzątania nigdy nie przykrywa błędu
 * scenariusza.
 */
test.use({ storageState: RIDER_A_STATE });

const INSTRUCTOR = "Karol Jasny";
const OTHER_INSTRUCTOR = "Joanna Wrona";
const HOUR = 13;
/** Koń pracujący w dniu seeda; o 13 nikt inny nie ma przydziału. */
const HORSE = "Bella";
/** Przycisk kroku potwierdzenia przy odwołaniu zapisu aktywnego. */
const CONFIRM_CANCEL = "Potwierdź odwołanie";

/** Ośrodek ustawia, czy Karol pracuje w dniu seeda (z 1 miejscem o 13:00), i zapisuje grafik. */
async function setInstructorWorking(stablePage: Page, working: boolean): Promise<void> {
  const day = seedDay();
  await stablePage.goto(`/osrodek/grafik?dzien=${day}`);
  await waitForIslands(stablePage);
  await stablePage.getByRole("checkbox", { name: INSTRUCTOR, exact: true }).setChecked(working);
  if (working) {
    await setSlot(stablePage, { instructor: INSTRUCTOR, hour: HOUR, seats: 1 });
  }
  await saveSchedule(stablePage);

  // Dowód z bazy, nie ze stanu formularza: po przeładowaniu wartości idą z grafiku.
  await stablePage.reload();
  await waitForIslands(stablePage);
  const checkbox = stablePage.getByRole("checkbox", { name: INSTRUCTOR, exact: true });
  if (working) {
    await expect(checkbox).toBeChecked();
    await expectSlot(stablePage, { instructor: INSTRUCTOR, hour: HOUR, seats: 1 });
  } else {
    await expect(checkbox).not.toBeChecked();
  }
}

test("jeździec przechodzi pełną pętlę: grafik ośrodka → slot instruktora → zapis → lista ośrodka → Moje zapisy → odwołanie", async ({
  page,
  browser,
}) => {
  const stableContext = await browser.newContext({ storageState: STABLE_STATE });
  const stablePage = await stableContext.newPage();
  // Obiekt, nie `let`: przypisania wewnątrz callbacków `test.step` są niewidoczne
  // dla analizy przepływu TS.
  const state = { booked: false, instructorAdded: false };
  let failure: Error | undefined;

  try {
    await test.step("ośrodek wystawia miejsce u Karola o 13:00", async () => {
      state.instructorAdded = true;
      await setInstructorWorking(stablePage, true);
    });

    const stable = await openStable(page, STABLE_NAME);

    await test.step("lista slotów zgadza się z grafikiem ośrodka", async () => {
      await expect(slotItem(page, HOUR, INSTRUCTOR)).toContainText("1 z 1 wolne");
      await expect(bookButton(page, HOUR, INSTRUCTOR)).toBeVisible();
      await expect(bookButton(page, HOUR, OTHER_INSTRUCTOR)).toBeVisible();
      // Granica [10, 16): 16:00 nie istnieje, 9:00 nie istnieje.
      await expect(hourSection(page, 16)).toHaveCount(0);
      await expect(page.getByText("9:00", { exact: true })).toHaveCount(0);
      // Karol ma miejsce wyłącznie o 13:00.
      await expect(slotItem(page, 12, INSTRUCTOR)).toHaveCount(0);
      // Joanna o 11 ma jedyne miejsce zajęte przez Annę z seeda — cudzy zapis zajmuje miejsce.
      await expect(slotItem(page, 11, OTHER_INSTRUCTOR)).toContainText("0 z 1 wolne");
      await expect(bookButton(page, 11, OTHER_INSTRUCTOR)).toHaveCount(0);
    });

    await test.step("zapis u Karola o 13:00 czeka na przyjęcie, bez wyboru konia", async () => {
      await bookButton(page, HOUR, INSTRUCTOR).click();
      await page.waitForURL(/sukces=1/);
      await expect(
        page.getByText(
          "Zapisano na jazdę. Zapis czeka na przyjęcie przez ośrodek — Twoja jazda jest oznaczona poniżej.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(slotItem(page, HOUR, INSTRUCTOR)).toContainText("Czekasz na przyjęcie");
      state.booked = true;
      await expect(bookButton(page, HOUR, INSTRUCTOR)).toHaveCount(0);
      // Jedna godzina — jeden zapis, także oczekujący: u Joanny o 13 nie da się już zapisać.
      await expect(bookButton(page, HOUR, OTHER_INSTRUCTOR)).toHaveCount(0);
      await expect(slotItem(page, HOUR, OTHER_INSTRUCTOR)).toContainText("Masz już zapis o tej godzinie");
    });

    await test.step("zapis oczekujący jeździec odwołuje jednym kliknięciem, a drugie kliknięcie nie daje błędu", async () => {
      await page.goto("/jezdziec/zapisy");
      const row = upcomingRow(page, STABLE_NAME, INSTRUCTOR);
      await expect(row).toContainText("Czeka na przyjęcie");
      const bookingId = await row.locator('input[name="bookingId"]').inputValue();
      // Zapis oczekujący nie ma kroku potwierdzenia (#214).
      await expect(row.getByRole("button", { name: CONFIRM_CANCEL, includeHidden: true })).toHaveCount(0);

      // Odwołanie trwa: żądanie dostaje pustą odpowiedź, więc strona zostaje taka, jaką jeździec widzi w trakcie —
      // przycisk pokazuje postęp i jest wyłączony, drugie kliknięcie nie wyśle drugiego odwołania.
      await page.route("**/api/bookings/cancel", (route) => route.fulfill({ status: 204 }));
      try {
        await row.getByRole("button", { name: "Odwołaj" }).click();
        await expect(page.getByRole("button", { name: "Odwołuję" })).toBeDisabled();
      } finally {
        // Także po porażce: sprzątanie musi trafić w prawdziwy endpoint.
        await page.unroute("**/api/bookings/cancel");
      }

      // Teraz naprawdę: jedno kliknięcie, bez kroku potwierdzenia.
      await page.reload();
      await row.getByRole("button", { name: "Odwołaj" }).click();
      await page.waitForURL(/sukces=1/);
      state.booked = false;
      await expect(page.getByText("Zapis został odwołany.")).toBeVisible();
      await expect(page.getByText("Nie masz nadchodzących zapisów.")).toBeVisible();

      // Drugie wysłanie tego samego formularza (podwójne kliknięcie bez JavaScriptu) trafia na zapis już
      // odwołany przez jeźdźca — odpowiedzią jest ten sam wynik, nie błąd.
      const again = await page.request.post("/api/bookings/cancel", {
        form: { bookingId },
        headers: { origin: new URL(page.url()).origin },
        maxRedirects: 0,
      });
      expect(again.status()).toBe(302);
      expect(again.headers().location).toContain("sukces=1");

      await openBookingHistory(page);
      await expect(
        cancelledRow(page, STABLE_NAME, INSTRUCTOR).filter({ hasText: "przez Ciebie" }).first(),
      ).toBeVisible();

      // Zapis oczekujący można wysłać ponownie — dalsze kroki idą na nowym zapisie.
      await page.goto(`${stable.path}?dzien=${stable.day}`);
      await assertSlotsRendered(page);
      await bookButton(page, HOUR, INSTRUCTOR).click();
      await page.waitForURL(/sukces=1/);
      await expect(slotItem(page, HOUR, INSTRUCTOR)).toContainText("Czekasz na przyjęcie");
      state.booked = true;
    });

    await test.step("ośrodek przyjmuje zapis — jeździec ma swoje miejsce", async () => {
      await acceptPendingBooking(stablePage, { hour: HOUR, instructor: INSTRUCTOR, rider: RIDER_A_NAME });
      await page.reload();
      await expect(slotItem(page, HOUR, INSTRUCTOR)).toContainText("Twój zapis");
      await expect(slotItem(page, HOUR, INSTRUCTOR)).toContainText("0 z 1 wolne");
    });

    await test.step("zapis pojawia się na liście dnia ośrodka, jeszcze bez konia", async () => {
      await stablePage.goto(`/osrodek/zapisy?dzien=${stable.day}`);
      await expect(stablePage.getByRole("heading", { level: 1, name: "Zapisy dnia" })).toBeVisible();
      const row = dayBookingRow(stablePage, "Aktywne", HOUR, INSTRUCTOR);
      await expect(row).toBeVisible();
      // FR-005: rejestracja wymaga imienia, więc ośrodek widzi jeźdźca, a nie zapas
      // dla profilu bez imienia. To imię podał setup przy zakładaniu konta A.
      await expect(row).toContainText(RIDER_A_NAME);
      await expect(row.getByText("bez konia", { exact: true }).first()).toBeVisible();
    });

    await test.step("jeździec przed przydziałem widzi, że koń zostanie przydzielony", async () => {
      await page.goto("/jezdziec/zapisy");
      await expect(page.getByRole("heading", { level: 2, name: "Nadchodzące" })).toBeVisible();
      const row = upcomingRow(page, STABLE_NAME, INSTRUCTOR);
      await expect(row).toContainText(`${String(HOUR)}:00`);
      await expect(row).toContainText("Koń zostanie przydzielony");
    });

    await test.step("ośrodek przydziela konia, a jeździec widzi go przy swoim zapisie", async () => {
      const row = dayBookingRow(stablePage, "Aktywne", HOUR, INSTRUCTOR);
      const select = row.getByLabel("Koń", { exact: true });
      const horseValue = await select.getByRole("option", { name: HORSE, exact: true }).getAttribute("value");
      await select.selectOption({ label: HORSE });
      await row.getByRole("button", { name: "Zapisz konia" }).click();
      await stablePage.waitForURL(/sukces=przydzial/);
      // Dowód z bazy: po przeładowaniu wybór idzie z przydziału, nie ze stanu formularza.
      await stablePage.reload();
      await expect(
        dayBookingRow(stablePage, "Aktywne", HOUR, INSTRUCTOR).getByLabel("Koń", { exact: true }),
      ).toHaveValue(horseValue ?? "");

      await page.reload();
      await expect(upcomingRow(page, STABLE_NAME, INSTRUCTOR)).toContainText(HORSE);
      await expect(upcomingRow(page, STABLE_NAME, INSTRUCTOR)).not.toContainText("Koń zostanie przydzielony");
    });

    await test.step("ośrodek odwołuje zapis po potwierdzeniu — zapis trafia do odwołanych", async () => {
      const row = dayBookingRow(stablePage, "Aktywne", HOUR, INSTRUCTOR);
      await row.getByText("Odwołaj zapis", { exact: true }).click();
      await row.getByRole("button", { name: "Potwierdź odwołanie" }).click();
      await stablePage.waitForURL(/sukces=odwolanie/);
      state.booked = false;
      await expect(dayBookingRow(stablePage, "Aktywne", HOUR, INSTRUCTOR)).toHaveCount(0);
      // `filter` + `first()`: odwołania tego slotu przez obie strony mają ten sam dzień i godzinę,
      // a powtórka bez `db reset` zostawia wcześniejsze.
      await expect(
        dayBookingRow(stablePage, "Odwołane", HOUR, INSTRUCTOR).filter({ hasText: "przez ośrodek" }).first(),
      ).toBeVisible();
    });

    await test.step("jeździec widzi odwołanie przez ośrodek i zapisuje się ponownie na zwolnione miejsce", async () => {
      await page.goto("/jezdziec/zapisy");
      await expect(page.getByText("Nie masz nadchodzących zapisów.")).toBeVisible();
      await openBookingHistory(page);
      await expect(
        cancelledRow(page, STABLE_NAME, INSTRUCTOR).filter({ hasText: "przez ośrodek" }).first(),
      ).toBeVisible();
      // Odwołany zapis nie pokazuje konia — przydział zniknął razem z odwołaniem.
      await expect(cancelledRow(page, STABLE_NAME, INSTRUCTOR).first()).not.toContainText(HORSE);

      await page.goto(`${stable.path}?dzien=${stable.day}`);
      await assertSlotsRendered(page);
      await expect(slotItem(page, HOUR, INSTRUCTOR)).toContainText("1 z 1 wolne");
      await bookButton(page, HOUR, INSTRUCTOR).click();
      await page.waitForURL(/sukces=1/);
      await expect(slotItem(page, HOUR, INSTRUCTOR)).toContainText("Czekasz na przyjęcie");
      state.booked = true;
      await acceptPendingBooking(stablePage, { hour: HOUR, instructor: INSTRUCTOR, rider: RIDER_A_NAME });
      await page.reload();
      await expect(slotItem(page, HOUR, INSTRUCTOR)).toContainText("Twój zapis");
    });

    await test.step("zapis aktywny jeździec odwołuje dopiero po potwierdzeniu; rezygnacja zostawia zapis", async () => {
      await page.goto("/jezdziec/zapisy");
      await expect(page.getByRole("heading", { level: 2, name: "Nadchodzące" })).toBeVisible();
      const row = upcomingRow(page, STABLE_NAME, INSTRUCTOR);
      await expect(row).toContainText(`${String(HOUR)}:00`);
      await expect(row).toContainText("Koń zostanie przydzielony");
      // „Odwołaj” przy zapisie aktywnym niczego nie wysyła — otwiera krok potwierdzenia (#214).
      const confirm = row.getByRole("button", { name: CONFIRM_CANCEL });
      await expect(confirm).toBeHidden();
      await row.getByText("Odwołaj", { exact: true }).click();
      await expect(confirm).toBeVisible();
      await expect(row).toContainText("Ośrodek już go przyjął");
      await expect(page).toHaveURL(/\/jezdziec\/zapisy$/);

      // Rezygnacja: „Nie odwołuj” zamyka krok, zapis zostaje nietknięty także po przeładowaniu.
      await row.getByText("Nie odwołuj", { exact: true }).click();
      await expect(confirm).toBeHidden();
      await page.reload();
      await expect(row).toContainText(`${String(HOUR)}:00`);
      await expect(row).toContainText("Koń zostanie przydzielony");
      await expect(confirm).toBeHidden();

      await row.getByText("Odwołaj", { exact: true }).click();
      await confirm.click();
      await page.waitForURL(/sukces=1/);
      await expect(page.getByText("Zapis został odwołany.")).toBeVisible();
      state.booked = false;
      await expect(page.getByText("Nie masz nadchodzących zapisów.")).toBeVisible();
      await openBookingHistory(page);
      await expect(page.getByRole("heading", { level: 2, name: "Minione i odwołane" })).toBeVisible();
      // W historii jest też odwołanie przez ośrodek z tego samego slotu; powtórka bez
      // `db reset` zostawia wcześniejsze — stąd `filter` + `first()`.
      await expect(
        cancelledRow(page, STABLE_NAME, INSTRUCTOR).filter({ hasText: "przez Ciebie" }).first(),
      ).toBeVisible();
    });

    await test.step("odwołanie znika z listy ośrodka i zwalnia miejsce", async () => {
      // Przyjęcie ponownego zapisu przeniosło ośrodek na „Zapisy do przyjęcia” — wracamy na listę dnia.
      await stablePage.goto(`/osrodek/zapisy?dzien=${stable.day}`);
      await expect(dayBookingRow(stablePage, "Aktywne", HOUR, INSTRUCTOR)).toHaveCount(0);
      await expect(
        dayBookingRow(stablePage, "Odwołane", HOUR, INSTRUCTOR).filter({ hasText: "przez jeźdźca" }).first(),
      ).toBeVisible();

      await page.goto(`${stable.path}?dzien=${stable.day}`);
      await assertSlotsRendered(page);
      await expect(slotItem(page, HOUR, INSTRUCTOR)).toContainText("1 z 1 wolne");
      await expect(bookButton(page, HOUR, INSTRUCTOR)).toBeVisible();
      await expect(bookButton(page, HOUR, OTHER_INSTRUCTOR)).toBeVisible();
    });
  } catch (error: unknown) {
    failure = asError(error);
  }

  if (state.booked) {
    try {
      await page.goto("/jezdziec/zapisy");
      await clickCancel(upcomingRow(page, STABLE_NAME, INSTRUCTOR));
      await page.waitForURL(/sukces=1/);
      await expect(page.getByText("Zapis został odwołany.")).toBeVisible();
    } catch (cleanupError: unknown) {
      test.info().annotations.push({ type: "cleanup-failed", description: String(cleanupError) });
      failure ??= asError(cleanupError);
    }
  }

  if (state.instructorAdded) {
    try {
      await setInstructorWorking(stablePage, false);
    } catch (cleanupError: unknown) {
      test.info().annotations.push({ type: "cleanup-failed", description: String(cleanupError) });
      failure ??= asError(cleanupError);
    }
  }

  await stableContext.close();

  if (failure !== undefined) {
    throw failure;
  }
});
