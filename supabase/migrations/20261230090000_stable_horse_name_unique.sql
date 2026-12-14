-- Niepowtarzalne imie konia osrodka (#210, spec #206, GLOSSARY „Koń ośrodka”).
--
-- Regula: wsrod koni osrodka w sluzbie (kind = 'stable', active) imie jest w osrodku niepowtarzalne
-- bez wzgledu na wielkosc liter i spacje na brzegach. Konie pensjonatowe i konie wycofane ze sluzby
-- sa poza regula - ani jej nie podlegaja, ani nie zajmuja imienia. Inne osrodki nie maja znaczenia.
--
-- To wyzwalacz, nie indeks unikalny: osrodki maja juz konie o powtorzonych imionach i te zostaja
-- nietkniete. Wyzwalacz sprawdza tylko chwile, w ktorej kon zajmuje imie:
--   * dodanie konia osrodka w sluzbie,
--   * przywrocenie konia do sluzby (active: false -> true),
--   * zmiane imienia konia w sluzbie na inne (zmiana samej wielkosci liter wlasnego imienia przechodzi).
-- Notatka, wycofanie ze sluzby i kazda inna zmiana istniejacego duplikatu przechodza bez sprawdzenia.
--
-- Kod odmowy: SB097 (komunikat: src/lib/stables/horse-errors.ts). Dziala takze dla postgres
-- (seed, dane demo) - jak pozostale reguly koni.
--
-- Dowod: supabase/tests/stable_horse_names.sql.

create or replace function private.enforce_stable_horse_name_unique()
returns trigger
language plpgsql
-- SECURITY DEFINER: regula patrzy na wszystkie konie osrodka niezaleznie od tego, co wywolujacy widzi przez RLS.
security definer
set search_path = ''
as $$
begin
  if new.kind <> 'stable' or not new.active then
    return new;
  end if;

  -- Blokada na osrodek serializuje rownoczesne dodania i przywrocenia: bez niej dwie transakcje
  -- nie widzialyby nawzajem swoich koni i obie by przeszly.
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended('stable_horse_name:' || new.stable_id, 0));

  if exists (
    select 1 from public.horses h
    where h.stable_id = new.stable_id
      and h.kind = 'stable'
      and h.active
      and h.id <> new.id
      and lower(btrim(h.name)) = lower(btrim(new.name))
  ) then
    raise exception 'Osrodek ma juz w sluzbie konia o imieniu %', btrim(new.name) using errcode = 'SB097';
  end if;

  return new;
end;
$$;

comment on function private.enforce_stable_horse_name_unique() is
  'Imie konia osrodka w sluzbie jest w osrodku niepowtarzalne bez wzgledu na wielkosc liter i spacje na brzegach (#210): odmowa SB097 przy dodaniu, przywroceniu do sluzby i zmianie imienia. Konie pensjonatowe i wycofane sa poza regula; istniejace duplikaty zostaja.';

revoke execute on function private.enforce_stable_horse_name_unique() from public, anon, authenticated;

create trigger horses_stable_name_unique_on_insert
before insert on public.horses
for each row execute function private.enforce_stable_horse_name_unique();

create trigger horses_stable_name_unique_on_update
before update of active, name on public.horses
for each row
when (new.active and (not old.active or lower(btrim(new.name)) is distinct from lower(btrim(old.name))))
execute function private.enforce_stable_horse_name_unique();
