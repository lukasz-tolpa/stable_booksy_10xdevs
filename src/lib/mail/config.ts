import { MAILPIT_URL, RESEND_API_KEY } from "astro:env/server";
import type { MailConfig } from "@/lib/mail/send";

/** Konfiguracja poczty z sekretów serwera — osobno od `send.ts`, żeby wysyłkę dało się testować bez Astro. */
export const mailConfig: MailConfig = { mailpitUrl: MAILPIT_URL, resendApiKey: RESEND_API_KEY };
