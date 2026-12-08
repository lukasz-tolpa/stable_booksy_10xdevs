// PROTOTYP — do wyrzucenia. Wariant A „Kalendarz dnia”: wzorzec znany z każdego kalendarza. Oś godzin
// biegnie w dół, kolumna to instruktor. Pole z jazdą mówi słowami, co w nim jest („2 miejsca · Hala”),
// puste pole to „+ Dodaj jazdę”. Klik otwiera okno jazdy z limitem, placem i rodzajem — w siatce nie ma
// żadnych list ani pól. „Ustaw cały dzień” w nagłówku kolumny wypełnia wszystkie godziny instruktora naraz.
import { useState } from "react";
import { Plus } from "lucide-react";
import { formatClockHour } from "@/lib/format";
import { SLOT_KIND } from "@/lib/schedule/kind";
import { cn } from "@/lib/utils";
import { DaySetup, HorseFill, SaveStub, SlotDialog, type SlotTarget } from "./bits";
import type { Day } from "./state";

const seatsLabel = (seats: number): string =>
  seats === 1 ? "1 miejsce" : seats < 5 ? `${String(seats)} miejsca` : `${String(seats)} miejsc`;

export default function VariantA({ day }: { day: Day }) {
  const { input, hours } = day;
  const [target, setTarget] = useState<SlotTarget | null>(null);

  return (
    <div className="grid gap-5 pb-20">
      <DaySetup day={day} />

      {day.working.length === 0 || hours.length === 0 ? (
        <p className="bg-surface-2 text-muted-foreground m-0 rounded-md p-4 text-center text-[13.5px]">
          Wybierz godziny pracy i instruktora, żeby rozpisać jazdy.
        </p>
      ) : (
        <section>
          <h2 className="m-0 text-[17px] font-semibold">Jazdy</h2>
          <p className="text-muted-foreground mt-1 mb-3 text-[13.5px]">
            Kliknij godzinę, żeby dodać albo zmienić jazdę instruktora.
          </p>
          <div className="border-border-2 bg-surface overflow-x-auto rounded-xl border">
            <table className="w-full table-fixed border-collapse">
              <colgroup>
                <col className="w-[4.5rem]" />
                {day.working.map((instructor) => (
                  <col key={instructor.id} />
                ))}
                <col className="w-[6.5rem]" />
              </colgroup>
              <thead>
                <tr className="bg-surface-2">
                  <th className="px-3 py-3 text-left text-[12.5px] font-semibold">Godzina</th>
                  {day.working.map((instructor) => (
                    <th key={instructor.id} className="min-w-40 px-2 py-3 text-left align-top">
                      <span className="block text-[14.5px] font-semibold">{instructor.name}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setTarget({ instructorId: instructor.id, hour: null });
                        }}
                        className="text-primary-strong mt-0.5 cursor-pointer text-[12.5px] font-semibold underline underline-offset-2"
                      >
                        Ustaw cały dzień
                      </button>
                    </th>
                  ))}
                  <th className="px-3 py-3 text-right text-[12.5px] font-semibold">Konie zajęte</th>
                </tr>
              </thead>
              <tbody>
                {day.rows.map((row) => (
                  <tr key={row.hour} className={cn("border-border border-t", row.fill === "over" && "bg-danger-soft")}>
                    <th className="px-3 py-1.5 text-left font-mono text-[14px] font-normal tabular-nums">
                      {formatClockHour(row.hour)}
                    </th>
                    {day.working.map((instructor) => {
                      const slot = day.slot(instructor.id, row.hour);
                      const training = slot.kind === SLOT_KIND.training;
                      const open = () => {
                        setTarget({ instructorId: instructor.id, hour: row.hour });
                      };
                      return (
                        <td key={instructor.id} className="p-1.5">
                          {slot.seats > 0 ? (
                            <button
                              type="button"
                              onClick={open}
                              aria-label={`${instructor.name}, ${formatClockHour(row.hour)}: ${seatsLabel(slot.seats)}, ${day.placeName(slot.placeId)}, ${training ? "treningowa" : "rekreacyjna"}. Zmień`}
                              className={cn(
                                "grid min-h-[52px] w-full cursor-pointer gap-0.5 rounded-lg border-l-4 px-3 py-1.5 text-left transition-shadow hover:shadow-md",
                                training ? "border-chestnut bg-chestnut-soft" : "border-primary bg-primary-soft",
                              )}
                            >
                              <span className="text-[14.5px] font-semibold">{seatsLabel(slot.seats)}</span>
                              <span className="text-muted-foreground text-[12.5px]">
                                {input.choosePlace && day.placeName(slot.placeId)}
                                {input.choosePlace && training && " · "}
                                {training && "treningowa"}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={open}
                              aria-label={`${instructor.name}, ${formatClockHour(row.hour)}: dodaj jazdę`}
                              className="border-border-2 text-muted-foreground hover:border-primary hover:bg-primary-soft hover:text-foreground flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed text-[13px] transition-colors"
                            >
                              <Plus className="size-4" aria-hidden="true" />
                              Dodaj jazdę
                            </button>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-1.5">
                      <HorseFill total={row.total} count={day.horseIds.length} fill={row.fill} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground mt-2 text-[12.5px]">
            Konie zajęte liczą tylko jazdy rekreacyjne — na treningowych pensjonariusze jadą na swoich koniach.
          </p>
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
