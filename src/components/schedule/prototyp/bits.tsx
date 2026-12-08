// PROTOTYP — do wyrzucenia. Drobne kontrolki wspólne dla wariantów grafiku dnia (układ każdy wariant ma własny).
import { useEffect, useRef, useState } from "react";
import { CalendarCheck, CircleAlert } from "lucide-react";
import { formatClockHour } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SLOT_KIND, type SlotKind } from "@/lib/schedule/kind";
import { CLOSE_HOURS, OPEN_HOURS, type Day, type Slot } from "./state";

export function Stepper({
  value,
  onChange,
  label,
  size = "md",
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  size?: "sm" | "md";
}) {
  const button = cn(
    "grid flex-none cursor-pointer place-items-center rounded-md text-foreground transition-colors hover:bg-surface-3 disabled:cursor-default disabled:opacity-30",
    size === "sm" ? "size-7 text-[15px]" : "size-9 text-[18px]",
  );
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-lg border p-0.5",
        value > 0 ? "border-primary bg-primary-soft" : "border-border-2 bg-surface",
      )}
    >
      <button
        type="button"
        className={button}
        disabled={value === 0}
        aria-label={`${label}: mniej`}
        onClick={() => {
          onChange(Math.max(0, value - 1));
        }}
      >
        −
      </button>
      <span
        aria-label={label}
        className={cn(
          "min-w-7 text-center font-mono tabular-nums",
          size === "sm" ? "text-[14px]" : "text-[16px]",
          value > 0 ? "font-semibold" : "text-faint",
        )}
      >
        {value}
      </span>
      <button
        type="button"
        className={button}
        aria-label={`${label}: więcej`}
        onClick={() => {
          onChange(value + 1);
        }}
      >
        +
      </button>
    </span>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <span role="group" aria-label={label} className="border-border-2 bg-surface-2 inline-flex rounded-lg border p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => {
            onChange(option.value);
          }}
          className={cn(
            "cursor-pointer rounded-md px-2.5 py-1 text-[13px] whitespace-nowrap transition-colors",
            option.value === value
              ? "bg-surface text-foreground font-semibold shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "min-h-[34px] cursor-pointer rounded-full border px-3 text-[13.5px] font-medium transition-colors",
        on ? "border-primary bg-primary text-primary-foreground" : "border-border-2 bg-surface hover:bg-surface-2",
      )}
    >
      {children}
    </button>
  );
}

export function HourSelect({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: number[];
  label: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
      }}
      className="border-border-2 bg-surface cursor-pointer rounded-md border px-2 py-1.5 font-mono text-[14px] tabular-nums"
    >
      {value === "" && <option value="">—</option>}
      {options.map((hour) => (
        <option key={hour} value={hour}>
          {formatClockHour(hour)}
        </option>
      ))}
    </select>
  );
}

/** Podsumowanie dnia i atrapa zapisu: prototyp niczego nie wysyła, tylko pokazuje stan. */
export function SaveStub({ day, className }: { day: Day; className?: string }) {
  const [dump, setDump] = useState<string | null>(null);
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={() => {
            setDump(JSON.stringify(day.snapshot(), null, 1));
          }}
          className="bg-primary text-primary-foreground inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-5 text-[15px] font-semibold"
        >
          <CalendarCheck className="size-4" aria-hidden="true" />
          Zapisz grafik
        </button>
        <p className="text-muted-foreground m-0 text-[13px]">
          {day.hours.length} godz. · {day.working.length} instr. ·{" "}
          <span className="text-foreground font-semibold">{day.totalSeats} miejsc</span> · {day.horseIds.length} koni
        </p>
        {day.overHours.length > 0 && (
          <p className="text-danger-ink m-0 inline-flex items-center gap-1 text-[13px] font-semibold">
            <CircleAlert className="size-3.5" aria-hidden="true" />
            za mało koni: {day.overHours.map((hour) => formatClockHour(hour)).join(", ")}
          </p>
        )}
      </div>
      {dump && (
        <pre className="bg-surface-2 text-muted-foreground mt-3 max-h-64 overflow-auto rounded-md p-3 text-[11.5px]">
          {`PROTOTYP — nic nie zapisano. To poszłoby do serwera:\n${dump}`}
        </pre>
      )}
    </div>
  );
}

// ── Runda 2 ────────────────────────────────────────────────────────────────

