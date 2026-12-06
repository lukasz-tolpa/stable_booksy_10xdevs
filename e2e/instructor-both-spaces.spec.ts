import { expect, test, type Page } from "@playwright/test";
import {
  INSTRUCTOR_EMAIL,
  INSTRUCTOR_NAME,
  RIDING_HOME,
  STABLE_NAME,
  TEACHING_HOME,
  asError,
  bookButton,
  bothSpacesDay,
  hourSection,
  openStable,
  signIn,
  signInToTeaching,
  signOutFromFrame,
  slotItem,
  spaceSwitcher,
  spaceTabs,
  switchSpace,
  upcomingRow,
} from "./helpers";

/**
 * Instruktorka po obu stronach (#168, spec #162, ADR-0007): konto Joanny Wrony z seeda jest kontem osoby
 * powiązanym z instruktorką, więc ma „Jeżdżę” i „Uczę”. Wyrocznia: rama pokazuje przełącznik przestrzeni;
 * w „Uczę” Joanna ma swoje sloty, w „Jeżdżę” zapisuje się na jazdę u innego instruktora swojego ośrodka — zapis
 * czeka na przyjęcie i stoi w jej „Moich zapisach” — a przy własnym slocie zamiast zapisu ma wyjaśnienie.
 * Po wylogowaniu i ponownym zalogowaniu trafia do przestrzeni, której używała ostatnio. Dowodem są strony
 * wyrenderowane z bazy po przeładowaniu, nie baner sukcesu.
 *
 * Sloty: dzień `current_date + 4` w Stadninie Pod Dębem (seed, blok #168) — Karol Jasny o 8:00 (Joanna zapisuje
 * się u niego) i Joanna Wrona o 9:00 (jej własny slot), po 1 miejscu, bez zapisów w seedzie. Każda godzina
 * jutrzejszego dnia Joanny należy do innego scenariusza, stąd osobny dzień.
 *
 * Sprzątanie: Joanna odwołuje swój zapis, jeśli go założyła — także po błędzie, logując się ponownie, gdy
 * scenariusz padł po wylogowaniu; błąd sprzątania nigdy nie przykrywa błędu scenariusza.
 */
const OTHER_INSTRUCTOR = "Karol Jasny";
const RIDE_HOUR = 8;
const OWN_HOUR = 9;

/** Segment przełącznika przestrzeni. */
function switcherLink(page: Page, space: "Jeżdżę" | "Uczę") {
  return spaceSwitcher(page).getByRole("link", { name: space, exact: true });
}

