import { expect } from "@playwright/test";
import { devVar } from "./dev-vars";

/** Wiadomość z Mailpit (`GET /api/v1/message/{ID}`) — pola, które czytają scenariusze. */
export interface ReceivedEmail {
  From: { Name: string; Address: string };
  ReplyTo: { Address: string }[];
  To: { Address: string }[];
  Subject: string;
  HTML: string;
  Text: string;
}

async function mailpit<T>(path: string): Promise<T> {
  const base = devVar("MAILPIT_URL");
  if (!base) {
    throw new Error("Brak MAILPIT_URL w .dev.vars — wpisz adres Mailpit lokalnego stacku (npx supabase status).");
  }
  const response = await fetch(new URL(path, base));
  expect(response.ok, `Mailpit odpowiedział ${String(response.status)} na ${path}`).toBe(true);
  return (await response.json()) as T;
}

/** E-maile wysłane przez aplikację na adres, od najnowszego; czeka, aż będzie ich dokładnie `count`. */
export async function emailsTo(address: string, count: number): Promise<ReceivedEmail[]> {
  const search = `/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`;
  let ids: string[] = [];
  await expect(async () => {
    const { messages } = await mailpit<{ messages: { ID: string }[] }>(search);
    ids = messages.map((message) => message.ID);
    expect(ids, `e-maile na adres ${address}`).toHaveLength(count);
  }).toPass({ timeout: 5000 });
  return Promise.all(ids.map((id) => mailpit<ReceivedEmail>(`/api/v1/message/${id}`)));
}

/** Adres przycisku „Zobacz zaproszenie” w wiadomości. */
export function invitationLinkIn(email: ReceivedEmail): string {
  const link = /<a href="([^"]+)"[^>]*>Zobacz zaproszenie<\/a>/.exec(email.HTML)?.[1] ?? "";
  expect(email.Text, "wersja tekstowa ma ten sam link co przycisk").toContain(link);
  return link;
}
