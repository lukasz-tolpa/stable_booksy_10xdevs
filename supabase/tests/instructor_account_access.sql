-- Dowod kont instruktorow (#72, #168, ADR-0004, ADR-0007, GLOSSARY "Konto", "Instruktor", "Wlasciciel").
--
-- Instruktor z kontem, ktory nie jest wlascicielem, ma konto osoby (profiles.role = 'rider', #168) powiazane
-- z instruktorem. Gwarancje w bazie, nie w aplikacji:
--   * takie konto czyta katalog osrodkow jak kazdy jezdziec (osrodki, grafik, sloty, konie, instruktorzy -
--     takze innych instruktorow i innych osrodkow), a dane o zapisach nadal tylko dla swoich slotow: aktywne
--     zapisy na nie i liczbe czekajacych; cudzych zapisow ani profili jezdzcow nie czyta,
--   * imie i nazwisko jezdzca oraz przydzielonego konia czyta przez
--     public.get_my_slot_bookings - ograniczona do jego slotow, bez poluzowania RLS na profiles;
--     imie jezdzca widzi wylacznie instruktor slotu i wlasciciel,
--   * niczego w osrodku nie zmienia (odmowa albo 0 wierszy), a na jazdy zapisuje sie jak kazdy jezdziec:
--     u innego instruktora w swoim osrodku i w innym osrodku; tylko na slot swojego instruktora nie
--     (SB087, #165),
--   * dezaktywacja instruktora przez wlasciciela odcina mu to, co instruktorskie - zapisy na slotach,
--     jezdzcow, liczbe czekajacych (kontekst private.current_instructor_id() pusty) - a katalog zostaje jak
--     u kazdego konta osoby i konto dalej zapisuje sie na jazdy; swojego instruktora widzi z active = false
--     i z nazwa osrodka, bez jego wlasciciela (zdanie na Starcie, #170); ponowna aktywacja przywraca odczyt
--     bez nowego zaproszenia (#73),
--   * jezdziec i wlasciciel czytaja jak dotad - poza powiazaniem instruktora z kontem
--     (`instructors.account_id`), ktorego z aplikacji nie czyta wprost nikt: konto zna swojego
--     instruktora przez public.my_instructor(), wlasciciel - konta instruktorow swojego osrodka
--     przez public.list_instructor_accounts().
--
-- Persony: Joanna Wrona (99999999..., konto osoby z seeda, Stadnina Pod Dębem), tymczasowe konto
-- Karola Jasnego (88888888..., tylko w transakcji), wlasciciele 1111.../2222..., jezdzcy
-- 3333.../4444.... Kazda persona we wlasnej transakcji z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructor_account_access.sql

\set ON_ERROR_STOP on

-- Wspolne przygotowanie (jako postgres, wolane na poczatku kazdej transakcji): Karol pracuje
-- jutro z 1 miejscem o 14 (wolne) i o 15, gdzie ma zapis Piotra; Piotr ma tez odwolany zapis u Joanny
-- o 13; zapis Anny u Joanny o 11 dostaje Belle. Suma limitow o 14 i 15: Joanna 1 + Karol 1 = 2 konie.
-- Funkcja w pg_temp zyje tylko w tej sesji psql.
create function pg_temp.instructor_setup() returns void
language plpgsql
as $$
declare
  v_stable bigint;
  v_stable_b bigint;
  v_day bigint;
  v_day_b bigint;
  v_joanna bigint;
  v_karol bigint;
  v_tomasz bigint;
  v_bella bigint;
  v_kasztan bigint;
begin
  select id into v_stable from public.stables where name = 'Stadnina Pod Dębem';
  select id into v_stable_b from public.stables where name = 'Stajnia Nad Rzeką';
  select id into v_day from public.schedule_days where stable_id = v_stable and day = current_date + 1;
  select id into v_day_b from public.schedule_days where stable_id = v_stable_b and day = current_date + 1;
  select id into v_joanna from public.instructors where stable_id = v_stable and name = 'Joanna Wrona';
  select id into v_karol from public.instructors where stable_id = v_stable and name = 'Karol Jasny';
  select id into v_tomasz from public.instructors where stable_id = v_stable_b and name = 'Tomasz Lis';
  select id into v_bella from public.horses where stable_id = v_stable and name = 'Bella';
  select id into v_kasztan from public.horses where stable_id = v_stable and name = 'Kasztan';
  if v_day is null or not exists (
    select 1 from public.instructors where id = v_joanna and account_id = '99999999-9999-9999-9999-999999999999'
  ) then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;
  if (select role from public.profiles where id = '99999999-9999-9999-9999-999999999999') is distinct from 'rider' then
    raise exception 'Konto Joanny Wrony z seeda nie jest kontem osoby (profiles.role <> rider)';
  end if;

  insert into public.schedule_day_instructors (schedule_day_id, instructor_id, stable_id)
  values (v_day, v_karol, v_stable);
  insert into public.schedule_slots (schedule_day_id, instructor_id, hour, seats)
  select v_day, v_karol, h, case when h >= 14 then 1 else 0 end from generate_series(10, 15) h;

  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (v_day, v_karol, 15, '44444444-4444-4444-4444-444444444444', 'active');
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status, cancelled_at, cancelled_by)
  values (v_day, v_joanna, 13, '44444444-4444-4444-4444-444444444444', 'cancelled', now(), 'rider');
  update public.bookings set horse_id = v_bella
   where schedule_day_id = v_day and instructor_id = v_joanna and hour = 11 and status = 'active';

  perform set_config('app.stable_a', v_stable::text, true);
  perform set_config('app.stable_b', v_stable_b::text, true);
  perform set_config('app.day_a', v_day::text, true);
  perform set_config('app.day_b', v_day_b::text, true);
  perform set_config('app.joanna', v_joanna::text, true);
  perform set_config('app.karol', v_karol::text, true);
  perform set_config('app.tomasz', v_tomasz::text, true);
  perform set_config('app.bella', v_bella::text, true);
  perform set_config('app.kasztan', v_kasztan::text, true);
end;
$$;

-- Katalog osrodkow widziany przez wolajacego: liczby wierszy tabel, ktore sklada strona osrodka.
create function pg_temp.catalogue() returns jsonb
language sql
as $$
  select jsonb_build_object(
    'stables', (select count(*) from public.stables),
    'places', (select count(*) from public.places),
    'horses', (select count(*) from public.horses),
    'instructors', (select count(*) from public.instructors),
    'schedule_days', (select count(*) from public.schedule_days),
    'schedule_day_horses', (select count(*) from public.schedule_day_horses),
    'schedule_day_instructors', (select count(*) from public.schedule_day_instructors),
    'schedule_slots', (select count(*) from public.schedule_slots)
  );
$$;

\echo '=== Konto osoby powiazane z instruktorem: katalog osrodkow jak jezdziec, dane o zapisach tylko dla swoich slotow ==='

begin;
do $$ begin perform pg_temp.instructor_setup(); end $$;

-- Wzorzec: katalog, ktory czyta jezdziec bez powiazania z instruktorem (Anna).
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$ begin perform set_config('app.rider_catalogue', pg_temp.catalogue()::text, true); end $$;

set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v int;
  v_foreign int;
  v_name text;
  v_horse text;
  v_hour int;
  v_day date;
  r record;
  v_rider_catalogue jsonb := current_setting('app.rider_catalogue')::jsonb;
  v_joanna bigint := current_setting('app.joanna')::bigint;
  v_karol bigint := current_setting('app.karol')::bigint;
  v_stable_a bigint := current_setting('app.stable_a')::bigint;
  v_stable_b bigint := current_setting('app.stable_b')::bigint;
begin
  if pg_temp.catalogue() is distinct from v_rider_catalogue then
    raise exception 'FAIL: konto osoby z powiazaniem czyta katalog %, a jezdziec %', pg_temp.catalogue(), v_rider_catalogue;
  end if;
  raise notice 'PASS: konto osoby powiazane z instruktorem czyta katalog osrodkow dokladnie jak jezdziec';

  -- Katalog to nie tylko wlasne sloty: sloty innego instruktora swojego osrodka, grafik i konie innego osrodka.
  select count(*) into v from public.schedule_slots where instructor_id = v_karol;
  select count(*) into v_foreign
  from public.schedule_slots s join public.instructors i on i.id = s.instructor_id
  where i.stable_id = v_stable_b;
  if v = 0 or v_foreign = 0 then
    raise exception 'FAIL: instruktorka czyta % slotow Karola i % slotow innego osrodka', v, v_foreign;
  end if;
  select count(*) into v from public.stables where id in (v_stable_a, v_stable_b);
  select count(*) into v_foreign from public.horses where stable_id = v_stable_b;
  if v <> 2 or v_foreign = 0 then
    raise exception 'FAIL: instruktorka czyta % z 2 osrodkow i % koni innego osrodka', v, v_foreign;
  end if;
  raise notice 'PASS: w katalogu sa sloty innych instruktorow oraz grafik i konie innego osrodka';

  select count(*) into v from public.bookings;
  select count(*) into v_foreign from public.bookings where status = 'active' and instructor_id = v_joanna and hour = 11;
  if v <> 1 or v_foreign <> 1 then
    raise exception 'FAIL: instruktorka widzi % zapisow zamiast 1 aktywnego na swoj slot', v;
  end if;
  raise notice 'PASS: instruktorka czyta aktywny zapis na swoj slot; zapisu u innego instruktora ani odwolanego nie';

  select count(*) into v from public.get_my_slot_bookings(current_date);
  select rider_name, horse_name, hour, day into v_name, v_horse, v_hour, v_day
  from public.get_my_slot_bookings(current_date);
  if v <> 1 or v_name is distinct from 'Anna Kowalska' or v_horse is distinct from 'Bella'
     or v_hour <> 11 or v_day <> current_date + 1 then
    raise exception 'FAIL: get_my_slot_bookings zwraca % wierszy (%, %, % %)', v, v_name, v_horse, v_day, v_hour;
  end if;
  raise notice 'PASS: imie i nazwisko jezdzca oraz kon przez get_my_slot_bookings (Anna Kowalska, Bella, 11:00)';

  select count(*) into v from public.get_my_slot_bookings(current_date + 2);
  if v <> 0 then
    raise exception 'FAIL: get_my_slot_bookings od pojutrza zwraca % wierszy', v;
  end if;
  raise notice 'PASS: get_my_slot_bookings pomija dni przed podana data';

  select count(*) into v from public.profiles where id <> '99999999-9999-9999-9999-999999999999';
  if v <> 0 then
    raise exception 'FAIL: instruktorka czyta % cudzych profili - RLS na profiles poluzowany', v;
  end if;
  raise notice 'PASS: profile jezdzcow niedostepne wprost (tylko przez funkcje)';

  -- Zajetosc: liczbe czekajacych widzi na swoich slotach (wiersz kazdego z nich, #128); cudzy slot czyta jak
  -- jezdziec - tylko zajete miejsca (Karol o 15, zapis Piotra), bez liczby czekajacych i bez wiersza wolnego slotu.
  select count(*) filter (where instructor_id = v_joanna and waiting is not null) as own_with_waiting,
         count(*) filter (where instructor_id = v_joanna and taken > 0) as own_taken,
         count(*) filter (where instructor_id <> v_joanna) as foreign_rows,
         count(*) filter (where instructor_id = v_karol and hour = 15 and taken = 1 and waiting is null) as karol_15
    into r
  from public.get_slot_occupancy(v_stable_a, current_date + 1);
  if r.own_with_waiting <> 6 or r.own_taken <> 1 or r.foreign_rows <> 1 or r.karol_15 <> 1 then
    raise exception 'FAIL: zajetosc osrodka dla instruktorki: %', row_to_json(r);
  end if;
  select count(*) as n, count(*) filter (where hour = 10 and taken = 1 and waiting is null) as tomasz_10 into r
  from public.get_slot_occupancy(v_stable_b, current_date + 1);
  if r.n <> 1 or r.tomasz_10 <> 1 then
    raise exception 'FAIL: zajetosc innego osrodka dla instruktorki: %', row_to_json(r);
  end if;
  raise notice 'PASS: liczba czekajacych tylko na swoich slotach; cudze sloty - same zajete miejsca, jak u jezdzca';
end $$;

rollback;

\echo '=== Konto osoby powiazane z instruktorem: niczego w osrodku nie zmienia, a na jazdy zapisuje sie jak jezdziec ==='

begin;
do $$ begin perform pg_temp.instructor_setup(); end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v int;
  v_status text;
  v_horse text;
  v_stable_a bigint := current_setting('app.stable_a')::bigint;
  v_day_a bigint := current_setting('app.day_a')::bigint;
  v_joanna bigint := current_setting('app.joanna')::bigint;
  v_karol bigint := current_setting('app.karol')::bigint;
  v_bella bigint := current_setting('app.bella')::bigint;
  v_kasztan bigint := current_setting('app.kasztan')::bigint;
begin
  begin
    perform public.save_schedule_day(current_date + 1, 10, 16, array[v_bella, v_kasztan], array[v_joanna], '[]'::jsonb);
    raise exception 'FAIL: instruktorka zapisala grafik dnia';
  exception when insufficient_privilege then
    raise notice 'PASS: grafik dnia przez save_schedule_day odrzucony (42501)';
  end;

  begin
    update public.schedule_slots set seats = 2 where instructor_id = v_joanna;
    raise exception 'FAIL: instruktorka zmienila swoj limit miejsc';
  exception when insufficient_privilege then
    raise notice 'PASS: bezposrednia zmiana limitu miejsc odrzucona (42501)';
  end;

  begin
    insert into public.horses (stable_id, name) values (v_stable_a, 'Podstawiony');
    raise exception 'FAIL: instruktorka dodala konia';
  exception when insufficient_privilege then
    raise notice 'PASS: dodanie konia odrzucone (42501)';
  end;

  update public.horses set active = false where id = v_bella;
  get diagnostics v = row_count;
  if v <> 0 then
    raise exception 'FAIL: instruktorka zmienila % koni', v;
  end if;
  delete from public.horses where id = v_bella;
  get diagnostics v = row_count;
  if v <> 0 then
    raise exception 'FAIL: instruktorka usunela % koni', v;
  end if;
  raise notice 'PASS: zmiana i usuniecie konia dotknely 0 wierszy';

  begin
    insert into public.instructors (stable_id, name) values (v_stable_a, 'Podstawiony');
    raise exception 'FAIL: instruktorka dodala instruktora';
  exception when insufficient_privilege then
    raise notice 'PASS: dodanie instruktora odrzucone (42501)';
  end;

  update public.instructors set active = false where id in (v_karol, v_joanna);
  get diagnostics v = row_count;
  if v <> 0 then
    raise exception 'FAIL: instruktorka zmienila stan % instruktorow', v;
  end if;
  raise notice 'PASS: (de)aktywacja instruktorow - takze siebie - dotknela 0 wierszy';

  update public.bookings set horse_id = v_kasztan where instructor_id = v_joanna and hour = 11;
  get diagnostics v = row_count;
  if v <> 0 then
    raise exception 'FAIL: instruktorka zmienila przydzial konia w % zapisach', v;
  end if;

  update public.bookings
     set status = 'cancelled', cancelled_at = now(), cancelled_by = 'stable'
   where instructor_id = v_joanna and hour = 11;
  get diagnostics v = row_count;
  if v <> 0 then
    raise exception 'FAIL: instruktorka odwolala % zapisow', v;
  end if;

  select horse_name into v_horse from public.get_my_slot_bookings(current_date) where hour = 11;
  select status into v_status from public.bookings where instructor_id = v_joanna and hour = 11;
  if v_horse is distinct from 'Bella' or v_status is distinct from 'active' then
    raise exception 'FAIL: po probach zapis ma status % i konia %', v_status, v_horse;
  end if;
  raise notice 'PASS: przydzial konia i odwolanie zapisu dotknely 0 wierszy; zapis nietkniety';

  update public.stables set name = 'Przejeta' where id = v_stable_a;
  get diagnostics v = row_count;
  if v <> 0 then
    raise exception 'FAIL: instruktorka zmienila dane osrodka';
  end if;
  raise notice 'PASS: zmiana danych osrodka dotknela 0 wierszy';

  -- Slot swojego instruktora (Joanna o 12, wolny): jedyny, na ktory konto sie nie zapisze (#165).
  begin
    insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
    values (v_day_a, v_joanna, 12, '99999999-9999-9999-9999-999999999999');
    raise exception 'FAIL: konto instruktorki zapisalo sie na swoj slot';
  exception when sqlstate 'SB087' then
    raise notice 'PASS: konto instruktorki nie zapisuje sie na swoj slot (SB087)';
  end;

  -- Do #168 konto instruktora nie zapisywalo sie na zadna jazde (brama roli, 42501). Konto osoby zapisuje sie
  -- jak kazdy jezdziec: u innego instruktora w swoim osrodku (Karol Jasny o 14) i w innym osrodku (Tomasz Lis
  -- o 11, Stajnia Nad Rzeką) - oba sloty wolne, zapis czeka na przyjecie.
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
  values (v_day_a, v_karol, 14, '99999999-9999-9999-9999-999999999999');
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: instruktorka nie zapisala sie u innego instruktora swojego osrodka (% wierszy)', v;
  end if;
  raise notice 'PASS: instruktorka zapisuje sie na slot innego instruktora w swoim osrodku (Karol Jasny, 14:00)';

  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
  values (current_setting('app.day_b')::bigint, current_setting('app.tomasz')::bigint, 11,
          '99999999-9999-9999-9999-999999999999');
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: instruktorka nie zapisala sie w innym osrodku (% wierszy)', v;
  end if;
  raise notice 'PASS: instruktorka zapisuje sie na slot w innym osrodku (Tomasz Lis, 11:00)';

  select count(*) into v from public.bookings
  where rider_id = '99999999-9999-9999-9999-999999999999' and status = 'pending'
    and ((instructor_id = v_karol and hour = 14)
      or (instructor_id = current_setting('app.tomasz')::bigint and hour = 11));
  if v <> 2 then
    raise exception 'FAIL: instruktorka czyta % swoich zapisow oczekujacych zamiast 2', v;
  end if;
  raise notice 'PASS: oba zapisy czekaja na przyjecie i konto je czyta jako swoje';
end $$;

reset role;

do $$
declare
  v int;
begin
  select count(*) into v from public.bookings
  where rider_id = '99999999-9999-9999-9999-999999999999' and status = 'pending' and cancelled_at is null;
  if v <> 2 then
    raise exception 'FAIL: w bazie konto instruktorki ma % zapisow oczekujacych zamiast 2', v;
  end if;
  raise notice 'PASS: w bazie - dwa zapisy oczekujace konta instruktorki, zadnego na jej wlasny slot';
end $$;

rollback;

\echo '=== Imie jezdzca widzi tylko instruktor slotu i wlasciciel ==='

begin;
do $$ begin perform pg_temp.instructor_setup(); end $$;

-- Karol dostaje konto osoby na czas transakcji - drugi instruktor z kontem w tym samym osrodku.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '88888888-8888-8888-8888-888888888888', 'authenticated',
        'authenticated', 'karol.jasny@example.com', '{"role":"rider","full_name":"Karol Jasny"}', now(), now());
update public.instructors set account_id = '88888888-8888-8888-8888-888888888888'
 where id = current_setting('app.karol')::bigint;

set local role authenticated;
set local request.jwt.claims = '{"sub":"88888888-8888-8888-8888-888888888888","role":"authenticated"}';

do $$
declare
  v int;
  v_name text;
begin
  select count(*) into v from public.get_my_slot_bookings(current_date);
  select rider_name into v_name from public.get_my_slot_bookings(current_date);
  if v <> 1 or v_name is distinct from 'Piotr Nowak' then
    raise exception 'FAIL: drugi instruktor dostaje % zapisow (%), a ma tylko Piotra', v, v_name;
  end if;

  select count(*) into v from public.profiles where full_name = 'Anna Kowalska';
  if v <> 0 then
    raise exception 'FAIL: drugi instruktor osrodka czyta profil jezdzczyni z cudzego slotu';
  end if;

  select count(*) into v from public.bookings where rider_id = '33333333-3333-3333-3333-333333333333';
  if v <> 0 then
    raise exception 'FAIL: drugi instruktor czyta zapis na slot Joanny';
  end if;
  raise notice 'PASS: drugi instruktor osrodka nie widzi jezdzcow ze slotow Joanny';
end $$;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v int;
begin
  select count(*) into v from public.profiles where full_name in ('Anna Kowalska', 'Piotr Nowak');
  if v <> 2 then
    raise exception 'FAIL: wlasciciel widzi % z 2 jezdzcow swojego osrodka', v;
  end if;

  select count(*) into v from public.bookings where status = 'active';
  if v <> 2 then
    raise exception 'FAIL: wlasciciel widzi % z 2 aktywnych zapisow osrodka', v;
  end if;

  select count(*) into v from public.schedule_slots
  where instructor_id = current_setting('app.karol')::bigint and schedule_day_id = current_setting('app.day_a')::bigint;
  if v <> 6 then
    raise exception 'FAIL: wlasciciel widzi % z 6 jutrzejszych slotow Karola', v;
  end if;
  raise notice 'PASS: wlasciciel widzi jezdzcow, zapisy i sloty wszystkich swoich instruktorow';
end $$;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  v int;
begin
  select count(*) into v from public.profiles where full_name = 'Anna Kowalska';
  if v <> 0 then
    raise exception 'FAIL: wlascicielka cudzego osrodka czyta profil Anny';
  end if;
  -- Ewa Rzecka nie ma slotow w dniach Pod Dębem ani jutro; jej slot treningowy za piec dni (seed #173) jest poza
  -- tym dowodem.
  select count(*) into v from public.get_my_slot_bookings(current_date) where day < current_date + 5;
  if v <> 0 then
    raise exception 'FAIL: wlascicielka bez slotow dostaje % zapisow z get_my_slot_bookings', v;
  end if;
  raise notice 'PASS: wlascicielka cudzego osrodka nie widzi jezdzcow Pod Dębem';
end $$;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  v int;
begin
  select count(*) into v from public.get_my_slot_bookings(current_date);
  if v <> 0 then
    raise exception 'FAIL: jezdziec dostaje % zapisow z get_my_slot_bookings', v;
  end if;

  -- Katalog bez zmian: jezdziec czyta sloty, konie i dni wszystkich osrodkow. Jutro: Joanna 6, Karol 6
  -- (przygotowanie), Tomasz 5; plus 2 sloty treningowe wlasciciela Pod Dębem pojutrze (seed #115), 4 sloty
  -- dnia za cztery dni (seed #168: Karol i Joanna, godziny 8 i 9), 4 sloty treningowe dnia za piec dni
  -- (seed #169: Karol i Joanna, godziny 16 i 17) i slot treningowy Ewy Rzeckiej Nad Rzeką za piec dni
  -- (seed #173, zapis Wiktora Sowy).
  select count(*) into v from public.schedule_slots;
  if v <> 6 + 6 + 5 + 2 + 4 + 4 + 1 then
    raise exception 'FAIL: jezdziec widzi % slotow zamiast wszystkich 28', v;
  end if;
  -- 5 koni osrodka, kon pensjonatowy Hrabia (#114) i Wicher Nad Rzeką (seed #173) - katalog widzi konia,
  -- nie jego wlasciciela.
  select count(*) into v from public.horses;
  if v <> 7 then
    raise exception 'FAIL: jezdziec widzi % z 7 koni', v;
  end if;
  select count(*) into v from public.stables;
  if v < 2 then
    raise exception 'FAIL: jezdziec widzi % osrodkow', v;
  end if;
  raise notice 'PASS: jezdziec nie czyta przez funkcje instruktora, a katalog czyta jak dotad';
end $$;

rollback;

\echo '=== Dezaktywacja instruktora z kontem przez wlasciciela odcina mu to, co instruktorskie; ponowna aktywacja to przywraca ==='

-- Ten sam UPDATE, ktory wysyla strona Instruktorzy, jako wlasciciel przez RLS - nie jako postgres.
-- Bez osobnej logiki: kontekst private.current_instructor_id()/current_stable_id() zdezaktywowanego
-- jest pusty, wiec polityki i funkcje odczytu instruktora daja mu 0 wierszy (#73). Konto zostaje kontem osoby:
-- katalog osrodkow czyta dalej jak kazdy jezdziec (#168) i dalej zapisuje sie na jazdy (#170). Odmowe
-- dezaktywacji samego wlasciciela (SB012) dowodzi stable_owner_account.sql; to, ze uprawnienie do ukladania
-- grafiku po ponownej aktywacji nie wraca - schedule_permission.sql; skasowane powiadomienia - notification_spaces.sql.

begin;
do $$ begin perform pg_temp.instructor_setup(); end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v int;
begin
  update public.instructors set active = false
   where id = current_setting('app.joanna')::bigint and stable_id = current_setting('app.stable_a')::bigint;
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: wlasciciel nie zdezaktywowal instruktorki z kontem (% wierszy)', v;
  end if;
  raise notice 'PASS: wlasciciel dezaktywuje instruktorke z kontem';
end $$;

-- Wzorzec katalogu: jezdziec bez powiazania (Anna), juz po dezaktywacji.
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$ begin perform set_config('app.rider_catalogue', pg_temp.catalogue()::text, true); end $$;

set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v_bookings int;
  v_named int;
  v_pending int;
  v_waiting int;
  v_rows int;
  v_row jsonb;
  v_status text;
begin
  select count(*) into v_bookings from public.bookings;
  select count(*) into v_named from public.get_my_slot_bookings(current_date);
  select count(*) into v_pending from public.get_pending_bookings();
  select count(*) filter (where waiting is not null) into v_waiting
  from public.get_slot_occupancy(current_setting('app.stable_a')::bigint, current_date + 1);
  if v_bookings + v_named + v_pending + v_waiting <> 0 then
    raise exception 'FAIL: zdezaktywowana instruktorka czyta zapisy %, jezdzcow %, zapisy do przyjecia %, czekajacych na % slotach',
      v_bookings, v_named, v_pending, v_waiting;
  end if;
  raise notice 'PASS: zdezaktywowana instruktorka nie czyta zapisow na slotach, jezdzcow, zapisow do przyjecia ani liczby czekajacych';

  if pg_temp.catalogue() is distinct from current_setting('app.rider_catalogue')::jsonb then
    raise exception 'FAIL: zdezaktywowana instruktorka czyta katalog %, a jezdziec %',
      pg_temp.catalogue(), current_setting('app.rider_catalogue');
  end if;
  raise notice 'PASS: katalog osrodkow czyta dalej jak kazdy jezdziec (konto zostaje kontem osoby)';

  -- Swojego instruktora widzi dalej (public.my_instructor): po nim aplikacja rozpoznaje, ze konto stracilo
  -- przestrzen „Uczę”, i z jego nazw sklada zdanie na Starcie (#170) - nazwa instruktora i nazwa osrodka.
  -- Nic wiecej z osrodka: wlasciciela przy nim nie ma.
  select count(*) into v_rows from public.my_instructor();
  select to_jsonb(m) - 'id' into v_row from public.my_instructor() m;
  if v_rows <> 1 or v_row is distinct from jsonb_build_object('name', 'Joanna Wrona', 'active', false,
       'stable_name', 'Stadnina Pod Dębem', 'stable_owner_id', null, 'arranges_schedule', false) then
    raise exception 'FAIL: my_instructor zdezaktywowanej instruktorki: % wierszy, %', v_rows, v_row;
  end if;
  raise notice 'PASS: zdezaktywowana instruktorka widzi swojego instruktora z active=false i nazwa osrodka, bez jego wlasciciela';

  -- Konto dziala dalej do jazd (#170): zapisuje sie u innego instruktora jak kazdy jezdziec - Karol o 14 ma
  -- wolne miejsce (przygotowanie). Zapis czeka na przyjecie i jest jedynym, jaki konto czyta: wlasnym.
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
  values (current_setting('app.day_a')::bigint, current_setting('app.karol')::bigint, 14, (select auth.uid()));
  get diagnostics v_rows = row_count;
  select count(*), min(status) into v_bookings, v_status
  from public.bookings
  where rider_id = (select auth.uid()) and instructor_id = current_setting('app.karol')::bigint and hour = 14;
  if v_rows <> 1 or v_bookings <> 1 or v_status is distinct from 'pending'
     or (select count(*) from public.bookings) <> 1 then
    raise exception 'FAIL: zdezaktywowana instruktorka nie zapisala sie na jazde (wstawione %, jej zapisy u Karola o 14: %, status %)',
      v_rows, v_bookings, v_status;
  end if;
  raise notice 'PASS: zdezaktywowana instruktorka zapisuje sie na jazde u innego instruktora (zapis oczekujacy)';
end $$;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v int;
begin
  update public.instructors set active = true
   where id = current_setting('app.joanna')::bigint and stable_id = current_setting('app.stable_a')::bigint;
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: wlasciciel nie aktywowal ponownie instruktorki (% wierszy)', v;
  end if;
  raise notice 'PASS: wlasciciel aktywuje instruktorke ponownie';
end $$;

set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v_slots int;
  v_bookings int;
  v_name text;
  v_named int;
  v_stables int;
  v_joanna bigint := current_setting('app.joanna')::bigint;
begin
  -- Sloty i osrodek konto czytalo caly czas (katalog); wraca to, co instruktorskie: zapisy na jej slotach,
  -- jezdzcy, liczba czekajacych na kazdym z 6 jutrzejszych slotow i wlasciciel osrodka przy jej instruktorze
  -- (nazwe osrodka miala takze jako nieaktywna, #170).
  select count(*) filter (where waiting is not null) into v_slots
  from public.get_slot_occupancy(current_setting('app.stable_a')::bigint, current_date + 1)
  where instructor_id = v_joanna;
  select count(*) into v_bookings from public.bookings
   where status = 'active' and instructor_id = v_joanna and hour = 11;
  select count(*), min(rider_name) into v_named, v_name from public.get_my_slot_bookings(current_date);
  select count(*) into v_stables from public.my_instructor()
   where active and stable_name = 'Stadnina Pod Dębem'
     and stable_owner_id = '11111111-1111-1111-1111-111111111111';
  if v_slots <> 6 or v_bookings <> 1 or v_named <> 1 or v_name is distinct from 'Anna Kowalska' or v_stables <> 1 then
    raise exception 'FAIL: po ponownej aktywacji sloty z liczba czekajacych %, zapisy %, jezdzcy % (%), osrodek %',
      v_slots, v_bookings, v_named, v_name, v_stables;
  end if;
  raise notice 'PASS: ponowna aktywacja przywraca odczyt zapisow, jezdzcow, liczby czekajacych i osrodka bez nowego zaproszenia';
end $$;

rollback;

\echo '=== Powiazanie instruktora z kontem: jezdziec i cudzy osrodek go nie czytaja ==='

-- `instructors.account_id` zdradza, ktory instruktor ma konto, i UUID jego profilu. Katalog
-- (nazwa instruktora przy slocie) zostaje otwarty, sama kolumna - nie, takze dla anonima.
-- Aplikacja dostaje tylko to, czego potrzebuje: konto - swojego instruktora (my_instructor),
-- wlasciciel - ktory instruktor jego osrodka ma konto i ktory jest nim samym (list_instructor_accounts).

begin;

-- Wspolny zestaw odmow dla jezdzca i wlasciciela innego osrodka.
create function pg_temp.assert_no_account_ids(p_who text) returns void
language plpgsql
as $$
declare
  v int;
begin
  select count(*) into v
  from public.instructors i join public.stables s on s.id = i.stable_id
  where s.name = 'Stadnina Pod Dębem' and i.name = 'Joanna Wrona';
  if v <> 1 then
    raise exception 'FAIL: % nie czyta instruktora w katalogu (% wierszy)', p_who, v;
  end if;

  begin
    perform account_id from public.instructors;
    raise exception 'FAIL: % czyta instructors.account_id', p_who;
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.instructors where account_id is not null;
    raise exception 'FAIL: % filtruje instruktorow po account_id', p_who;
  exception when insufficient_privilege then null;
  end;
  begin
    perform to_jsonb(i) from public.instructors i;
    raise exception 'FAIL: % czyta caly wiersz instruktora', p_who;
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS: % czyta instruktora w katalogu, ale nie account_id (42501, takze w filtrze i calym wierszu)', p_who;
end;
$$;

set local role anon;

do $$
begin
  begin
    perform account_id from public.instructors;
    raise exception 'FAIL: anonim czyta instructors.account_id';
  exception when insufficient_privilege then
    raise notice 'PASS: anonim nie czyta instructors.account_id (42501)';
  end;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  v int;
begin
  perform pg_temp.assert_no_account_ids('jezdziec');

  begin
    perform public.list_instructor_accounts();
    raise exception 'FAIL: jezdziec czyta konta instruktorow';
  exception when insufficient_privilege then
    raise notice 'PASS: jezdziec nie czyta kont instruktorow (list_instructor_accounts, 42501)';
  end;

  select count(*) into v from public.my_instructor();
  if v <> 0 then
    raise exception 'FAIL: jezdziec ma % instruktorow powiazanych z kontem', v;
  end if;
  raise notice 'PASS: my_instructor jezdzca - zero wierszy';
end $$;

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  v_names text[];
begin
  perform pg_temp.assert_no_account_ids('wlasciciel innego osrodka');

  select array_agg(i.name || ':' || a.owner order by i.name) into v_names
  from public.list_instructor_accounts() a join public.instructors i on i.id = a.instructor_id;
  -- Wiktor Sowa: instruktor z kontem osoby Nad Rzeką (seed #173).
  if v_names is distinct from array['Ewa Rzecka:true', 'Wiktor Sowa:false'] then
    raise exception 'FAIL: wlasciciel Stajni Nad Rzeką widzi konta instruktorow %', v_names;
  end if;
  raise notice 'PASS: wlasciciel widzi konta wylacznie instruktorow swojego osrodka (tu siebie i Wiktora)';
end $$;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_names text[];
  v_row jsonb;
begin
  -- Strona Instruktorzy: kto ma konto i kto jest wlascicielem - bez UUID kont.
  select array_agg(i.name || ':' || a.owner order by i.name) into v_names
  from public.list_instructor_accounts() a join public.instructors i on i.id = a.instructor_id;
  if v_names is distinct from array['Joanna Wrona:false', 'Marek Dębowski:true'] then
    raise exception 'FAIL: wlasciciel Stadniny Pod Dębem widzi konta instruktorow %', v_names;
  end if;
  raise notice 'PASS: wlasciciel widzi, ktorzy instruktorzy jego osrodka maja konto i ktory z nich to on';

  select to_jsonb(m) - 'id' into v_row from public.my_instructor() m;
  if v_row is distinct from jsonb_build_object('name', 'Marek Dębowski', 'active', true,
       'stable_name', 'Stadnina Pod Dębem', 'stable_owner_id', '11111111-1111-1111-1111-111111111111',
       'arranges_schedule', false) then
    raise exception 'FAIL: my_instructor wlasciciela to %', v_row;
  end if;
  raise notice 'PASS: my_instructor wlasciciela - jego instruktor i osrodek, ktorego jest wlascicielem';
end $$;

set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v_row jsonb;
begin
  select to_jsonb(m) - 'id' into v_row from public.my_instructor() m;
  if v_row is distinct from jsonb_build_object('name', 'Joanna Wrona', 'active', true,
       'stable_name', 'Stadnina Pod Dębem', 'stable_owner_id', '11111111-1111-1111-1111-111111111111',
       'arranges_schedule', false) then
    raise exception 'FAIL: my_instructor instruktorki to %', v_row;
  end if;
  raise notice 'PASS: my_instructor instruktorki - jej instruktor i osrodek';

  begin
    perform public.list_instructor_accounts();
    raise exception 'FAIL: instruktorka bez praw wlasciciela czyta konta instruktorow';
  exception when insufficient_privilege then
    raise notice 'PASS: instruktorka bez praw wlasciciela nie czyta kont instruktorow (42501)';
  end;
end $$;

rollback;
