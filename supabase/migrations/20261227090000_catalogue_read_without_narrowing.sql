-- #175 Sprzatanie po rodzajach kont (spec #162, ADR-0007, GLOSSARY „Konto”, „Instruktor”, „Przestrzen”)
--
-- Od #168 instruktor, ktory nie jest wlascicielem, ma konto osoby (profiles.role = 'rider'), a nowego konta rodzaju
-- `instructor` powiazanego z cudzym instruktorem nie da sie zrobic: konto z zaproszenia jest kontem osoby
-- (handle_new_user), konto do prowadzenia osrodka zaproszenia nie przyjmie (SB092, #171), a create_stable wiaze
-- je z instruktorem-wlascicielem. Katalog osrodkow czyta wiec kazde konto, ktore w ogole moze cos czytac:
-- private.reads_catalogue() = konto osoby albo wlasciciel. Konto do prowadzenia osrodka przed jego zalozeniem nie
-- czyta niczego - jak dotad.
--
-- Ta migracja usuwa martwy, zawezony odczyt katalogu dla konta rodzaju `instructor`, ktore nie jest wlascicielem
-- (#72: swoje sloty, dni ze swoim slotem, swoj osrodek; #79: z uprawnieniem - caly swoj osrodek). Zadne konto do
-- niego nie trafia, wiec zachowanie sie nie zmienia:
--   * polityki SELECT katalogu (osrodki, konie, konie dnia, instruktorzy, instruktorzy dnia, sloty, dni grafiku)
--     to sam private.reads_catalogue(),
--   * place: konto osoby albo wlasciciel - tylko swojego osrodka (private.owned_stable_id() zamiast
--     private.current_stable_id(); u wlasciciela to ten sam osrodek, bo jego instruktor jest zawsze aktywny, SB012),
--   * public.get_slot_occupancy: sloty i zapisy dnia dla czytajacego katalog.
--
-- Ochrona danych o zapisach zostaje bez zmian: polityka bookings_select_own_or_my_stable (instruktor czyta aktywne
-- zapisy na swoich slotach), nazwiska jezdzcow tylko przez public.get_my_slot_bookings i strone osrodka,
-- liczba czekajacych (sees_waiting) - osrodek, instruktor na swoim slocie, pensjonariusz przy slocie treningowym.
--
-- Dowody bez zmiany oczekiwan: supabase/tests/instructor_account_access.sql, waiting_counts.sql, rls_isolation.sql,
-- places.sql, schedule_arranging.sql.

-- ---------------------------------------------------------------------------
-- 1. Polityki odczytu katalogu
-- ---------------------------------------------------------------------------

alter policy stables_select_authenticated on public.stables
  using ((select private.reads_catalogue()));

alter policy horses_select_authenticated on public.horses
  using ((select private.reads_catalogue()));

alter policy schedule_day_horses_select_authenticated on public.schedule_day_horses
  using ((select private.reads_catalogue()));

alter policy instructors_select_authenticated on public.instructors
  using ((select private.reads_catalogue()));

alter policy schedule_day_instructors_select_authenticated on public.schedule_day_instructors
  using ((select private.reads_catalogue()));

alter policy schedule_slots_select_authenticated on public.schedule_slots
  using ((select private.reads_catalogue()));

alter policy schedule_days_select_authenticated on public.schedule_days
  using ((select private.reads_catalogue()));

alter policy places_select_authenticated on public.places
  using (
    coalesce((select private.current_role()) = 'rider', false)
    or stable_id = (select private.owned_stable_id())
  );

comment on function private.reads_catalogue() is
  'Czy zalogowane konto czyta katalog osrodkow (osrodki, grafik, sloty, konie, instruktorzy wszystkich osrodkow): konto osoby - takze powiazane z instruktorem (#168) - albo wlasciciel. Konto do prowadzenia osrodka przed jego zalozeniem - nie. Zawezonego odczytu dla instruktora nie ma (#175): instruktor ma konto osoby.';

-- ---------------------------------------------------------------------------
-- 2. Zajetosc slotow - cialo z 20261215091000 bez zawezenia do wlasnych slotow
-- ---------------------------------------------------------------------------

create or replace function public.get_slot_occupancy(p_stable_id bigint, p_day date)
returns table (instructor_id bigint, hour smallint, taken int, waiting int)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (
    select
      coalesce(p_stable_id = private.owned_stable_id(), false)
        or coalesce(p_stable_id = private.schedule_stable_id(), false) as stable_side,
      private.current_instructor_id() as instructor_id,
      private.is_boarder_in_month((select auth.uid()), p_stable_id, date_trunc('month', p_day)::date) as boarder
  ),
  -- Sloty dnia - dla kazdego, kto czyta katalog.
  day_slots as (
    select s.instructor_id, s.hour, s.kind
    from public.schedule_slots s
    join public.schedule_days sd on sd.id = s.schedule_day_id
    where sd.stable_id = p_stable_id
      and sd.day = p_day
      and private.reads_catalogue()
  ),
  counts as (
    select b.instructor_id,
           b.hour,
           (count(*) filter (where b.status = 'active'))::int as taken,
           (count(*) filter (
             where b.status = 'pending' and not private.booking_slot_started(sd.day, b.hour)
           ))::int as pending
    from public.bookings b
    join public.schedule_days sd on sd.id = b.schedule_day_id
    where sd.stable_id = p_stable_id
      and sd.day = p_day
      and b.status in ('active', 'pending')
      and private.reads_catalogue()
    group by b.instructor_id, b.hour
  ),
  slots as (
    select coalesce(k.instructor_id, n.instructor_id) as instructor_id,
           coalesce(k.hour, n.hour) as hour,
           coalesce(n.taken, 0) as taken,
           coalesce(n.pending, 0) as pending,
           -- Jedyna regula „kto widzi liczbe czekajacych”: osrodek (wlasciciel, instruktor ukladajacy grafik),
           -- instruktor na swoim slocie, pensjonariusz w miesiacu dnia przy slocie treningowym.
           (c.stable_side
             or coalesce(k.instructor_id, n.instructor_id) is not distinct from c.instructor_id
             or (c.boarder and k.kind = 'training')) as sees_waiting
    from day_slots k
    full join counts n on n.instructor_id = k.instructor_id and n.hour = k.hour
    cross join caller c
  )
  select instructor_id, hour, taken, case when sees_waiting then pending end
  from slots
  -- Wiersz bez zapisu aktywnego tylko dla tego, kto liczbe czekajacych widzi - inaczej sam wiersz z taken = 0
  -- zdradzalby, ze ktos czeka.
  where taken > 0 or sees_waiting;
$$;

comment on function public.get_slot_occupancy(bigint, date) is
  'Zajetosc slotow (instruktor x godzina) osrodka w danym dniu: taken - zapisy aktywne, waiting - zapisy oczekujace bez wygaslych (#128, ADR 0006). Wiersze dostaje konto, ktore czyta katalog (private.reads_catalogue: konto osoby, wlasciciel). waiting widzi osrodek (wlasciciel, instruktor ukladajacy grafik), instruktor na swoim slocie i pensjonariusz przy slotach treningowych - dostaje wtedy wiersz kazdego slotu dnia, takze bez zapisow (waiting 0); inaczej waiting NULL, a wiersz ma tylko slot z zapisem aktywnym. Aplikacja pokazuje waiting tak, jak go dostala. Security definer: same liczby, bez tozsamosci jezdzcow.';
