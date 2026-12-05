import { CircleAlert, User } from "lucide-react";
import { StableBarn } from "@/components/ui/StableBarn";
import { ROLE_LABELS, USER_ROLES } from "@/lib/auth/constants";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types";

/**
 * Wybór rodzaju konta: dwie zakładki nad polami formularza rejestracji (wariant C prototypu strony rejestracji
 * z 2026-12-05, gałąź `prototype/rejestracja-warianty`). Co znaczy każda rola, mówi kolumna „Co będzie dalej” obok
 * formularza (`_AuthNext.astro`), więc zakładka niesie samą nazwę.
 *
 * Zrealizowany na natywnych polach radio o wspólnej nazwie `role`, więc wartość dojeżdża do serwera także przy
 * wyłączonym JavaScripcie, a zmianę słyszy kolumna obok (zdarzenie `change`). Pole radio leży niewidoczne na całej
 * zakładce: klik trafia w samo pole, nie w etykietę. Zaznaczona zakładka ma kolor roli — ośrodek na zieleni marki,
 * jeździec na kasztanie (DESIGN.md §2).
 */

const ICONS: Record<UserRole, (props: { className?: string }) => React.ReactNode> = {
  instructor: StableBarn,
  rider: User,
};

const SELECTED: Record<UserRole, string> = {
  instructor: "border-primary bg-primary text-primary-foreground",
  rider: "border-chestnut bg-chestnut text-primary-foreground",
};

interface RoleSelectProps {
  value: UserRole | "";
  onChange: (value: UserRole) => void;
  error?: string;
}

export function RoleSelect({ value, onChange, error }: RoleSelectProps) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-foreground mb-2 text-[13px] font-semibold">Rodzaj konta</legend>
      <div
        className={cn(
          "bg-surface grid grid-cols-2 gap-1 rounded-full border p-1",
          error && !value ? "border-danger" : "border-border-2",
        )}
      >
        {USER_ROLES.map((role) => {
          const Icon = ICONS[role];
          const selected = value === role;

          return (
            <label
              key={role}
              htmlFor={`role-${role}`}
              className={cn(
                "relative flex min-h-[42px] items-center justify-center gap-2 rounded-full border px-3 text-[14px] font-semibold transition-colors",
                "has-[input:focus-visible]:outline-primary has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2",
                selected ? SELECTED[role] : "text-muted-foreground hover:bg-surface-2 border-transparent",
              )}
            >
              <input
                id={`role-${role}`}
                type="radio"
                name="role"
                value={role}
                checked={selected}
                onChange={() => {
                  onChange(role);
                }}
                className="absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
              />
              <Icon className="size-4" />
              {ROLE_LABELS[role]}
            </label>
          );
        })}
      </div>
      {error ? (
        <p className="text-danger-ink mt-1.5 flex items-center gap-1.5 text-[12.5px] font-medium">
          <CircleAlert className="size-3.5 shrink-0" />
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
