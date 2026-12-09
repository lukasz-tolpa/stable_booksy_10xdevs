import { expect, test, type Page } from "@playwright/test";
import {
  abandonSlotChange,
  addHorse,
  addPlace,
  expectSlot,
  expectSlotChoices,
  expectSlotDraft,
  saveSchedule,
  seedDay,
  setSlot,
  signUpOwnerWithStable,
  submitSchedule,
  waitForIslands,
} from "./helpers";

/**
 * Grafik dnia jako kalendarz z oknem slotu (#194, spec #192): siatka godzina × instruktor dnia, pole slotu
 * słowami, okno slotu z wartościami odziedziczonymi, „Gotowe” tylko dla jednej godziny, wyjście bez zmiany
 * (Anuluj, Escape, tło), „Usuń slot” i zapis tym samym kontraktem pól — po ponownym wejściu siatka pokazuje
 * to, co zapisała baza.
 *
 * Świeży właściciel per uruchomienie (jak `places.spec.ts`): nowy ośrodek ma jeden plac „Plac”, a właściciel
 * jest jego jedynym instruktorem — scenariusz nie dotyka ośrodka z seeda.
 */

const HOURS = [9, 10, 11, 12];

/** Otwiera grafik dnia i ustawia dzień: godziny 9:00–13:00, oba konie, właściciel jako instruktor dnia. */
async function openDay(page: Page, day: string, owner: string): Promise<void> {
  await page.goto(`/osrodek/grafik?dzien=${day}`);
  await waitForIslands(page);
  await page.getByLabel("Od", { exact: true }).selectOption("9");
  await page.getByLabel("Do", { exact: true }).selectOption("13");
  await page.getByRole("checkbox", { name: "Bella" }).check();
  await page.getByRole("checkbox", { name: "Kasztan" }).check();
  await page.getByRole("checkbox", { name: owner }).check();
}

/** Wiersz godziny w kalendarzu — z kolumną „Koni zajętych”. */
function hourRow(page: Page, hour: number) {
  return page
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: `${String(hour)}:00`, exact: true }) });
}

/** Podsumowanie dnia przy „Zapisz grafik”: zdanie o dniu i — gdy są — godziny z za małą liczbą koni (#197). */
function daySummary(page: Page) {
  return page.getByRole("group", { name: "Podsumowanie dnia", exact: true });
}

