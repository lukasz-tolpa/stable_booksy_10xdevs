import { describe, expect, it } from "vitest";
import { accountStateOf } from "@/lib/auth/account";
import { landingLink, landingMainLink, landingVisitor } from "@/lib/auth/landing";

// Oracle: zgłoszenie właściciela — zalogowany nie jest zapraszany do rejestracji ani logowania: w miejscu głównego
// wezwania ma jedno wejście „Mój panel” (strona startowa konta ze stanu konta, ADR-0007), gość widzi stronę bez zmian.
const ACCOUNT = "99999999-9999-9999-9999-999999999999";
const USER = { id: ACCOUNT };
const OWNER = accountStateOf("instructor", { active: true, stableOwnerId: ACCOUNT, arrangesSchedule: false }, ACCOUNT);
const RIDER = accountStateOf("rider", null, ACCOUNT);
const TEACHING_PERSON = accountStateOf(
  "rider",
  { active: true, stableOwnerId: "11111111-1111-1111-1111-111111111111", arrangesSchedule: false },
  ACCOUNT,
);

const STABLE_SIGNUP = { label: "Załóż ośrodek", href: "/auth/signup?wejscie=osrodek" };
const ACCOUNT_SIGNUP = { label: "Załóż konto", href: "/auth/signup" };
const TEACHING_SIGNUP = { label: "Uczę jazdy", href: "/auth/signup?wejscie=ucze" };
const LEGACY_SIGNUP = { label: "Załóż konto jeźdźca", href: "/auth/signup?rola=jezdziec" };
const SIGN_IN = { label: "Zaloguj się", href: "/auth/signin" };
const PRICING = { label: "Cennik", href: "#cennik" };
const GUIDE = { label: "Poradnik", href: "/poradnik" };

const guest = landingVisitor({ user: null, account: null, rememberedSpace: null });
const owner = landingVisitor({ user: USER, account: OWNER, rememberedSpace: null });
const rider = landingVisitor({ user: USER, account: RIDER, rememberedSpace: null });
const unsettled = landingVisitor({ user: USER, account: null, rememberedSpace: null });

describe("landingMainLink — główne wezwanie strony głównej", () => {
  it("gościowi zostawia wezwanie z treści", () => {
    expect(landingMainLink(STABLE_SIGNUP, guest)).toBe(STABLE_SIGNUP);
    expect(landingMainLink(ACCOUNT_SIGNUP, guest)).toBe(ACCOUNT_SIGNUP);
  });

  it("zalogowanemu daje w tym miejscu „Mój panel” ze stroną startową jego konta, cokolwiek wezwanie zapraszało", () => {
    expect(landingMainLink(STABLE_SIGNUP, owner)).toEqual({ label: "Mój panel", href: "/osrodek" });
    expect(landingMainLink(ACCOUNT_SIGNUP, owner)).toEqual({ label: "Mój panel", href: "/osrodek" });
    expect(landingMainLink(STABLE_SIGNUP, rider)).toEqual({ label: "Mój panel", href: "/jezdziec" });
  });

  it("konto z dwiema przestrzeniami trafia do ostatnio używanej, a bez niej do „Jeżdżę”", () => {
    const remembered = landingVisitor({ user: USER, account: TEACHING_PERSON, rememberedSpace: "teaching" });
    const fresh = landingVisitor({ user: USER, account: TEACHING_PERSON, rememberedSpace: null });
    expect(landingMainLink(STABLE_SIGNUP, remembered)).toEqual({ label: "Mój panel", href: "/instruktor" });
    expect(landingMainLink(STABLE_SIGNUP, fresh)).toEqual({ label: "Mój panel", href: "/jezdziec" });
  });

  it("zalogowanemu bez ustalonego stanu konta nie daje żadnego wezwania", () => {
    expect(landingMainLink(STABLE_SIGNUP, unsettled)).toBeNull();
  });

  it("zachowuje pozostałe pola linku przy zamianie na panel", () => {
    expect(landingMainLink({ ...STABLE_SIGNUP, external: false }, owner)).toEqual({
      label: "Mój panel",
      href: "/osrodek",
      external: false,
    });
  });
});

describe("landingLink — pozostałe linki strony głównej", () => {
  it("gościowi zostawia każdy link bez zmian", () => {
    for (const link of [STABLE_SIGNUP, ACCOUNT_SIGNUP, TEACHING_SIGNUP, SIGN_IN, PRICING, GUIDE]) {
      expect(landingLink(link, guest)).toBe(link);
    }
  });

  it("zalogowanemu usuwa każde wejście rejestracji — także „Uczę jazdy” i dawny adres z rodzajem konta", () => {
    for (const visitor of [owner, rider, unsettled]) {
      for (const link of [STABLE_SIGNUP, ACCOUNT_SIGNUP, TEACHING_SIGNUP, LEGACY_SIGNUP]) {
        expect(landingLink(link, visitor)).toBeNull();
      }
    }
  });

  it("zalogowanemu usuwa logowanie", () => {
    expect(landingLink(SIGN_IN, owner)).toBeNull();
    expect(landingLink(SIGN_IN, unsettled)).toBeNull();
  });

  it("zalogowanemu zostawia linki niezwiązane z kontem", () => {
    expect(landingLink(PRICING, owner)).toBe(PRICING);
    expect(landingLink(GUIDE, rider)).toBe(GUIDE);
    expect(landingLink({ label: "Regulamin rejestracji", href: "/auth/signup-regulamin" }, rider)).not.toBeNull();
  });
});
