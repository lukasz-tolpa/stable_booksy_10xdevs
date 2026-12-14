import { describe, expect, it } from "vitest";
import { invitationEmail } from "@/lib/instructors/invitation-email";

const LINK = `https://getona.horse/auth/signup?zaproszenie=${"0123456789abcdef".repeat(4)}`;

const INPUT = {
  to: "nowa@example.com",
  stableName: "Stadnina Pod Dębem",
  ownerName: "Marek Dębowski",
  link: LINK,
  expiresAt: "2030-05-21T10:00:00Z",
};

describe("invitationEmail", () => {
  it("idzie na adres zaproszenia, a temat nazywa ośrodek", () => {
    const email = invitationEmail(INPUT);
    expect(email.to).toBe("nowa@example.com");
    expect(email.subject).toBe("Stadnina Pod Dębem zaprasza Cię do prowadzenia jazd");
  });

  it("wersja tekstowa mówi, kto zaprasza, dokąd, do kiedy i dla jakiego adresu działa link", () => {
    expect(invitationEmail(INPUT).text).toBe(
      [
        "Marek Dębowski zaprasza Cię jako instruktora do ośrodka Stadnina Pod Dębem w getona.horse.",
        `Zobacz zaproszenie:\n${LINK}`,
        "Link jest ważny do 21 maja i działa tylko dla adresu nowa@example.com. Masz już konto? Zaloguj się. Nie masz? Założysz je z tego linku.",
        "Nie spodziewasz się tego zaproszenia? Zignoruj tę wiadomość.\n",
      ].join("\n\n"),
    );
  });

  it("wersja HTML ma te same zdania i przycisk „Zobacz zaproszenie” z linkiem", () => {
    const { html } = invitationEmail(INPUT);
    expect(html).toContain(
      "Marek Dębowski zaprasza Cię jako instruktora do ośrodka Stadnina Pod Dębem w getona.horse.",
    );
    expect(html).toMatch(/<a href="([^"]+)"[^>]*>Zobacz zaproszenie<\/a>/);
    expect(/<a href="([^"]+)"/.exec(html)?.[1]).toBe(LINK);
    expect(html).toContain(
      "Link jest ważny do 21 maja i działa tylko dla adresu nowa@example.com. Masz już konto? Zaloguj się. Nie masz? Założysz je z tego linku.",
    );
    expect(html).toContain("Nie spodziewasz się tego zaproszenia? Zignoruj tę wiadomość.");
  });

  it("HTML nie ładuje niczego z zewnątrz i prowadzi tylko pod link zaproszenia", () => {
    const { html } = invitationEmail(INPUT);
    expect(html).not.toMatch(/<img|<link|<script|src=|url\(/i);
    expect(html.match(/https?:\/\//g)).toHaveLength(1);
  });

  it("koduje w HTML nazwę ośrodka, imię i nazwisko oraz adres", () => {
    const { html, text } = invitationEmail({
      ...INPUT,
      to: "o'neil&co@example.com",
      stableName: `<img src=x onerror="alert(1)"> & Syn`,
      ownerName: "<b>Marek</b>",
    });
    expect(html).toContain("&lt;b&gt;Marek&lt;/b&gt; zaprasza Cię");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; Syn");
    expect(html).toContain("o&#39;neil&amp;co@example.com");
    expect(html).not.toMatch(/<img|<b>/);
    expect(text).toContain("<b>Marek</b> zaprasza Cię");
  });

  it("nazwy ze znakami nowej linii zostają jedną linią w temacie i w treści", () => {
    const email = invitationEmail({
      ...INPUT,
      stableName: "Stadnina\r\nBcc: ofiara@example.com\u2028Pod\u0085Dębem\u0000",
      ownerName: "Marek\nDębowski",
    });
    expect(email.subject).toBe("Stadnina Bcc: ofiara@example.com Pod Dębem zaprasza Cię do prowadzenia jazd");
    expect(email.text.split("\n")[0]).toBe(
      "Marek Dębowski zaprasza Cię jako instruktora do ośrodka Stadnina Bcc: ofiara@example.com Pod Dębem w getona.horse.",
    );
  });
});