/** Ustawienia dnia jak dziś: godziny pracy, konie, instruktorzy — widoczne, z etykietami. */
export function DaySetup({ day }: { day: Day }) {
  const { input } = day;
  const row = "grid gap-2 sm:grid-cols-[9rem_1fr] sm:items-start";
  const label = "pt-1.5 text-[13px] font-semibold";
  return (
    <section className="border-border-2 bg-surface grid gap-4 rounded-xl border p-4">
      <div className={row}>
        <span className={label}>Godziny pracy</span>
        <span className="flex flex-wrap items-center gap-2">
          <HourSelect label="Od" value={day.openHour} onChange={day.setOpenHour} options={OPEN_HOURS} />
          <span className="text-faint">—</span>
          <HourSelect label="Do" value={day.closeHour} onChange={day.setCloseHour} options={CLOSE_HOURS} />
          {day.hours.length > 0 && (
            <span className="text-muted-foreground text-[13px]">
              ostatnia jazda o {formatClockHour(day.hours.at(-1) ?? 0)}
            </span>
          )}
        </span>
      </div>
      <div className={row}>
        <span className={label}>Konie ({day.horseIds.length})</span>
        <span className="flex flex-wrap gap-1.5">
          {input.horses.map((horse) => (
            <Chip
              key={horse.id}
              on={day.horseIds.includes(horse.id)}
              onClick={() => {
                day.toggleHorse(horse.id);
              }}
            >
              {horse.name}
            </Chip>
          ))}
        </span>
      </div>
      <div className={row}>
        <span className={label}>Instruktorzy</span>
        <span className="flex flex-wrap gap-1.5">
          {input.instructors.map((instructor) => (
            <Chip
              key={instructor.id}
              on={day.instructorIds.includes(instructor.id)}
              onClick={() => {
                day.toggleInstructor(instructor.id);
              }}
            >
              {instructor.name}
            </Chip>
          ))}
        </span>
      </div>
    </section>
  );
}

/** Którą jazdę edytuje okno: jedna godzina albo cały dzień instruktora (`hour: null`). */
export interface SlotTarget {
  instructorId: number;
  hour: number | null;
}

/** Najwięcej placów pokazywanych jako pola wyboru; większa liczba idzie do listy rozwijanej. */
const MAX_PLACE_CARDS = 6;

const KIND_CHOICES: { value: SlotKind; title: string; hint: string }[] = [
  { value: SLOT_KIND.recreation, title: "Rekreacyjna", hint: "Jeźdźcy jadą na koniach ośrodka" },
  { value: SLOT_KIND.training, title: "Treningowa", hint: "Pensjonariusze na swoich koniach" },
];

/**
 * Okno jazdy: limit miejsc, plac i rodzaj w jednym miejscu, z etykietami i opisem. Zmiany wchodzą dopiero
 * po „Gotowe”; „Anuluj”, Escape i klik w tło niczego nie zmieniają.
 */
export function SlotDialog({ day, target, onClose }: { day: Day; target: SlotTarget | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (target && !dialog.open) dialog.showModal();
    if (!target && dialog.open) dialog.close();
  }, [target]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="bg-surface text-foreground backdrop:bg-foreground/40 m-auto w-[min(27rem,calc(100vw-2rem))] rounded-2xl p-0 shadow-md"
    >
      {target && (
        <SlotEditor key={[target.instructorId, target.hour].join(".")} day={day} target={target} onClose={onClose} />
      )}
    </dialog>
  );
}

