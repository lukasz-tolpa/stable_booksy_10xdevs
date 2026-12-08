// PROTOTYP — do wyrzucenia. Dwa warianty ekranu „Grafik dnia” na prawdziwej trasie `/osrodek/grafik`
// (`?variant=A|B`, tylko dev). Pytanie: jak układać dzień bez arkusza, w którym każda komórka ma trzy kontrolki?
// Runda 2 (runda 1 — bloki, pędzel, akordeon godzin — odrzucona jako nieintuicyjna): znany wzorzec kalendarza
// i szczegóły jazdy w oknie. Dane startowe prawdziwe, stan w pamięci, zapis jest atrapą.
import VariantA from "./VariantA";
import VariantB from "./VariantB";
import { useDay, type ProtoProps, type VariantKey } from "./state";

export default function ScheduleProto({ variant, ...props }: ProtoProps & { variant: VariantKey }) {
  const day = useDay(props);
  return variant === "A" ? <VariantA day={day} /> : <VariantB day={day} />;
}