test("właściciel układa dzień w kalendarzu: okno slotu, dziedziczenie, inny plac i rodzaj w jednej godzinie, usunięcie i zapis", async ({
  page,
}) => {
  test.slow();
  const stamp = String(Date.now());
  const owner = `Właściciel Kalendarza ${stamp}`;
  const day = seedDay();
  const at = (hour: number) => ({ instructor: owner, hour });

  await test.step("nowy ośrodek z dwoma końmi", async () => {
    await signUpOwnerWithStable(page, owner, `e2e-calendar-owner-${stamp}@example.com`);
    await page.goto("/osrodek/konie");
    await addHorse(page, "Bella");
    await addHorse(page, "Kasztan");
  });

  await test.step("kalendarz: wiersz na godzinę, kolumna na instruktora dnia, „Koni zajętych”", async () => {
    await openDay(page, day, owner);

    await expect(page.getByRole("columnheader")).toContainText(["Godzina", owner, "Koni zajętych"]);
    await expect(page.getByRole("rowheader")).toHaveText(["9:00", "10:00", "11:00", "12:00"]);
    for (const hour of HOURS) await expectSlot(page, { ...at(hour), seats: 0 });

    // Zmiana godzin pracy od razu zmienia wiersze.
    await page.getByLabel("Do", { exact: true }).selectOption("11");
    await expect(page.getByRole("rowheader")).toHaveText(["9:00", "10:00"]);
    await page.getByLabel("Do", { exact: true }).selectOption("13");
    await expect(page.getByRole("rowheader")).toHaveText(["9:00", "10:00", "11:00", "12:00"]);
  });

  await test.step("ośrodek z jednym placem: okno bez wyboru placu, pole bez nazwy placu", async () => {
    await expectSlotChoices(page, at(9), { places: [], kinds: ["rekreacyjny", "treningowy"] });
    await expectSlotDraft(page, { ...at(9), seats: 1, kind: "rekreacyjny", removable: false });

    await setSlot(page, { ...at(9), seats: 2 });
    await expectSlot(page, { ...at(9), seats: 2, kind: "rekreacyjny" });
    await expect(page.getByRole("button", { name: `${owner}, 9:00: 2 miejsca, rekreacyjny`, exact: true })).toHaveText(
      "2 miejsca",
    );
    await expect(hourRow(page, 9)).toContainText("komplet");
    await expect(hourRow(page, 9)).toContainText("2 / 2");
  });

  await test.step("odznaczony instruktor traci kolumnę, a ponownie zaznaczony ma ją pustą", async () => {
    await page.getByRole("checkbox", { name: owner }).uncheck();
    await expect(page.getByRole("table")).toHaveCount(0);

    await page.getByRole("checkbox", { name: owner }).check();
    await expect(page.getByRole("columnheader")).toContainText(["Godzina", owner, "Koni zajętych"]);
    for (const hour of HOURS) await expectSlot(page, { ...at(hour), seats: 0 });
  });

  await test.step("właściciel zakłada drugi plac „Hala”", async () => {
    await page.goto("/osrodek/place");
    await addPlace(page, "Hala");
  });

  await test.step("pierwszy slot instruktora startuje z limitem 1, pierwszym placem i rodzajem rekreacyjnym", async () => {
    await openDay(page, day, owner);

    await expectSlotChoices(page, at(9), { places: ["Plac", "Hala"] });
    await expectSlotDraft(page, { ...at(9), seats: 1, place: "Plac", kind: "rekreacyjny", removable: false });
    await setSlot(page, { ...at(9), seats: 2 });
    await expectSlot(page, { ...at(9), seats: 2, place: "Plac", kind: "rekreacyjny" });
  });

  await test.step("pusta godzina dziedziczy z poprzedniej; inny plac i rodzaj wchodzą tylko do tej godziny", async () => {
    await expectSlotDraft(page, { ...at(10), seats: 2, place: "Plac", kind: "rekreacyjny", removable: false });
    await setSlot(page, { ...at(10), seats: 3, place: "Hala", kind: "treningowy" });

    await expectSlot(page, { ...at(10), seats: 3, place: "Hala", kind: "treningowy" });
    await expectSlot(page, { ...at(9), seats: 2, place: "Plac", kind: "rekreacyjny" });
    await expectSlot(page, { ...at(11), seats: 0 });
    // Slot treningowy nie zajmuje koni ośrodka.
    await expect(hourRow(page, 10)).toContainText("0 / 2");

    // Najbliższa wcześniejsza godzina to teraz 10:00; istniejący slot otwiera się ze swoimi wartościami.
    await expectSlotDraft(page, { ...at(11), seats: 3, place: "Hala", kind: "treningowy", removable: false });
    await expectSlotDraft(page, { ...at(9), seats: 2, place: "Plac", kind: "rekreacyjny", removable: true });
  });

  await test.step("„Anuluj”, Escape i klik w tło zamykają okno bez zmiany", async () => {
    for (const how of ["Anuluj", "Escape", "tło"] as const) {
      await abandonSlotChange(page, at(11), how);
      await expectSlot(page, { ...at(11), seats: 0 });

      await abandonSlotChange(page, at(9), how);
      await expectSlot(page, { ...at(9), seats: 2, place: "Plac", kind: "rekreacyjny" });
    }
  });

  await test.step("„Usuń slot” zeruje godzinę", async () => {
    await setSlot(page, { ...at(11), seats: 1, kind: "rekreacyjny" });
    await expectSlot(page, { ...at(11), seats: 1, place: "Hala", kind: "rekreacyjny" });

    await setSlot(page, { ...at(11), seats: 0 });
    await expectSlot(page, { ...at(11), seats: 0 });
    await expectSlot(page, { ...at(10), seats: 3, place: "Hala", kind: "treningowy" });
  });

  await test.step("po zapisie i ponownym wejściu siatka pokazuje zapisane wartości", async () => {
    await saveSchedule(page);
    await page.goto(`/osrodek/grafik?dzien=${day}`);

    await expectSlot(page, { ...at(9), seats: 2, place: "Plac", kind: "rekreacyjny" });
    await expectSlot(page, { ...at(10), seats: 3, place: "Hala", kind: "treningowy" });
    await expectSlot(page, { ...at(11), seats: 0 });
    await expectSlot(page, { ...at(12), seats: 0 });
    await expectSlotDraft(page, { ...at(10), seats: 3, place: "Hala", kind: "treningowy", removable: true });
  });

  await test.step("usunięty i zapisany slot znika z grafiku", async () => {
    await setSlot(page, { ...at(10), seats: 0 });
    await saveSchedule(page);
    await page.goto(`/osrodek/grafik?dzien=${day}`);

    await expectSlot(page, { ...at(10), seats: 0 });
    await expectSlot(page, { ...at(9), seats: 2, place: "Plac", kind: "rekreacyjny" });
  });
});

