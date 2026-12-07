import { formatDayMonth, formatDayMonthTime } from "@/lib/format";
import { countDaysWithOpenSeats, openSeatsNote, type OpenSeatRow } from "@/lib/instructors/open-seats";
import type { InstructorAccount, InstructorListItem, PendingInvitation } from "@/lib/instructors/queries";

/**
 * Przełącznik „Układa grafik” (#78): `granted` — instruktor ma uprawnienie do układania grafiku.
 */
export interface SchedulePermissionToggle {
  granted: boolean;
}

/**
 * Aktywny instruktor; `owner` — właściciel ośrodka (oznaczony, bez przełącznika dezaktywacji);
 * `schedulePermission: null` — bez przełącznika „Układa grafik” (właściciel ma wszystkie uprawnienia).
 */
export interface ActiveInstructorItem extends InstructorListItem {
  owner: boolean;
  /** Adres e-mail konta instruktora (#181) — rozróżnia osoby o tej samej nazwie. */
  accountEmail: string | null;
  schedulePermission: SchedulePermissionToggle | null;
}

/**
 * Nieaktywny instruktor z notką o wciąż wystawionych miejscach (US 73); `note: null` — bez notki.
 * `accountEmail: null` — osoba usunęła konto: instruktor zostaje w ułożonych dniach i przy dawnych zapisach,
 * ale nikt go już nie aktywuje (#182).
 */
export interface InactiveInstructorItem extends InstructorListItem {
  note: string | null;
  accountEmail: string | null;
}

/**
 * Zaproszenie oczekujące (#181): nikt go jeszcze nie przyjął ani nie wycofano.
 * Nie jest instruktorem — stoi w osobnej sekcji z „Wycofaj” i „Zaproś ponownie”; wygasłe zostaje, oznaczone.
 */
export interface PendingInvitationItem {
  id: number;
  email: string;
  expiresLabel: string;
  expired: boolean;
  /** Czy i kiedy dostawca poczty przyjął e-mail z zaproszeniem (#186). */
  emailLabel: string;
}

/** Model widoku strony instruktorów: aktywni, pod nimi nieaktywni z notką, osobno zaproszenia oczekujące. */
export interface InstructorList {
  active: ActiveInstructorItem[];
  inactive: InactiveInstructorItem[];
  pending: PendingInvitationItem[];
}

/** Przełącznik ma każdy aktywny instruktor poza właścicielem — tam, gdzie `set_schedule_permission` nie odmówi. */
function schedulePermission(account: InstructorAccount | undefined): SchedulePermissionToggle | null {
  if (!account || account.owner) {
    return null;
  }
  return { granted: account.arranges_schedule };
}

/** Wygasłe i niewysłane zostaje bez „przekaż link” — ten link już nie działa. */
function emailLabel(sentAt: string | null, expired: boolean): string {
  if (sentAt) {
    return `E-mail wysłany ${formatDayMonthTime(new Date(sentAt))}`;
  }
  return expired ? "E-mail niewysłany" : "E-mail niewysłany — przekaż link";
}

function pendingInvitation(invitation: PendingInvitation, now: Date): PendingInvitationItem {
  const expiresAt = new Date(invitation.expires_at);
  const expired = expiresAt <= now;
  const day = formatDayMonth(expiresAt);
  return {
    id: invitation.id,
    email: invitation.email,
    expiresLabel: expired ? `Wygasło ${day}` : `Ważne do ${day}`,
    expired,
    emailLabel: emailLabel(invitation.email_sent_at, expired),
  };
}

/**
 * Lista instruktorów ośrodka podzielona na aktywnych i nieaktywnych (kolejność z
 * `listStableInstructors`). Adres e-mail konta, uprawnienie i to, kto jest właścicielem, mówi `accounts`
 * (`listInstructorAccounts`); właściciela baza nie pozwala dezaktywować (SB012), więc stoi wśród aktywnych.
 * Nieaktywny dostaje notkę, w ilu dniach ma jeszcze miejsca, na które jeździec może się zapisać; aktywny (poza
 * właścicielem) — przełącznik „Układa grafik”. Zaproszenia oczekujące (#181) idą do osobnej sekcji.
 */
export function composeInstructorList(
  instructors: InstructorListItem[],
  openSeatRows: OpenSeatRow[],
  invitations: PendingInvitation[],
  accounts: InstructorAccount[],
  now: Date = new Date(),
): InstructorList {
  const openSeatDays = countDaysWithOpenSeats(openSeatRows, now);
  const accountOf = new Map(accounts.map((account) => [account.instructor_id, account]));

  return {
    active: instructors
      .filter((instructor) => instructor.active)
      .map((instructor) => {
        const account = accountOf.get(instructor.id);
        return {
          ...instructor,
          owner: account?.owner ?? false,
          accountEmail: account?.email ?? null,
          schedulePermission: schedulePermission(account),
        };
      }),
    inactive: instructors
      .filter((instructor) => !instructor.active)
      .map((instructor) => ({
        ...instructor,
        note: openSeatsNote(openSeatDays.get(instructor.id) ?? 0),
        accountEmail: accountOf.get(instructor.id)?.email ?? null,
      })),
    pending: invitations.map((invitation) => pendingInvitation(invitation, now)),
  };
}
