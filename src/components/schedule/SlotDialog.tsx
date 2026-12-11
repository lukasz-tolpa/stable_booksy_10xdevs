import React, { useEffect, useId, useRef, useState } from "react";
import type { PlaceListItem } from "@/lib/places/queries";
import { SLOT_KIND, SLOT_KIND_LABELS, type SlotKind } from "@/lib/schedule/kind";
import { placeChoiceControl, placeChoiceLabel } from "@/lib/schedule/place-choice";
import { MIN_SLOT_SEATS, stepSlotSeats, type Slot } from "@/lib/schedule/slot";
import { cn } from "@/lib/utils";

/**
 * Okno slotu grafiku dnia (spec #192): limit miejsc (− liczba +, co najmniej 1), plac i rodzaj slotu. Pracuje na
 * szkicu jednego slotu: „Gotowe” oddaje szkic (`onApply`), „Usuń slot” — `onRemove`, a „Anuluj”, Escape i klik
 * w tło tylko zamykają (`onClose`). Do których godzin trafia szkic, rozstrzyga formularz: okno jednej godziny
 * oddaje tylko, czy zaznaczono „Ustaw tak samo we wszystkich godzinach tego instruktora”, a okno całego dnia
 * (`wholeDay`) tego pola nie ma i usuwa „Usuń wszystkie sloty”.
 * Plac to pola wyboru w dwóch kolumnach, a powyżej `PLACE_RADIO_LIMIT` placów — jedna lista rozwijana (#196).
 *
 * Natywny `<dialog>` otwierany `showModal()`: fokus zostaje w oknie, Escape je zamyka, a po zamknięciu fokus
 * wraca na pole siatki (pilnuje tego formularz). Strona pod otwartym oknem się nie przewija — reguła
 * `html:has(dialog:modal)` w `global.css`. Okno stoi poza `<form>` grafiku, więc jego pola wyboru nie
 * trafiają do zapisu. „−” przy limicie 1 jest `aria-disabled`, nie `disabled`: przycisk wyłączony pod fokusem
 * zgubiłby fokus klawiatury. Każda kontrolka ma co najmniej 44 px wysokości i widoczny fokus (#198).
 */

/** Slot otwarty w oknie: nagłówek, wartości startowe (`slotDraft`) i czy to slot już istniejący. */
export interface OpenSlot {
  /** Klucz celu — nowy cel to nowy szkic. */
  key: string;
  /** Zakres godziny, np. `10:00–11:00`, albo „Cały dzień · od–do” (`slotDialogTitle`). */
  when: string;
  instructorName: string;
  initial: Slot;
  /** „Usuń slot” jest tylko przy slocie, który już jest w grafiku (cały dzień: instruktor ma jakiś slot). */
  existing: boolean;
  /** Okno całego dnia instruktora: szkic trafia do wszystkich godzin pracy. */
  wholeDay: boolean;
}

interface Props {
  slot: OpenSlot | null;
  places: PlaceListItem[];
  /** Czy pokazać wybór placu (więcej niż jeden plac do wyboru). */
  choosePlace: boolean;
  /** `everyHour` — okno jednej godziny z zaznaczonym „Ustaw tak samo we wszystkich godzinach…”. */
  onApply: (slot: Slot, everyHour: boolean) => void;
  onRemove: () => void;
  onClose: () => void;
}

const KIND_CHOICES: { value: SlotKind; hint: string }[] = [
  { value: SLOT_KIND.recreation, hint: "Jeźdźcy na koniach ośrodka" },
  { value: SLOT_KIND.training, hint: "Pensjonariusze na swoich koniach" },
];

const stepButtonClass =
  "grid size-11 flex-none cursor-pointer place-items-center rounded-md text-[18px] text-foreground transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-primary aria-disabled:cursor-default aria-disabled:opacity-30 aria-disabled:hover:bg-transparent";

const footerButtonClass =
  "min-h-[44px] cursor-pointer rounded-full text-[14.5px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** Lista placów (powyżej `PLACE_RADIO_LIMIT`): na szerokość okna, długa nazwa jest przycinana, nie rozpycha. */
const placeSelectClass =
  "min-h-[44px] w-full min-w-0 max-w-full cursor-pointer truncate rounded-lg border border-border-2 bg-surface px-3 text-[14px] font-medium text-foreground transition-colors hover:border-faint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function choiceClass(on: boolean): string {
  return cn(
    "flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors",
    "has-[input:focus-visible]:outline-primary has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2",
    on ? "border-primary bg-primary-soft" : "border-border-2 bg-surface hover:bg-surface-2",
  );
}

export default function SlotDialog({ slot, places, choosePlace, onApply, onRemove, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (slot && !dialog.open) {
      dialog.showModal();
    }
    if (!slot && dialog.open) {
      dialog.close();
    }
  }, [slot]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => {
        // Zdarzenie `close` po Escape przychodzi z opóźnieniem: gdy okno zdążyło się otworzyć ponownie
        // (Escape i zaraz Enter na polu siatki), spóźnione zamknięcie nie może go zabrać.
        if (!ref.current?.open) {
          onClose();
        }
      }}
      onClick={(e) => {
        // Klik w tło trafia w sam `<dialog>` — treść okna wypełnia go w całości.
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="bg-surface text-foreground backdrop:bg-foreground/40 m-auto w-[min(27rem,calc(100vw-2rem))] rounded-2xl p-0 shadow-md"
    >
      {slot && (
        <SlotEditor
          key={slot.key}
          slot={slot}
          titleId={titleId}
          places={places}
          choosePlace={choosePlace}
          onApply={onApply}
          onRemove={onRemove}
          onClose={onClose}
        />
      )}
    </dialog>
  );
}

