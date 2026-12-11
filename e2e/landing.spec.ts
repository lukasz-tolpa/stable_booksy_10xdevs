import { expect, test, type Locator, type Page } from "@playwright/test";
import astroConfig from "../astro.config.mjs";
import { waitForIslands } from "./helpers";

/**
 * Strona główna (wariant D z `src/pages/prototyp/strona-glowna`): hero z H1 nazywającym kategorię
 * i dwoma wejściami, „Jak to działa” jako jeden dzień stajni, zamknięcie z tymi samymi wejściami
 * i stopka. Gość wybiera „Załóż konto” albo „Załóż ośrodek”, a rejestracja otwiera się na tym
 * wejściu (#174). Bez stanu sesji — to scenariusz gościa.
 *
 * „Załóż ośrodek” stoi na stronie kilka razy (pasek, hero, cennik, zamknięcie…), więc każde
 * wejście szukane jest wewnątrz regionu nazwanego swoim nagłówkiem, a „Zaloguj się” w górnym pasku.
 */
const PRODUCT_NAME = "getona.horse";
const HERO_HEADING = "Aplikacja dla stajni: zapisy na jazdy konne online i grafik jazd";
const DAY_HEADING = "Jak to działa: jeden dzień z getona.horse";
const DAY_TITLES = [
  "Ośrodek układa grafik na jutro.",
  "Anna zapisuje się na 11:00.",
  "Ośrodek przyjmuje zapis.",
  "Ośrodek przydziela konie.",
  "Anna sprawdza swoje zapisy.",
  "Jazda.",
  "Ośrodek podsumowuje miesiąc.",
];
/** Pięć momentów ma zrzut ekranu; „Jazda.” i 19:00 (zrzut stoi w hero) nie. */
const DAY_SHOT_COUNT = 5;

const region = (page: Page, name: string): Locator => page.getByRole("region", { name, exact: true });
const hero = (page: Page) => region(page, HERO_HEADING);
const daySection = (page: Page) => region(page, DAY_HEADING);
const closing = (page: Page) => region(page, "Jutro zaczyna się dziś wieczorem.");
const faqSection = (page: Page) => region(page, "Najczęstsze pytania o getona.horse");
const topbarLogo = (page: Page) => page.getByRole("banner").getByRole("link", { name: PRODUCT_NAME, exact: true });

/**
 * Zrzuty ładują się leniwie: każdy trzeba przewinąć w pole widzenia i poczekać na plik.
 * Wymiary zadeklarowane w znaczniku, z którego przeglądarka wzięła plik (`<source>` albo
 * `<img>`), muszą być wymiarami samego pliku — pochodzą z manifestu skryptu zrzutów,
 * a przeglądarka rezerwuje z nich miejsce, zanim plik się załaduje.
 */
