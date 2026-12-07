import React, { useState } from "react";
import { Mail, Send } from "lucide-react";
import { FormField } from "@/components/auth/FormField";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { INVITE_EMAIL_MESSAGE } from "@/lib/instructors/errors";

/** Bez `@` po czymś i przed czymś nie ma adresu; pełną walidację robi `inviteByEmailSchema`. */
const LOOKS_LIKE_EMAIL = /^[^@\s]+@[^@\s]+$/;

/**
 * „Zaproś instruktora” (#181): adres, dla którego zaproszenie zadziała. Na ten adres idzie e-mail
 * z linkiem (#185), a właściciel widzi link jako zapas. Powtórne wysłanie blokuje skrypt strony „Instruktorzy”
 * (`data-submit-once`).
 */
export default function InviteForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();

  function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    // To samo zdanie co `inviteByEmailSchema` — bez JavaScriptu odpowiada serwer.
    if (!LOOKS_LIKE_EMAIL.test(email.trim())) {
      setError(INVITE_EMAIL_MESSAGE);
      e.preventDefault();
    }
  }

  return (
    <form
      method="POST"
      action="/api/instructors/invite"
      className="space-y-3"
      onSubmit={handleSubmit}
      noValidate
      data-submit-once
    >
      <FormField
        id="invite-email"
        name="email"
        type="email"
        label="Adres e-mail instruktora"
        value={email}
        onChange={(v) => {
          setEmail(v);
          if (error) setError(undefined);
        }}
        placeholder="np. ania@example.com"
        error={error}
        hint={<p className="text-muted-foreground text-[12.5px]">Link zadziała tylko dla tego adresu, przez 7 dni.</p>}
        icon={<Mail className="size-4" />}
      />
      <SubmitButton pendingText="Zapraszanie..." icon={<Send className="size-4" />}>
        Zaproś instruktora
      </SubmitButton>
    </form>
  );
}