test("instruktorka przechodzi między „Uczę” i „Jeżdżę”, zapisuje się u innego instruktora i wraca do ostatnio używanej przestrzeni", async ({
  page,
}) => {
  const state = { booked: false };
  let failure: Error | undefined;

  try {
    await test.step("pierwsze logowanie prowadzi na Start w „Jeżdżę”, a rama ma przełącznik przestrzeni", async () => {
      await signIn(page, INSTRUCTOR_EMAIL, RIDING_HOME);
      await expect(spaceSwitcher(page).getByRole("link")).toHaveText(["Jeżdżę", "Uczę"]);
      await expect(switcherLink(page, "Jeżdżę")).toHaveAttribute("aria-current", "page");
      await expect(switcherLink(page, "Uczę")).not.toHaveAttribute("aria-current", "page");
      await expect(
        spaceTabs(page, "Jeżdżę").getByRole("link", { name: "Start i ośrodki", exact: true }),
      ).toHaveAttribute("aria-current", "page");
    });

    await test.step("przełącznik prowadzi do „Uczę” — „Moje sloty” z własnym slotem za cztery dni", async () => {
      await switchSpace(page, "Uczę");
      await expect(page.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
      await expect(switcherLink(page, "Jeżdżę")).not.toHaveAttribute("aria-current", "page");
      const slot = hourSection(page, OWN_HOUR);
      await expect(slot).toHaveCount(1);
      await expect(slot.getByText("zajęte 0 z 1", { exact: true })).toBeVisible();
    });

    await test.step("przechodzi do „Jeżdżę” i zapisuje się na jazdę u innego instruktora", async () => {
      await switchSpace(page, "Jeżdżę");
      await openStable(page, STABLE_NAME, bothSpacesDay());

      // Własny slot: wyjaśnienie zamiast zapisu (#165) — u siebie się nie zapisuje.
      const own = slotItem(page, OWN_HOUR, INSTRUCTOR_NAME);
      await expect(own.getByText("To Twój slot — nie zapisujesz się u siebie", { exact: true })).toBeVisible();
      await expect(bookButton(page, OWN_HOUR, INSTRUCTOR_NAME)).toHaveCount(0);

      await expect(slotItem(page, RIDE_HOUR, OTHER_INSTRUCTOR)).toContainText("1 z 1 wolne");
      await bookButton(page, RIDE_HOUR, OTHER_INSTRUCTOR).click();
      await page.waitForURL(/sukces=1/);
      state.booked = true;

      await page.reload();
      await expect(
        slotItem(page, RIDE_HOUR, OTHER_INSTRUCTOR).getByText("Czekasz na przyjęcie", { exact: true }),
      ).toBeVisible();
      await expect(bookButton(page, RIDE_HOUR, OTHER_INSTRUCTOR)).toHaveCount(0);
    });

    await test.step("zapis stoi w jej „Moich zapisach” jak u każdego jeźdźca", async () => {
      await spaceTabs(page, "Jeżdżę").getByRole("link", { name: "Moje zapisy", exact: true }).click();
      await page.waitForURL("**/jezdziec/zapisy");
      const row = upcomingRow(page, STABLE_NAME, OTHER_INSTRUCTOR);
      await expect(row).toContainText(`${String(RIDE_HOUR)}:00`);
      await expect(row.getByText("Czeka na przyjęcie", { exact: true })).toBeVisible();
    });

    await test.step("wraca przełącznikiem do „Uczę”", async () => {
      await switchSpace(page, "Uczę");
      await expect(page.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
      // Zapis u Karola to jej jazda, nie jej slot — „Moje sloty” go nie pokazują.
      await expect(hourSection(page, RIDE_HOUR)).toHaveCount(0);
    });

    await test.step("po wylogowaniu i ponownym zalogowaniu trafia do „Uczę”, używanej ostatnio", async () => {
      await signOutFromFrame(page);
      await signIn(page, INSTRUCTOR_EMAIL, TEACHING_HOME);
      await expect(page.getByRole("heading", { level: 1, name: "Moje sloty" })).toBeVisible();
      await expect(switcherLink(page, "Uczę")).toHaveAttribute("aria-current", "page");
    });

    await test.step("a po pracy w „Jeżdżę” — z powrotem na Start w „Jeżdżę”", async () => {
      await switchSpace(page, "Jeżdżę");
      await signOutFromFrame(page);
      await signIn(page, INSTRUCTOR_EMAIL, RIDING_HOME);
      await expect(switcherLink(page, "Jeżdżę")).toHaveAttribute("aria-current", "page");
    });
  } catch (error: unknown) {
    failure = asError(error);
  }

  if (state.booked) {
    try {
      await page.goto("/jezdziec/zapisy");
      if (new URL(page.url()).pathname !== "/jezdziec/zapisy") {
        // Scenariusz padł po wylogowaniu — sesja wraca formularzem, potem jeszcze raz „Moje zapisy”.
        await signInToTeaching(page, INSTRUCTOR_EMAIL);
        await page.goto("/jezdziec/zapisy");
      }
      await upcomingRow(page, STABLE_NAME, OTHER_INSTRUCTOR).getByRole("button", { name: "Odwołaj" }).click();
      await page.waitForURL(/sukces=1/);
      await expect(page.getByText("Zapis został odwołany.")).toBeVisible();
    } catch (cleanupError: unknown) {
      test.info().annotations.push({ type: "cleanup-failed", description: String(cleanupError) });
      failure ??= asError(cleanupError);
    }
  }

  if (failure !== undefined) {
    throw failure;
  }
});