async function expectDayShotsLoaded(page: Page): Promise<void> {
  const shots = daySection(page).getByRole("img");
  await expect(shots).toHaveCount(DAY_SHOT_COUNT);
  for (const shot of await shots.all()) {
    await shot.scrollIntoViewIfNeeded();
    await expect.poll(() => shot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    const sizes = await shot.evaluate((img: HTMLImageElement) => {
      const file = new URL(img.currentSrc).pathname;
      const declaring = [...(img.parentElement?.querySelectorAll("source") ?? []), img].find(
        (element) => (element.getAttribute("srcset") ?? element.getAttribute("src")) === file,
      );
      return {
        file,
        declared: declaring
          ? [Number(declaring.getAttribute("width")), Number(declaring.getAttribute("height"))]
          : null,
        natural: [img.naturalWidth, img.naturalHeight],
      };
    });
    expect(sizes.declared, `wymiary zadeklarowane na stronie dla ${sizes.file}`).toEqual(sizes.natural);
  }
}

async function expectSignupDoor(page: Page, door: "Załóż konto" | "Załóż ośrodek"): Promise<void> {
  const other = door === "Załóż konto" ? "Załóż ośrodek" : "Załóż konto";
  const doors = page.getByRole("navigation", { name: "Wejście" });
  await waitForIslands(page);
  await expect(page.getByRole("heading", { level: 1, name: door, exact: true })).toBeVisible();
  await expect(doors.getByRole("link", { name: door, exact: true })).toHaveAttribute("aria-current", "page");
  await expect(doors.getByRole("link", { name: other, exact: true })).not.toHaveAttribute("aria-current");
  await expect(page.getByRole("radio")).toHaveCount(0);
}

test("gość wchodzi ze strony głównej do „Załóż konto”, „Załóż ośrodek” albo do logowania", async ({ page }) => {
  await test.step("strona główna ma jedno H1, które nazywa kategorię produktu", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: HERO_HEADING, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });

  await test.step("na ekranie 1440×900 oba wejścia hero mieszczą się w pierwszym widoku", async () => {
    const desktop = page.viewportSize();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    for (const name of ["Załóż ośrodek", "Załóż konto"]) {
      const box = await hero(page).getByRole("link", { name, exact: true }).boundingBox();
      expect(box, `„${name}” jest na stronie`).not.toBeNull();
      if (box) {
        expect(box.y + box.height, `dół „${name}” nad krawędzią okna`).toBeLessThanOrEqual(900);
      }
    }
    if (desktop) {
      await page.setViewportSize(desktop);
    }
    await page.goto("/");
  });

  await test.step("„Jak to działa” prowadzi przez siedem momentów dnia po kolei", async () => {
    await expect(page.getByRole("heading", { level: 2, name: DAY_HEADING, exact: true })).toBeVisible();
    await expect(daySection(page).getByRole("listitem").getByRole("heading", { level: 3 })).toHaveText(DAY_TITLES);
  });

  await test.step("na końcu strony, pod zamknięciem, stoi stopka", async () => {
    await expect(page.getByRole("contentinfo")).toBeVisible();
    const closingBox = await closing(page).boundingBox();
    const footerBox = await page.getByRole("contentinfo").boundingBox();
    expect(closingBox, "zamknięcie „Jutro zaczyna się dziś wieczorem.” jest na stronie").not.toBeNull();
    expect(footerBox, "stopka jest na stronie").not.toBeNull();
    if (closingBox && footerBox) {
      expect(footerBox.y, "stopka zaczyna się pod zamknięciem sekcji").toBeGreaterThanOrEqual(
        closingBox.y + closingBox.height,
      );
    }
  });

  await test.step("zrzuty ekranu sekcji ładują się w szerokości komputera", async () => {
    await expectDayShotsLoaded(page);
  });

  await test.step("zrzuty ekranu sekcji ładują się w szerokości telefonu", async () => {
    const desktop = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expectDayShotsLoaded(page);
    if (desktop) {
      await page.setViewportSize(desktop);
    }
  });

  await test.step("„Załóż ośrodek” w hero otwiera rejestrację na wejściu „Załóż ośrodek”", async () => {
    await page.goto("/");
    await hero(page).getByRole("link", { name: "Załóż ośrodek", exact: true }).click();
    await page.waitForURL("**/auth/signup?wejscie=osrodek");
    await expectSignupDoor(page, "Załóż ośrodek");
  });

  await test.step("„Załóż konto” w hero otwiera rejestrację na wejściu „Załóż konto”", async () => {
    await page.goto("/");
    await hero(page).getByRole("link", { name: "Załóż konto", exact: true }).click();
    await page.waitForURL("**/auth/signup");
    await expectSignupDoor(page, "Załóż konto");
  });

  await test.step("„Załóż konto” na końcu sekcji otwiera rejestrację na wejściu „Załóż konto”", async () => {
    await page.goto("/");
    await closing(page).getByRole("link", { name: "Załóż konto", exact: true }).click();
    await page.waitForURL("**/auth/signup");
    await expectSignupDoor(page, "Załóż konto");
  });

  await test.step("„Załóż ośrodek” na końcu sekcji otwiera rejestrację na wejściu „Załóż ośrodek”", async () => {
    await page.goto("/");
    await closing(page).getByRole("link", { name: "Załóż ośrodek", exact: true }).click();
    await page.waitForURL("**/auth/signup?wejscie=osrodek");
    await expectSignupDoor(page, "Załóż ośrodek");
  });

  await test.step("„Zaloguj się” w górnym pasku prowadzi do logowania", async () => {
    await page.goto("/");
    await page.getByRole("banner").getByRole("link", { name: "Zaloguj się", exact: true }).click();
    await page.waitForURL("**/auth/signin");
    await expect(page.getByRole("heading", { level: 1, name: "Zaloguj się", exact: true })).toBeVisible();
  });

  await test.step("logo „getona.horse” w górnym pasku wraca na stronę główną", async () => {
    await topbarLogo(page).click();
    await page.waitForURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { level: 1, name: HERO_HEADING, exact: true })).toBeVisible();
  });
});

/**
 * Roboty widzą tylko publiczną część (#65). Treść `robots.txt` i reguła mapy strony mają
 * testy jednostkowe w `src/lib/seo/robots.test.ts`; tu sprawdzamy, że trasa ją serwuje,
 * a układ strony wstawia zakaz indeksowania tam, gdzie trzeba.
 */