test("podsumowanie dnia liczy na żywo, ostrzega o godzinie z za małą liczbą koni, a zapis odrzuca serwer", async ({
  page,
}) => {
  test.slow();
  const stamp = String(Date.now());
  const owner = `Właściciel Podsumowania ${stamp}`;
  const day = seedDay();
  const at = (hour: number) => ({ instructor: owner, hour });
  const warning = (hours: string) => daySummary(page).getByText(`Za mało koni: ${hours}`, { exact: true });

  await test.step("nowy ośrodek z dwoma końmi", async () => {
    await signUpOwnerWithStable(page, owner, `e2e-summary-owner-${stamp}@example.com`);
    await page.goto("/osrodek/konie");
    await addHorse(page, "Bella");
    await addHorse(page, "Kasztan");
  });

  await test.step("dzień bez slotów: zdanie z godzinami, instruktorem i końmi, bez ostrzeżenia", async () => {
    await openDay(page, day, owner);

    await expect(daySummary(page)).toHaveText("4 godziny · 1 instruktor · 0 miejsc · 2 konie");
    await expect(daySummary(page)).not.toContainText("Za mało koni");
  });

  await test.step("godzina z kompletem koni: słowo „komplet”, nadal bez ostrzeżenia", async () => {
    await setSlot(page, { ...at(9), seats: 2 });

    await expect(hourRow(page, 9)).toContainText("komplet");
    await expect(hourRow(page, 9)).toContainText("2 / 2");
    await expect(daySummary(page)).toHaveText("4 godziny · 1 instruktor · 2 miejsca · 2 konie");
    await expect(daySummary(page)).not.toContainText("Za mało koni");
  });

  await test.step("o jedno miejsce za dużo: „za mało koni” w wierszu i godzina przy przycisku zapisu", async () => {
    await setSlot(page, { ...at(9), seats: 3 });

    await expect(hourRow(page, 9)).toContainText("za mało koni");
    await expect(hourRow(page, 9)).toContainText("3 / 2");
    await expect(hourRow(page, 9)).not.toContainText("komplet");
    await expect(daySummary(page)).toContainText("4 godziny · 1 instruktor · 3 miejsca · 2 konie");
    await expect(warning("9:00")).toBeVisible();
  });

  await test.step("slot treningowy liczy się do sumy miejsc, ale nie do koni", async () => {
    await setSlot(page, { ...at(10), seats: 4, kind: "treningowy" });

    await expect(hourRow(page, 10)).toContainText("0 / 2");
    await expect(daySummary(page)).toContainText("4 godziny · 1 instruktor · 7 miejsc · 2 konie");
    await expect(warning("9:00")).toBeVisible();
  });

  await test.step("podsumowanie idzie za końmi, godzinami pracy i instruktorami dnia", async () => {
    await page.getByRole("checkbox", { name: "Kasztan" }).uncheck();
    await expect(daySummary(page)).toContainText("4 godziny · 1 instruktor · 7 miejsc · 1 koń");
    await page.getByRole("checkbox", { name: "Kasztan" }).check();

    await page.getByLabel("Do", { exact: true }).selectOption("10");
    await expect(daySummary(page)).toContainText("1 godzina · 1 instruktor · 3 miejsca · 2 konie");
    await page.getByLabel("Do", { exact: true }).selectOption("13");
    await expect(daySummary(page)).toContainText("4 godziny · 1 instruktor · 7 miejsc · 2 konie");

    // Slot rekreacyjny o 11:00 w granicach koni nie dokłada godziny do ostrzeżenia.
    await setSlot(page, { ...at(11), seats: 1, kind: "rekreacyjny" });
    await expect(daySummary(page)).toContainText("4 godziny · 1 instruktor · 8 miejsc · 2 konie");
    await expect(warning("9:00")).toBeVisible();
  });

  await test.step("przeglądarka nie blokuje zapisu — odmawia serwer, komunikatem przy formularzu", async () => {
    await submitSchedule(page);

    await expect(page).toHaveURL(/[?&]error=/);
    await expect(
      page
        .getByRole("form", { name: "Grafik dnia", exact: true })
        .getByText(
          "O 9:00 suma limitów miejsc (3) przekracza liczbę koni pracujących tego dnia (2). Obniż limity w tej godzinie albo dodaj konia.",
          { exact: true },
        ),
    ).toBeVisible();
  });
});
