import { describe, expect, it } from "vitest";
import { landingEntries, landingLink, landingMainLink, landingPanel, landingVisitor } from "@/lib/auth/landing";

describe("landingEntries", () => {
  it("gościowi daje w każdej połowie rejestrację jej roli, linię o logowaniu, oba przyciski w zamknięciu sekcji i „Zapisz się” prowadzące do logowania", () => {
    expect(landingEntries(null)).toEqual({
      rider: { label: "Załóż konto jeźdźca", href: "/auth/signup?rola=jezdziec" },
      instructor: { label: "Załóż konto ośrodka", href: "/auth/signup?rola=osrodek" },
      signInRoute: "/auth/signin",
      closing: [
        { role: "rider", label: "Załóż konto jeźdźca", href: "/auth/signup?rola=jezdziec" },
        { role: "instructor", label: "Załóż konto ośrodka", href: "/auth/signup?rola=osrodek" },
      ],
      bookRoute: "/auth/signin",
    });
  });

  it("zalogowanemu jeźdźcowi daje „Mój panel” w połowie jeźdźca i raz w zamknięciu sekcji, bez linii o logowaniu, a „Zapisz się” prowadzi do listy ośrodków", () => {
    expect(landingEntries({ profileRole: "rider" })).toEqual({
      rider: { label: "Mój panel", href: "/jezdziec" },
      instructor: null,
      signInRoute: null,
      closing: [{ role: "rider", label: "Mój panel", href: "/jezdziec" }],
      bookRoute: "/jezdziec",
    });
  });

  it("zalogowanemu ośrodkowi daje „Mój panel” w połowie ośrodka i raz w zamknięciu sekcji, bez linii o logowaniu, a „Zapisz się” prowadzi do zapisów ośrodka", () => {
    expect(landingEntries({ profileRole: "instructor" })).toEqual({
      rider: null,
      instructor: { label: "Mój panel", href: "/osrodek" },
      signInRoute: null,
      closing: [{ role: "instructor", label: "Mój panel", href: "/osrodek" }],
      bookRoute: "/osrodek/zapisy",
    });
  });

  it.each([null, undefined, "", "admin", "stable"])(
    "zalogowanemu bez rozpoznanej roli (%j) nie daje żadnego wejścia, przycisku w zamknięciu sekcji ani klikalnego „Zapisz się”",
    (profileRole) => {
      expect(landingEntries({ profileRole })).toEqual({
        rider: null,
        instructor: null,
        signInRoute: null,
        closing: [],
        bookRoute: null,
      });
    },
  );
});

const STABLE_SIGNUP = { label: "Załóż konto ośrodka", href: "/auth/signup?rola=osrodek" };
const RIDER_SIGNUP = { label: "Załóż konto jeźdźca", href: "/auth/signup?rola=jezdziec" };
const SIGN_IN = { label: "Zaloguj się", href: "/auth/signin" };
const PRICING = { label: "Cennik", href: "#cennik" };

describe("landingVisitor", () => {
  it("bez sesji daje gościa, a z sesją rolę profilu — także gdy profilu nie ma", () => {
    expect(landingVisitor({ user: null, profile: null })).toBeNull();
    expect(landingVisitor({ user: { id: "u" }, profile: { role: "rider" } })).toEqual({ profileRole: "rider" });
    expect(landingVisitor({ user: { id: "u" }, profile: null })).toEqual({ profileRole: undefined });
  });
});

describe("landingPanel", () => {
  it("daje „Mój panel” roli zalogowanego, a gościowi i profilowi bez rozpoznanej roli nic", () => {
    expect(landingPanel({ profileRole: "instructor" })).toEqual({ label: "Mój panel", href: "/osrodek" });
    expect(landingPanel({ profileRole: "rider" })).toEqual({ label: "Mój panel", href: "/jezdziec" });
    expect(landingPanel(null)).toBeNull();
    expect(landingPanel({ profileRole: "admin" })).toBeNull();
  });
});

describe("landingMainLink", () => {
  it("gościowi zostawia główne wezwanie z treści", () => {
    expect(landingMainLink(STABLE_SIGNUP, null)).toBe(STABLE_SIGNUP);
  });

  it("zalogowanemu daje w miejscu głównego wezwania „Mój panel” jego roli, także gdy wezwanie było dla drugiej roli", () => {
    expect(landingMainLink(STABLE_SIGNUP, { profileRole: "instructor" })).toEqual({
      label: "Mój panel",
      href: "/osrodek",
    });
    expect(landingMainLink(STABLE_SIGNUP, { profileRole: "rider" })).toEqual({ label: "Mój panel", href: "/jezdziec" });
  });

  it("zalogowanemu bez rozpoznanej roli nie daje głównego wezwania", () => {
    expect(landingMainLink(STABLE_SIGNUP, { profileRole: null })).toBeNull();
  });
});

describe("landingLink", () => {
  it("gościowi zostawia każdy link bez zmian", () => {
    for (const link of [STABLE_SIGNUP, RIDER_SIGNUP, SIGN_IN, PRICING]) expect(landingLink(link, null)).toBe(link);
  });

  it("zalogowanemu zamienia rejestrację jego roli na „Mój panel”, a rejestrację drugiej roli usuwa", () => {
    expect(landingLink(STABLE_SIGNUP, { profileRole: "instructor" })).toEqual({ label: "Mój panel", href: "/osrodek" });
    expect(landingLink(RIDER_SIGNUP, { profileRole: "instructor" })).toBeNull();
    expect(landingLink(RIDER_SIGNUP, { profileRole: "rider" })).toEqual({ label: "Mój panel", href: "/jezdziec" });
    expect(landingLink(STABLE_SIGNUP, { profileRole: "rider" })).toBeNull();
  });

  it("zalogowanemu usuwa logowanie, a linki niezwiązane z kontem zostawia", () => {
    expect(landingLink(SIGN_IN, { profileRole: "rider" })).toBeNull();
    expect(landingLink(PRICING, { profileRole: "rider" })).toBe(PRICING);
  });

  it("zalogowanemu bez rozpoznanej roli usuwa obie rejestracje", () => {
    expect(landingLink(STABLE_SIGNUP, { profileRole: undefined })).toBeNull();
    expect(landingLink(RIDER_SIGNUP, { profileRole: "admin" })).toBeNull();
  });

  it("zachowuje pozostałe pola linku przy zamianie na panel", () => {
    expect(landingLink({ ...STABLE_SIGNUP, external: false }, { profileRole: "instructor" })).toEqual({
      label: "Mój panel",
      href: "/osrodek",
      external: false,
    });
  });
});
