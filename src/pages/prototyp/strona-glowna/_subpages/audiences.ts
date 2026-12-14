// PROTOTYP — treść podstron „Dla ośrodków” i „Dla jeźdźców”; fakty z ../_content.ts.
// Nowe są tylko tytuły, nagłówki i zdania łączące; funkcje, reguły, ceny i pytania są wybierane z źródła.
import { PRODUCT_NAME } from "@/lib/brand";
import {
  AUDIENCES,
  BOARDER_ACCOUNT_NOTE,
  FAQ,
  FEATURES,
  GUARANTEES,
  HOW,
  PLANNED,
  PRICE,
  PRICING,
  RIDER_ACCOUNT_NOTE,
  START,
} from "../_content";
import type { SiteLink } from "../_content";

/** Pytania FAQ po id; brak id to błąd, nie cicha luka. */
const pick = (ids: readonly string[]) =>
  ids.map((id) => {
    const item = FAQ.items.find((q) => q.id === id);
    if (!item) throw new Error(id);
    return item;
  });

const audience = (id: string) => {
  const item = AUDIENCES.items.find((a) => a.id === id);
  if (!item) throw new Error(id);
  return item;
};

const feature = (id: string) => {
  const item = FEATURES.items.find((f) => f.id === id);
  if (!item) throw new Error(id);
  return item;
};

const TRIAL = `${String(PRICE.trialMonths)} miesiące bezpłatnie`;

// ── Dla ośrodków ─────────────────────────────────────────────────────────────

const stableIds = {
  day: "dzien",
  features: "funkcje",
  rules: "zasady",
  pricing: "cennik",
  start: "start",
  faq: "faq",
} as const;

export const STABLES = {
  title: `Aplikacja dla stajni i szkółki jeździeckiej | ${PRODUCT_NAME}`,
  description: `Aplikacja dla stajni i program dla szkółki jeździeckiej: grafik, zapisy online, przydział koni, rozliczenia. ${String(PRICE.amount)} zł brutto miesięcznie, ${TRIAL}.`,
  heading: "Dla ośrodków: grafik jazd, zapisy online i rozliczenia bez zeszytu.",
  label: "Dla ośrodka i instruktora",
  lead: audience("dla-osrodkow").text,
  ids: stableIds,
  toc: [
    { label: "Dzień ośrodka", href: `#${stableIds.day}` },
    { label: "Funkcje", href: `#${stableIds.features}` },
    { label: "Zasady", href: `#${stableIds.rules}` },
    { label: "Cennik", href: `#${stableIds.pricing}` },
    { label: "Jak zacząć", href: `#${stableIds.start}` },
    { label: "Pytania", href: `#${stableIds.faq}` },
  ] satisfies SiteLink[],
  day: {
    label: "Dzień ośrodka",
    heading: "Dzień ośrodka: od grafiku na jutro do rozliczenia miesiąca.",
    intro: "Co robisz Ty, a co aplikacja pilnuje za Ciebie — w kolejności jednego dnia.",
    moments: HOW.moments.filter((m) => m.role === "instructor" || m.role === null),
  },
  features: {
    label: "Funkcje",
    heading: FEATURES.heading,
    intro: FEATURES.intro,
    items: FEATURES.items,
  },
  rules: {
    label: "Zasady",
    heading: "Zasady: czego aplikacja pilnuje za Ciebie.",
    intro: GUARANTEES.intro,
    items: GUARANTEES.items,
  },
  pricing: {
    label: "Cennik",
    heading: PRICING.heading,
    intro: PRICING.intro,
    plan: PRICING.plan,
  },
  start: {
    label: "Jak zacząć",
    heading: "Jak zacząć: od konta do pierwszego grafiku.",
    intro: "Kroki, które prowadzą od założenia konta do dnia widocznego dla jeźdźców.",
    steps: START.steps,
    cta: START.cta,
  },
  faq: {
    label: "Pytania",
    heading: "Pytania ośrodków o aplikację",
    intro: "Grafik, konie, rozliczenia, cena i dane — odpowiedzi przed założeniem konta.",
    items: pick([
      "kalendarz-czy-aplikacja",
      "przydzial-koni",
      "zmiana-grafiku",
      "przyjecie-zapisu",
      "rozliczenie-miesiaca",
      "pensjonat",
      "cena",
      "telefon",
      "mala-stajnia",
      "dane-jezdzcow",
    ]),
  },
} as const;

// ── Dla jeźdźców ─────────────────────────────────────────────────────────────

const riderIds = {
  day: "dzien",
  features: "funkcje",
  roles: "role",
  cost: "koszt",
  faq: "faq",
} as const;

const rider = audience("dla-jezdzcow");
const boarder = audience("dla-pensjonariuszy");
const riderCta = rider.cta;
if (!riderCta) throw new Error("dla-jezdzcow: brak CTA");
/** Zapis jednym zdaniem — w funkcjach i w zamknięciu strony. */
const riderSignup =
  "Wybierasz ośrodek z katalogu i dzień, widzisz wolne miejsca i klikasz „Zapisz się” — bez telefonu.";
/** Odsyłacz dla właściciela ośrodka — w sekcji „Koszt” i pod wezwaniem w zamknięciu. */
const stablesNote = { text: "Prowadzisz ośrodek?", link: "Zobacz, co aplikacja daje ośrodkowi" } as const;

