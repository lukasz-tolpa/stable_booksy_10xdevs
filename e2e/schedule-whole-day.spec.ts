import { expect, test, type Page } from "@playwright/test";
import {
  abandonSlotChange,
  addHorse,
  addPlace,
  expectSlot,
  expectSlotDraft,
  saveSchedule,
  seedDay,
  setSlot,
  signUpOwnerWithStable,
  waitForIslands,
  WHOLE_DAY,
  type SlotValues,
} from "./helpers";

/**
 * Cały dzień instruktora jedną decyzją (#195, spec #192): „Ustaw cały dzień” w nagłówku kolumny otwiera okno
 * slotu „Cały dzień · od–do”, a „Gotowe” wpisuje limit, plac i rodzaj do wszystkich godzin pracy; to samo robi
 * „Ustaw tak samo we wszystkich godzinach tego instruktora” w oknie jednej godziny. „Usuń wszystkie sloty”
 * zeruje kolumnę, a „Anuluj” niczego nie zmienia. Po zapisie i ponownym wejściu każda godzina ma zapisane wartości.
 *
 * Świeży właściciel per uruchomienie (jak `schedule-calendar.spec.ts`): jest jedynym instruktorem swojego
 * ośrodka, więc scenariusz nie dotyka ośrodka z seeda. Kolumny innych instruktorów pilnuje Vitest (`slot.test.ts`).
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

test("właściciel ustawia cały dzień instruktora jedną decyzją: okno całego dnia, „tak samo we wszystkich godzinach”, usunięcie wszystkich i zapis", async ({
  page,
}) => {
  test.slow();
  const stamp = String(Date.now());
  const owner = `Właściciel Dnia ${stamp}`;
  const day = seedDay();
  const at = (hour: number) => ({ instructor: owner, hour });
  const wholeDay = { instructor: owner, hour: WHOLE_DAY } as const;
  /** Każda godzina pracy instruktora ma te same wartości. */
  const expectEveryHour = async (values: Omit<SlotValues, "instructor" | "hour">) => {
    for (const hour of HOURS) await expectSlot(page, { ...at(hour), ...values });
  };

  await test.step("nowy ośrodek z dwoma końmi i dwoma placami", async () => {
    await signUpOwnerWithStable(page, owner, `e2e-whole-day-owner-${stamp}@example.com`);
    await page.goto("/osrodek/konie");
    await addHorse(page, "Bella");
    await addHorse(page, "Kasztan");
    await page.goto("/osrodek/place");
    await addPlace(page, "Hala");
  });

  await test.step("okno całego dnia bez slotów startuje z limitu 1, pierwszego placu i rodzaju rekreacyjnego", async () => {
    await openDay(page, day, owner);

    await expectSlotDraft(page, {
      ...wholeDay,
      seats: 1,
      place: "Plac",
      kind: "rekreacyjny",
      removable: false,
      title: "Cały dzień · 9:00–13:00",
    });
    await expectEveryHour({ seats: 0 });
  });

  await test.step("„Anuluj” w oknie całego dnia niczego nie zmienia", async () => {
    await setSlot(page, { ...at(10), seats: 3, place: "Hala", kind: "treningowy" });

    await abandonSlotChange(page, wholeDay, "Anuluj");

    await expectSlot(page, { ...at(9), seats: 0 });
    await expectSlot(page, { ...at(10), seats: 3, place: "Hala", kind: "treningowy" });
    await expectSlot(page, { ...at(11), seats: 0 });
    await expectSlot(page, { ...at(12), seats: 0 });
  });

  await test.step("okno całego dnia startuje z pierwszego slotu instruktora, a „Gotowe” ustawia wszystkie godziny", async () => {
    await expectSlotDraft(page, { ...wholeDay, seats: 3, place: "Hala", kind: "treningowy", removable: true });

    await setSlot(page, { ...wholeDay, seats: 2, place: "Plac", kind: "rekreacyjny" });

    await expectEveryHour({ seats: 2, place: "Plac", kind: "rekreacyjny" });
    await expect(page.getByRole("rowheader")).toHaveText(["9:00", "10:00", "11:00", "12:00"]);
  });

  await test.step("„Usuń wszystkie sloty” zeruje kolumnę instruktora", async () => {
    await setSlot(page, { ...wholeDay, seats: 0 });

    await expectEveryHour({ seats: 0 });
  });

  await test.step("„Ustaw tak samo we wszystkich godzinach…” w oknie jednej godziny daje ten sam wynik", async () => {
    // Bez zaznaczenia zmiana zostaje w jednej godzinie.
    await setSlot(page, { ...at(11), seats: 1, place: "Plac", kind: "rekreacyjny" });
    await expectSlot(page, { ...at(11), seats: 1, place: "Plac", kind: "rekreacyjny" });
    await expectSlot(page, { ...at(9), seats: 0 });

    await setSlot(page, { ...at(11), seats: 2, place: "Hala", kind: "treningowy", everyHour: true });

    await expectEveryHour({ seats: 2, place: "Hala", kind: "treningowy" });
  });

  await test.step("po zapisie i ponownym wejściu wszystkie godziny instruktora mają zapisane wartości", async () => {
    await saveSchedule(page);
    await page.goto(`/osrodek/grafik?dzien=${day}`);

    await expectEveryHour({ seats: 2, place: "Hala", kind: "treningowy" });
    await expectSlotDraft(page, { ...wholeDay, seats: 2, place: "Hala", kind: "treningowy", removable: true });
  });
});
