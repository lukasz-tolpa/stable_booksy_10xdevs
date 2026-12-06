import { describe, expect, it } from "vitest";
import type { AccountState } from "@/lib/auth/account";
import {
  DETACH_FAILED,
  accountCardsOf,
  detachErrorMessage,
  detachLists,
  detachScreenOf,
  detachedCookieValue,
  detachedNamesOf,
  detachedNotice,
  isExpectedDetachRefusal,
  stayingInstructorNote,
} from "@/lib/instructors/detach";
import type { OwnInstructor } from "@/lib/instructors/queries";

const person = (standing: AccountState["standing"]): AccountState => ({ person: true, standing });
const founded = (standing: AccountState["standing"]): AccountState => ({ person: false, standing });

const link = (overrides: Partial<OwnInstructor> = {}): OwnInstructor => ({
  id: 7,
  name: "Joanna Wrona",
  active: true,
  stableName: "Stadnina Pod Dębem",
  stableOwnerId: "owner-id",
  arrangesSchedule: false,
  ...overrides,
});

describe("accountCardsOf — karty strony „Konto”", () => {
  it("konto osoby powiązane z instruktorem ma kartę „Uczysz”: ośrodek, instruktor, bez uprawnienia", () => {
    expect(accountCardsOf(person("instructor"), link())).toEqual({
      teaching: { stableName: "Stadnina Pod Dębem", instructorName: "Joanna Wrona", arrangesSchedule: false },
      owns: null,
    });
  });

  it("karta „Uczysz” pokazuje uprawnienie do układania grafiku, gdy konto je ma", () => {
    expect(accountCardsOf(person("arranging-instructor"), link({ arrangesSchedule: true })).teaching).toEqual({
      stableName: "Stadnina Pod Dębem",
      instructorName: "Joanna Wrona",
      arrangesSchedule: true,
    });
  });

  it("konto powiązane z nieaktywnym instruktorem też ma kartę „Uczysz” — z nazwą ośrodka", () => {
    expect(accountCardsOf(person("inactive"), link({ active: false, stableOwnerId: null })).teaching?.stableName).toBe(
      "Stadnina Pod Dębem",
    );
  });

  it("konto bez powiązania z instruktorem nie ma żadnej karty", () => {
    expect(accountCardsOf(person("none"), null)).toEqual({ teaching: null, owns: null });
  });

  it("właściciel ma kartę „Prowadzisz ośrodek”, a nie „Uczysz”", () => {
    expect(accountCardsOf(founded("owner"), link({ name: "Marek Dębowski" }))).toEqual({
      teaching: null,
      owns: "Stadnina Pod Dębem",
    });
  });

  it("bez wczytanego powiązania nie ma kart", () => {
    expect(accountCardsOf(person("unknown"), null)).toEqual({ teaching: null, owns: null });
    expect(accountCardsOf(founded("owner"), null)).toEqual({ teaching: null, owns: null });
  });
});

describe("detachLists — co znika z konta, a co zostaje", () => {
  it("aktywny instruktor bez uprawnienia: przestrzeń „Uczę” z sekcjami i powiadomienia o slotach", () => {
    expect(detachLists(person("instructor"), { boarder: false })).toEqual({
      gone: [
        "przestrzeń Uczę: Moje sloty, Zapisy do przyjęcia, Podsumowanie miesiąca",
        "powiadomienia ośrodka o Twoich slotach",
      ],
      stays: ["konto i logowanie", "Twoje zapisy i jazdy", "podsumowania i rozliczenia jazd"],
    });
  });

  it("z uprawnieniem do układania grafiku znika też „Grafik” i samo uprawnienie", () => {
    expect(detachLists(person("arranging-instructor"), { boarder: false }).gone).toEqual([
      "przestrzeń Uczę: Moje sloty, Zapisy do przyjęcia, Grafik, Podsumowanie miesiąca",
      "uprawnienie do układania grafiku",
      "powiadomienia ośrodka o Twoich slotach",
    ]);
  });

  it("pensjonariuszowi zostają też konie w pensjonacie", () => {
    expect(detachLists(person("instructor"), { boarder: true }).stays).toEqual([
      "konto i logowanie",
      "Twoje zapisy i jazdy",
      "konie w pensjonacie",
      "podsumowania i rozliczenia jazd",
    ]);
  });

  it("przy nieaktywnym instruktorze znika samo powiązanie — „Uczę” odebrała już dezaktywacja", () => {
    expect(detachLists(person("inactive"), { boarder: false }).gone).toEqual([
      "powiązanie z instruktorem, którego ośrodek dezaktywował",
    ]);
  });
});

