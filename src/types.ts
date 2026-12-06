import type { Database } from "@/db/database.types";

/**
 * Wspoldzielone typy domenowe. Slice'y importuja stad, nie z pliku generowanego -
 * dzieki temu zmiana ksztaltu `database.types.ts` nie rozlewa sie po calym kodzie.
 */

type Tables = Database["public"]["Tables"];

/**
 * Rodzaj konta ustawiany przy rejestracji; zrodlem prawdy jest check constraint na public.profiles.
 * `rider` to konto osoby: jezdzi, a powiazane z aktywnym instruktorem takze uczy (#168, ADR-0007).
 * `instructor` to konto zalozone do prowadzenia osrodka - wlasciciela albo konto sprzed zalozenia
 * osrodka. Kim osoba jest w osrodku, mowi powiazanie w `instructors`, nie rodzaj konta (ADR-0004).
 */
export type UserRole = "instructor" | "rider";

/**
 * Stan zapisu w bazie (GLOSSARY „Zapis”, ADR 0006): oczekujacy, aktywny (zajmuje miejsce), odrzucony,
 * odwolany. Odwolanie i odrzucenie nie kasuja wiersza, tylko przestawiaja status. „Wygasly” jest
 * wyprowadzany przy odczycie (`bookingStateAt` w `@/lib/bookings/status`).
 */
export type BookingStatus = "pending" | "active" | "rejected" | "cancelled";

/** Kto odwolal zapis - wartosci kolumny `bookings.cancelled_by` (CHECK w migracji #41). */
export type CancelledBy = "rider" | "stable";

export type Profile = Tables["profiles"]["Row"];
export type Stable = Tables["stables"]["Row"];
export type Horse = Tables["horses"]["Row"];
export type Instructor = Tables["instructors"]["Row"];
export type ScheduleDay = Tables["schedule_days"]["Row"];
export type ScheduleDayHorse = Tables["schedule_day_horses"]["Row"];
export type ScheduleDayInstructor = Tables["schedule_day_instructors"]["Row"];
/** Slot: godzina instruktora w dniu z limitem miejsc. Zapisywany wyłącznie przez `save_schedule_day`. */
export type ScheduleSlot = Tables["schedule_slots"]["Row"];
export type Booking = Tables["bookings"]["Row"];
/** Zmiana stawki (#94): stawka ośrodka (`rider_id` NULL) albo indywidualna; `amount` w groszach. */
export type Rate = Tables["rates"]["Row"];
export type Place = Tables["places"]["Row"];

export type StableInsert = Tables["stables"]["Insert"];
export type HorseInsert = Tables["horses"]["Insert"];
export type InstructorInsert = Tables["instructors"]["Insert"];
export type ScheduleDayInsert = Tables["schedule_days"]["Insert"];
export type ScheduleDayHorseInsert = Tables["schedule_day_horses"]["Insert"];
export type BookingInsert = Tables["bookings"]["Insert"];
