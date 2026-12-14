import { PRODUCT_NAME } from "@/lib/brand";
import { formatDayMonth } from "@/lib/format";
import type { EmailMessage } from "@/lib/mail/send";

/** Z czego powstaje e-mail z zaproszeniem. Adresu e-mail właściciela tu nie ma — zaproszona osoba go nie poznaje. */
export interface InvitationEmailInput {
  /** Adres, dla którego działa zaproszenie. */
  to: string;
  stableName: string;
  ownerName: string;
  link: string;
  /** Wygaśnięcie zaproszenia (z bazy). */
  expiresAt: string;
}

/** Nazwy wpisują użytkownicy: znaki sterujące i nowej linii nie mogą dopisać nagłówka ani akapitu. */
function singleLine(value: string): string {
  return value.replace(/[\p{Cc}\s]+/gu, " ").trim();
}

const HTML_ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ENTITIES[character] ?? character);
}

// Klienci poczty nie czytają zmiennych CSS ani oklch: to --primary, --fg i --muted z global.css przeliczone na sRGB.
const PRIMARY = "#006644";
const FOREGROUND = "#12241a";
const MUTED = "#5a675f";

/**
 * E-mail z zaproszeniem instruktora (#185, spec #184): te same zdania w HTML i w wersji tekstowej. Bez obrazków,
 * zasobów z zewnątrz i innych linków niż link zaproszenia.
 */
export function invitationEmail(input: InvitationEmailInput): EmailMessage {
  const stableName = singleLine(input.stableName);
  const lead = `${singleLine(input.ownerName)} zaprasza Cię jako instruktora do ośrodka ${stableName} w ${PRODUCT_NAME}.`;
  const button = "Zobacz zaproszenie";
  const terms =
    `Link jest ważny do ${formatDayMonth(new Date(input.expiresAt))} i działa tylko dla adresu ${input.to}. ` +
    "Masz już konto? Zaloguj się. Nie masz? Założysz je z tego linku.";
  const ignore = "Nie spodziewasz się tego zaproszenia? Zignoruj tę wiadomość.";

  return {
    to: input.to,
    subject: `${stableName} zaprasza Cię do prowadzenia jazd`,
    text: `${lead}\n\n${button}:\n${input.link}\n\n${terms}\n\n${ignore}\n`,
    html: `<!doctype html>
<html lang="pl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:${FOREGROUND}">
<div style="max-width:560px;margin:0 auto;overflow-wrap:anywhere">
<p style="margin:0 0 24px">${escapeHtml(lead)}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(input.link)}" style="display:inline-block;padding:14px 24px;border-radius:999px;background:${PRIMARY};color:#ffffff;font-weight:bold;text-decoration:none">${button}</a></p>
<p style="margin:0 0 16px">${escapeHtml(terms)}</p>
<p style="margin:0;font-size:14px;color:${MUTED}">${ignore}</p>
</div>
</body>
</html>
`,
  };
}
