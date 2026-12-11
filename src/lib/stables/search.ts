/**
 * Przygotowanie frazy wyszukiwania z adresu do użycia w zapytaniu.
 *
 * Fraza trafia do `public.search_stables` (#211) jako fragment wzorca LIKE; polskie znaki
 * i wielkość liter wyrównuje baza, nie ten moduł. Tutaj zostaje jedno: wzorzec LIKE — `%` dopasowuje
 * dowolny ciąg, `_` dowolny znak, `\` je ekranuje. Te znaki EKRANUJEMY, żeby użytkownik nie miał dostępu
 * do składni wzorca: wpisanie `%` ma szukać znaku procenta, a nie wyświetlać całą tabelę.
 *
 * Przecinek, nawiasy i cudzysłów zostają we frazie: jako argument funkcji bazy nie są składnią niczego,
 * a w nazwie ośrodka mogą stać (`Stadnina "Pod Dębem"`). Usuwaliśmy je, gdy fraza szła do wyrażenia filtra
 * PostgREST `or()`.
 */

/** Górny limit długości frazy — chroni przed absurdalnie długim parametrem w adresie. */
export const MAX_SEARCH_LENGTH = 100;

export function prepareSearchTerm(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }

  const trimmed = raw.trim().slice(0, MAX_SEARCH_LENGTH);
  if (!trimmed) {
    return null;
  }

  // Kolejność jest krytyczna: najpierw ukośnik, potem reszta. Odwrotna kolejność
  // podwoiłaby ukośniki dodane w krokach późniejszych.
  return trimmed.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/**
 * Segment trasy `/jezdziec/osrodki/[id]` zamieniony na identyfikator albo `null`.
 *
 * Klucze `stables` są typu `bigint`, więc do zapytania nie może trafić nic poza dodatnią
 * liczbą całkowitą - inaczej `/jezdziec/osrodki/abc` kończy się błędem bazy zamiast
 * czytelnym „nie znaleziono". Wyrażenie odrzuca zero, wartości ujemne, ułamkowe
 * i zapisane wykładniczo, a `Number.isSafeInteger` odcina ciągi cyfr poza zakresem
 * bezpiecznym dla liczb JavaScriptu.
 */
export function parseStableId(raw: string | undefined | null): number | null {
  if (!raw || !/^[1-9]\d*$/.test(raw)) {
    return null;
  }

  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