// Oracle: zadanie #173 (wariant A prototypu, stan `odlaczenie`) — ekran potwierdzenia ma tylko konto z kartą
// „Uczysz”; tytuł nazywa ośrodek, pensjonariuszowi zostaje też pensjonat.
describe("detachScreenOf — ekran potwierdzenia", () => {
  it("konto osoby powiązane z instruktorem: tytuł z nazwą ośrodka i listy", () => {
    expect(detachScreenOf(person("instructor"), link(), [])).toEqual({
      link: link(),
      title: "Przestać uczyć w ośrodku Stadnina Pod Dębem?",
      gone: [
        "przestrzeń Uczę: Moje sloty, Zapisy do przyjęcia, Podsumowanie miesiąca",
        "powiadomienia ośrodka o Twoich slotach",
      ],
      stays: ["konto i logowanie", "Twoje zapisy i jazdy", "podsumowania i rozliczenia jazd"],
    });
  });

  it("pensjonariusz — konto z końmi w pensjonacie — zachowuje też pensjonat", () => {
    expect(detachScreenOf(person("instructor"), link(), [{ id: 1 }])?.stays).toContain("konie w pensjonacie");
  });

  it("bez karty „Uczysz” ekranu nie ma: właściciel, konto bez powiązania, powiązanie niewczytane", () => {
    expect(detachScreenOf(founded("owner"), link(), [])).toBeNull();
    expect(detachScreenOf(person("none"), null, [])).toBeNull();
    expect(detachScreenOf(null, link(), [])).toBeNull();
  });
});

describe("stayingInstructorNote — dopisek pod listami", () => {
  it("aktywny instruktor zostaje w ośrodku aktywny, bez konta; powrót tylko z nowego zaproszenia", () => {
    expect(stayingInstructorNote(link())).toBe(
      "Instruktor Joanna Wrona zostaje w ośrodku — aktywny, bez konta; jego grafik układa ośrodek. O dezaktywacji decyduje właściciel. Do uczenia wraca się tylko z nowego zaproszenia.",
    );
  });

  it("nieaktywny instruktor zostaje nieaktywny", () => {
    expect(stayingInstructorNote(link({ active: false }))).toBe(
      "Instruktor Joanna Wrona zostaje w ośrodku — nieaktywny, bez konta; jego grafik układa ośrodek. O ponownej aktywacji decyduje właściciel. Do uczenia wraca się tylko z nowego zaproszenia.",
    );
  });
});

describe("detachedNotice — zdanie na Starcie po odłączeniu", () => {
  it("mówi, od którego instruktora i ośrodka odłączono konto, bez odmiany nazw", () => {
    expect(detachedNotice({ name: "Joanna Wrona", stableName: "Stadnina Pod Dębem" })).toBe(
      "Konto nie jest już powiązane z instruktorem w ośrodku Stadnina Pod Dębem. Instruktor Joanna Wrona zostaje tam bez konta. Do uczenia wraca się tylko z nowego zaproszenia.",
    );
  });
});

describe("ciasteczko po odłączeniu — nazwy do zdania na Starcie", () => {
  it("nazwy zapisane przez endpoint wracają na Start bez zmian", () => {
    const names = { name: "Joanna „Asia” Wrona", stableName: "Stadnina Pod Dębem" };
    expect(detachedNamesOf(detachedCookieValue(names))).toEqual(names);
  });

  it.each([[undefined], [""], ["nie-json"], ['{"name":"Joanna"}'], ['{"name":1,"stableName":"X"}'], ["null"]])(
    "wartość %j nie daje zdania",
    (value) => {
      expect(detachedNamesOf(value)).toBeNull();
    },
  );
});

describe("detachErrorMessage — zamknięty zbiór odmów odłączenia", () => {
  it.each([
    ["SB095", "Konto nie jest już powiązane z instruktorem — nie ma czego odłączać."],
    ["SB096", "Konta nie da się odłączyć od właściciela ośrodka — ośrodek ma zawsze właściciela."],
  ])("odmowa %s ma własny komunikat", (code, message) => {
    expect(detachErrorMessage(code)).toBe(message);
  });

  it.each([["42501"], ["SB094"], [""], ["sb095"], ["SB0950"], ["PGRST202"], [undefined]])(
    "kod %j daje dokładnie wariant awarii",
    (code) => {
      expect(detachErrorMessage(code)).toBe("Nie udało się przestać uczyć w tym ośrodku. Spróbuj ponownie.");
      expect(DETACH_FAILED).toBe("Nie udało się przestać uczyć w tym ośrodku. Spróbuj ponownie.");
    },
  );

  it.each(["SB095", "SB096"])("odmowa %s jest spodziewana (bez logu)", (code) => {
    expect(isExpectedDetachRefusal(code)).toBe(true);
  });

  it.each(["42501", "SB094", undefined])("kod %j nie jest spodziewaną odmową", (code) => {
    expect(isExpectedDetachRefusal(code)).toBe(false);
  });
});
