-- Dowod powiadomienia o wpisaniu konia pensjonatowego (#208, spec #206, GLOSSARY „Powiadomienie”,
-- „Koń pensjonatowy”, „Pensjonariusz”).
--
-- Gwarancje w bazie, nie w aplikacji:
--   * wpisanie konia pensjonatowego (public.add_boarding_horse) tworzy w tej samej transakcji jedno powiadomienie
--     boarding_horse_added dla konta pensjonariusza - bez zapisu, z koniem,
--   * nikt inny go nie dostaje i nie odczyta: wlasciciel osrodka, inny jezdziec, inna pensjonariuszka, instruktorka,
--     wlascicielka innego osrodka - ani z tabeli (RLS), ani z public.get_my_notifications(),
--   * public.get_my_notifications() oddaje pensjonariuszowi imie konia i nazwe osrodka; powiadomienia o zapisach
--     nadal niosa slot i nie niosa konia,
--   * kolejny pobyt tego samego konia (public.add_horse_stay) nie tworzy powiadomienia,
--   * odmowa wpisu (SB040) nie zostawia powiadomienia,
--   * schemat: powiadomienie ma zapis albo konia, nigdy oba ani zadnego; rodzaj boarding_horse_added zawsze z koniem,
--   * usuniecie konta pensjonariusza usuwa jego powiadomienia (FK cascade), tak jak dotad.
--
-- „Dzis” liczy baza (private.warsaw_today()). Persony z seeda: wlasciciel Pod Dębem (1111...), wlascicielka
-- Nad Rzeką (2222...), Joanna Wrona (9999..., instruktorka Pod Dębem), Anna (3333...), Piotr (4444...),
-- Katarzyna Zając (1212..., pensjonariuszka, kon Hrabia).
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/boarding_horse_notification.sql
--
-- Calosc w jednej transakcji zakonczonej ROLLBACK - skrypt nie zostawia zmian.

\set ON_ERROR_STOP on

\echo '=== Powiadomienie o koniu pensjonatowym: setup (postgres) ==='

begin;

do $$
begin
  if not exists (select 1 from public.stables where owner_id = '11111111-1111-1111-1111-111111111111') then
    raise exception 'Brak danych seeda - uruchom npx supabase db reset';
  end if;
  if exists (select 1 from public.notifications) then
    raise exception 'Baza ma powiadomienia (scenariusz e2e?) - uruchom npx supabase db reset';
  end if;
  raise notice 'PASS 0: seed nie tworzy powiadomien - takze o koniu pensjonatowym z seeda (Hrabia)';
end $$;

set local role authenticated;

\echo '=== Wlasciciel Pod Dębem wpisuje konia pensjonatowego Anny ==='

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_today date := private.warsaw_today();
  v_horse bigint;
  v int;
begin
  begin
    perform public.add_boarding_horse('Widmo', 'nikt@example.com', v_today);
    raise exception 'FAIL 1: wpis konia na adres bez konta nie zostal odmowiony';
  exception when sqlstate 'SB040' then null;
  end;

  v_horse := public.add_boarding_horse('Zefir', 'anna.kowalska@example.com', v_today - 10);
  perform set_config('app.zefir', v_horse::text, true);

  select count(*) into v from public.notifications;
  if v <> 0 then
    raise exception 'FAIL 2: wlasciciel osrodka czyta z tabeli % powiadomien - to powiadomienie pensjonariusza', v;
  end if;
  select count(*) into v from public.get_my_notifications();
  if v <> 0 then
    raise exception 'FAIL 2: get_my_notifications oddaje wlascicielowi % powiadomien', v;
  end if;
  raise notice 'PASS 1-2: odmowa (SB040) i wpis konia nie daja powiadomienia wlascicielowi osrodka';
end $$;

\echo '=== Pensjonariuszka Anna: jedno powiadomienie z imieniem konia i nazwa osrodka ==='

set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  v_zefir bigint := current_setting('app.zefir')::bigint;
  v int;
  r record;
