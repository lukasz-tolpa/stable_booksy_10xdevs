import { existsSync, readFileSync } from "node:fs";

/**
 * Wartość z głównego `.dev.vars` — tego samego pliku, którego snapshot czyta zbudowany worker. Porty lokalnego stacku
 * różnią się między maszynami, więc testy biorą adresy stąd, nie ze stałych. Brak pliku albo klucza — pusty tekst.
 */
export function devVar(name: string): string {
  if (!existsSync(".dev.vars")) {
    return "";
  }
  const line = readFileSync(".dev.vars", "utf8")
    .split(/\r?\n/)
    .find((entry) => entry.startsWith(`${name}=`));
  return (
    line
      ?.slice(name.length + 1)
      .trim()
      .replace(/^["']|["']$/g, "") ?? ""
  );
}