/** Treść okna: szkic startuje raz, przy otwarciu (komponent ma `key` z celu). */
function SlotEditor({
  slot,
  titleId,
  places,
  choosePlace,
  onApply,
  onRemove,
  onClose,
}: Omit<Props, "slot"> & { slot: OpenSlot; titleId: string }) {
  const [draft, setDraft] = useState<Slot>(slot.initial);
  const [everyHour, setEveryHour] = useState(false);
  const fieldId = useId();

  return (
    <div className="grid gap-5 p-5">
      <header id={titleId}>
        <p className="text-muted-foreground m-0 font-mono text-[11.5px] tracking-widest uppercase">{slot.when}</p>
        <h2 className="m-0 mt-1 text-[20px] font-semibold [overflow-wrap:anywhere]">{slot.instructorName}</h2>
      </header>

      <div className="flex items-center justify-between gap-4">
        <span>
          <span className="block text-[14px] font-semibold">Limit miejsc</span>
          <span className="text-muted-foreground block text-[12.5px]">
            {slot.wholeDay ? "Ilu jeźdźców przyjmie w każdej godzinie" : "Ilu jeźdźców przyjmie w tej godzinie"}
          </span>
        </span>
        <span className="border-primary bg-primary-soft inline-flex items-center gap-0.5 rounded-lg border p-0.5">
          <button
            type="button"
            aria-disabled={draft.seats <= MIN_SLOT_SEATS}
            aria-label="Limit miejsc: mniej"
            onClick={() => {
              setDraft((prev) => ({ ...prev, seats: stepSlotSeats(prev.seats, -1) }));
            }}
            className={stepButtonClass}
          >
            −
          </button>
          <output aria-label="Limit miejsc" className="min-w-8 text-center font-mono text-[16px] font-semibold">
            {draft.seats}
          </output>
          <button
            type="button"
            aria-label="Limit miejsc: więcej"
            onClick={() => {
              setDraft((prev) => ({ ...prev, seats: stepSlotSeats(prev.seats, 1) }));
            }}
            className={stepButtonClass}
          >
            +
          </button>
        </span>
      </div>

      {choosePlace && placeChoiceControl(places.length) === "select" && (
        <div className="grid min-w-0 gap-2">
          <label htmlFor={`${fieldId}-place`} className="text-[14px] font-semibold">
            Plac
          </label>
          <select
            id={`${fieldId}-place`}
            value={draft.placeId ?? ""}
            onChange={(e) => {
              const placeId = Number(e.target.value);
              setDraft((prev) => ({ ...prev, placeId }));
            }}
            className={placeSelectClass}
          >
            {places.map((place) => (
              <option key={place.id} value={place.id}>
                {placeChoiceLabel(place)}
              </option>
            ))}
          </select>
        </div>
      )}

      {choosePlace && placeChoiceControl(places.length) === "radios" && (
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-2 p-0 text-[14px] font-semibold">Plac</legend>
          <div className="grid grid-cols-2 gap-2">
            {places.map((place) => (
              <label key={place.id} className={choiceClass(draft.placeId === place.id)}>
                <input
                  type="radio"
                  name={`${fieldId}-place`}
                  className="accent-primary mt-0.5"
                  checked={draft.placeId === place.id}
                  onChange={() => {
                    setDraft((prev) => ({ ...prev, placeId: place.id }));
                  }}
                />
                <span className="min-w-0 text-[14px] font-medium [overflow-wrap:anywhere]">
                  {placeChoiceLabel(place)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-2 p-0 text-[14px] font-semibold">Rodzaj slotu</legend>
        <div className="grid gap-2">
          {KIND_CHOICES.map((choice) => {
            const nameId = `${fieldId}-kind-${choice.value}`;
            const hintId = `${nameId}-hint`;

            return (
              <label key={choice.value} className={choiceClass(draft.kind === choice.value)}>
                <input
                  type="radio"
                  name={`${fieldId}-kind`}
                  className="accent-primary mt-0.5"
                  aria-labelledby={nameId}
                  aria-describedby={hintId}
                  checked={draft.kind === choice.value}
                  onChange={() => {
                    setDraft((prev) => ({ ...prev, kind: choice.value }));
                  }}
                />
                <span>
                  <span id={nameId} className="block text-[14px] font-medium first-letter:uppercase">
                    {SLOT_KIND_LABELS[choice.value]}
                  </span>
                  <span id={hintId} className="text-muted-foreground block text-[12.5px]">
                    {choice.hint}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {!slot.wholeDay && (
        <label className="has-[input:focus-visible]:outline-primary flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg text-[14px] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2">
          <input
            type="checkbox"
            className="accent-primary size-4 flex-none"
            checked={everyHour}
            onChange={(e) => {
              setEveryHour(e.target.checked);
            }}
          />
          Ustaw tak samo we wszystkich godzinach tego instruktora
        </label>
      )}

      <footer className="border-border flex flex-wrap items-center gap-2 border-t pt-4">
        <button
          type="button"
          onClick={() => {
            onApply(draft, everyHour);
          }}
          className={cn(footerButtonClass, "bg-primary text-primary-foreground px-5")}
        >
          Gotowe
        </button>
        <button type="button" onClick={onClose} className={cn(footerButtonClass, "border-border-2 border px-4")}>
          Anuluj
        </button>
        {slot.existing && (
          <button type="button" onClick={onRemove} className={cn(footerButtonClass, "text-danger-ink ml-auto px-2")}>
            {slot.wholeDay ? "Usuń wszystkie sloty" : "Usuń slot"}
          </button>
        )}
      </footer>
    </div>
  );
}