begin
  select count(*) into v from public.notifications;
  if v <> 1 then
    raise exception 'FAIL 3: pensjonariuszka ma % powiadomien zamiast 1 (odmowiony wpis nie moze zostawic sladu)', v;
  end if;
  select * into r from public.notifications;
  if r.kind <> 'boarding_horse_added' or r.recipient_id <> '33333333-3333-3333-3333-333333333333'
     or r.booking_id is not null or r.horse_id <> v_zefir or r.reason is not null then
    raise exception 'FAIL 3: powiadomienie o koniu zapisane jako %', r;
  end if;

  select count(*) into v from public.get_my_notifications();
  if v <> 1 then
    raise exception 'FAIL 4: get_my_notifications oddaje pensjonariuszce % powiadomien zamiast 1', v;
  end if;
  select * into r from public.get_my_notifications();
  if r.kind <> 'boarding_horse_added' or r.horse_name <> 'Zefir' or r.stable_name <> 'Stadnina Pod Dębem'
     or r.booking_id is not null or r.day is not null or r.hour is not null or r.instructor_name is not null
     or r.rider_name is not null or r.created_at is null then
    raise exception 'FAIL 4: get_my_notifications oddaje %', r;
  end if;
  raise notice 'PASS 3-4: pensjonariuszka ma jedno powiadomienie bez zapisu - z imieniem konia i nazwa osrodka';
end $$;

\echo '=== Nikt inny go nie odczyta ==='

do $$
declare
  v_account uuid;
  v int;
begin
  foreach v_account in array array[
    '44444444-4444-4444-4444-444444444444',
    '12121212-1212-1212-1212-121212121212',
    '99999999-9999-9999-9999-999999999999',
    '22222222-2222-2222-2222-222222222222'
  ]::uuid[] loop
    perform set_config('request.jwt.claims', json_build_object('sub', v_account, 'role', 'authenticated')::text, true);
    select (select count(*) from public.notifications) + (select count(*) from public.get_my_notifications()) into v;
    if v <> 0 then
      raise exception 'FAIL 5: konto % czyta cudze powiadomienie o koniu (%)', v_account, v;
    end if;
  end loop;
  raise notice 'PASS 5: inny jezdziec, inna pensjonariuszka, instruktorka i wlascicielka innego osrodka nie czytaja powiadomienia';
end $$;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

do $$
declare
  v int;
begin
  begin
    select count(*) into v from public.notifications;
    raise exception 'FAIL 6: anon czyta powiadomienia (%)', v;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into v from public.get_my_notifications();
    raise exception 'FAIL 6: anon wola get_my_notifications (%)', v;
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS 6: bez sesji - 42501';
end $$;

set local role authenticated;

\echo '=== Kolejny pobyt tego samego konia nie tworzy powiadomienia ==='

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_today date := private.warsaw_today();
  v_zefir bigint := current_setting('app.zefir')::bigint;
  v_stay bigint;
begin
  select id into v_stay from public.horse_stays where horse_id = v_zefir;
  perform public.set_stay_departure(v_stay, v_today - 5);
  perform public.add_horse_stay(v_zefir, v_today - 1);
end $$;

set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  v int;
begin
  select count(*) into v from public.get_my_notifications();
  if v <> 1 then
    raise exception 'FAIL 7: po kolejnym pobycie pensjonariuszka ma % powiadomien zamiast 1', v;
  end if;
  select count(*) into v from public.horse_stays where horse_id = current_setting('app.zefir')::bigint;
  if v <> 2 then
    raise exception 'FAIL 7: kon ma % pobytow zamiast 2 - scenariusz nie dodal kolejnego pobytu', v;
  end if;
  raise notice 'PASS 7: kolejny pobyt tego samego konia nie tworzy powiadomienia';
end $$;

\echo '=== Powiadomienie o zapisie stoi na tej samej liscie i nadal niesie slot ==='

do $$
declare
  v_day bigint;
  v_instructor bigint;
  v_hour smallint;
  v int;
  r record;
begin
  select sl.schedule_day_id, sl.instructor_id, sl.hour into v_day, v_instructor, v_hour
  from public.schedule_slots sl
  join public.schedule_days sd on sd.id = sl.schedule_day_id
  join public.stables s on s.id = sd.stable_id
  where s.owner_id = '22222222-2222-2222-2222-222222222222'
    and sd.day = private.warsaw_today() + 1
    and sl.seats > 0
    and sl.kind = 'recreation'
    and not exists (
      select 1 from public.bookings b
      where b.rider_id = '33333333-3333-3333-3333-333333333333' and b.hour = sl.hour
        and b.schedule_day_id in (select id from public.schedule_days where day = sd.day)
    )
  order by sl.hour desc
  limit 1;
  if v_day is null then
    raise exception 'Brak wolnego slotu rekreacyjnego Nad Rzeką na jutro - uruchom npx supabase db reset';
  end if;

  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
  values (v_day, v_instructor, v_hour, '33333333-3333-3333-3333-333333333333');
  perform set_config('app.slot_hour', v_hour::text, true);