test("„Dla jeźdźców” mówi, że konta pensjonariuszy są bezpłatne, i nie ma znacznika „DO POTWIERDZENIA”", async ({
  page,
}) => {
  await page.goto("/dla-jezdzcow");
  // `tidy` wstawia w tekst twarde spacje — stąd `\s+` zamiast zwykłych odstępów.
  await expect(
    page.getByText(/Konta\s+pensjonariuszy\s+są\s+bezpłatne\s+—\s+za\s+getona\.horse\s+płaci\s+ośrodek/),
  ).toBeVisible();
  await expect(page.getByText("DO POTWIERDZENIA")).toHaveCount(0);
});

test("roboty widzą tylko publiczną część strony", async ({ page, request }) => {
  // Elementy `<head>` nie mają roli ani etykiety, więc lokatorem jest selektor CSS.
  const robotsMeta = page.locator('head meta[name="robots"]');

  await test.step("robots.txt blokuje przestrzeń ośrodka, jeźdźca i API i wskazuje mapę strony", async () => {
    const response = await request.get("/robots.txt");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/plain");
    const lines = (await response.text()).split("\n");
    expect(lines).toContain("User-agent: *");
    // Bez ukośnika na końcu, żeby zakaz objął też strony startowe ról `/osrodek` i `/jezdziec`.
    expect(lines).toContain("Disallow: /osrodek");
    expect(lines).toContain("Disallow: /jezdziec");
    expect(lines).toContain("Disallow: /api");
    expect(lines.filter((line) => line.startsWith("Disallow:") && line.includes("/auth"))).toEqual([]);
    expect(lines).toContain("Content-Signal: search=yes, ai-input=yes, ai-train=no");
    // Adres pochodzi z `site` w astro.config.mjs, nie z adresu serwera testowego.
    expect(lines.some((line) => /^Sitemap: https:\/\/[^/]+\/sitemap-index\.xml$/.test(line))).toBe(true);
  });

  await test.step("strona główna nie ma zakazu indeksowania", async () => {
    await page.goto("/");
    await expect(robotsMeta).toHaveCount(0);
  });

  await test.step("podstrony strony głównej nie mają zakazu indeksowania, a adres kanoniczny to ich adres", async () => {
    if (!astroConfig.site) throw new Error("Brak `site` w astro.config.mjs.");
    for (const path of [
      "/dla-osrodkow",
      "/dla-jezdzcow",
      "/poradnik",
      "/kontakt",
      "/regulamin",
      "/polityka-prywatnosci",
    ]) {
      const response = await page.goto(path);
      expect(response?.status(), `${path} odpowiada`).toBe(200);
      await expect(robotsMeta).toHaveCount(0);
      await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute(
        "href",
        new URL(path, astroConfig.site).href,
      );
    }
  });

  await test.step("logowanie ma zakaz indeksowania i tytuł „Logowanie – getona.horse”", async () => {
    await page.goto("/auth/signin");
    await expect(robotsMeta).toHaveAttribute("content", "noindex, follow");
    await expect(page).toHaveTitle(`Logowanie – ${PRODUCT_NAME}`);
  });

  await test.step("rejestracja ma zakaz indeksowania i tytuł „Rejestracja – getona.horse”", async () => {
    await page.goto("/auth/signup");
    await expect(robotsMeta).toHaveAttribute("content", "noindex, follow");
    await expect(page).toHaveTitle(`Rejestracja – ${PRODUCT_NAME}`);
  });

  await test.step("potwierdzenie e-maila ma zakaz indeksowania", async () => {
    await page.goto("/auth/confirm-email");
    await expect(robotsMeta).toHaveAttribute("content", "noindex, follow");
  });

  await test.step("nieistniejący adres zwraca 404 z zakazem indeksowania", async () => {
    const response = await page.goto("/nie-ma-takiej-strony");
    expect(response?.status()).toBe(404);
    await expect(robotsMeta).toHaveAttribute("content", "noindex, follow");
    await expect(page.getByRole("heading", { level: 1, name: "Nie ma takiej strony.", exact: true })).toBeVisible();
  });
});

/**
 * Strona główna w wynikach wyszukiwania i w podglądzie linku (#66). Teksty są tu wpisane
 * co do słowa (`SEO` w `prototyp/strona-glowna/_content.ts`), a adresy porównywane z `site`
 * z astro.config.mjs — po podpięciu domeny (#60) test przełączy się razem z nimi.
 */
