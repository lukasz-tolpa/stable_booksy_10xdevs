-- #168 Instruktor jest kontem osoby (spec #162, ADR-0007, GLOSSARY „Konto”, „Instruktor”, „Zaproszenie instruktora”)
--
-- Od tej migracji instruktor, ktory nie jest wlascicielem, ma konto osoby (profiles.role = 'rider')
-- powiazane z instruktorem (instructors.account_id). To, ze uczy, wynika z powiazania z AKTYWNYM
-- instruktorem (private.current_instructor_id()), nie z rodzaju konta; rodzaj `instructor` zostaje
-- wylacznie kontom zalozonym do prowadzenia osrodka - wlascicielom i kontom sprzed zalozenia osrodka.
--
--   1. Konto zakladane z linku zaproszenia jest kontem osoby, bez wzgledu na rodzaj w metadanych
--      formularza (public.handle_new_user). Przyjecie zaproszenia - bez zmian.
--   2. Istniejace konta instruktorow, ktorzy nie sa wlascicielami, staja sie kontami osoby. Konta
--      wlascicieli (maja osrodek) i konta sprzed zalozenia osrodka (nie maja instruktora) zostaja.
--   3. public.get_my_slot_bookings mowi, ktory zapis na slocie instruktora jest zapisem jego wlasnego konta
--      (zlozonym przed powiazaniem - nowego nie da sie zlozyc, SB087): „Moje sloty” nie pokazuja przy nim
--      przydzialu konia, bo o wlasnym zapisie konto nie decyduje (#165) - konia przydziela wlasciciel.
--
-- Nic poza tym sie nie zmienia, bo reguly bazy juz stoja na powiazaniu, a nie na rodzaju konta:
--   * katalog osrodkow czyta konto osoby (private.reads_catalogue: rodzaj `rider` albo wlasciciel), wiec
--     instruktor czyta go jak kazdy jezdziec; dane o zapisach chroni osobna polityka
--     bookings_select_own_or_my_stable (wlasne zapisy, zapisy swojego osrodka u wlasciciela, aktywne
--     zapisy na sloty swojego aktywnego instruktora),
--   * na jazdy zapisuje sie konto osoby (polityka bookings_insert_own_as_rider), poza slotem swojego
--     instruktora (SB087, #165); konto zalozone do prowadzenia osrodka nadal sie nie zapisuje (42501),
--   * grafik uklada wlasciciel i instruktor z uprawnieniem (private.schedule_stable_id()),
--   * rodzaj konta pozostaje niezmienny z sesji (wyzwalacz profiles_role_immutable).
--
-- Dowody: supabase/tests/instructor_account_conversion.sh (przeniesienie kont),
-- instructor_invitation_acceptance.sql (konto z zaproszenia), instructor_account_access.sql (katalog,
-- zapisy, dezaktywacja), schedule_arranging.sql (ukladanie grafiku przy wlasnych zapisach).

-- ---------------------------------------------------------------------------
-- 1. Konto z zaproszenia jest kontem osoby
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Klucz z wartoscia JSON null to zwykla rejestracja; pusty string to (nieznany) token.
  v_token text := new.raw_user_meta_data ->> 'invitation_token';
begin
  insert into public.profiles (id, role, full_name)
  values (
    new.id,
    -- Twarde mapowanie zamiast przepisania wartosci z metadanych: nieznany rodzaj nie moze
    -- wywalic rejestracji na constraincie - kazda inna wartosc daje konto osoby. Konto z zaproszenia
    -- jest zawsze kontem osoby (#168): rodzaj `instructor` ma tylko konto zakladane do prowadzenia osrodka.
    case
      when v_token is not null then 'rider'
      when new.raw_user_meta_data ->> 'role' = 'instructor' then 'instructor'
      else 'rider'
    end,
    nullif(new.raw_user_meta_data ->> 'full_name', '')
  );

  if v_token is not null then
    perform private.accept_instructor_invitation(new.id, new.email, v_token);
  end if;

  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Tworzy profil po rejestracji: konto osoby (rider) albo - z rodzajem instructor w metadanych i bez zaproszenia - konto do prowadzenia osrodka. Z tokenem zaproszenia (metadane invitation_token) zaklada konto osoby i w tej samej transakcji przyjmuje zaproszenie instruktora (#75, #168) albo przerywa rejestracje kodem SB016-SB022. SECURITY DEFINER + pusty search_path sa wymagane - funkcja wykonuje sie w kontekscie wewnetrznego zapisu Supabase Auth.';

-- ---------------------------------------------------------------------------
-- 2. Istniejace konta instruktorow, ktorzy nie sa wlascicielami -> konta osoby
-- ---------------------------------------------------------------------------

-- Konto powiazane z instruktorem (aktywnym albo nie), ktore nie ma osrodka. Wlasciciel ma osrodek, konto
-- sprzed zalozenia osrodka nie ma instruktora - oba zostaja kontami `instructor`. Migracja idzie bez sesji
-- (auth.uid() puste), wiec wyzwalacz profiles_role_immutable ja przepuszcza.
-- Znaczniki >>> / <<< wycinaja ten blok dla dowodu instructor_account_conversion.sh, ktory wykonuje go
-- w transakcji na kontach tymczasowych - dowodzi tej instrukcji, nie jej kopii.
-- >>> przeniesienie-kont
update public.profiles p
   set role = 'rider'
 where p.role = 'instructor'
   and exists (select 1 from public.instructors i where i.account_id = p.id)
   and not exists (select 1 from public.stables s where s.owner_id = p.id);
-- <<< przeniesienie-kont

comment on column public.profiles.role is
  'Rodzaj konta: rider = konto osoby (jezdzi; uczy, gdy jest powiazane z aktywnym instruktorem - instructors.account_id; ADR-0007), instructor = konto zalozone do prowadzenia osrodka (wlasciciel albo konto przed zalozeniem osrodka; nie zapisuje sie na jazdy). Niezmienny z sesji.';

comment on function private.reads_catalogue() is
  'Czy zalogowane konto czyta katalog osrodkow (grafik, konie, instruktorzy wszystkich osrodkow): konto osoby - takze powiazane z instruktorem (#168) - albo wlasciciel. Konto do prowadzenia osrodka przed jego zalozeniem - nie.';

-- ---------------------------------------------------------------------------
-- 3. „Moje sloty”: wlasny zapis konta na slocie jego instruktora
-- ---------------------------------------------------------------------------

drop function public.get_my_slot_bookings(date);

create function public.get_my_slot_bookings(p_from date)
returns table (
  booking_id bigint,
  day date,
  hour smallint,
  rider_name text,
  horse_id bigint,
  horse_name text,
  anonymised boolean,
  own boolean
)
language sql
stable
-- SECURITY DEFINER celowo: instruktor nie czyta profili jezdzcow ani koni wprost. Funkcja
-- bierze instruktora z sesji (nigdy z argumentu) i zwraca wylacznie aktywne zapisy na jego sloty.
security definer
set search_path = ''
as $$
  select b.id, sd.day, b.hour, p.full_name, b.horse_id, h.name, b.rider_id is null,
         coalesce(b.rider_id = (select auth.uid()), false)
  from public.bookings b
  join public.schedule_days sd on sd.id = b.schedule_day_id
  left join public.profiles p on p.id = b.rider_id
  left join public.horses h on h.id = b.horse_id
  where b.instructor_id = private.current_instructor_id()
    and b.status = 'active'
    and sd.day >= p_from
  order by sd.day, b.hour, p.full_name;
$$;

comment on function public.get_my_slot_bookings(date) is
  'Aktywne zapisy na sloty zalogowanego instruktora od p_from: zapis, dzien, godzina, imie i nazwisko jezdzca (NULL - bez nazwiska albo zanonimizowany, wtedy anonymised), przydzielony kon (NULL - bez konia), own - zapis wlasnego konta zlozony przed powiazaniem (konia przydziela mu wlasciciel, #165, #168). Instruktor z private.current_instructor_id(): konto bez powiazania i instruktor zdezaktywowany dostaja zero wierszy (#72, #81).';

revoke execute on function public.get_my_slot_bookings(date) from public, anon;
grant execute on function public.get_my_slot_bookings(date) to authenticated;
