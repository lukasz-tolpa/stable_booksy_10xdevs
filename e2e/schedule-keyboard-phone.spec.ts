import { chromium, expect, test, type Locator, type Page } from "@playwright/test";
import {
  addHorse,
  addPlace,
  closeSlot,
  expectNoHorizontalScroll,
  expectSlot,
  openSlot,
  saveSchedule,
  scheduleGrid,
  seedDay,
  setSlot,
  signUpOwnerWithStable,
  slotCell,
  slotDialog,
  STABLE_STATE,
  waitForIslands,
  wholeDayButton,
} from "./helpers";

/**
 * Grafik dnia klawiaturą i na telefonie (#198, spec #192): cały dzień da się ułożyć i zapisać bez myszy, fokus
 * po zamknięciu okna slotu wraca na pole, z którego je otwarto, a na szerokości 360 px okno mieści się na
 * ekranie, kontrolki mają co najmniej 44 px wysokości i kalendarz przewija się w poziomie z przyklejoną kolumną
 * godzin.
 *
 * Dwa pierwsze scenariusze zakładają świeżego właściciela (jak `schedule-calendar.spec.ts`) i nie dotykają
 * ośrodka z seeda. Trzeci ogląda grafik ośrodka z seeda z trzema instruktorami dnia i niczego nie zapisuje.
 */

const PHONE = { width: 360, height: 740 };
/** Najmniejsza wysokość celu dotyku. */
const TOUCH_TARGET = 44;

/**
 * Przechodzi klawiszem Tab (albo Shift+Tab) do podanego elementu — tak jak osoba bez myszy, bez liczenia
 * przystanków po drodze.
 */
async function tabTo(page: Page, target: Locator, key: "Tab" | "Shift+Tab" = "Tab"): Promise<void> {
  for (let presses = 0; presses < 80; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      return;
    }
    await page.keyboard.press(key);
  }
  await expect(target, "element osiągalny klawiszem Tab").toBeFocused();
}

/** Element z fokusem ma widoczny obrys (sam, albo — pole wyboru — jego etykieta). */
async function expectFocusRing(target: Locator, what: string): Promise<void> {
  await expect(target, `fokus: ${what}`).toBeFocused();
  const ring = await target.evaluate((element) => {
    const drawn = (box: Element | null) => {
      if (!box) return false;
      const style = getComputedStyle(box);
      return style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
    };
    return drawn(element) || drawn(element.closest("label"));
  });
  expect(ring, `widoczny fokus: ${what}`).toBe(true);
}

/** Zaznacza pole wyboru (chip konia albo instruktora) spacją; zaznaczonego nie rusza. */
async function checkWithKeyboard(page: Page, name: string): Promise<void> {
  const box = page.getByRole("checkbox", { name, exact: true });
  await tabTo(page, box);
  if (!(await box.isChecked())) {
    await page.keyboard.press("Space");
  }
  await expect(box).toBeChecked();
}

/** Wysokości przycisków siatki (pola slotów i „Ustaw cały dzień”) — każdy jest celem dotyku. */
async function expectGridTouchTargets(page: Page): Promise<void> {
  const heights = await scheduleGrid(page)
    .getByRole("button")
    .evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().height)));
  expect(heights.length, "przyciski siatki").toBeGreaterThan(0);
  expect(Math.min(...heights), "najniższy cel dotyku w siatce").toBeGreaterThanOrEqual(TOUCH_TARGET);
}

/**
 * Otwarte okno slotu mieści się na ekranie: nie wychodzi poza jego szerokość, nic go nie rozpycha w poziomie,
 * a każda kontrolka (przyciski, lista, pola wyboru z etykietą) leży w oknie i ma co najmniej 44 px wysokości.
 */
async function expectDialogFitsPhone(page: Page): Promise<void> {
  const report = await slotDialog(page).evaluate((dialog) => {
    const frame = dialog.getBoundingClientRect();
    return {
      screen: document.documentElement.clientWidth,
      left: frame.left,
      right: frame.right,
      overflow: dialog.scrollWidth - dialog.clientWidth,
      controls: [...dialog.querySelectorAll("button, select, label:not([for])")].map((control) => {
        const box = control.getBoundingClientRect();
        return {
          name: (control.getAttribute("aria-label") ?? control.textContent).trim(),
          height: Math.round(box.height),
          inside: box.left >= frame.left && box.right <= frame.right,
        };
      }),
    };
  });

  expect(report.left, "lewa krawędź okna").toBeGreaterThanOrEqual(0);
  expect(report.right, "prawa krawędź okna").toBeLessThanOrEqual(report.screen);
  expect(report.overflow, "okno przewija się w poziomie").toBeLessThanOrEqual(0);
  expect(report.controls.length, "kontrolki okna").toBeGreaterThan(0);
  for (const control of report.controls) {
    expect(control.height, `wysokość celu dotyku: ${control.name}`).toBeGreaterThanOrEqual(TOUCH_TARGET);
    expect(control.inside, `kontrolka w oknie: ${control.name}`).toBe(true);
  }
}

