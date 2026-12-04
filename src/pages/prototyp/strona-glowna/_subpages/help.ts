// PROTOTYP — treść podstron „Poradnik” i „Kontakt” wariantu D; fakty z ../_content.ts.
import { FAQ, FEATURES, OPERATOR, PLANNED, START, type FaqItem, type SiteLink } from "../_content";
import { PRODUCT_NAME } from "@/lib/brand";

const pick = (ids: readonly string[]): FaqItem[] =>
  ids.map((id) => {
    const item = FAQ.items.find((q) => q.id === id);
    if (!item) throw new Error(id);
    return item;
  });

// ── Poradnik ─────────────────────────────────────────────────────────────────

const guideIds = {
  start: "pierwsze-kroki",
  features: "funkcje",
} as const;

/** Pytania FAQ pogrupowane tak jak w `FAQ.groups`, w kolejności wyświetlania. */
const guideGroups = FAQ.groups.map((group) => ({
  id: group.id,
  title: group.title,
  items: FAQ.items.filter((item) => item.group === group.id),
}));

export const GUIDE = {
  title: `Poradnik: grafik i zapisy na jazdy konne | ${PRODUCT_NAME}`,
  description: `Poradnik ${PRODUCT_NAME}: jak założyć konto ośrodka, ułożyć grafik jazd konnych i prowadzić zapisy online. Kroki, opis funkcji i odpowiedzi na pytania.`,
  heading: "Poradnik: jak prowadzić grafik i zapisy w aplikacji.",
  label: "Pomoc",
  lead: `Tu znajdziesz pierwsze kroki w ${PRODUCT_NAME}, opis każdej funkcji i odpowiedzi na najczęstsze pytania o zapisy, grafik, rozliczenia i start.`,
  ids: guideIds,
  toc: [
    { label: "Pierwsze kroki", href: `#${guideIds.start}` },
    { label: "Funkcje krok po kroku", href: `#${guideIds.features}` },
    ...guideGroups.map((group) => ({ label: group.title, href: `#${group.id}` })),
  ] satisfies SiteLink[],
  start: {
    label: "Start",
    heading: "Pierwsze kroki: konto ośrodka w czterech krokach.",
    intro: "Tyle wystarczy, żeby jeźdźcy zobaczyli Twój pierwszy dzień w grafiku.",
    steps: START.steps,
  },
  features: {
    label: "Funkcje",
    heading: "Funkcje krok po kroku: od grafiku po rozliczenie miesiąca.",
    intro: FEATURES.intro,
    items: FEATURES.items,
    navLabel: "Spis funkcji",
    anchor: (id: string): string => `poradnik-${id}`,
  },
  groups: guideGroups,
  groupLabel: "Pytania",
  questionAnchor: (id: string): string => `pytanie-${id}`,
  faqItems: guideGroups.flatMap((group) => group.items),
} as const;

// ── Kontakt ──────────────────────────────────────────────────────────────────

const contactIds = {
  data: "dane",
  before: "zanim-napiszesz",
} as const;

export const CONTACT = {
  title: `Kontakt — aplikacja dla stajni | ${PRODUCT_NAME}`,
  description: `Kontakt z operatorem aplikacji ${PRODUCT_NAME} dla stajni i szkółek jeździeckich: e-mail, telefon i dane firmy ${OPERATOR.name}. Zajrzyj też do odpowiedzi na pytania.`,
  heading: "Kontakt: napisz albo zadzwoń.",
  label: "Kontakt",
  lead: `${PRODUCT_NAME} prowadzi ${OPERATOR.name}. Poniżej masz e-mail, telefon i dane firmy.`,
  ids: contactIds,
  actions: {
    email: "Napisz e-mail",
    phone: `Zadzwoń: ${OPERATOR.phone.label}`,
  },
  data: {
    label: "Dane",
    heading: "Dane kontaktowe: operator aplikacji.",
    intro: `Kontakt w sprawach aplikacji ${PRODUCT_NAME}.`,
    email: { label: "E-mail", value: OPERATOR.email, note: `Operator aplikacji ${PRODUCT_NAME}.` },
    phone: {
      label: "Telefon",
      value: OPERATOR.phone.label,
      href: OPERATOR.phone.href,
      note: `Operator aplikacji ${PRODUCT_NAME}.`,
    },
    site: {
      label: "Strona operatora",
      value: "devtosky.com",
      href: OPERATOR.url,
      note: `Strona firmy ${OPERATOR.name}.`,
    },
    company: {
      label: "Firma",
      value: OPERATOR.name,
      taxId: `NIP: ${OPERATOR.taxId}`,
      address: `Adres: ${OPERATOR.address}`,
    },
  },
  before: {
    label: "Pytania",
    heading: "Zanim napiszesz: odpowiedzi na częste pytania.",
    intro: "Możliwe, że odpowiedź masz już poniżej.",
    items: pick(["cena", "telefon", "mala-stajnia", "dane-jezdzcow"]),
    guide: { ...PLANNED.guide, label: "Wszystkie odpowiedzi w poradniku" } satisfies SiteLink,
  },
} as const;

// ── Strona 404 ───────────────────────────────────────────────────────────────

/** Teksty jak w produkcyjnym `src/pages/404.astro`, do tego motyw zegara: godzina, której nie ma. */
export const NOT_FOUND = {
  title: `Nie ma takiej strony | ${PRODUCT_NAME}`,
  description:
    "Adres jest błędny albo strona została usunięta. Wróć na stronę główną albo wybierz moment dnia w stajni.",
  crumb: "Nie ma takiej strony",
  label: "Błąd 404",
  heading: "Nie ma takiej strony.",
  lead: "Adres jest błędny albo strona została usunięta.",
  home: "Wróć na stronę główną",
  face: "25:00",
  day: {
    label: "Godzina spoza grafiku",
    heading: "Takiej godziny nie ma w grafiku.",
    lead: "Każda z tych godzin prowadzi do swojego momentu dnia w stajni.",
  },
} as const;
