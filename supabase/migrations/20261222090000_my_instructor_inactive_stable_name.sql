-- Dezaktywacja bez ekranu „Konto nieaktywne” (#170, spec #162, ADR-0007, GLOSSARY „Instruktor”, „Konto”).
-- Dezaktywacja instruktora odbiera kontu tylko to, co instruktorskie: konto osoby dziala dalej do jazd
-- i pensjonatu, a Start mowi mu jednym zdaniem, dlaczego nie ma przestrzeni „Uczę” - z nazwa osrodka i nazwa
-- instruktora. public.my_instructor() ukrywala dotad przed zdezaktywowanym caly osrodek (#73), wiec zdanie nie
-- mialo skad wziac jego nazwy.
--
-- Odtad funkcja oddaje nazwe osrodka takze przy instruktorze nieaktywnym. To nazwa z wlasnego powiazania konta
-- (zero albo jeden wiersz, zawsze konta z sesji), a konto osoby i tak czyta ja w katalogu osrodkow (#168).
-- Nic wiecej z osrodka: jego wlasciciel (stable_owner_id) zostaje tylko dla aktywnego, a wszystko, co
-- instruktorskie - zapisy na slotach, jezdzcy, liczba czekajacych, uprawnienie do ukladania grafiku - dalej
-- odcina pusty kontekst private.current_instructor_id().
--
-- Typ wyniku bez zmian (create or replace zachowuje uprawnienia), wiec src/db/database.types.ts sie nie zmienia.
-- Ten sam odczyt (getOwnInstructor) bierze karta „Uczysz” na stronie „Konto” (#173).
-- Kody odmowy: brak (SB091 niewykorzystany). Dowod: supabase/tests/instructor_account_access.sql,
-- supabase/tests/person_account_instructor_link.sql.

create or replace function public.my_instructor()
returns table (id bigint, name text, active boolean, stable_name text, stable_owner_id uuid, arranges_schedule boolean)
language sql
stable
-- SECURITY DEFINER celowo: kolumny account_id i arranges_schedule sa zamkniete dla authenticated.
security definer
set search_path = ''
as $$
  -- Nazwa osrodka takze dla nieaktywnego (zdanie na Starcie, #170). Wlasciciel osrodka tylko dla aktywnego:
  -- po nim aplikacja rozpoznaje wlasciciela, zdezaktywowanemu nie jest do niczego potrzebny. Znacznik
  -- nieaktywnego jest zawsze false (CHECK instructors_schedule_permission_standing_check).
  select
    i.id,
    i.name,
    i.active,
    s.name,
    case when i.active then s.owner_id end,
    i.arranges_schedule
  from public.instructors i
  join public.stables s on s.id = i.stable_id
  where i.account_id = (select auth.uid());
$$;

comment on function public.my_instructor() is
  'Instruktor powiazany z zalogowanym kontem (zero albo jeden wiersz), takze nieaktywny - z nazwa osrodka (#170); wlasciciel osrodka tylko dla aktywnego; arranges_schedule - uprawnienie do ukladania grafiku.';
