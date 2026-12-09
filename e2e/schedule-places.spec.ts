import { expect, test, type Page } from "@playwright/test";
import {
  addHorse,
  addPlace,
  expectSlot,
  expectSlotChoices,
  expectSlotDialogFits,
  expectSlotDraft,
  saveSchedule,
  seedDay,
  setSlot,
  signUpOwnerWithStable,
  waitForIslands,
} from "./helpers";

/**
 * Wybór placu w oknie slotu przy wielu placach (#196, spec #192): do sześciu placów do wyboru okno pokazuje pola
 * wyboru, powyżej — listę rozwijaną; plac nieaktywny, ale użyty w dniu, zostaje w wyborze z dopiskiem
 * „(nieaktywny)” i da się go zostawić albo zmienić.
 *
 * Świeży właściciel per uruchomienie (jak `places.spec.ts`): placu się nie usuwa, więc siedem placów nie może
 * trafić do ośrodka z seeda. Nowy ośrodek ma jeden plac „Plac”, a właściciel jest jego jedynym instruktorem.
 */

/** Nazwa placu tuż pod limitem 60 znaków — nie może rozepchnąć okna ani pola siatki. */
const LONG_PLACE = "Kryta ujeżdżalnia przy starej stodole za brzozowym laskiem";
const SIX_PLACES = ["Plac", "Plac 2", "Plac 3", "Plac 4", "Plac 5", "Plac 6"];

/** Otwiera grafik dnia i ustawia dzień: godziny 9:00–11:00, koń Bella, właściciel jako instruktor dnia. */
async function openDay(page: Page, day: string, owner: string): Promise<void> {
  await page.goto(`/osrodek/grafik?dzien=${day}`);
  await waitForIslands(page);
  await page.getByLabel("Od", { exact: true }).selectOption("9");
  await page.getByLabel("Do", { exact: true }).selectOption("11");
  await page.getByRole("checkbox", { name: "Bella" }).check();
  await page.getByRole("checkbox", { name: owner }).check();
}

test("ośrodek z więcej niż sześcioma placami ustawia plac slotu z listy i zapisuje grafik, a plac nieaktywny zostaje do wyboru", async ({
  page,
}) => {
  test.slow();
  const stamp = String(Date.now());
  const owner = `Właściciel Wielu Placów ${stamp}`;
  const day = seedDay();
  const at = (hour: number) => ({ instructor: owner, hour });

  await test.step("nowy ośrodek z koniem i sześcioma placami", async () => {
    await signUpOwnerWithStable(page, owner, `e2e-many-places-owner-${stamp}@example.com`);
    await page.goto("/osrodek/konie");
    await addHorse(page, "Bella");

    await page.goto("/osrodek/place");
    for (const place of SIX_PLACES.slice(1)) await addPlace(page, place);
  });

  await test.step("sześć placów do wyboru: okno pokazuje pola wyboru", async () => {
    await openDay(page, day, owner);

    await expectSlotChoices(page, at(9), { places: SIX_PLACES, placeControl: "pola wyboru" });
    await expectSlotDraft(page, { ...at(9), seats: 1, place: "Plac" });
  });

  await test.step("siódmy plac: okno pokazuje listę rozwijaną z tym samym wyborem", async () => {
    await page.goto("/osrodek/place");
    await addPlace(page, LONG_PLACE);
    await openDay(page, day, owner);

    await expectSlotChoices(page, at(9), { places: [...SIX_PLACES, LONG_PLACE], placeControl: "lista" });
    await expectSlotDraft(page, { ...at(9), seats: 1, place: "Plac" });
    await expectSlotDialogFits(page, at(9));
  });

  await test.step("plac slotu ustawiony z listy trafia do pola siatki i do bazy", async () => {
    await setSlot(page, { ...at(9), seats: 1, place: LONG_PLACE });
    await setSlot(page, { ...at(10), seats: 1, place: "Plac 3" });
    await expectSlot(page, { ...at(9), seats: 1, place: LONG_PLACE });
    await expectSlot(page, { ...at(10), seats: 1, place: "Plac 3" });

    // Długa nazwa placu nie rozpycha siatki: kalendarz nie przewija się w poziomie.
    const grid = page.getByRole("table").locator("xpath=..");
    expect(await grid.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true);

    await saveSchedule(page);
    await page.goto(`/osrodek/grafik?dzien=${day}`);
    await expectSlot(page, { ...at(9), seats: 1, place: LONG_PLACE });
    await expectSlot(page, { ...at(10), seats: 1, place: "Plac 3" });
    await expectSlotDraft(page, { ...at(9), seats: 1, place: LONG_PLACE, removable: true });
  });

  await test.step("plac zdezaktywowany po ułożeniu dnia jest w wyborze z dopiskiem „(nieaktywny)”", async () => {
    await page.goto("/osrodek/place");
    await page.getByRole("button", { name: "Dezaktywuj — Plac 3", exact: true }).click();
    await page.waitForURL(/\/osrodek\/place(\?|$)/);
    await page.goto(`/osrodek/grafik?dzien=${day}`);

    await expectSlotChoices(page, at(10), {
      places: ["Plac", "Plac 2", "Plac 3 (nieaktywny)", "Plac 4", "Plac 5", "Plac 6", LONG_PLACE],
      placeControl: "lista",
    });
    await expectSlotDraft(page, { ...at(10), seats: 1, place: "Plac 3 (nieaktywny)" });
  });

  await test.step("plac nieaktywny da się zostawić: zapis innej zmiany go nie rusza", async () => {
    await setSlot(page, { ...at(9), seats: 1, place: "Plac 2" });
    await saveSchedule(page);
    await page.goto(`/osrodek/grafik?dzien=${day}`);

    await expectSlot(page, { ...at(9), seats: 1, place: "Plac 2" });
    await expectSlot(page, { ...at(10), seats: 1, place: "Plac 3" });
  });

  await test.step("plac nieaktywny da się zmienić — potem znika z wyboru i wracają pola wyboru", async () => {
    await setSlot(page, { ...at(10), seats: 1, place: "Plac 4" });
    await saveSchedule(page);
    await page.goto(`/osrodek/grafik?dzien=${day}`);

    await expectSlot(page, { ...at(10), seats: 1, place: "Plac 4" });
    await expectSlotChoices(page, at(10), {
      places: ["Plac", "Plac 2", "Plac 4", "Plac 5", "Plac 6", LONG_PLACE],
      placeControl: "pola wyboru",
    });
  });
});
