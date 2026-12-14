import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";

/**
 * Baner zaproszenia w panelu jeźdźca (#207, GLOSSARY „Zaproszenie”): konto, na którego adres ośrodek wystawił
 * zaproszenie, czyta na Starcie, kto je zaprosił — także wtedy, gdy zgubiło link. Zaproszenie jest stanem, nie
 * zdarzeniem, więc stoi jako baner, a nie powiadomienie, i znika samo: po przyjęciu linkiem, wycofaniu i wygaśnięciu.
 * Baner nie ma przycisku: zaproszenie przyjmuje się wyłącznie linkiem, bo rejestracja nie potwierdza adresu e-mail.
 */

type Client = SupabaseClient<Database>;

/** Ośrodek z żywym zaproszeniem na adres konta — baza nie oddaje nic poza jego nazwą. */
export type OwnInvitation = Database["public"]["Functions"]["my_instructor_invitations"]["Returns"][number];

/**
 * Żywe zaproszenia wystawione na adres konta z sesji (`my_instructor_invitations`): po jednym wierszu na ośrodek,
 * po nazwie. Adres baza bierze z sesji — stąd nie idzie żaden argument. Błąd odczytu rzuca, jak pozostałe odczyty stron.
 */
export async function listOwnInvitations(client: Client): Promise<OwnInvitation[]> {
  const { data, error } = await client.rpc("my_instructor_invitations");

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Zdania banera, po jednym na ośrodek. Nazwa ośrodka stoi po słowie „Ośrodek”, z którym zgadza się orzeczenie —
 * zdanie jej nie odmienia.
 */
export function ownInvitationNotices(invitations: readonly OwnInvitation[]): string[] {
  return invitations.map(
    (invitation) =>
      `Ośrodek ${invitation.stable_name} zaprosił Cię jako instruktora. Poproś o ponowne przesłanie linku zaproszenia.`,
  );
}
