import { spaceHomeRoute } from "@/lib/auth/account";
import { SIGNUP_DOOR_PARAM } from "@/lib/auth/constants";
import { SIGN_UP_ROUTE, homeRouteForRole } from "@/lib/auth/roles";
import type { UserRole } from "@/types";

/**
 * Dwa wejścia rejestracji (#174, ADR-0007): „Załóż konto” dla każdej osoby i „Załóż ośrodek” dla tego, kto prowadzi
 * ośrodek. Formularz nie pyta o rodzaj konta — wejście wybiera się linkiem i ono niesie rodzaj, którego baza wciąż
 * potrzebuje w metadanych (`handle_new_user`). Wejście „Uczę jazdy” ze strony logowania to „Załóż konto” z dopiskiem,
 * że sloty pojawią się po zaproszeniu od właściciela; osobnej rejestracji instruktora nie ma.
 */
export type SignupDoor = "account" | "stable";

export { SIGNUP_DOOR_PARAM };

/** Dawny parametr rodzaju konta (`?rola=jezdziec|osrodek`): linki z nim prowadzą do właściwego wejścia. */
const LEGACY_ROLE_PARAM = "rola";

/** Wartość parametru „Uczę jazdy”: wejście „Załóż konto” z dopiskiem o zaproszeniu. */
const TEACHING_VALUE = "ucze";

const DOOR_VALUES = { account: "konto", stable: "osrodek" } as const satisfies Record<SignupDoor, string>;

/** Wartości pola formularza w kolejności wejść — dla schematu walidacji. */
export const SIGNUP_DOOR_VALUES = [DOOR_VALUES.account, DOOR_VALUES.stable] as const;
export type SignupDoorValue = (typeof SIGNUP_DOOR_VALUES)[number];

const LEGACY_ROLE_DOORS: Record<string, SignupDoor> = { jezdziec: "account", osrodek: "stable" };

const DOOR_ROLES: Record<SignupDoor, UserRole> = { account: "rider", stable: "instructor" };

/** Wejścia w kolejności na stronie: nazwa jest napisem linku i nagłówkiem strony rejestracji. */
export const SIGNUP_DOORS: readonly { door: SignupDoor; label: string }[] = [
  { door: "account", label: "Załóż konto" },
  { door: "stable", label: "Załóż ośrodek" },
];

/** Napis wejścia — ten sam na linku, nagłówku i na stronie głównej. */
export function signupDoorLabel(door: SignupDoor): string {
  return SIGNUP_DOORS.find((entry) => entry.door === door)?.label ?? SIGNUP_DOORS[0].label;
}

/** Wejście, które otwiera strona rejestracji, i czy stoi przy nim dopisek „Uczę jazdy”. */
export interface SignupEntry {
  door: SignupDoor;
  teaching: boolean;
}

/**
 * Wejście z adresu rejestracji. `?wejscie=` ma pierwszeństwo; bez niego dawny `?rola=`; wszystko inne — także
 * nieznana wartość — to „Załóż konto”, wejście dla każdej osoby. Dopasowanie jest dokładne.
 */
export function signupEntryFromParams(params: URLSearchParams): SignupEntry {
  const value = params.get(SIGNUP_DOOR_PARAM);
  if (value !== null) {
    if (value === TEACHING_VALUE) return { door: "account", teaching: true };
    return { door: value === DOOR_VALUES.stable ? "stable" : "account", teaching: false };
  }
  const legacy = params.get(LEGACY_ROLE_PARAM);
  // Tylko własne klucze tabeli: `constructor` czy `__proto__` z adresu nie są wejściem.
  const door = legacy !== null && Object.hasOwn(LEGACY_ROLE_DOORS, legacy) ? LEGACY_ROLE_DOORS[legacy] : "account";
  return { door, teaching: false };
}

/** Adres wejścia; `teaching` to „Załóż konto” z dopiskiem o zaproszeniu (wejście „Uczę jazdy”). */
export function signupRoute(door: SignupDoor | "teaching"): string {
  if (door === "account") return SIGN_UP_ROUTE;
  const value = door === "teaching" ? TEACHING_VALUE : DOOR_VALUES[door];
  return `${SIGN_UP_ROUTE}?${SIGNUP_DOOR_PARAM}=${value}`;
}

/** Wartość ukrytego pola formularza dla wejścia. */
export function signupDoorValue(door: SignupDoor): SignupDoorValue {
  return DOOR_VALUES[door];
}

/** Wejście z wartości pola formularza (już sprawdzonej schematem). */
export function signupDoorOfValue(value: SignupDoorValue): SignupDoor {
  return value === DOOR_VALUES.stable ? "stable" : "account";
}

/** Rodzaj konta w metadanych rejestracji: konto osoby albo konto do prowadzenia ośrodka. */
export function accountRoleOfDoor(door: SignupDoor): UserRole {
  return DOOR_ROLES[door];
}

/**
 * Dokąd prowadzi rejestracja: po „Załóż konto” Start w „Jeżdżę”; po „Załóż ośrodek” przestrzeń ośrodka, z której
 * straż prowadzi konto bez ośrodka do jego założenia.
 */
export function homeAfterSignUp(door: SignupDoor): string {
  return door === "account" ? spaceHomeRoute("riding") : homeRouteForRole("instructor");
}

/**
 * Dopisek wejścia „Uczę jazdy”: instruktor zakłada zwykłe konto, a „Uczę” przychodzi z zaproszeniem właściciela
 * wystawionym na adres tego konta.
 */
export const TEACHING_DOOR_NOTE =
  "Uczysz jazdy? Zakładasz zwykłe konto. Sloty pojawią się po zaproszeniu od właściciela ośrodka, wystawionym na adres tego konta.";