test("właściciel na telefonie (360 px) dodaje slot i zapisuje grafik: okno mieści się na ekranie, cele dotyku mają co najmniej 44 px", async ({
  page,
}) => {
  test.slow();
  const stamp = String(Date.now());
  const owner = `Właściciel Telefonu ${stamp}`;
  const day = seedDay();
  const at = (hour: number) => ({ instructor: owner, hour });

  // Dwa konie: limit 2 o 9:00 mieści się w koniach dnia, więc serwer przyjmuje zapis (SB007).
  await test.step("nowy ośrodek z dwoma końmi i dwoma placami", async () => {
    await signUpOwnerWithStable(page, owner, `e2e-phone-owner-${stamp}@example.com`);
    await page.goto("/osrodek/konie");
    await addHorse(page, "Bella");
    await addHorse(page, "Kasztan");
    await page.goto("/osrodek/place");
    await addPlace(page, "Hala");
  });

  await test.step("grafik dnia na szerokości telefonu mieści się na ekranie, a pola siatki są celami dotyku", async () => {
    await page.setViewportSize(PHONE);
    await page.goto(`/osrodek/grafik?dzien=${day}`);
    await waitForIslands(page);
    await page.getByLabel("Od", { exact: true }).selectOption("9");
    await page.getByLabel("Do", { exact: true }).selectOption("11");
    await page.getByRole("checkbox", { name: "Bella" }).check();
    await page.getByRole("checkbox", { name: "Kasztan" }).check();
    await page.getByRole("checkbox", { name: owner }).check();

    await expect(page.getByRole("rowheader")).toHaveText(["9:00", "10:00"]);
    await expectNoHorizontalScroll(page);
    await expectGridTouchTargets(page);
  });

  await test.step("okno nowego slotu mieści się na ekranie; „Gotowe” wpisuje slot do siatki", async () => {
    await openSlot(page, at(9));
    await expectDialogFitsPhone(page);
    await closeSlot(page, "Anuluj");

    await setSlot(page, { ...at(9), seats: 2, place: "Hala" });
    await expectSlot(page, { ...at(9), seats: 2, place: "Hala", kind: "rekreacyjny" });
    await expectSlot(page, { ...at(10), seats: 0 });
    await expectGridTouchTargets(page);
    await expectNoHorizontalScroll(page);
  });

  await test.step("okno istniejącego slotu — z „Usuń slot” — też mieści się na ekranie", async () => {
    await openSlot(page, at(9));
    await expect(slotDialog(page).getByRole("button", { name: "Usuń slot", exact: true })).toBeVisible();
    await expectDialogFitsPhone(page);
    await closeSlot(page, "Anuluj");
  });

  await test.step("po zapisie i ponownym wejściu siatka pokazuje zapisany slot", async () => {
    await saveSchedule(page);
    await page.goto(`/osrodek/grafik?dzien=${day}`);

    await expectSlot(page, { ...at(9), seats: 2, place: "Hala", kind: "rekreacyjny" });
    await expectSlot(page, { ...at(10), seats: 0 });
  });
});

