import React, { useState } from "react";
import { Mail, Lock, User, UserPlus } from "lucide-react";
import { FormField } from "@/components/auth/FormField";
import { PasswordToggle } from "@/components/auth/PasswordToggle";
import { RoleSelect } from "@/components/auth/RoleSelect";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { ServerError } from "@/components/auth/ServerError";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/constants";
import { INVITATION_PARAM } from "@/lib/instructors/invitations";
import type { UserRole } from "@/types";

interface Props {
  serverError?: string | null;
  /** Rodzaj konta zaznaczony na starcie (z adresu rejestracji); `null` = bez zaznaczenia. */
  initialRole?: UserRole | null;
  /**
   * Tryb zaproszenia (#75): bez wyboru rodzaju konta (konto z zaproszenia jest kontem instruktora),
   * z zablokowanym adresem zaproszenia; token jedzie ukrytym polem do endpointu rejestracji.
   */
  invitation?: { token: string; email: string } | null;
}

export default function SignUpForm({ serverError, initialRole, invitation }: Props) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(invitation?.email ?? "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<UserRole | "">(initialRole ?? "");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
    role?: string;
  }>({});

  function validate() {
    const next: typeof errors = {};

    // Komunikat musi brzmieć tak samo jak w schemacie zod - inaczej użytkownik zobaczy
    // inne zdanie zależnie od tego, czy ma włączony JavaScript.
    if (!invitation && !role) {
      next.role = "Wybierz rodzaj konta";
    }

    if (!fullName.trim()) {
      next.fullName = "Podaj imię i nazwisko";
    }

    if (!invitation && (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      next.email = "Podaj poprawny adres e-mail";
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      next.password = `Hasło musi mieć co najmniej ${MIN_PASSWORD_LENGTH} znaków`;
    }

    if (!confirmPassword) {
      next.confirmPassword = "Powtórz hasło";
    } else if (password !== confirmPassword) {
      next.confirmPassword = "Hasła nie są takie same";
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function clearError(field: keyof typeof errors) {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    if (!validate()) {
      e.preventDefault();
    }
  }

  const missingCharacters = MIN_PASSWORD_LENGTH - password.length;

  const passwordHint =
    !errors.password && password.length > 0 && missingCharacters > 0 ? (
      <p className="text-muted-foreground text-[12.5px]">
        Brakuje jeszcze {missingCharacters} {missingCharacters === 1 ? "znaku" : "znaków"}
      </p>
    ) : undefined;

  return (
    <form method="POST" action="/api/auth/signup" className="space-y-4" onSubmit={handleSubmit} noValidate>
      {invitation ? (
        <input type="hidden" name={INVITATION_PARAM} value={invitation.token} />
      ) : (
        <RoleSelect
          value={role}
          onChange={(v) => {
            setRole(v);
            clearError("role");
          }}
          error={errors.role}
        />
      )}

      <FormField
        id="fullName"
        label="Imię i nazwisko"
        value={fullName}
        onChange={(v) => {
          setFullName(v);
          clearError("fullName");
        }}
        placeholder="Anna Kowalska"
        error={errors.fullName}
        icon={<User className="size-4" />}
      />

      <FormField
        id="email"
        type="email"
        label="Adres e-mail"
        value={email}
        onChange={(v) => {
          setEmail(v);
          clearError("email");
        }}
        placeholder="ty@example.com"
        error={errors.email}
        icon={<Mail className="size-4" />}
        readOnly={Boolean(invitation)}
      />

      <FormField
        id="password"
        label="Hasło"
        type={showPassword ? "text" : "password"}
        value={password}
        onChange={(v) => {
          setPassword(v);
          clearError("password");
        }}
        placeholder="Min. 6 znaków"
        error={errors.password}
        hint={passwordHint}
        icon={<Lock className="size-4" />}
        endContent={
          <PasswordToggle
            visible={showPassword}
            onToggle={() => {
              setShowPassword(!showPassword);
            }}
          />
        }
      />

      <FormField
        id="confirmPassword"
        name="confirmPassword"
        label="Powtórz hasło"
        type={showConfirmPassword ? "text" : "password"}
        value={confirmPassword}
        onChange={(v) => {
          setConfirmPassword(v);
          clearError("confirmPassword");
        }}
        placeholder="Wpisz hasło jeszcze raz"
        error={errors.confirmPassword}
        icon={<Lock className="size-4" />}
        endContent={
          <PasswordToggle
            visible={showConfirmPassword}
            onToggle={() => {
              setShowConfirmPassword(!showConfirmPassword);
            }}
          />
        }
      />

      <ServerError message={serverError} />

      {/* Przycisk w kolorze wybranej roli, jak zaznaczona zakładka: jeździec — kasztan. */}
      <SubmitButton
        pendingText="Zakładanie konta..."
        icon={<UserPlus className="size-4" />}
        variant={role === "rider" ? "accent" : "default"}
      >
        Załóż konto
      </SubmitButton>
    </form>
  );
}
