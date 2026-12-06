-- Dowod korzystania z uprawnienia do ukladania grafiku (#79, spec #77, ADR-0004,
-- GLOSSARY "Uprawnienie do układania grafiku", "Instruktor").
--
-- Gwarancje w bazie, nie w aplikacji:
--   * instruktor z uprawnieniem zapisuje grafik dnia swojego osrodka (public.save_schedule_day)
--     na tych samych zasadach co wlasciciel - takze regula sumy limitow (SB007) i kon spoza
--     osrodka (SB003); osrodek z sesji (private.schedule_stable_id()), nie z argumentu,
--   * bez uprawnienia, po jego odebraniu przez wlasciciela, po dezaktywacji i po ponownej
--     aktywacji - odmowa 42501,
--   * instruktor z uprawnieniem czyta to, czego potrzebuje formularz grafiku: dni grafiku z
--     godzinami, konie dnia, instruktorow dnia i ich sloty, konie i instruktorow osrodka, zajetosc
--     wszystkich slotow (public.get_slot_occupancy) razem z liczba czekajacych; inny osrodek czyta
--     tylko tak, jak kazde konto osoby czyta katalog (#168) - bez liczby czekajacych,
--   * nadal nie czyta zapisow na cudze sloty ani profili jezdzcow (statystyki), nie odwoluje
--     zapisow, nie zmienia koni ani instruktorow, nie widzi zaproszen ani kont instruktorow,
--   * uklada grafik takze wtedy, gdy sam ma w nim zapisy u innych instruktorow (#168, ADR-0007): jego
--     zapis jest dla grafiku zapisem jak kazdy inny - zostaje po zapisie grafiku i tak samo broni
--     limitu przed obnizeniem (SB010).
--
-- Persony: Joanna Wrona (99999999..., konto osoby z seeda powiazane z instruktorka, Stadnina Pod Dębem)
-- z uprawnieniem nadanym jako postgres w transakcji, wlasciciel 1111..., jezdzcy 3333.../4444.... Kazdy
-- scenariusz we wlasnej transakcji z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/schedule_arranging.sql

\set ON_ERROR_STOP on

-- Wspolne przygotowanie (jako postgres): Karol pracuje jutro z 1 miejscem o 15 i ma tam zapis
-- Piotra (suma o 15: Joanna 1 + Karol 1 = 2 konie). p_grant nadaje Joannie uprawnienie.
create function pg_temp.arranging_setup(p_grant boolean) returns void
language plpgsql
as $$
declare
  v_stable bigint;
  v_stable_b bigint;
  v_day bigint;
  v_joanna bigint;
  v_karol bigint;
begin
  select id into v_stable from public.stables where name = 'Stadnina Pod Dębem';
  select id into v_stable_b from public.stables where name = 'Stajnia Nad Rzeką';
  select id into v_day from public.schedule_days where stable_id = v_stable and day = current_date + 1;
  select id into v_joanna from public.instructors where stable_id = v_stable and name = 'Joanna Wrona';
  select id into v_karol from public.instructors where stable_id = v_stable and name = 'Karol Jasny';
  if v_day is null or not exists (
    select 1 from public.instructors
    where id = v_joanna and account_id = '99999999-9999-9999-9999-999999999999' and not arranges_schedule
  ) then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;

  insert into public.schedule_day_instructors (schedule_day_id, instructor_id, stable_id)
  values (v_day, v_karol, v_stable);
  insert into public.schedule_slots (schedule_day_id, instructor_id, hour, seats)
  select v_day, v_karol, h, case when h = 15 then 1 else 0 end from generate_series(10, 15) h;
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (v_day, v_karol, 15, '44444444-4444-4444-4444-444444444444', 'active');

  if p_grant then
    update public.instructors set arranges_schedule = true where id = v_joanna;
  end if;

  perform set_config('app.stable_a', v_stable::text, true);
  perform set_config('app.stable_b', v_stable_b::text, true);
  perform set_config('app.day_a', v_day::text, true);
  perform set_config('app.joanna', v_joanna::text, true);
  perform set_config('app.karol', v_karol::text, true);
  perform set_config('app.bella', (select id::text from public.horses where stable_id = v_stable and name = 'Bella'), true);
  perform set_config('app.kasztan', (select id::text from public.horses where stable_id = v_stable and name = 'Kasztan'), true);
  perform set_config('app.grom', (select id::text from public.horses where stable_id = v_stable_b and name = 'Grom'), true);
end;
$$;

-- Zapis jutra Pod Dębem: 10-16, Bella + Kasztan, Joanna i Karol; Joanna 1 miejsce w kazdej
-- godzinie poza p_hour (tam p_seats), Karol 1 miejsce o 15. Zwraca SQLSTATE odmowy albo NULL.
create function pg_temp.save_tomorrow(p_hour int, p_seats int, p_horses bigint[] default null) returns text
language plpgsql
as $$
declare
  v_joanna bigint := current_setting('app.joanna')::bigint;
  v_karol bigint := current_setting('app.karol')::bigint;
  v_state text;
begin
  perform public.save_schedule_day(
    current_date + 1, 10, 16,
    coalesce(p_horses, array[current_setting('app.bella')::bigint, current_setting('app.kasztan')::bigint]),
    array[v_joanna, v_karol],
    (select jsonb_agg(jsonb_build_object('instructor_id', v_joanna, 'hour', h,
                                         'seats', case when h = p_hour then p_seats else 1 end))
     from generate_series(10, 15) h)
    || jsonb_build_array(jsonb_build_object('instructor_id', v_karol, 'hour', 15, 'seats', 1))
  );
  return null;
exception when others then
  get stacked diagnostics v_state = returned_sqlstate;
  return v_state;
end;
$$;

\echo '=== Instruktor z uprawnieniem: zapisuje grafik dnia ==='

begin;
do $$ begin perform pg_temp.arranging_setup(true); end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v_state text;
  v_seats int;
begin
  -- Joanna o 10 dostaje 1 miejsce wiecej: suma o 10 = 2 = liczba koni.
  v_state := pg_temp.save_tomorrow(10, 2);
  if v_state is not null then
    raise exception 'FAIL: instruktorka z uprawnieniem nie zapisala grafiku (odmowa %)', v_state;
  end if;
  select seats into v_seats from public.schedule_slots
   where schedule_day_id = current_setting('app.day_a')::bigint
     and instructor_id = current_setting('app.joanna')::bigint and hour = 10;
  if v_seats is distinct from 2 then
    raise exception 'FAIL: po zapisie limit Joanny o 10 wynosi % zamiast 2', v_seats;
  end if;
  raise notice 'PASS: instruktorka z uprawnieniem zapisuje grafik dnia swojego osrodka';

  v_state := pg_temp.save_tomorrow(15, 2);
  if v_state is distinct from 'SB007' then
    raise exception 'FAIL: suma limitow ponad liczbe koni - % zamiast SB007', coalesce(v_state, 'zapis');
  end if;
  raise notice 'PASS: ta sama regula sumy limitow co u wlasciciela (SB007)';

  v_state := pg_temp.save_tomorrow(10, 1, array[current_setting('app.grom')::bigint]);
  if v_state is distinct from 'SB003' then
    raise exception 'FAIL: kon innego osrodka - % zamiast SB003', coalesce(v_state, 'zapis');
  end if;
  raise notice 'PASS: kon innego osrodka odrzucony (SB003) - osrodek z sesji';
end $$;

rollback;

\echo '=== Instruktor z uprawnieniem: czyta to, czego potrzebuje formularz grafiku ==='

begin;
do $$ begin perform pg_temp.arranging_setup(true); end $$;

-- Konto osoby czyta tez katalog innych osrodkow (#168), dlatego odczyty nizej sa zawezone do swojego osrodka.
set local role authenticated;
set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v int;
  r record;
  v_stable_a bigint := current_setting('app.stable_a')::bigint;
  v_day_a bigint := current_setting('app.day_a')::bigint;
  v_karol bigint := current_setting('app.karol')::bigint;
begin
  select count(*) into v from public.schedule_days where stable_id = v_stable_a and day = current_date + 1
    and open_hour = 10 and close_hour = 16;
  if v <> 1 then
    raise exception 'FAIL: instruktorka nie czyta jutra swojego osrodka z godzinami';
  end if;
  raise notice 'PASS: jutrzejszy dzien grafiku swojego osrodka z godzinami';

  select count(*) into v from public.schedule_day_horses where schedule_day_id = v_day_a;
  if v <> 2 then
    raise exception 'FAIL: konie dnia - % zamiast Belli i Kasztana', v;
  end if;
  raise notice 'PASS: konie pracujace jutro (2)';

  select count(*) into v from public.horses where stable_id = v_stable_a;
  -- Bella, Kasztan, Iskra i kon pensjonatowy Hrabia (#114).
  if v <> 4 then
    raise exception 'FAIL: konie osrodka - % zamiast 4', v;
  end if;
  raise notice 'PASS: wszystkie konie swojego osrodka (4)';

  select count(*) into v from public.instructors where stable_id = v_stable_a;
  if v <> 3 then
    raise exception 'FAIL: instruktorzy - % zamiast 3', v;
  end if;
  raise notice 'PASS: wszyscy instruktorzy swojego osrodka (3)';

  -- Jutro Joanna i Karol, kazde z pelna siatka 6 godzin.
  select count(*) into v from public.schedule_day_instructors where schedule_day_id = v_day_a;
  select count(*) as n, count(*) filter (where instructor_id = v_karol) as karol into r
  from public.schedule_slots where schedule_day_id = v_day_a;
  if v <> 2 or r.n <> 12 or r.karol <> 6 then
    raise exception 'FAIL: jutro % instruktorow dnia i % slotow (Karola %) zamiast 2 i 12 (6)', v, r.n, r.karol;
  end if;
  raise notice 'PASS: instruktorzy dnia i sloty wszystkich instruktorow (12, w tym 6 Karola)';

  -- Zajetosc z liczba czekajacych dla kazdego slotu swojego osrodka (takze cudzego); w innym osrodku - jak
  -- kazdy jezdziec: same zajete miejsca (Tomasz Lis o 10, zapis Piotra), bez liczby czekajacych.
  select count(*) as n, count(*) filter (where waiting is not null) as with_waiting,
         count(*) filter (where instructor_id = v_karol and hour = 15 and taken = 1) as karol_15
    into r
  from public.get_slot_occupancy(v_stable_a, current_date + 1);
  if r.n <> 12 or r.with_waiting <> 12 or r.karol_15 <> 1 then
    raise exception 'FAIL: zajetosc slotow swojego osrodka: %', row_to_json(r);
  end if;
  select count(*) as n, count(*) filter (where waiting is not null) as with_waiting into r
  from public.get_slot_occupancy(current_setting('app.stable_b')::bigint, current_date + 1);
  if r.n <> 1 or r.with_waiting <> 0 then
    raise exception 'FAIL: zajetosc slotow innego osrodka: %', row_to_json(r);
  end if;
  raise notice 'PASS: zajetosc i liczba czekajacych wszystkich slotow swojego osrodka; innego osrodka - tylko zajete miejsca, jak u jezdzca';
end $$;

rollback;

\echo '=== Instruktor z uprawnieniem: nie dostaje niczego poza grafikiem ==='

begin;
do $$ begin perform pg_temp.arranging_setup(true); end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v int;
  v_stable_a bigint := current_setting('app.stable_a')::bigint;
  v_karol bigint := current_setting('app.karol')::bigint;
begin
  select count(*) into v from public.bookings where instructor_id = v_karol;
  if v <> 0 then
    raise exception 'FAIL: instruktorka czyta % zapisow na slot Karola', v;
  end if;
  select count(*) into v from public.profiles where id <> '99999999-9999-9999-9999-999999999999';
  if v <> 0 then
    raise exception 'FAIL: instruktorka czyta % profili jezdzcow', v;
  end if;
  raise notice 'PASS: zapisy na cudze sloty i profile jezdzcow (statystyki) niedostepne';

  update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'stable'
   where status = 'active';
  get diagnostics v = row_count;
  if v <> 0 then
    raise exception 'FAIL: instruktorka odwolala % zapisow', v;
  end if;
  raise notice 'PASS: odwolanie zapisu - 0 wierszy (takze na wlasnym slocie)';

  update public.horses set active = false where stable_id = v_stable_a;
  get diagnostics v = row_count;
  if v <> 0 then
    raise exception 'FAIL: instruktorka zmienila % koni', v;
  end if;
  begin
    insert into public.horses (stable_id, name) values (v_stable_a, 'Kon Instruktorki');
    raise exception 'FAIL: instruktorka dodala konia';
  exception when insufficient_privilege then
    null;
  end;
  raise notice 'PASS: konie - zmiana 0 wierszy, dodanie 42501';

  update public.instructors set active = false where id = v_karol;
  get diagnostics v = row_count;
  if v <> 0 then
    raise exception 'FAIL: instruktorka zmienila % instruktorow', v;
  end if;
  begin
    insert into public.instructors (stable_id, name) values (v_stable_a, 'Instruktor Instruktorki');
    raise exception 'FAIL: instruktorka dodala instruktora';
  exception when insufficient_privilege then
    null;
  end;
  raise notice 'PASS: instruktorzy - zmiana 0 wierszy, dodanie 42501';

  begin
    perform public.list_instructor_invitations();
    raise exception 'FAIL: instruktorka czyta zaproszenia';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.list_instructor_accounts();
    raise exception 'FAIL: instruktorka czyta konta instruktorow';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.set_schedule_permission(v_karol, true);
    raise exception 'FAIL: instruktorka nadala uprawnienie';
  exception when insufficient_privilege then
    null;
  end;
  raise notice 'PASS: zaproszenia, konta instruktorow i nadawanie uprawnien - 42501';
end $$;

rollback;

\echo '=== Bez uprawnienia, po odebraniu, po dezaktywacji i po aktywacji - odmowa 42501 ==='

begin;
do $$ begin perform pg_temp.arranging_setup(false); end $$;

set local role authenticated;

do $$
declare
  v_joanna bigint := current_setting('app.joanna')::bigint;
  v_state text;
  v int;

begin
  perform set_config('request.jwt.claims', '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}', true);
  v_state := pg_temp.save_tomorrow(10, 2);
  if v_state is distinct from '42501' then
    raise exception 'FAIL: bez uprawnienia - % zamiast 42501', coalesce(v_state, 'zapis');
  end if;
  -- Bez uprawnienia liczbe czekajacych widzi tylko na swoich slotach (cudzy slot czyta jak jezdziec).
  select count(*) into v
  from public.get_slot_occupancy(current_setting('app.stable_a')::bigint, current_date + 1)
  where instructor_id <> v_joanna and waiting is not null;
  if v <> 0 then
    raise exception 'FAIL: instruktorka bez uprawnienia widzi liczbe czekajacych na % cudzych slotach', v;
  end if;
  raise notice 'PASS: instruktorka bez uprawnienia - odmowa 42501, liczba czekajacych na cudzych slotach niewidoczna';

  -- Wlasciciel nadaje i odbiera; instruktorka zapisuje miedzy jednym a drugim.
  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
  perform public.set_schedule_permission(v_joanna, true);
  perform set_config('request.jwt.claims', '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}', true);
  v_state := pg_temp.save_tomorrow(10, 2);
  if v_state is not null then
    raise exception 'FAIL: po nadaniu przez wlasciciela - odmowa %', v_state;
  end if;

  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
  perform public.set_schedule_permission(v_joanna, false);
  perform set_config('request.jwt.claims', '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}', true);
  v_state := pg_temp.save_tomorrow(10, 1);
  if v_state is distinct from '42501' then
    raise exception 'FAIL: po odebraniu - % zamiast 42501', coalesce(v_state, 'zapis');
  end if;
  raise notice 'PASS: po odebraniu uprawnienia przez wlasciciela - odmowa 42501';

  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
  perform public.set_schedule_permission(v_joanna, true);
  update public.instructors set active = false where id = v_joanna;
  perform set_config('request.jwt.claims', '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}', true);
  v_state := pg_temp.save_tomorrow(10, 1);
  if v_state is distinct from '42501' then
    raise exception 'FAIL: po dezaktywacji - % zamiast 42501', coalesce(v_state, 'zapis');
  end if;
  raise notice 'PASS: po dezaktywacji - odmowa 42501';

  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
  update public.instructors set active = true where id = v_joanna;
  perform set_config('request.jwt.claims', '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}', true);
  v_state := pg_temp.save_tomorrow(10, 1);
  if v_state is distinct from '42501' then
    raise exception 'FAIL: po ponownej aktywacji - % zamiast 42501', coalesce(v_state, 'zapis');
  end if;
  raise notice 'PASS: ponowna aktywacja nie przywraca uprawnienia - odmowa 42501';

  perform set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
  v_state := pg_temp.save_tomorrow(10, 1);
  if v_state is distinct from '42501' then
    raise exception 'FAIL: jezdziec - % zamiast 42501', coalesce(v_state, 'zapis');
  end if;
  raise notice 'PASS: jezdziec - odmowa 42501';
end $$;

rollback;

\echo '=== Instruktor z uprawnieniem uklada grafik takze wtedy, gdy ma w nim wlasne zapisy u innych instruktorow ==='

-- #168, ADR-0007: instruktor jest kontem osoby, wiec jezdzi tez u innych instruktorow swojego osrodka. Do
-- #168 konto instruktora nie moglo miec zapisu - teraz uklada grafik dnia, w ktorym samo jest zapisane.
begin;
do $$ begin perform pg_temp.arranging_setup(true); end $$;

-- Karol dostaje wolne miejsce o 14 (suma o 14: Joanna 1 + Karol 1 = 2 konie).
update public.schedule_slots set seats = 1
 where schedule_day_id = current_setting('app.day_a')::bigint
   and instructor_id = current_setting('app.karol')::bigint and hour = 14;

-- Zapis jutra jak w pg_temp.save_tomorrow, z limitem Karola o 14 z argumentu (o 15 zostaje 1).
create function pg_temp.save_tomorrow_karol_14(p_seats int) returns text
language plpgsql
as $$
declare
  v_joanna bigint := current_setting('app.joanna')::bigint;
  v_karol bigint := current_setting('app.karol')::bigint;
  v_state text;
begin
  perform public.save_schedule_day(
    current_date + 1, 10, 16,
    array[current_setting('app.bella')::bigint, current_setting('app.kasztan')::bigint],
    array[v_joanna, v_karol],
    (select jsonb_agg(jsonb_build_object('instructor_id', v_joanna, 'hour', h, 'seats', 1))
     from generate_series(10, 15) h)
    || jsonb_build_array(
         jsonb_build_object('instructor_id', v_karol, 'hour', 14, 'seats', p_seats),
         jsonb_build_object('instructor_id', v_karol, 'hour', 15, 'seats', 1))
  );
  return null;
exception when others then
  get stacked diagnostics v_state = returned_sqlstate;
  return v_state;
end;
$$;

set local role authenticated;

do $$
declare
  v_day_a bigint := current_setting('app.day_a')::bigint;
  v_joanna bigint := current_setting('app.joanna')::bigint;
  v_karol bigint := current_setting('app.karol')::bigint;
  v_booking bigint;
  v_state text;
  v_status text;
  v_seats int;
begin
  -- Instruktorka zapisuje sie u Karola o 14 jak kazdy jezdziec; zapis przyjmuje wlasciciel.
  perform set_config('request.jwt.claims', '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}', true);
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
  values (v_day_a, v_karol, 14, '99999999-9999-9999-9999-999999999999')
  returning id into v_booking;

  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
  perform public.accept_booking(v_booking);

  perform set_config('request.jwt.claims', '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}', true);
  select status into v_status from public.bookings where id = v_booking;
  if v_status is distinct from 'active' then
    raise exception 'FAIL: wlasny zapis instruktorki u Karola ma stan % zamiast active', v_status;
  end if;

  -- Uklada grafik dnia, w ktorym jest zapisana, i cos w nim zmienia: wlasny limit o 10 z 1 na 2
  -- (Karol o 10 nie prowadzi, wiec suma = 2 = liczba koni).
  perform public.save_schedule_day(
    current_date + 1, 10, 16,
    array[current_setting('app.bella')::bigint, current_setting('app.kasztan')::bigint],
    array[v_joanna, v_karol],
    (select jsonb_agg(jsonb_build_object('instructor_id', v_joanna, 'hour', h,
                                         'seats', case when h = 10 then 2 else 1 end))
     from generate_series(10, 15) h)
    || jsonb_build_array(
         jsonb_build_object('instructor_id', v_karol, 'hour', 14, 'seats', 1),
         jsonb_build_object('instructor_id', v_karol, 'hour', 15, 'seats', 1))
  );
  select seats into v_seats from public.schedule_slots
   where schedule_day_id = v_day_a and instructor_id = v_joanna and hour = 10;
  select status into v_status from public.bookings where id = v_booking;
  if v_seats is distinct from 2 or v_status is distinct from 'active' then
    raise exception 'FAIL: po zapisie grafiku limit o 10 = %, wlasny zapis u Karola w stanie %', v_seats, v_status;
  end if;
  raise notice 'PASS: instruktorka z uprawnieniem zapisuje grafik dnia, w ktorym ma wlasny zapis u innego instruktora; zapis zostaje';

  -- Jej zapis jest dla grafiku zapisem jak kazdy inny: limit Karola o 14 nie zejdzie ponizej zapisanych.
  v_state := pg_temp.save_tomorrow_karol_14(0);
  if v_state is distinct from 'SB010' then
    raise exception 'FAIL: limit ponizej wlasnego zapisu ukladajacej - % zamiast SB010', coalesce(v_state, 'zapis');
  end if;
  select seats into v_seats from public.schedule_slots
   where schedule_day_id = v_day_a and instructor_id = v_karol and hour = 14;
  select status into v_status from public.bookings where id = v_booking;
  if v_seats is distinct from 1 or v_status is distinct from 'active' then
    raise exception 'FAIL: po odmowie limit Karola o 14 = %, zapis w stanie %', v_seats, v_status;
  end if;
  raise notice 'PASS: wlasny zapis ukladajacej broni limitu jak kazdy inny (SB010), grafik i zapis bez zmian';
end $$;

rollback;