test("właściciel układa i zapisuje dzień samą klawiaturą: Tab, Enter i spacja, fokus wraca na pole, z którego otwarto okno", async ({
  page,
}) => {
  test.slow();
  const stamp = String(Date.now());
  const owner = `Właściciel Klawiatury ${stamp}`;
  const day = seedDay();
  const dialog = slotDialog(page);
  const first = slotCell(page, { instructor: owner, hour: 7 });
  const second = slotCell(page, { instructor: owner, hour: 8 });
  const wholeDay = wholeDayButton(page, owner);
  const dialogButton = (name: string) => dialog.getByRole("button", { name, exact: true });

  await test.step("nowy ośrodek z koniem", async () => {
    await signUpOwnerWithStable(page, owner, `e2e-keyboard-owner-${stamp}@example.com`);
    await page.goto("/osrodek/konie");
    await addHorse(page, "Bella");
  });

  // Od tego miejsca scenariusz nie używa myszy.
  await test.step("godziny pracy, koń i instruktor dnia — z klawiatury", async () => {
    await page.goto(`/osrodek/grafik?dzien=${day}`);
    await waitForIslands(page);

    // Lista rozwijana pod fokusem przyjmuje wpisaną cyfrę: jedyna godzina na „7” to 7:00, na „9” — 9:00.
    const from = page.getByLabel("Od", { exact: true });
    await tabTo(page, from);
    await page.keyboard.type("7");
    await expect(from).toHaveValue("7");
    const to = page.getByLabel("Do", { exact: true });
    await tabTo(page, to);
    await page.keyboard.type("9");
    await expect(to).toHaveValue("9");

    await checkWithKeyboard(page, "Bella");
    await checkWithKeyboard(page, owner);
    await expect(page.getByRole("rowheader")).toHaveText(["7:00", "8:00"]);
  });

  await test.step("„Ustaw cały dzień” Enterem: okno ma nazwę z dnia i instruktora, po „Gotowe” fokus wraca na przycisk", async () => {
    await tabTo(page, wholeDay);
    await expectFocusRing(wholeDay, "Ustaw cały dzień");
    await page.keyboard.press("Enter");

    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleName(/Cały dzień · 7:00–9:00/);
    await expect(dialog).toHaveAccessibleName(new RegExp(owner));
    // Fokus jest w oknie i zostaje w nim. `:focus`: nie ma lokatora roli „element z fokusem”, a która kontrolka go dostaje, nie jest kontraktem.
    await expect(dialog.locator(":focus")).toHaveCount(1);

    await tabTo(page, dialogButton("Gotowe"));
    await expectFocusRing(dialogButton("Gotowe"), "Gotowe");
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expect(wholeDay).toBeFocused();
    await expect(first).toHaveAccessibleName(`${owner}, 7:00: 1 miejsce, rekreacyjny`);
    await expect(second).toHaveAccessibleName(`${owner}, 8:00: 1 miejsce, rekreacyjny`);
  });

  await test.step("pole siatki Enterem: limit „+” i rodzaj strzałką, po „Gotowe” fokus wraca na to samo pole", async () => {
    await tabTo(page, first);
    await expectFocusRing(first, "pole siatki 7:00");
    await page.keyboard.press("Enter");

    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleName(/7:00–8:00/);
    await expect(dialog).toHaveAccessibleName(new RegExp(owner));

    await tabTo(page, dialogButton("Limit miejsc: więcej"));
    await expectFocusRing(dialogButton("Limit miejsc: więcej"), "Limit miejsc: więcej");
    await page.keyboard.press("Enter");
    await expect(dialog.getByLabel("Limit miejsc", { exact: true })).toHaveText("2");

    const recreation = dialog.getByRole("radio", { name: "rekreacyjny", exact: true });
    const training = dialog.getByRole("radio", { name: "treningowy", exact: true });
    await tabTo(page, recreation);
    await expectFocusRing(recreation, "rodzaj slotu");
    await page.keyboard.press("ArrowDown");
    await expect(training).toBeChecked();
    await expect(training).toBeFocused();

    await tabTo(page, dialogButton("Gotowe"));
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expectFocusRing(first, "pole siatki 7:00 po zamknięciu okna");
    await expect(first).toHaveAccessibleName(`${owner}, 7:00: 2 miejsca, treningowy`);
    await expect(second).toHaveAccessibleName(`${owner}, 8:00: 1 miejsce, rekreacyjny`);
  });

  await test.step("spacja otwiera okno; po Escape i po „Anuluj” fokus wraca na pole i nic się nie zmienia", async () => {
    await page.keyboard.press("Space");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(first).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await tabTo(page, dialogButton("Limit miejsc: więcej"));
    await page.keyboard.press("Enter");
    await tabTo(page, dialogButton("Anuluj"));
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(first).toBeFocused();
    await expect(first).toHaveAccessibleName(`${owner}, 7:00: 2 miejsca, treningowy`);
  });

  await test.step("„Usuń slot” z klawiatury: fokus wraca na pole, które mówi „dodaj slot”", async () => {
    await tabTo(page, second);
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await tabTo(page, dialogButton("Usuń slot"));
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expect(second).toBeFocused();
    await expect(second).toHaveAccessibleName(`${owner}, 8:00: dodaj slot`);
  });

  await test.step("„Zapisz grafik” Enterem; po ponownym wejściu siatka pokazuje ułożony dzień", async () => {
    await tabTo(page, page.getByRole("button", { name: "Zapisz grafik" }));
    const saved = page.waitForResponse(
      (response) => response.url().endsWith("/api/schedule/save") && response.request().method() === "POST",
    );
    await page.keyboard.press("Enter");
    await saved;
    await page.waitForLoadState();
    expect(new URL(page.url()).searchParams.get("error"), "zapis grafiku odrzucony").toBeNull();

    await page.goto(`/osrodek/grafik?dzien=${day}`);
    await expectSlot(page, { instructor: owner, hour: 7, seats: 2, kind: "treningowy" });
    await expectSlot(page, { instructor: owner, hour: 8, seats: 0 });
  });
});