/** Treść okna: stan startowy czyta raz, przy otwarciu (komponent ma „key” z celu). */
function SlotEditor({ day, target, onClose }: { day: Day; target: SlotTarget; onClose: () => void }) {
  const { instructorId, hour } = target;
  // Start: ta jazda; pusta godzina dziedziczy z najbliższej wcześniejszej jazdy instruktora, potem z dowolnej.
  const own = hour === null ? null : day.slot(instructorId, hour);
  const [draft, setDraft] = useState<Slot>(() => {
    if (own && own.seats > 0) return own;
    const before = [...day.hours]
      .reverse()
      .find((h) => (hour === null || h < hour) && day.slot(instructorId, h).seats > 0);
    const from = before ?? day.hours.find((h) => day.slot(instructorId, h).seats > 0);
    return from !== undefined
      ? day.slot(instructorId, from)
      : { seats: 1, placeId: day.input.defaultPlaceId, kind: SLOT_KIND.recreation };
  });
  const [wholeDay, setWholeDay] = useState(hour === null);
  const existing = Boolean(own && own.seats > 0);

  const instructor = day.input.instructors.find((entry) => entry.id === instructorId);
  const targetHours = wholeDay || hour === null ? day.hours : [hour];
  const apply = (slot: Partial<Slot>) => {
    day.setSlots(instructorId, targetHours, slot);
    onClose();
  };
  const radio = (on: boolean) =>
    cn(
      "flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors",
      on ? "border-primary bg-primary-soft" : "border-border-2 bg-surface hover:bg-surface-2",
    );

  if (!instructor) return null;

  return (
    <div className="grid gap-5 p-5">
      <header>
        <p className="text-muted-foreground m-0 font-mono text-[11.5px] tracking-widest uppercase">
          {target.hour === null
            ? `Cały dzień · ${formatClockHour(day.hours[0] ?? 0)}–${formatClockHour((day.hours.at(-1) ?? 0) + 1)}`
            : `${formatClockHour(target.hour)}–${formatClockHour(target.hour + 1)}`}
        </p>
        <h2 className="m-0 mt-1 text-[20px] font-semibold">{instructor.name}</h2>
      </header>

      <div className="flex items-center justify-between gap-4">
        <span>
          <span className="block text-[14px] font-semibold">Limit miejsc</span>
          <span className="text-muted-foreground block text-[12.5px]">Ilu jeźdźców przyjmie w jednej godzinie</span>
        </span>
        <Stepper
          label="Limit miejsc"
          value={draft.seats}
          onChange={(seats) => {
            setDraft((prev) => ({ ...prev, seats: Math.max(1, seats) }));
          }}
        />
      </div>

      {day.input.choosePlace && (
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-[14px] font-semibold">Plac</legend>
          {/* Do sześciu placów wszystkie są widoczne od razu (jeden klik); powyżej — lista, żeby okno nie rosło. */}
          {day.input.places.length <= MAX_PLACE_CARDS ? (
            <div className="grid grid-cols-2 gap-2">
              {day.input.places.map((place) => (
                <label key={place.id} className={radio(draft.placeId === place.id)}>
                  <input
                    type="radio"
                    name="proto-place"
                    className="accent-primary mt-0.5"
                    checked={draft.placeId === place.id}
                    onChange={() => {
                      setDraft((prev) => ({ ...prev, placeId: place.id }));
                    }}
                  />
                  <span className="text-[14px] font-medium">{place.name}</span>
                </label>
              ))}
            </div>
          ) : (
            <select
              aria-label="Plac"
              value={draft.placeId ?? ""}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, placeId: Number(e.target.value) }));
              }}
              className="border-border-2 bg-surface min-h-[44px] w-full cursor-pointer rounded-lg border px-3 text-[14.5px]"
            >
              {day.input.places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
            </select>
          )}
        </fieldset>
      )}

      <fieldset className="m-0 grid gap-2 border-0 p-0">
        <legend className="mb-2 p-0 text-[14px] font-semibold">Rodzaj jazdy</legend>
        {KIND_CHOICES.map((choice) => (
          <label key={choice.value} className={radio(draft.kind === choice.value)}>
            <input
              type="radio"
              name="proto-kind"
              className="accent-primary mt-0.5"
              checked={draft.kind === choice.value}
              onChange={() => {
                setDraft((prev) => ({ ...prev, kind: choice.value }));
              }}
            />
            <span>
              <span className="block text-[14px] font-medium">{choice.title}</span>
              <span className="text-muted-foreground block text-[12.5px]">{choice.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {target.hour !== null && (
        <label className="flex cursor-pointer items-center gap-2.5 text-[14px]">
          <input
            type="checkbox"
            className="accent-primary size-4"
            checked={wholeDay}
            onChange={(e) => {
              setWholeDay(e.target.checked);
            }}
          />
          Ustaw tak samo we wszystkich godzinach tego instruktora
        </label>
      )}

      <footer className="border-border flex flex-wrap items-center gap-2 border-t pt-4">
        <button
          type="button"
          onClick={() => {
            apply(draft);
          }}
          className="bg-primary text-primary-foreground min-h-[42px] cursor-pointer rounded-full px-5 text-[14.5px] font-semibold"
        >
          Gotowe
        </button>
        <button
          type="button"
          onClick={onClose}
          className="border-border-2 min-h-[42px] cursor-pointer rounded-full border px-4 text-[14.5px] font-semibold"
        >
          Anuluj
        </button>
        {(existing || target.hour === null) && (
          <button
            type="button"
            onClick={() => {
              apply({ seats: 0 });
            }}
            className="text-danger-ink ml-auto min-h-[42px] cursor-pointer px-2 text-[14px] font-semibold"
          >
            {target.hour === null ? "Usuń wszystkie jazdy" : "Usuń jazdę"}
          </button>
        )}
      </footer>
    </div>
  );
}

/** Kolumna koni: ile z koni dnia jest zajętych w godzinie; stan także słowem, nie tylko kolorem. */
export function HorseFill({ total, count, fill }: { total: number; count: number; fill: "free" | "full" | "over" }) {
  return (
    <span className="grid justify-items-end gap-0.5">
      <span
        className={cn(
          "font-mono text-[13px] tabular-nums",
          fill === "over" ? "text-danger-ink font-semibold" : "text-muted-foreground",
        )}
      >
        {total} / {count}
      </span>
      {fill === "over" && <span className="text-danger-ink text-[11.5px] font-semibold">za mało koni</span>}
      {fill === "full" && <span className="text-success-ink text-[11.5px] font-semibold">komplet</span>}
    </span>
  );
}