export const RIDERS = {
  title: `Zapisy na jazdy konne online dla jeźdźców | ${PRODUCT_NAME}`,
  description: `Zapisy na jazdy konne online bez telefonu do stajni: wolne miejsca, stan zapisu i przydzielony koń w jednym miejscu. Także dla pensjonariuszy z własnym koniem.`,
  heading: "Dla jeźdźców: zapis na jazdę bez telefonu do stajni.",
  label: "Dla jeźdźca i pensjonariusza",
  lead: rider.text,
  ids: riderIds,
  toc: [
    { label: "Twój dzień", href: `#${riderIds.day}` },
    { label: "W aplikacji", href: `#${riderIds.features}` },
    { label: "Jeździec i pensjonariusz", href: `#${riderIds.roles}` },
    { label: "Koszt", href: `#${riderIds.cost}` },
    { label: "Pytania", href: `#${riderIds.faq}` },
  ] satisfies SiteLink[],
  day: {
    label: "Twój dzień",
    heading: "Twój dzień: od zapisu do jazdy.",
    intro:
      "Zapisujesz się wieczorem, ośrodek przyjmuje zapis i przydziela konia, a przed jazdą sprawdzasz, na kim jedziesz.",
    // Część dnia jeźdźca i chwila, w której widzi „Twój zapis” (19:40, ośrodek przyjmuje zapis).
    moments: HOW.moments.filter((m) => m.role === "rider" || m.role === null || m.time === "19:40"),
  },
  // Funkcje z perspektywy jeźdźca: te same fakty co w FEATURES (zapisy-online, przydzial-koni,
  // pensjonat-dla-koni), opowiedziane w drugiej osobie. Rozliczenia widzi tylko właściciel ośrodka, więc ich tu nie ma.
  features: {
    label: "W aplikacji",
    heading: "Co możesz w aplikacji: zapis, koń i pensjonat.",
    intro: "Zapis robisz sam, konia przydziela ośrodek, a podsumowanie jazd w miesiącu widzisz w aplikacji.",
    items: [
      {
        id: "zapis-na-jazde",
        retells: "zapisy-online",
        title: feature("zapisy-online").title,
        summary: riderSignup,
        points: [
          "Widzisz godzinę, instruktora, plac i liczbę wolnych miejsc — nigdy nazwisk innych jeźdźców.",
          "Zapis czeka na przyjęcie przez ośrodek; o decyzji dostajesz powiadomienie w aplikacji.",
          "Gdy ośrodek odrzuci zapis, widzisz podany powód.",
          "Swój zapis odwołujesz sam, do chwili rozpoczęcia jazdy.",
        ],
      },
      {
        id: "przydzielony-kon",
        retells: "przydzial-koni",
        title: "Przydzielony koń przy Twoim zapisie",
        summary:
          "Do jazdy rekreacyjnej konia wskazuje ośrodek. Widzisz go przy swoim zapisie na stronie „Moje zapisy”.",
        points: [
          "Do czasu przydziału przyjęty zapis ma informację „Koń zostanie przydzielony”.",
          "Jeden koń to jeden jeździec w godzinie.",
        ],
      },
      {
        id: "wlasny-kon",
        retells: "pensjonat-dla-koni",
        title: "Jazdy na własnym koniu w pensjonacie",
        summary:
          "Gdy Twój koń stoi w ośrodku jako koń pensjonatowy, zapisujesz się na sloty treningowe tylko dla pensjonariuszy.",
        points: [
          "Widzisz swoje konie, ich pobyty i miesięczną opłatę za pensjonat.",
          "Widzisz zajętość placów w dniach pobytu swojego konia — bez nazwisk jeźdźców.",
          "Pobyt konia możesz zakończyć sam.",
        ],
      },
    ],
  },
  roles: {
    label: "Dla kogo",
    heading: "Jeździec i pensjonariusz: na koniu ośrodka albo na własnym.",
    intro:
      "Każdy widzi to, czego potrzebuje: jeździec swoje zapisy i przydzielonego konia, pensjonariusz sloty treningowe na własnym koniu.",
    lead: { title: rider.title, text: rider.text, cta: riderCta },
    rest: [{ title: boarder.title, text: boarder.text }],
  },
  cost: {
    label: "Koszt",
    heading: "Ile to kosztuje jeźdźca?",
    intro: `${RIDER_ACCOUNT_NOTE} Abonament opłaca ośrodek: ${String(PRICE.amount)} zł brutto miesięcznie. Pierwsze ${String(PRICE.trialMonths)} miesiące są bezpłatne.`,
    boarders: `${BOARDER_ACCOUNT_NOTE}.`,
  },
  faq: {
    label: "Pytania",
    heading: "Pytania jeźdźców o zapisy",
    intro: "Zapisy, odwołanie jazdy, telefon, dane i pensjonat — krótko i konkretnie.",
    items: pick(["zapisy-online", "przyjecie-zapisu", "odwolanie-jazdy", "telefon", "dane-jezdzcow", "pensjonat"]),
  },
  // Odsyłacz dla właściciela ośrodka; stoi w sekcji „Koszt”, bo to ośrodek opłaca abonament.
  stablesNote,
  // Zamknięcie strony jeźdźca: główne wezwanie to konto jeźdźca, ośrodek dostaje odsyłacz pod nim.
  closing: {
    text: riderSignup,
    cta: riderCta,
    aside: { lead: stablesNote.text, link: { ...PLANNED.forStables, label: stablesNote.link } },
  },
} as const;