test("przy trzech instruktorach na telefonie kalendarz przewija się w poziomie, a kolumna godzin zostaje widoczna", async ({
  browser,
}) => {
  // Ośrodek z seeda ma trzech instruktorów; scenariusz tylko zaznacza ich w formularzu i niczego nie zapisuje.
  const context = await browser.newContext({ storageState: STABLE_STATE, viewport: PHONE });
  const page = await context.newPage();

  try {
    await page.goto(`/osrodek/grafik?dzien=${seedDay()}`);
    await waitForIslands(page);
    for (const instructor of ["Marek Dębowski", "Joanna Wrona", "Karol Jasny"]) {
      await page.getByRole("checkbox", { name: instructor, exact: true }).check();
    }
    await expect(page.getByRole("columnheader")).toContainText(["Godzina", "Koni zajętych"]);
    for (const instructor of ["Marek Dębowski", "Joanna Wrona", "Karol Jasny"]) {
      await expect(wholeDayButton(page, instructor)).toHaveCount(1);
    }

    // Wiersz pierwszej godziny pracy — tej z listy „Od”.
    const openHour = Number(await page.getByLabel("Od", { exact: true }).inputValue());
    const hour = page.getByRole("rowheader", { name: `${String(openHour)}:00`, exact: true });
    const row = page.getByRole("row").filter({ has: hour });

    await test.step("siatka jest szersza niż ekran, ale przewija się sama — strona nie", async () => {
      expect(await scheduleGrid(page).evaluate((box) => box.scrollWidth > box.clientWidth)).toBe(true);
      await expectNoHorizontalScroll(page);
      await expectGridTouchTargets(page);
    });

    await test.step("po przewinięciu do ostatniej kolumny godzina zostaje przy lewej krawędzi siatki", async () => {
      await hour.scrollIntoViewIfNeeded();
      await scheduleGrid(page).evaluate((box) => {
        box.scrollLeft = box.scrollWidth;
      });

      // `.last()`: komórka „Koni zajętych” nie ma własnej nazwy — jej treść („3 / 5”) zależy od seeda; jest ostatnią w wierszu.
      await expect(row.getByRole("cell").last(), "kolumna „Koni zajętych”").toBeInViewport();
      await expect(hour, "kolumna godzin").toBeInViewport({ ratio: 1 });
      const gridBox = await scheduleGrid(page).boundingBox();
      const hourBox = await hour.boundingBox();
      expect(gridBox && hourBox && Math.abs(hourBox.x - gridBox.x), "godzina przy lewej krawędzi").toBeLessThanOrEqual(
        2,
      );
    });

    await test.step("pole z fokusem nie chowa się pod przyklejoną kolumną godzin", async () => {
      // Kolumna tuż przy kolumnie godzin: instruktorzy stoją alfabetycznie, pierwsza jest Joanna Wrona.
      const cell = slotCell(page, { instructor: "Joanna Wrona", hour: openHour });
      await cell.focus();

      const hourBox = await hour.boundingBox();
      const cellBox = await cell.boundingBox();
      expect(
        hourBox && cellBox && cellBox.x - (hourBox.x + hourBox.width),
        "pole obok kolumny godzin",
      ).toBeGreaterThanOrEqual(0);
    });
  } finally {
    await context.close();
  }
});

/**
 * Otwarte okno slotu blokuje przewijanie strony pod spodem (B-15 z badania person 2026-12-09): kółko myszy nad
 * tłem okna nie rusza grafiku, a po zamknięciu okna strona przewija się jak zwykle. Ośrodek z seeda, bez zapisu.
 */
