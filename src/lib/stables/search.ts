/**
 * Przygotowanie frazy wyszukiwania z adresu do użycia w zapytaniu.
 *
 * Fraza trafia do `public.search_stables` (#211) jako fragment wzorca LIKE; polskie znaki
 * i wielkość liter wyrównuje baza, nie ten moduł. Tutaj zostają dwie rzeczy:
 *
 *   1. Przecinek, nawiasy i cudzysłów USUWAMY — w nazwie ośrodka czy miejscowości nie niosą
 *      treści. Reguła pochodzi z czasu, gdy fraza szła do wyrażenia filtra PostgREST `or()`,
 *      w którym te znaki są składnią; jako argument funkcji niczego już nie psują.
 *   2. Wzorzec LIKE — `%` dopasowuje dowolny ciąg, `_` dowolny znak, `\` je ekranuje.
 *      Te znaki EKRANUJEMY, żeby użytkownik nie miał dostępu do składni wzorca:
 *      wpisanie `%` ma szukać znaku procenta, a nie wyświetlać całą tabelę.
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

  const withoutFilterSyntax = trimmed.replace(/[,()"]/g, "");
  if (!withoutFilterSyntax) {
    return null;
  }

  // Kolejność jest krytyczna: najpierw ukośnik, potem reszta. Odwrotna kolejność
  // podwoiłaby ukośniki dodane w krokach późniejszych.
  return withoutFilterSyntax.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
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
