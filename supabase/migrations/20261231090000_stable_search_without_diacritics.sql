-- #211 Wyszukiwarka osrodkow bez polskich znakow (spec #206)
--
-- Katalog osrodkow filtrowal nazwe i miejscowosc zwyklym ILIKE z aplikacji: „pod debem” nie znajdowalo
-- „Stadniny Pod Dębem”, a „lodz” osrodka w Łodzi - jezdziec na telefonie musial szukac polskich znakow.
--
--   * public.search_stables(p_term) - osrodki, ktorych nazwa ALBO miejscowosc zawiera fraze. Obie strony
--     porownania przechodza przez ten sam zapis: bez znakow diakrytycznych (unaccent - takze „ł” -> „l”,
--     ktorego nie rozklada normalizacja Unicode) i malymi literami. Dopasowanie dziala wiec w obie strony:
--     fraza bez znakow znajduje nazwe ze znakami i odwrotnie.
--
-- p_term to fragment wzorca LIKE przygotowany przez aplikacje (prepareSearchTerm w src/lib/stables/search.ts
-- ekranuje `%`, `_` i `\`); unaccent tych znakow nie rusza, wiec ekranowanie dziala dalej. Fraza nieekranowana
-- niczego nie odslania - katalog i tak jest otwarty dla wolajacego.
--
-- SECURITY INVOKER: funkcja czyta public.stables prawami wolajacego, wiec RLS katalogu
-- (stables_select_authenticated) obowiazuje bez zmian. Zwraca wiersze public.stables, wiec PostgREST wybiera
-- kolumny i sortuje jak przy odczycie tabeli.
--
-- Bez indeksu i bez kolumny generowanej: katalog ma kilkadziesiat wierszy, a wzorzec `%fraza%` i tak nie
-- uzylby indeksu b-tree. unaccent() jest STABLE (zalezy od slownika), co funkcji odczytu wystarcza.
--
-- Dowod: supabase/tests/stable_search.sql.

create extension if not exists unaccent with schema extensions;

create function public.search_stables(p_term text)
returns setof public.stables
language sql
stable
security invoker
set search_path = ''
as $$
  -- Slownik podany jawnie z nazwa schematu: przy pustym search_path nic nie zalezy od domyslnego wyszukiwania.
  with needle as (
    select '%' || lower(extensions.unaccent('extensions.unaccent'::regdictionary, p_term)) || '%' as pattern
  )
  select s.*
  from public.stables s, needle n
  where lower(extensions.unaccent('extensions.unaccent'::regdictionary, s.name)) like n.pattern
     or lower(extensions.unaccent('extensions.unaccent'::regdictionary, s.city)) like n.pattern;
$$;

comment on function public.search_stables(text) is
  'Osrodki, ktorych nazwa albo miejscowosc zawiera fraze - bez polskich znakow diakrytycznych w obie strony (takze l/ł) i bez wielkosci liter (#211). p_term to fragment wzorca LIKE z ekranowanymi znakami wzorca. SECURITY INVOKER: obowiazuje RLS na stables.';

revoke execute on function public.search_stables(text) from public, anon;
grant execute on function public.search_stables(text) to authenticated;
