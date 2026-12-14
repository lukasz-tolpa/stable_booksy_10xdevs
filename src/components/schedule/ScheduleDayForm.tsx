import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CalendarCheck, Check, CircleAlert, Info, Plus } from "lucide-react";
import { ServerError } from "@/components/auth/ServerError";
import { SubmitButton } from "@/components/auth/SubmitButton";
import SlotDialog, { type OpenSlot } from "@/components/schedule/SlotDialog";
import { formatClockHour } from "@/lib/format";
import type { PlaceListItem } from "@/lib/places/queries";
import type { FormInstructor } from "@/lib/schedule/form";
import { SLOT_KIND, SLOT_KIND_LABELS } from "@/lib/schedule/kind";
import type { SlotSeats } from "@/lib/schedule/queries";
import {
  REFUSED_DRAFT_KEY,
  restoreRefusedDraft,
  serializeRefusedDraft,
  type RefusedDraft,
} from "@/lib/schedule/refused-draft";
import { scheduleRefusalStands } from "@/lib/schedule/errors";
import { hoursError, kindFieldName, placeFieldName, seatFieldName } from "@/lib/schedule/schema";
import {
  lastRideLabel,
  seatKey,
  sheetRows,
  withoutInstructor,
  workingHours,
  type HourFill,
  type KindMap,
  type PlaceMap,
} from "@/lib/schedule/sheet";
import {
  DAY_HOURS,
  denseSlotMaps,
  removeSlot,
  seatsLabel,
  slotAt,
  slotCellName,
  slotDialogTitle,
  slotDraft,
  slotExists,
  slotTargetHours,
  writeSlot,
  type Slot,
  type SlotMaps,
  type SlotTarget,
} from "@/lib/schedule/slot";
import { daySummary } from "@/lib/schedule/summary";
import { cn } from "@/lib/utils";
import type { HorseListItem } from "@/lib/stables/queries";

/**
 * Grafik dnia jako kalendarz (spec #192, wariant A prototypu): na górze baner szkicu z ostatnio ułożonego dnia,
 * godziny pracy z podpisem „ostatnia jazda o …”, konie i instruktorzy jako chipy, a pod nimi siatka slotów:
 * wiersz to godzina, kolumna to instruktor pracujący tego dnia, ostatnia kolumna „Koni zajętych”.
 *
 * Siatka jest widokiem. Pole slotu mówi słowami, co w nim jest („2 miejsca · Duży plac”), godzina bez slotu to
 * „Dodaj slot”; klik otwiera okno slotu (`SlotDialog`), a „Gotowe” wpisuje szkic do map formularza
 * (`writeSlot`). „Ustaw cały dzień” w nagłówku kolumny otwiera to samo okno dla wszystkich godzin instruktora. Do bazy idzie dopiero „Zapisz grafik” — tym samym kontraktem co zawsze: chipy koni
 * i instruktorów to pola `checkbox` o wspólnej nazwie (`horseIds`, `instructorIds`), a każda godzina
 * zakresu każdego instruktora dnia ma ukryte pola limitu (`seatFieldName`; brak slotu to 0), placu
 * (`placeFieldName`) i rodzaju (`kindFieldName`). Godziny spoza zakresu nie są wysyłane.
 *
 * Mapy placu i rodzaju są gęste od startu (`denseSlotMaps`), więc zmiana jednej godziny nie przestawia
 * sąsiednich. Wszystko, co siatka liczy, pochodzi z `@/lib/schedule/sheet` i `@/lib/schedule/slot`;
 * „Koni zajętych” liczy tylko sloty rekreacyjne, a przekroczenie liczby koni nie blokuje zapisu — strażnikiem
 * jest baza (SB007).
 *
 * Baner odmowy zapisu (`serverError`) stoi, dopóki dotyczy szkicu: odmowa „za mało koni” znika bez zapisywania,
 * gdy zmieniony szkic nie ma już godziny z za małą liczbą koni (`scheduleRefusalStands`, zadanie 216).
 *
 * Przy „Zapisz grafik” stoi podsumowanie dnia (`daySummary`, #197): godziny, instruktorzy, suma miejsc
 * i konie, a pod nim godziny z za małą liczbą koni — z tych samych wierszy co kolumna „Koni zajętych”.
 *
 * Klawiatura i telefon (#198): pola siatki i „Ustaw cały dzień” to przyciski (Tab, Enter, spacja), a po
 * zamknięciu okna fokus wraca na ten, z którego je otwarto — formularz pamięta go sam, bo nie każda
 * przeglądarka daje fokus klikniętemu przyciskowi. Siatka przewija się w poziomie z przyklejoną kolumną godzin;
 * `scroll-padding` trzyma pole z fokusem poza tą kolumną.
 */

