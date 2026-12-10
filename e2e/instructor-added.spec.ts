import { expect, test } from "@playwright/test";
import { instructorCard, runSql, signUpOwnerWithStable, waitForInstructorAdded, waitForIslands } from "./helpers";

/**
 * „Dodaj instruktora” (zadanie 215, spec #206, historyjki 31–32): po dodaniu strona „Instruktorzy” pokazuje
 * potwierdzenie, a karta nowego instruktora jest na ekranie bez przewijania — także gdy lista jest dłuższa niż
 * ekran, a nowy instruktor stoi na jej końcu (lista jest ułożona po nazwie).
 *
 * Świeży właściciel per uruchomienie; długą listę daje superuser, żeby scenariusz nie klikał formularza osiem razy.
 */
const INSTRUCTORS_ROUTE = "/osrodek/instruktorzy";

test("po dodaniu instruktora widać potwierdzenie i jego kartę bez przewijania", async ({ page }) => {
  const stamp = String(Date.now());
  const owner = `Właściciel Listy ${stamp}`;
  const added = `Żaneta Ostatnia ${stamp}`;

  await signUpOwnerWithStable(page, owner, `e2e-added-owner-${stamp}@example.com`);
  runSql(
    `insert into public.instructors (stable_id, name)
     select s.id, 'Instruktor ' || n from public.stables s, generate_series(1, 8) n
     where s.name = 'Ośrodek ${owner}';`,
    "dodać instruktorów wypełniających listę",
  );

  await page.goto(INSTRUCTORS_ROUTE);
  await waitForIslands(page);
  await expect(instructorCard(page, "Instruktor 8")).toBeVisible();
  // Lista jest dłuższa niż ekran: ostatniej karty nie widać bez przewijania.
  await expect(instructorCard(page, "Instruktor 8")).not.toBeInViewport();

  await page.getByLabel("Nazwa instruktora").fill(added);
  await page.getByRole("button", { name: "Dodaj instruktora" }).click();
  await waitForInstructorAdded(page);

  const confirmation = page.getByRole("status").filter({ hasText: "Dodano instruktora" });
  await expect(confirmation).toBeInViewport();
  await expect(instructorCard(page, added).getByText("Bez konta", { exact: true })).toBeInViewport();
  await expect(instructorCard(page, added).getByText("Zaproś", { exact: true })).toBeInViewport();

  await test.step("potwierdzenie nie zostaje po zwykłym wejściu na stronę ani przy cudzym numerze w adresie", async () => {
    await page.goto(INSTRUCTORS_ROUTE);
    await expect(instructorCard(page, added)).toHaveCount(1);
    await expect(confirmation).toHaveCount(0);
    await page.goto(`${INSTRUCTORS_ROUTE}?dodano=999999999`);
    await expect(instructorCard(page, added)).toHaveCount(1);
    await expect(confirmation).toHaveCount(0);
  });

  await test.step("odmowa (powtórzona nazwa) nie pokazuje potwierdzenia", async () => {
    await waitForIslands(page);
    await page.getByLabel("Nazwa instruktora").fill(added);
    await page.getByRole("button", { name: "Dodaj instruktora" }).click();
    await page.waitForURL(/error=/);
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(confirmation).toHaveCount(0);
  });
});