test("przy otwartym oknie slotu strona pod spodem się nie przewija, po zamknięciu przewija się normalnie", async ({
  browser,
}) => {
  // Niskie okno przeglądarki: strona grafiku na pewno jest dłuższa niż ekran.
  const context = await browser.newContext({ storageState: STABLE_STATE, viewport: { width: 1040, height: 500 } });
  const page = await context.newPage();
  const scrollTop = () => page.evaluate(() => window.scrollY);
  /** Kółko myszy nad lewym górnym rogiem ekranu — przy otwartym oknie to jego tło. */
  const wheelDown = async () => {
    await page.mouse.move(8, 8);
    await page.mouse.wheel(0, 300);
  };

  try {
    await page.goto(`/osrodek/grafik?dzien=${seedDay()}`);
    await waitForIslands(page);
    await page.getByRole("checkbox", { name: "Marek Dębowski", exact: true }).check();
    const opener = wholeDayButton(page, "Marek Dębowski");

    await test.step("okno otwarte: kółko myszy nie przewija strony", async () => {
      await opener.click();
      await expect(slotDialog(page)).toBeVisible();
      const before = await scrollTop();
      await wheelDown();
      // Przewinięcie przyszłoby w najbliższych klatkach — dajemy mu chwilę, zanim uznamy, że go nie ma.
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)));
      expect(await scrollTop(), "strona przewinęła się pod otwartym oknem slotu").toBe(before);
    });

    await test.step("okno zamknięte: strona przewija się normalnie", async () => {
      await closeSlot(page, "Anuluj");
      const before = await scrollTop();
      await wheelDown();
      await expect.poll(scrollTop).toBeGreaterThan(before);
    });
  } finally {
    await context.close();
  }
});

/**
 * Otwarcie okna slotu nie przesuwa strony w bok (spec 206): blokada przewijania chowa pasek przewijania, więc
 * miejsce po nim musi stać tak samo przed otwarciem i po nim — na stronie dłuższej niż ekran i na takiej, która
 * mieści się w całości. Playwright uruchamia Chromium z `--hide-scrollbars` (pasek zerowej szerokości), przy którym
 * usterki nie widać; scenariusz startuje więc własną przeglądarkę bez tej flagi i pomija się tam, gdzie pasek
 * i tak nie zabiera miejsca (paski nakładane). Ośrodek z seeda, bez zapisu.
 */
test("otwarcie okna slotu nie przesuwa strony w bok — na stronie przewijanej i na krótkiej", async ({ baseURL }) => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });

  try {
    const probe = await browser.newPage();
    const scrollbarWidth = await probe.evaluate(() => {
      document.documentElement.style.overflowY = "scroll";
      return window.innerWidth - document.documentElement.clientWidth;
    });
    await probe.close();
    test.skip(scrollbarWidth === 0, "Pasek przewijania nie zabiera tu miejsca — nie ma czego przesunąć.");

    // Niskie okno: strona grafiku na pewno się przewija; bardzo wysokie: mieści się w całości.
    for (const { name, height, scrolls } of [
      { name: "strona przewijana", height: 500, scrolls: true },
      { name: "strona krótka", height: 6000, scrolls: false },
    ]) {
      await test.step(name, async () => {
        const context = await browser.newContext({
          baseURL,
          storageState: STABLE_STATE,
          locale: "pl-PL",
          timezoneId: "Europe/Warsaw",
          viewport: { width: 1040, height },
        });
        const page = await context.newPage();
        const heading = page.getByRole("heading", { level: 1 });
        const place = async () => {
          const box = await heading.boundingBox();
          return { x: box?.x, width: box?.width };
        };

        try {
          await page.goto(`/osrodek/grafik?dzien=${seedDay()}`);
          await waitForIslands(page);
          await page.getByRole("checkbox", { name: "Marek Dębowski", exact: true }).check();
          expect(
            await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight),
            "wysokość okna nie daje strony, o którą chodzi w tym kroku",
          ).toBe(scrolls);

          const before = await place();
          await wholeDayButton(page, "Marek Dębowski").click();
          await expect(slotDialog(page)).toBeVisible();
          expect(await place(), "nagłówek strony przesunął się po otwarciu okna slotu").toEqual(before);

          await closeSlot(page, "Anuluj");
          expect(await place(), "nagłówek strony przesunął się po zamknięciu okna slotu").toEqual(before);
        } finally {
          await context.close();
        }
      });
    }
  } finally {
    await browser.close();
  }
});