end $$;

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  v_booking bigint;
begin
  select booking_id into v_booking from public.get_my_notifications() where kind = 'booking_pending';
  if v_booking is null then
    raise exception 'FAIL 8: wlascicielka Nad Rzeką nie dostala powiadomienia o zapisie oczekujacym';
  end if;
  perform public.accept_booking(v_booking);
end $$;

set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  v int;
  r record;
begin
  select count(*) into v from public.get_my_notifications();
  if v <> 2 then
    raise exception 'FAIL 8: pensjonariuszka ma % powiadomien zamiast 2 (kon i przyjety zapis)', v;
  end if;
  select * into r from public.get_my_notifications() where kind = 'booking_accepted';
  if r.booking_id is null or r.horse_name is not null or r.day <> private.warsaw_today() + 1
     or r.hour <> current_setting('app.slot_hour')::smallint or r.instructor_name is null
     or r.stable_name is null then
    raise exception 'FAIL 8: powiadomienie o zapisie oddane jako %', r;
  end if;
  raise notice 'PASS 8: powiadomienie o zapisie stoi obok powiadomienia o koniu, ze slotem i bez konia';
end $$;

\echo '=== Schemat: zapis albo kon, nigdy oba ani zaden (postgres) ==='

reset role;

do $$
declare
  v_zefir bigint := current_setting('app.zefir')::bigint;
  v_booking bigint;
begin
  select id into v_booking from public.bookings where rider_id = '33333333-3333-3333-3333-333333333333' limit 1;

  begin
    insert into public.notifications (recipient_id, kind)
    values ('33333333-3333-3333-3333-333333333333', 'boarding_horse_added');
    raise exception 'FAIL 9: powiadomienie o koniu bez konia przeszlo';
  exception when check_violation then null;
  end;
  begin
    insert into public.notifications (recipient_id, kind, booking_id, horse_id)
    values ('33333333-3333-3333-3333-333333333333', 'boarding_horse_added', v_booking, v_zefir);
    raise exception 'FAIL 9: powiadomienie z zapisem i koniem przeszlo';
  exception when check_violation then null;
  end;
  begin
    insert into public.notifications (recipient_id, kind, horse_id)
    values ('33333333-3333-3333-3333-333333333333', 'booking_accepted', v_zefir);
    raise exception 'FAIL 9: powiadomienie o zapisie z koniem zamiast zapisu przeszlo';
  exception when check_violation then null;
  end;
  begin
    insert into public.notifications (recipient_id, kind)
    values ('33333333-3333-3333-3333-333333333333', 'booking_accepted');
    raise exception 'FAIL 9: powiadomienie o zapisie bez zapisu przeszlo';
  exception when check_violation then null;
  end;
  raise notice 'PASS 9: powiadomienie ma zapis albo konia - rodzaj boarding_horse_added zawsze konia, pozostale zawsze zapis';
end $$;

\echo '=== Usuniecie konta pensjonariuszki usuwa jej powiadomienia ==='

do $$
declare
  v int;
begin
  delete from auth.users where id = '33333333-3333-3333-3333-333333333333';
  select count(*) into v from public.notifications
  where recipient_id = '33333333-3333-3333-3333-333333333333' or kind = 'boarding_horse_added';
  if v <> 0 then
    raise exception 'FAIL 10: po usunieciu konta zostalo % powiadomien', v;
  end if;
  if not exists (select 1 from public.horses where id = current_setting('app.zefir')::bigint) then
    raise exception 'FAIL 10: usuniecie konta usunelo konia - kon zostaje w osrodku bez wlasciciela';
  end if;
  raise notice 'PASS 10: usuniecie konta pensjonariuszki usuwa jej powiadomienia, kon zostaje';
end $$;

rollback;