interface Props {
  day: string;
  openHour: number | "";
  closeHour: number | "";
  selectedHorseIds: number[];
  horses: HorseListItem[];
  selectedInstructorIds: number[];
  instructors: FormInstructor[];
  seats: SlotSeats[];
  /** Place do wyboru (`placeDefaults` z `@/lib/schedule/form`): aktywne i nieaktywne już użyte w dniu. */
  places: PlaceListItem[];
  /** Plac każdego slotu na starcie (`placeDefaults().places`). */
  slotPlaces: PlaceMap;
  /** Plac slotu bez wpisu i wiersza — pierwszy aktywny plac ośrodka. */
  defaultPlaceId: number | null;
  /** Czy pokazać wybór placu (więcej niż jeden plac do wyboru). */
  choosePlace: boolean;
  /** Rodzaj każdego slotu na starcie (`kindDefaults` z `@/lib/schedule/form`). */
  slotKinds: KindMap;
  /** Data dnia, z którego pochodzi szkic (`prefillSourceDay` z `@/lib/schedule/form`), albo `null`. */
  prefillFrom: string | null;
  serverError?: string | null;
  /** Kod odmowy zapisu z adresu (`SCHEDULE_REFUSAL_PARAM`); brak — odmowę rozpoznaje treść komunikatu. */
  serverErrorCode?: string | null;
}

const controlClass =
  "min-h-[46px] cursor-pointer rounded-md border border-border-2 bg-surface px-3.5 py-3 font-mono text-[15px] tabular-nums text-foreground transition-colors hover:border-faint focus:border-primary focus:ring-[3px] focus:ring-primary-soft focus:outline-none";

/** Listy godzin pracy: otwarcie 0:00–23:00, zamknięcie 1:00–24:00 (jak w `scheduleDaySchema`). */
const OPEN_HOURS = DAY_HOURS;
const CLOSE_HOURS = DAY_HOURS.map((hour) => hour + 1);

const cellClass =
  "min-h-[52px] w-full cursor-pointer rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/**
 * Pole siatki: slot słowami (limit, a pod nim plac i dopisek slotu treningowego) albo „Dodaj slot”. Jeden
 * przycisk w obu stanach — po zamknięciu okna fokus wraca na to samo pole. Nazwę placu dostaje tylko
 * ośrodek z wyborem placu (`placeName: null` — jeden plac).
 */
function SlotCell({
  name,
  slot,
  placeName,
  onOpen,
}: {
  name: string;
  slot: Slot;
  placeName: string | null;
  /** Dostaje przycisk pola — na niego wraca fokus po zamknięciu okna. */
  onOpen: (cell: HTMLButtonElement) => void;
}) {
  if (slot.seats === 0) {
    return (
      <button
        type="button"
        onClick={(e) => {
          onOpen(e.currentTarget);
        }}
        aria-label={name}
        className={cn(
          cellClass,
          "border-border-2 text-muted-foreground hover:border-primary hover:bg-primary-soft hover:text-foreground flex items-center justify-center gap-1.5 border border-dashed px-2 text-[13px] whitespace-nowrap transition-colors",
        )}
      >
        <Plus className="size-4 shrink-0" aria-hidden="true" />
        Dodaj slot
      </button>
    );
  }

  const training = slot.kind === SLOT_KIND.training;

  return (
    <button
      type="button"
      onClick={(e) => {
        onOpen(e.currentTarget);
      }}
      aria-label={name}
      className={cn(
        cellClass,
        "grid content-center gap-0.5 border-l-4 px-3 py-1.5 transition-shadow hover:shadow-md",
        training ? "border-chestnut bg-chestnut-soft" : "border-primary bg-primary-soft",
      )}
    >
      <span className="text-[14.5px] font-semibold whitespace-nowrap">{seatsLabel(slot.seats)}</span>
      {(placeName !== null || training) && (
        // Długa nazwa placu zajmuje najwyżej dwa wiersze; dopisek slotu treningowego zostaje widoczny.
        <span className="text-muted-foreground flex min-w-0 flex-wrap gap-x-1 text-[12.5px]">
          {placeName !== null && (
            <span title={placeName} className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">
              {placeName}
            </span>
          )}
          {training && (
            <span className="whitespace-nowrap">
              {placeName !== null && "· "}
              {SLOT_KIND_LABELS.training}
            </span>
          )}
        </span>
      )}
    </button>
  );
}

