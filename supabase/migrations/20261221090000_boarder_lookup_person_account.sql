-- #169 Instruktorka jest pensjonariuszka (spec #162, ADR-0007, GLOSSARY „Konto”, „Pensjonariusz”)
--
-- Bez zmiany zachowania - same opisy funkcji. Od #168 instruktor niebedacy wlascicielem ma konto osoby
-- (profiles.role = 'rider'), wiec wyszukanie po adresie e-mail znajduje go jak kazdego jezdzca i wlasciciel
-- dodaje mu konia pensjonatowego. Opisy z #114 mowily jeszcze, ze adres instruktora konczy sie odmowa SB040.
-- Prawda jest inna: SB040 dostaje adres, pod ktorym nie ma konta, i adres konta zalozonego do prowadzenia
-- osrodka (profiles.role = 'instructor') - jednym kodem, bo wyszukanie nie zdradza, czyj jest adres.
--
-- Bez nowych kodow odmow. Dowod: supabase/tests/instructor_boarder.sql (kroki 3-4),
-- supabase/tests/boarding_horses.sql (krok 3).

comment on function private.rider_for_email(text) is
  'Konto osoby (profiles.role = ''rider'') o podanym adresie e-mail, bez wzgledu na wielkosc liter i spacje na brzegach - takze konto powiazane z instruktorem (#168, #169). Konto zalozone do prowadzenia osrodka (rodzaj ''instructor'') i brak konta: NULL. Wolane tylko z find_rider_by_email.';

comment on function public.find_rider_by_email(text) is
  'Konto osoby o podanym adresie e-mail (wielkosc liter i spacje na brzegach bez znaczenia) - tylko dla wlasciciela osrodka (42501). Znajduje takze konto osoby powiazane z instruktorem (#169). Brak konta albo konto zalozone do prowadzenia osrodka: SB040 - jeden kod, wyszukanie nie zdradza, czyj jest adres.';

comment on function public.add_boarding_horse(text, text, date) is
  'Kon pensjonatowy osrodka wlasciciela razem z wlascicielem (konto osoby po adresie e-mail, takze instruktora; SB040 jak w find_rider_by_email) i pierwszym pobytem od p_arrival - w jednej transakcji. Pusta nazwa: 23514 (horses_name_not_blank).';
