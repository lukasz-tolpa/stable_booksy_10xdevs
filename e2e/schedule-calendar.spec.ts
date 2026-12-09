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
    await expect(hourRow(page, 9)).toContainText("pełna");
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