test("strona główna wygląda dobrze w wynikach wyszukiwania i w podglądzie linku", async ({ page, request }) => {
  if (!astroConfig.site) throw new Error("Brak `site` w astro.config.mjs.");
  const home = new URL("/", astroConfig.site).href;
  // Elementy `<head>` nie mają roli ani etykiety, więc lokatorem jest selektor CSS.
  const meta = (attribute: "name" | "property", key: string) => page.locator(`head meta[${attribute}="${key}"]`);
  const canonical = page.locator('head link[rel="canonical"]');
  const jsonLd = page.locator('head script[type="application/ld+json"]');
  const openGraph = page.locator('head meta[property^="og:"]');

  await test.step("ma tytuł i opis dla wyników wyszukiwania", async () => {
    await page.goto("/");
    await expect(page).toHaveTitle("Aplikacja dla stajni: zapisy na jazdy konne | getona.horse");
    await expect(meta("name", "description")).toHaveAttribute(
      "content",
      "Aplikacja dla stajni i szkółek jeździeckich: zapisy na jazdy konne online, grafik jazd, przydział koni i rozliczenia. 100 zł miesięcznie, 3 miesiące bezpłatnie.",
    );
  });

  await test.step("adres kanoniczny i adres podglądu to adres strony z konfiguracji", async () => {
    await expect(canonical).toHaveAttribute("href", home);
    await expect(meta("property", "og:url")).toHaveAttribute("content", home);
  });

  await test.step("podgląd linku ma tytuł, opis, typ, język, nazwę witryny i dużą kartę Twittera", async () => {
    await expect(meta("property", "og:title")).toHaveAttribute("content", await page.title());
    const description = await meta("name", "description").getAttribute("content");
    await expect(meta("property", "og:description")).toHaveAttribute("content", description ?? "");
    await expect(meta("property", "og:type")).toHaveAttribute("content", "website");
    await expect(meta("property", "og:locale")).toHaveAttribute("content", "pl_PL");
    await expect(meta("property", "og:site_name")).toHaveAttribute("content", PRODUCT_NAME);
    await expect(meta("name", "twitter:card")).toHaveAttribute("content", "summary_large_image");
  });

  await test.step("obraz podglądu leży pod swoim adresem i ma 1200×630", async () => {
    const imageUrl = new URL((await meta("property", "og:image").getAttribute("content")) ?? "");
    expect(imageUrl.origin, "obraz podglądu pod adresem strony z konfiguracji").toBe(new URL(home).origin);
    await expect(meta("property", "og:image:width")).toHaveAttribute("content", "1200");
    await expect(meta("property", "og:image:height")).toHaveAttribute("content", "630");
    // Serwer testowy stoi pod innym adresem niż `site`, więc plik pobieramy po samej ścieżce.
    const response = await request.get(imageUrl.pathname);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("image/png");
    const png = await response.body();
    // Nagłówek IHDR pliku PNG: szerokość i wysokość jako 32-bitowe liczby od bajtu 16.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });

  await test.step("dane strukturalne to jeden graf: organizacja, witryna, aplikacja z ceną ze strony i FAQ, bez ocen", async () => {
    await expect(jsonLd).toHaveCount(1);
    const data = JSON.parse((await jsonLd.textContent()) ?? "") as { "@graph": Record<string, unknown>[] };
    expect(data["@graph"].map((entry) => entry["@type"])).toEqual([
      "Organization",
      "WebSite",
      "WebApplication",
      "FAQPage",
    ]);
    for (const entry of data["@graph"]) {
      if (entry["@type"] !== "FAQPage") expect(entry.url).toBe(home);
      expect(entry).not.toHaveProperty("aggregateRating");
      expect(entry).not.toHaveProperty("review");
    }
    // Cena w danych to cena z cennika na stronie: 100 zł brutto miesięcznie za ośrodek.
    expect(data["@graph"][2]?.offers).toMatchObject({ price: "100.00", priceCurrency: "PLN" });
    // Pytania w danych to pytania widoczne w sekcji FAQ, co do słowa i w tej samej kolejności.
    const faq = data["@graph"][3] as { mainEntity: { name: string }[] };
    // `textContent`, nie `innerText`: pytania stoją w `<summary>`, a zwinięte `<details>` zwraca pusty `innerText`.
    const visible = await faqSection(page).getByRole("heading", { level: 3 }).allTextContents();
    expect(faq.mainEntity.map((question) => question.name)).toEqual(
      visible.map((text) => text.replace(/\s+/g, " ").trim()),
    );
  });

  for (const path of ["/auth/signin", "/auth/signup"]) {
    await test.step(`${path} nie ma adresu kanonicznego, podglądu linku ani danych strukturalnych`, async () => {
      await page.goto(path);
      await expect(canonical).toHaveCount(0);
      await expect(openGraph).toHaveCount(0);
      await expect(meta("name", "twitter:card")).toHaveCount(0);
      await expect(jsonLd).toHaveCount(0);
    });
  }
});