/** Kolumna „Koni zajętych”: suma limitów na tle koni dnia; stan nigdy nie jest tylko kolorem. */
function HourFillCell({ total, horseCount, fill }: { total: number; horseCount: number; fill: HourFill }) {
  return (
    <span className="inline-flex items-center justify-end gap-2">
      {fill === "over" && (
        <span className="text-danger-ink inline-flex items-center gap-1 text-[12.5px] font-semibold">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          za mało koni
        </span>
      )}
      {fill === "full" && (
        <span className="bg-success-soft text-success-ink inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold">
          <Check className="size-3.5 shrink-0" aria-hidden="true" />
          komplet
        </span>
      )}
      <span
        className={cn(
          "font-mono text-[13px] tabular-nums",
          fill === "over" ? "text-danger-ink font-semibold" : "text-muted-foreground",
        )}
      >
        {total} / {horseCount}
      </span>
    </span>
  );
}

interface Choice {
  id: number;
  name: string;
  note?: string;
}

/**
 * Chipy w jednym rzędzie: wspólny kształt koni i instruktorów dnia. Pod spodem prawdziwe pole
 * `checkbox` (nazwa i wartość z kontraktu formularza), którego dostępna nazwa to imię.
 */
function ChipList({
  name,
  idPrefix,
  choices,
  selected,
  onToggle,
}: {
  name: string;
  idPrefix: string;
  choices: Choice[];
  selected: number[];
  onToggle: (id: number) => void;
}) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
      {choices.map((choice) => {
        const isOn = selected.includes(choice.id);
        const inputId = `${idPrefix}-${String(choice.id)}`;
        const Icon = isOn ? Check : Plus;

        return (
          <li key={choice.id} className="min-w-0">
            <label
              htmlFor={inputId}
              className={cn(
                "relative inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-medium transition-colors",
                "has-[input:focus-visible]:outline-primary has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2",
                isOn
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border-2 bg-surface hover:bg-surface-2",
              )}
            >
              <input
                id={inputId}
                type="checkbox"
                name={name}
                value={choice.id}
                checked={isOn}
                onChange={() => {
                  onToggle(choice.id);
                }}
                // Przezroczyste pole na całym chipie: klik (także Playwrighta) trafia w prawdziwy checkbox.
                className="absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
              />
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {choice.name}
                {choice.note && (
                  <span className={cn("ml-1.5 text-[12.5px] font-normal", !isOn && "text-muted-foreground")}>
                    {choice.note}
                  </span>
                )}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** Wpis `sessionStorage` nie zmienia się pod formularzem — nie ma czego nasłuchiwać. */
const noSubscription = () => () => undefined;

/**
 * Pole szkicu grafiku: stan, którego każda zmiana oznacza szkic jako zmieniony (`onEdit`). Setter stanu nie
 * wychodzi poza ten hook, więc nowa czynność w formularzu nie może zmienić szkicu z pominięciem `onEdit`.
 */
function useDraftState<T>(initial: T | (() => T), onEdit: () => void): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState(initial);
  const edit: React.Dispatch<React.SetStateAction<T>> = (next) => {
    onEdit();
    setValue(next);
  };
  return [value, edit];
}

/**
 * Odmowa zapisu wraca przekierowaniem z samym komunikatem, a strona rysuje dzień z bazy. Żeby ułożony dzień nie
 * znikał, formularz zapamiętuje go przy wysyłce (`handleSubmit`) i po powrocie z odmową startuje z niego
 * (`refused-draft`). Serwer i hydracja widzą dzień z bazy; zapamiętany szkic wchodzi zaraz po hydracji, a `key`
 * zakłada wtedy formularz od nowa z jego wartościami. Wejście bez odmowy usuwa wpis.
 */
export default function ScheduleDayForm(props: Props) {
  const { day, horses, instructors, serverError } = props;
  const stored = useSyncExternalStore(
    noSubscription,
    () => (serverError ? sessionStorage.getItem(REFUSED_DRAFT_KEY) : null),
    () => null,
  );
  const draft = restoreRefusedDraft(stored, day, {
    horseIds: horses.map((horse) => horse.id),
    instructorIds: instructors.map((instructor) => instructor.id),
  });

  useEffect(() => {
    if (!serverError) sessionStorage.removeItem(REFUSED_DRAFT_KEY);
  }, [serverError]);

  return <ScheduleDayFormBody key={draft ? "szkic-po-odmowie" : "dzien-z-bazy"} {...props} draft={draft} />;
}

function ScheduleDayFormBody({
  day,
  openHour: initialOpen,
  closeHour: initialClose,
  selectedHorseIds,
  horses,
  selectedInstructorIds,
  instructors,
  seats: initialSeats,
  places,
  slotPlaces,
  defaultPlaceId,
  choosePlace,
  slotKinds,
  prefillFrom,
  serverError,
  serverErrorCode,
  draft,
}: Props & { draft: RefusedDraft | null }) {
  /** Czy szkic zmieniono od wejścia na stronę — od tego zależy, czy baner odmowy jeszcze go dotyczy. */
  const [edited, setEdited] = useState(false);
  const markEdited = () => {
    setEdited(true);
  };
  // Szkic dnia: godziny, konie, instruktorzy i sloty. Wszystkie pola idą przez `useDraftState`.
  const [openHour, setOpenHour] = useDraftState(draft?.openHour ?? String(initialOpen), markEdited);
  const [closeHour, setCloseHour] = useDraftState(draft?.closeHour ?? String(initialClose), markEdited);
  const [selected, setSelected] = useDraftState<number[]>(draft?.horseIds ?? selectedHorseIds, markEdited);
  const [selectedInstructors, setSelectedInstructors] = useDraftState<number[]>(
    draft?.instructorIds ?? selectedInstructorIds,
    markEdited,
  );
  const [maps, setMaps] = useDraftState<SlotMaps>(() => {
    const fromDay = denseSlotMaps(
      {
        seats: Object.fromEntries(initialSeats.map((slot) => [seatKey(slot.instructorId, slot.hour), slot.seats])),
        places: slotPlaces,
        kinds: slotKinds,
      },
      instructors.map((instructor) => instructor.id),
      defaultPlaceId,
    );
    // Limity bierzemy ze szkicu w całości (brak wpisu to brak slotu); plac i rodzaj dopełnia gęsta mapa dnia.
    return draft
      ? {
          seats: draft.maps.seats,
          places: { ...fromDay.places, ...draft.maps.places },
          kinds: { ...fromDay.kinds, ...draft.maps.kinds },
        }
      : fromDay;
  }, markEdited);
  /** Godzina instruktora (albo jego cały dzień) otwarta w oknie slotu; `null` — okno zamknięte. */
  const [target, setTarget] = useState<SlotTarget | null>(null);
  /** Pole siatki albo „Ustaw cały dzień”, z którego otwarto okno. */
  const opener = useRef<HTMLButtonElement | null>(null);

  // Po zamknięciu okna („Gotowe”, „Anuluj”, Escape, tło, „Usuń slot”) fokus wraca tam, skąd je otwarto.
  // Efekt okna (`dialog.close()`) biegnie przed tym, więc przycisk nie jest już zasłonięty oknem modalnym.
  useEffect(() => {
    if (target === null && opener.current) {
      opener.current.focus();
      opener.current = null;
    }
  }, [target]);

  const openDialog = (next: SlotTarget, from: HTMLButtonElement) => {
    opener.current = from;
    setTarget(next);
  };
  const [submitted, setSubmitted] = useState(false);

  // Zły zakres widać od razu, gdy obie godziny są wybrane; niewybraną godzinę — dopiero po próbie zapisu.
  const rangeError = hoursError(openHour, closeHour);
  const error = submitted || (openHour !== "" && closeHour !== "") ? rangeError : null;

  function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    if (rangeError) {
      e.preventDefault();
      setSubmitted(true);
      return;
    }
    sessionStorage.setItem(
      REFUSED_DRAFT_KEY,
      serializeRefusedDraft({
        day,
        openHour,
        closeHour,
        horseIds: selected,
        instructorIds: selectedInstructors,
        maps,
      }),
    );
  }

  function toggleHorse(id: number) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));
  }

  function toggleInstructor(id: number) {
    if (selectedInstructors.includes(id)) {
      setSelectedInstructors((prev) => prev.filter((value) => value !== id));
      return;
    }

    // Ponownie zaznaczony instruktor ma pustą kolumnę — stare limity nie wracają.
    setMaps((prev) => ({ ...prev, seats: withoutInstructor(prev.seats, id) }));
    setSelectedInstructors((prev) => [...prev, id]);
  }

  const hours = workingHours(openHour, closeHour);
  const workingInstructors = instructors.filter((instructor) => selectedInstructors.includes(instructor.id));
  const workingIds = workingInstructors.map((instructor) => instructor.id);
  const rows = sheetRows(hours, workingIds, maps.seats, selected.length, maps.kinds);
  const summary = daySummary(rows, workingIds, maps.seats, selected.length);

  // Baner odmowy zapisu znika, gdy szkic przestaje naruszać regułę, o której mówi (`scheduleRefusalStands`).
  const refusal =
    serverError && scheduleRefusalStands(serverError, { edited, overHours: summary.overHours }, serverErrorCode)
      ? serverError
      : null;

  const lastRide = lastRideLabel(openHour, closeHour);
  const placeNames = new Map(places.map((place) => [place.id, place.name]));
  /** Nazwa placu w polu siatki — tylko gdy jest z czego wybierać. */
  const placeNameOf = (slot: Slot): string | null =>
    choosePlace && slot.placeId !== null ? (placeNames.get(slot.placeId) ?? null) : null;

  const closeDialog = () => {
    setTarget(null);
  };
  /** `everyHour` — „Ustaw tak samo we wszystkich godzinach tego instruktora” z okna jednej godziny. */
  const changeTarget = (
    change: (prev: SlotMaps, instructorId: number, slotHours: number[]) => SlotMaps,
    everyHour = false,
  ) => {
    if (target) {
      setMaps((prev) => change(prev, target.instructorId, slotTargetHours(target, hours, everyHour)));
    }
    closeDialog();
  };

  const targetInstructor = target && workingInstructors.find((instructor) => instructor.id === target.instructorId);
  const openSlot: OpenSlot | null =
    target && targetInstructor
      ? {
          key: target.hour === null ? `${String(target.instructorId)}.day` : seatKey(target.instructorId, target.hour),
          when: slotDialogTitle(target, hours),
          instructorName: targetInstructor.name,
          initial: slotDraft(maps, target, hours, defaultPlaceId),
          existing: slotExists(maps, target, hours),
          wholeDay: target.hour === null,
        }
      : null;

  return (
    <>
      <form method="POST" action="/api/schedule/save" aria-label="Grafik dnia" onSubmit={handleSubmit} noValidate>
        <input type="hidden" name="day" value={day} />

        {prefillFrom && (
          <p className="bg-primary-soft text-foreground border-primary mb-6 flex items-start gap-2 rounded-md border-l-[3px] px-3.5 py-2.5 text-[13.5px]">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Szkic z dnia <span className="font-mono tabular-nums">{prefillFrom}</span> — dopóki nie zapiszesz, jeźdźcy
              nic nie widzą.
            </span>
          </p>
        )}

        <fieldset className="mb-6 min-w-0">
          <legend className="text-foreground mb-2.5 text-[13px] font-semibold">Godziny pracy</legend>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="openHour" className="text-foreground text-[13px] font-semibold">
                Od
              </label>
              <select
                id="openHour"
                name="openHour"
                value={openHour}
                onChange={(e) => {
                  setOpenHour(e.target.value);
                }}
                className={controlClass}
              >
                {openHour === "" && <option value="">—</option>}
                {OPEN_HOURS.map((hour) => (
                  <option key={hour} value={hour}>
                    {formatClockHour(hour)}
                  </option>
                ))}
              </select>
            </div>
            <span className="text-faint pb-3" aria-hidden="true">
              —
            </span>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="closeHour" className="text-foreground text-[13px] font-semibold">
                Do
              </label>
              <select
                id="closeHour"
                name="closeHour"
                value={closeHour}
                onChange={(e) => {
                  setCloseHour(e.target.value);
                }}
                className={controlClass}
              >
                {closeHour === "" && <option value="">—</option>}
                {CLOSE_HOURS.map((hour) => (
                  <option key={hour} value={hour}>
                    {formatClockHour(hour)}
                  </option>
                ))}
              </select>
            </div>
            {lastRide && <p className="text-muted-foreground m-0 pb-3 text-[13px]">{lastRide}</p>}
          </div>
          {error && (
            <p className="text-danger-ink mt-2.5 flex items-center gap-1.5 text-[12.5px] font-medium">
              <CircleAlert className="size-3.5 shrink-0" />
              {error}
            </p>
          )}
        </fieldset>

        <fieldset className="mb-6 min-w-0">
          <legend className="text-foreground mb-2.5 text-[13px] font-semibold">Konie ({selected.length})</legend>
          <ChipList
            name="horseIds"
            idPrefix="horse"
            choices={horses.map((horse) => ({
              id: horse.id,
              name: horse.name,
              note: horse.active ? undefined : "(wycofany ze służby)",
            }))}
            selected={selected}
            onToggle={toggleHorse}
          />
        </fieldset>

        <fieldset className="mb-6 min-w-0">
          <legend className="text-foreground mb-2.5 text-[13px] font-semibold">Instruktorzy</legend>
          {instructors.length === 0 ? (
            <p className="text-muted-foreground text-[13.5px]">
              Nie masz aktywnych instruktorów. <a href="/osrodek/instruktorzy">Dodaj instruktora</a>, żeby wystawić
              miejsca.
            </p>
          ) : (
            <ChipList
              name="instructorIds"
              idPrefix="instructor"
              choices={instructors.map((instructor) => ({
                id: instructor.id,
                name: instructor.name,
                note: instructor.active ? undefined : "(nieaktywny)",
              }))}
              selected={selectedInstructors}
              onToggle={toggleInstructor}
            />
          )}
        </fieldset>

        {instructors.length > 0 && (workingInstructors.length === 0 || hours.length === 0) && (
          <p className="text-muted-foreground bg-surface-2 m-0 rounded-md p-4 text-center text-[13.5px]">
            {workingInstructors.length === 0
              ? "Wybierz instruktora, żeby rozpisać sloty."
              : "Wybierz godziny pracy, żeby rozpisać sloty."}
          </p>
        )}

        {workingInstructors.length > 0 && hours.length > 0 && (
          <section aria-labelledby="schedule-slots">
            <h2 id="schedule-slots" className="text-foreground m-0 text-[17px] font-semibold">
              Sloty
            </h2>
            <p className="text-muted-foreground mt-1 mb-3 text-[13.5px]">
              Kliknij godzinę, żeby dodać albo zmienić slot instruktora.
            </p>
            <div className="border-border-2 scroll-pl-24 overflow-x-auto rounded-lg border">
              <table className="w-full border-collapse text-[14px]">
                <thead className="bg-surface-2">
                  <tr>
                    <th
                      scope="col"
                      className="bg-surface-2 sticky left-0 z-10 w-[4.5rem] px-3 py-3 text-left text-[12.5px] font-semibold"
                    >
                      Godzina
                    </th>
                    {workingInstructors.map((instructor) => (
                      <th
                        key={instructor.id}
                        scope="col"
                        className="min-w-[9.5rem] px-2 py-3 text-left align-top text-[14.5px] font-semibold [overflow-wrap:anywhere]"
                      >
                        {instructor.name}
                        <button
                          type="button"
                          aria-label={`Ustaw cały dzień: ${instructor.name}`}
                          onClick={(e) => {
                            openDialog({ instructorId: instructor.id, hour: null }, e.currentTarget);
                          }}
                          className="text-primary hover:bg-primary-soft focus-visible:outline-primary -ml-2 flex min-h-[44px] cursor-pointer items-center rounded-md px-2 text-[13px] font-semibold whitespace-nowrap underline-offset-2 hover:underline focus-visible:outline-2"
                        >
                          Ustaw cały dzień
                        </button>
                      </th>
                    ))}
                    <th scope="col" className="px-3 py-3 text-right text-[12.5px] font-semibold whitespace-nowrap">
                      Koni zajętych
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const over = row.fill === "over";

                    return (
                      <tr key={row.hour} className={cn("border-border border-t", over && "bg-danger-soft")}>
                        <th
                          scope="row"
                          className={cn(
                            "sticky left-0 z-10 px-3 py-1.5 text-left font-mono font-normal tabular-nums",
                            over ? "bg-danger-soft" : "bg-surface",
                          )}
                        >
                          {formatClockHour(row.hour)}
                        </th>
                        {workingInstructors.map((instructor) => {
                          const slot = slotAt(maps, instructor.id, row.hour);
                          const placeName = placeNameOf(slot);

                          return (
                            <td key={instructor.id} className="p-1.5">
                              <input type="hidden" name={seatFieldName(instructor.id, row.hour)} value={slot.seats} />
                              {slot.placeId !== null && (
                                <input
                                  type="hidden"
                                  name={placeFieldName(instructor.id, row.hour)}
                                  value={slot.placeId}
                                />
                              )}
                              <input type="hidden" name={kindFieldName(instructor.id, row.hour)} value={slot.kind} />
                              <SlotCell
                                name={slotCellName(instructor.name, row.hour, slot, placeName)}
                                slot={slot}
                                placeName={placeName}
                                onOpen={(cell) => {
                                  openDialog({ instructorId: instructor.id, hour: row.hour }, cell);
                                }}
                              />
                            </td>
                          );
                        })}
                        <td className="px-3 py-1.5 text-right whitespace-nowrap">
                          <HourFillCell total={row.total} horseCount={selected.length} fill={row.fill} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-muted-foreground mt-2 mb-0 text-[12.5px]">
              Koni zajętych liczy tylko sloty rekreacyjne — na slocie treningowym pensjonariusze jadą na swoich koniach.
            </p>
          </section>
        )}

        {refusal && (
          <div className="mt-6">
            <ServerError message={refusal} />
          </div>
        )}

        <div className="mt-6 grid gap-3">
          <div role="group" aria-label="Podsumowanie dnia" className="grid gap-1">
            <p className="text-muted-foreground m-0 text-[13px]">{summary.text}</p>
            {summary.warning !== null && (
              <p className="text-danger-ink m-0 flex items-start gap-1 text-[13px] font-semibold">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {summary.warning}
              </p>
            )}
          </div>
          <SubmitButton variant="accent" pendingText="Zapisywanie..." icon={<CalendarCheck className="size-4" />}>
            Zapisz grafik
          </SubmitButton>
        </div>
      </form>
      <SlotDialog
        slot={openSlot}
        places={places}
        choosePlace={choosePlace}
        onApply={(slot, everyHour) => {
          changeTarget((prev, instructorId, slotHours) => writeSlot(prev, instructorId, slotHours, slot), everyHour);
        }}
        onRemove={() => {
          changeTarget(removeSlot);
        }}
        onClose={closeDialog}
      />
    </>
  );
}
