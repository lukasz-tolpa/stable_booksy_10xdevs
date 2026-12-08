// PROTOTYP — do wyrzucenia. Wariant B „Arkusz bez list w komórkach”: najmniejsza zmiana dzisiejszego ekranu.
// Arkusz zostaje, ale komórka ma tylko limit miejsc (− liczba +). Plac i rodzaj wybiera się raz na instruktora,
// w nagłówku kolumny; godzina, która od tego odstaje, ma podpis, a zmienia się ją w oknie jazdy pod „⋯”.
import { useState } from "react";
import { Ellipsis } from "lucide-react";
import { formatClockHour } from "@/lib/format";
import { SLOT_KIND, type SlotKind } from "@/lib/schedule/kind";
import { cn } from "@/lib/utils";
import { DaySetup, HorseFill, SaveStub, Segmented, SlotDialog, Stepper, type SlotTarget } from "./bits";
import type { Day } from "./state";

const KIND_OPTIONS: { value: SlotKind; label: string }[] = [
  { value: SLOT_KIND.recreation, label: "Rekreacyjne" },
  { value: SLOT_KIND.training, label: "Treningowe" },
];

/** Wartość, którą ma najwięcej godzin kolumny — „ustawienie instruktora”, od którego godzina może odstawać. */
function mostCommon<T>(values: T[]): T | null {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export default function VariantB({ day }: { day: Day }) {
  const { input, hours } = day;
  const [target, setTarget] = useState<SlotTarget | null>(null);

  const columns = day.working.map((instructor) => ({
    instructor,
    placeId: mostCommon(hours.map((hour) => day.slot(instructor.id, hour).placeId)),
    kind: mostCommon(hours.map((hour) => day.slot(instructor.id, hour).kind)) ?? SLOT_KIND.recreation,
  }));

  return (
    <div className="grid gap-5 pb-20">
      <DaySetup day={day} />

      {columns.length === 0 || hours.length === 0 ? (
        <p className="bg-surface-2 text-muted-foreground m-0 rounded-md p-4 text-center text-[13.5px]">
          Wybierz godziny pracy i instruktora, żeby rozpisać miejsca.
        </p>
      ) : (
        <section>
          <h2 className="m-0 text-[17px] font-semibold">Limity miejsc</h2>
          <p className="text-muted-foreground mt-1 mb-3 text-[13.5px]">
            Plac i rodzaj jazd ustawiasz raz dla instruktora. Liczba w komórce to limit miejsc w tej godzinie (0 — nie
            prowadzi jazdy).
          </p>
          <div className="border-border-2 bg-surface overflow-x-auto rounded-xl border">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-surface-2">
                  <th className="px-3 py-3 text-left align-bottom text-[12.5px] font-semibold">Godzina</th>
                  {columns.map(({ instructor, placeId, kind }) => (
                    <th key={instructor.id} className="px-3 py-3 text-left align-top font-normal">
                      <span className="block text-[14.5px] font-semibold">{instructor.name}</span>
                      <span className="mt-2 grid justify-items-start gap-1.5">
                        {input.choosePlace && (
                          <Segmented
                            label={`Plac — ${instructor.name}`}
                            value={placeId}
                            options={input.places.map((place) => ({ value: place.id, label: place.name }))}
                            onChange={(next) => {
                              day.setSlots(instructor.id, hours, { placeId: next });
                            }}
                          />
                        )}
                        <Segmented
                          label={`Rodzaj — ${instructor.name}`}
                          value={kind}
                          options={KIND_OPTIONS}
                          onChange={(next) => {
                            day.setSlots(instructor.id, hours, { kind: next });
                          }}
                        />
                      </span>
                    </th>
                  ))}
                  <th className="px-3 py-3 text-right align-bottom text-[12.5px] font-semibold whitespace-nowrap">
                    Konie zajęte
                  </th>
                </tr>
              </thead>
              <tbody>
                {day.rows.map((row) => (
                  <tr key={row.hour} className={cn("border-border border-t", row.fill === "over" && "bg-danger-soft")}>
                    <th className="px-3 py-2 text-left font-mono text-[14px] font-normal tabular-nums">
                      {formatClockHour(row.hour)}
                    </th>
                    {columns.map(({ instructor, placeId, kind }) => {
                      const slot = day.slot(instructor.id, row.hour);
                      const odd = [
                        slot.placeId !== placeId ? day.placeName(slot.placeId) : null,
                        slot.kind !== kind ? (slot.kind === SLOT_KIND.training ? "treningowa" : "rekreacyjna") : null,
                      ].filter(Boolean);
                      return (
                        <td key={instructor.id} className="px-3 py-2">
                          <span className="flex items-center gap-1.5">
                            <Stepper
                              size="sm"
                              label={`${instructor.name}, ${formatClockHour(row.hour)}`}
                              value={slot.seats}
                              onChange={(seats) => {
                                day.setSlots(instructor.id, [row.hour], { seats });
                              }}
                            />
                            {slot.seats > 0 && (
                              <button
                                type="button"
                                title="Inny plac albo rodzaj w tej godzinie"
                                aria-label={`${instructor.name}, ${formatClockHour(row.hour)}: inny plac albo rodzaj`}
                                onClick={() => {
                                  setTarget({ instructorId: instructor.id, hour: row.hour });
                                }}
                                className="text-muted-foreground hover:bg-surface-3 hover:text-foreground grid size-7 cursor-pointer place-items-center rounded-md"
                              >
                                <Ellipsis className="size-4" aria-hidden="true" />
                              </button>
                            )}
                          </span>
                          {slot.seats > 0 && odd.length > 0 && (
                            <span className="bg-warn-soft text-warn-ink mt-1 inline-block rounded px-1.5 py-0.5 text-[11.5px] font-semibold">
                              {odd.join(" · ")}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2">
                      <HorseFill total={row.total} count={day.horseIds.length} fill={row.fill} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <SaveStub day={day} />
      <SlotDialog
        day={day}
        target={target}
        onClose={() => {
          setTarget(null);
        }}
      />
    </div>
  );
}
