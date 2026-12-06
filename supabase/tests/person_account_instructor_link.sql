-- Dowod: mozliwosci instruktora wynikaja z powiazania konta z AKTYWNYM instruktorem, nie z rodzaju konta
-- (#164, spec #162, ADR-0007, GLOSSARY „Konto”, „Instruktor”).
--
-- Gwarancje w bazie, nie w aplikacji - dla konta osoby (profiles.role = 'rider') powiazanego z instruktorem:
--   * z aktywnym instruktorem ma to samo co dzisiejsze konto instruktora: zna swojego instruktora i osrodek
--     (public.my_instructor), czyta swoje sloty i aktywne zapisy na nich (RLS), jezdzcow i konie przez
--     public.get_my_slot_bookings, liczbe czekajacych na swoich slotach (public.get_slot_occupancy), zapisy do
--     przyjecia (public.get_pending_bookings, public.count_pending_bookings); przyjmuje i odrzuca zapisy na swoje
--     sloty (public.accept_booking, public.reject_booking), a na cudze nie (SB066); przydziela konia przy zapisie
--     na swoj slot (public.assign_my_slot_horse); profili jezdzcow wprost nie czyta,
--   * uprawnienie do ukladania grafiku wlasciciel nadaje mu jak kazdemu instruktorowi z kontem
--     (public.set_schedule_permission) - bez niego zapis grafiku to 42501, z nim konto zapisuje grafik dnia
--     swojego osrodka (public.save_schedule_day),
--   * to samo konto powiazane z NIEAKTYWNYM instruktorem nie ma zadnej z tych mozliwosci: nie czyta zapisow na
--     slotach ani jezdzcow, nie widzi czekajacych, nie przyjmuje i nie odrzuca (SB066), nie przydziela konia
--     (42501), nie zapisuje grafiku (42501) - a swojego instruktora widzi z active = false i z nazwa osrodka
--     (zdanie na Starcie, #170), bez jego wlasciciela.
--     Sloty w katalogu osrodkow czyta dalej jak kazde konto osoby (spec #162 „Odczyt”) - to nie jest mozliwosc
--     instruktora.
--
-- Konta osoby z powiazaniem nie da sie jeszcze utworzyc z aplikacji (#168, #171) - skrypt buduje je sam, tak jak
-- seed wiaze Joanne: jako postgres, `update instructors set account_id`. Persony: konto osoby 0a0a0a0a...
-- (tylko w transakcji) powiazane z Karolem Jasnym (Stadnina Pod Dębem, w seedzie bez konta i bez grafiku),
-- wlasciciel 1111..., jezdzcy Anna 3333... i Piotr 4444..., Joanna Wrona 9999... (cudze sloty).
-- Kazdy scenariusz we wlasnej transakcji z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/person_account_instructor_link.sql

\set ON_ERROR_STOP on

-- Wspolne przygotowanie (jako postgres): konto osoby powiazane z Karolem; Karol pracuje jutro z 1 miejscem
-- o 13, 14 i 15 (suma z Joanna w kazdej godzinie = 2 konie dnia); Piotr ma u niego aktywny zapis o 15
-- i oczekujacy o 13, Anna oczekujacy o 14; Piotr czeka tez u Joanny o 12 (cudzy slot).
create function pg_temp.person_instructor_setup() returns void
language plpgsql
as $$
declare
  v_stable bigint;
  v_day bigint;
  v_joanna bigint;
  v_karol bigint;
  v_id bigint;
begin
  select id into v_stable from public.stables where name = 'Stadnina Pod Dębem';
  select id into v_day from public.schedule_days where stable_id = v_stable and day = current_date + 1;
  select id into v_joanna from public.instructors where stable_id = v_stable and name = 'Joanna Wrona';
  -- Karol jest tu instruktorem bez konta (jak przed #178): konto z seeda usuwamy w transakcji
  -- (profil znika, instructors.account_id -> null, adres karol.jasny@example.com wolny).
  delete from auth.users where id = '13131313-1313-1313-1313-131313131313';
  select id into v_karol from public.instructors
  where stable_id = v_stable and name = 'Karol Jasny' and account_id is null and active;
  if v_day is null or v_joanna is null or v_karol is null then
    raise exception 'Brak danych seeda albo seed nieaktualny - uruchom npx supabase db reset';
  end if;

  -- Konto osoby: rejestracja jak z formularza „Jeździec” (profil tworzy handle_new_user).
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'authenticated',
          'authenticated', 'karol.jasny@example.com', '{"role":"rider","full_name":"Karol Jasny"}', now(), now());
  if (select role from public.profiles where id = '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a') is distinct from 'rider' then
    raise exception 'Konto testowe nie jest kontem osoby (profiles.role <> rider)';
  end if;

  -- Powiazanie jak w seedzie (Joanna): z sesji kolumny account_id nie da sie zapisac.
  update public.instructors set account_id = '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a' where id = v_karol;

  insert into public.schedule_day_instructors (schedule_day_id, instructor_id, stable_id)
  values (v_day, v_karol, v_stable);
  insert into public.schedule_slots (schedule_day_id, instructor_id, hour, seats, place_id)
  select v_day, v_karol, h, case when h >= 13 then 1 else 0 end, private.default_place_id(v_stable)
  from generate_series(10, 15) h;

  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (v_day, v_karol, 15, '44444444-4444-4444-4444-444444444444', 'active')
  returning id into v_id;
  perform set_config('app.piotr_15', v_id::text, true);

  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (v_day, v_karol, 13, '44444444-4444-4444-4444-444444444444', 'pending')
  returning id into v_id;
  perform set_config('app.piotr_13', v_id::text, true);

  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (v_day, v_karol, 14, '33333333-3333-3333-3333-333333333333', 'pending')
  returning id into v_id;
  perform set_config('app.anna_14', v_id::text, true);

  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (v_day, v_joanna, 12, '44444444-4444-4444-4444-444444444444', 'pending')
  returning id into v_id;
  perform set_config('app.piotr_joanna_12', v_id::text, true);

  perform set_config('app.stable_a', v_stable::text, true);
  perform set_config('app.day_a', v_day::text, true);
  perform set_config('app.joanna', v_joanna::text, true);
  perform set_config('app.karol', v_karol::text, true);
  perform set_config('app.bella', (select id::text from public.horses where stable_id = v_stable and name = 'Bella'), true);
  perform set_config('app.kasztan', (select id::text from public.horses where stable_id = v_stable and name = 'Kasztan'), true);
end;
$$;

-- Zapis jutra Pod Dębem bez zmian poza jednym: Joanna o 10 dostaje p_joanna_10 miejsc (suma o 10 z Karolem,
-- ktory wtedy nie pracuje). Sloty Karola (13-15 po 1 miejscu) zostaja, wiec zaden zapis nie traci slotu.
-- Zwraca SQLSTATE odmowy albo NULL.
create function pg_temp.save_tomorrow(p_joanna_10 int) returns text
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
    (select jsonb_agg(jsonb_build_object('instructor_id', v_joanna, 'hour', h,
                                         'seats', case when h = 10 then p_joanna_10 else 1 end))
     from generate_series(10, 15) h)
    || (select jsonb_agg(jsonb_build_object('instructor_id', v_karol, 'hour', h, 'seats', 1))
        from generate_series(13, 15) h)
  );
  return null;
exception when others then
  get stacked diagnostics v_state = returned_sqlstate;
  return v_state;
end;
$$;

-- Limit miejsc Joanny o 10 - odczyt zwrotny zapisu grafiku (jako postgres, poza RLS).
create function pg_temp.joanna_seats_at_10() returns int
language sql
as $$
  select seats from public.schedule_slots
  where schedule_day_id = current_setting('app.day_a')::bigint
    and instructor_id = current_setting('app.joanna')::bigint and hour = 10;
$$;

\echo '=== Konto osoby z aktywnym powiazaniem: czyta swoje sloty i aktywne zapisy na nich ==='

begin;
do $$ begin perform pg_temp.person_instructor_setup(); end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v int;
  v_own int;
  v_ids bigint[];
  r record;
  v_karol bigint := current_setting('app.karol')::bigint;
  v_stable_a bigint := current_setting('app.stable_a')::bigint;
begin
  select count(*) into v from public.my_instructor();
  select * into r from public.my_instructor();
  if v <> 1 or r.id <> v_karol or r.name <> 'Karol Jasny' or r.active is distinct from true
     or r.stable_name is distinct from 'Stadnina Pod Dębem'
     or r.stable_owner_id is distinct from '11111111-1111-1111-1111-111111111111'
     or r.arranges_schedule is distinct from false then
    raise exception 'FAIL: my_instructor konta osoby: % wierszy, %', v, row_to_json(r);
  end if;
  raise notice 'PASS: konto osoby zna swojego instruktora i jego osrodek (my_instructor)';

  -- Jutrzejsze sloty Karola z przygotowania; za cztery dni ma jeszcze slot z seeda (#168), stad filtr dnia.
  select count(*) into v
  from public.schedule_slots s
  join public.schedule_days sd on sd.id = s.schedule_day_id
  where s.instructor_id = v_karol and s.seats > 0 and sd.day = current_date + 1;
  if v <> 3 then
    raise exception 'FAIL: konto osoby czyta % swoich jutrzejszych slotow z miejscami zamiast 3', v;
  end if;
  raise notice 'PASS: konto osoby czyta swoje sloty (13, 14, 15)';

  select count(*), count(*) filter (where instructor_id = v_karol and hour = 15 and status = 'active')
    into v, v_own
  from public.bookings;
  if v <> 1 or v_own <> 1 then
    raise exception 'FAIL: konto osoby czyta % zapisow (% aktywnych na swoim slocie) zamiast 1', v, v_own;
  end if;
  raise notice 'PASS: konto osoby czyta aktywny zapis na swoj slot; oczekujacych ani zapisow u Joanny wprost nie';

  select count(*) into v from public.get_my_slot_bookings(current_date);
  select rider_name, hour, day, horse_name into r from public.get_my_slot_bookings(current_date);
  if v <> 1 or r.rider_name is distinct from 'Piotr Nowak' or r.hour <> 15 or r.day <> current_date + 1
     or r.horse_name is not null then
    raise exception 'FAIL: get_my_slot_bookings konta osoby: % wierszy, %', v, row_to_json(r);
  end if;
  raise notice 'PASS: jezdziec zapisu na swoj slot przez get_my_slot_bookings (Piotr Nowak, 15:00)';

  select count(*) into v from public.profiles where id <> '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
  if v <> 0 then
    raise exception 'FAIL: konto osoby z powiazaniem czyta % cudzych profili', v;
  end if;
  raise notice 'PASS: profile jezdzcow niedostepne wprost (tylko przez funkcje)';

  -- Liczbe czekajacych widzi na swoich slotach (wiersz kazdego z nich, takze bez zapisu aktywnego), na cudzych nie.
  select count(*) filter (where instructor_id = v_karol and waiting is not null),
         count(*) filter (where instructor_id <> v_karol and waiting is not null)
    into v_own, v
  from public.get_slot_occupancy(v_stable_a, current_date + 1);
  if v_own <> 6 or v <> 0 then
    raise exception 'FAIL: konto osoby widzi czekajacych na % swoich slotach (z 6) i % cudzych', v_own, v;
  end if;
  select count(*) into v from public.get_slot_occupancy(v_stable_a, current_date + 1)
  where instructor_id = v_karol and ((hour in (13, 14) and waiting = 1 and taken = 0) or (hour = 15 and waiting = 0 and taken = 1));
  if v <> 3 then
    raise exception 'FAIL: liczby czekajacych i zajetych na slotach konta osoby (13, 14, 15) sie nie zgadzaja';
  end if;
  raise notice 'PASS: liczba czekajacych na swoich slotach, nie na cudzych (get_slot_occupancy)';

  select array_agg(booking_id order by day, hour, created_at, booking_id) into v_ids from public.get_pending_bookings();
  if v_ids is distinct from array[current_setting('app.piotr_13')::bigint, current_setting('app.anna_14')::bigint]
     or public.count_pending_bookings() <> 2 then
    raise exception 'FAIL: zapisy do przyjecia konta osoby: % (licznik %)', v_ids, public.count_pending_bookings();
  end if;
  raise notice 'PASS: zapisy do przyjecia - oczekujace na swoje sloty, bez zapisu u Joanny';
end $$;

\echo '=== Konto osoby z aktywnym powiazaniem: przyjmuje i odrzuca zapisy, przydziela konia ==='

do $$
declare
  v int;
  v_status text;
  v_horse text;
begin
  v_status := public.accept_booking(current_setting('app.anna_14')::bigint);
  select count(*) into v from public.bookings
  where id = current_setting('app.anna_14')::bigint and status = 'active';
  if v_status is distinct from 'active' or v <> 1 then
    raise exception 'FAIL: przyjecie zapisu na swoj slot: stan %, widocznych aktywnych %', v_status, v;
  end if;
  raise notice 'PASS: konto osoby przyjmuje zapis na swoj slot (zapis aktywny, widoczny)';

  v_status := public.reject_booking(current_setting('app.piotr_13')::bigint, 'Zmiana planu dnia');
  if v_status is distinct from 'rejected' or public.count_pending_bookings() <> 0 then
    raise exception 'FAIL: odrzucenie zapisu na swoj slot: stan %, do przyjecia %', v_status, public.count_pending_bookings();
  end if;
  raise notice 'PASS: konto osoby odrzuca zapis na swoj slot (lista do przyjecia pusta)';

  begin
    perform public.accept_booking(current_setting('app.piotr_joanna_12')::bigint);
    raise exception 'FAIL: konto osoby przyjelo zapis na cudzy slot';
  exception when sqlstate 'SB066' then
    raise notice 'PASS: przyjecie zapisu na cudzy slot - SB066';
  end;
  begin
    perform public.reject_booking(current_setting('app.piotr_joanna_12')::bigint, 'Nie moj slot');
    raise exception 'FAIL: konto osoby odrzucilo zapis na cudzy slot';
  exception when sqlstate 'SB066' then
    raise notice 'PASS: odrzucenie zapisu na cudzy slot - SB066';
  end;

  perform public.assign_my_slot_horse(current_setting('app.piotr_15')::bigint, current_setting('app.kasztan')::bigint);
  select horse_name into v_horse from public.get_my_slot_bookings(current_date)
  where booking_id = current_setting('app.piotr_15')::bigint;
  if v_horse is distinct from 'Kasztan' then
    raise exception 'FAIL: przydzial konia przez konto osoby - kon % zamiast Kasztan', coalesce(v_horse, '(brak)');
  end if;
  raise notice 'PASS: konto osoby przydziela konia przy zapisie na swoj slot';
end $$;

reset role;

do $$
declare
  r record;
  v_status text;
begin
  select status, accepted_at is not null as accepted into r from public.bookings
  where id = current_setting('app.anna_14')::bigint;
  if r.status <> 'active' or not r.accepted then
    raise exception 'FAIL: przyjety zapis w bazie: %', row_to_json(r);
  end if;
  select status, rejection_reason, rejection_source into r from public.bookings
  where id = current_setting('app.piotr_13')::bigint;
  if r.status <> 'rejected' or r.rejection_reason <> 'Zmiana planu dnia' or r.rejection_source <> 'stable' then
    raise exception 'FAIL: odrzucony zapis w bazie: %', row_to_json(r);
  end if;
  select status into v_status from public.bookings where id = current_setting('app.piotr_joanna_12')::bigint;
  if v_status <> 'pending' then
    raise exception 'FAIL: zapis na cudzy slot zmienil stan na %', v_status;
  end if;
  raise notice 'PASS: w bazie - przyjety ze znacznikiem przyjecia, odrzucony z powodem i zrodlem stable, cudzy dalej oczekujacy';
end $$;

rollback;

\echo '=== Konto osoby z aktywnym powiazaniem: grafik zapisuje tylko z uprawnieniem do ukladania grafiku ==='

begin;
do $$ begin perform pg_temp.person_instructor_setup(); end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v_state text;
begin
  v_state := pg_temp.save_tomorrow(2);
  if v_state is distinct from '42501' or public.schedule_stable_id() is not null then
    raise exception 'FAIL: konto osoby bez uprawnienia - % zamiast 42501 (osrodek grafiku %)',
      coalesce(v_state, 'zapis'), public.schedule_stable_id();
  end if;
  raise notice 'PASS: bez uprawnienia konto osoby nie zapisuje grafiku (42501)';
end $$;

-- Uprawnienie nadaje wlasciciel - ta sama funkcja co dla dzisiejszego konta instruktora.
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
begin
  if pg_temp.joanna_seats_at_10() is distinct from 1 then
    raise exception 'FAIL: odmowiony zapis grafiku zmienil limit Joanny o 10 na %', pg_temp.joanna_seats_at_10();
  end if;
  perform public.set_schedule_permission(current_setting('app.karol')::bigint, true);
  raise notice 'PASS: wlasciciel nadaje uprawnienie instruktorowi powiazanemu z kontem osoby';
end $$;

set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v_state text;
  v_seats int;
  v_arranges boolean;
begin
  select arranges_schedule into v_arranges from public.my_instructor();
  if v_arranges is distinct from true
     or public.schedule_stable_id() is distinct from current_setting('app.stable_a')::bigint then
    raise exception 'FAIL: po nadaniu konto osoby nie widzi uprawnienia (%, osrodek grafiku %)',
      v_arranges, public.schedule_stable_id();
  end if;

  v_state := pg_temp.save_tomorrow(2);
  select seats into v_seats from public.schedule_slots
  where schedule_day_id = current_setting('app.day_a')::bigint
    and instructor_id = current_setting('app.joanna')::bigint and hour = 10;
  if v_state is not null or v_seats is distinct from 2 then
    raise exception 'FAIL: konto osoby z uprawnieniem nie zapisalo grafiku (odmowa %, limit Joanny o 10: %)',
      coalesce(v_state, 'brak'), v_seats;
  end if;
  raise notice 'PASS: z uprawnieniem konto osoby zapisuje grafik dnia swojego osrodka';

  -- Uprawnienie dotyczy grafiku, nie zapisow: cudzego zapisu dalej nie przyjmuje.
  begin
    perform public.accept_booking(current_setting('app.piotr_joanna_12')::bigint);
    raise exception 'FAIL: konto osoby z uprawnieniem przyjelo zapis na cudzy slot';
  exception when sqlstate 'SB066' then
    raise notice 'PASS: uprawnienie do ukladania grafiku nie daje decyzji o zapisach na cudze sloty (SB066)';
  end;
end $$;

rollback;

\echo '=== To samo konto powiazane z nieaktywnym instruktorem: zadnej z tych mozliwosci ==='

begin;
do $$ begin perform pg_temp.person_instructor_setup(); end $$;

-- Wlasciciel nadaje uprawnienie i dezaktywuje instruktora - tym samym UPDATE co strona Instruktorzy, przez RLS.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v int;
begin
  perform public.set_schedule_permission(current_setting('app.karol')::bigint, true);
  update public.instructors set active = false
   where id = current_setting('app.karol')::bigint and stable_id = current_setting('app.stable_a')::bigint;
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: wlasciciel nie zdezaktywowal instruktora powiazanego z kontem osoby (% wierszy)', v;
  end if;
  raise notice 'PASS: wlasciciel dezaktywuje instruktora powiazanego z kontem osoby';
end $$;

set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v_bookings int;
  v_named int;
  v_pending int;
  v_waiting int;
  v_state text;
  r record;
begin
  -- Z osrodka zostaje sama nazwa - z niej i z nazwy instruktora aplikacja sklada zdanie na Starcie (#170).
  select count(*) as n, bool_and(not active) as inactive, bool_or(arranges_schedule) as arranges,
         min(name) as name, min(stable_name) as stable_name, bool_and(stable_owner_id is null) as owner_hidden
    into r
  from public.my_instructor();
  if r.n <> 1 or r.inactive is distinct from true or r.arranges is distinct from false
     or r.name is distinct from 'Karol Jasny' or r.stable_name is distinct from 'Stadnina Pod Dębem'
     or r.owner_hidden is distinct from true then
    raise exception 'FAIL: my_instructor konta z nieaktywnym instruktorem: %', row_to_json(r);
  end if;
  raise notice 'PASS: konto widzi swojego instruktora z active = false i nazwa osrodka, bez jego wlasciciela i bez uprawnienia';

  select count(*) into v_bookings from public.bookings;
  select count(*) into v_named from public.get_my_slot_bookings(current_date);
  select count(*) into v_pending from public.get_pending_bookings();
  select count(*) filter (where waiting is not null) into v_waiting
  from public.get_slot_occupancy(current_setting('app.stable_a')::bigint, current_date + 1);
  if v_bookings + v_named + v_pending + v_waiting + public.count_pending_bookings() <> 0 then
    raise exception 'FAIL: konto z nieaktywnym instruktorem czyta zapisy %, jezdzcow %, do przyjecia % (licznik %), czekajacych na % slotach',
      v_bookings, v_named, v_pending, public.count_pending_bookings(), v_waiting;
  end if;
  raise notice 'PASS: nie czyta zapisow na slotach, jezdzcow, zapisow do przyjecia ani liczby czekajacych';

  begin
    perform public.accept_booking(current_setting('app.anna_14')::bigint);
    raise exception 'FAIL: konto z nieaktywnym instruktorem przyjelo zapis';
  exception when sqlstate 'SB066' then
    raise notice 'PASS: przyjecie zapisu - SB066';
  end;
  begin
    perform public.reject_booking(current_setting('app.piotr_13')::bigint, 'Juz tu nie ucze');
    raise exception 'FAIL: konto z nieaktywnym instruktorem odrzucilo zapis';
  exception when sqlstate 'SB066' then
    raise notice 'PASS: odrzucenie zapisu - SB066';
  end;
  begin
    perform public.assign_my_slot_horse(current_setting('app.piotr_15')::bigint, current_setting('app.kasztan')::bigint);
    raise exception 'FAIL: konto z nieaktywnym instruktorem przydzielilo konia';
  exception when insufficient_privilege then
    raise notice 'PASS: przydzial konia - 42501';
  end;

  v_state := pg_temp.save_tomorrow(2);
  if v_state is distinct from '42501' or public.schedule_stable_id() is not null then
    raise exception 'FAIL: zapis grafiku przez konto z nieaktywnym instruktorem - % zamiast 42501',
      coalesce(v_state, 'zapis');
  end if;
  raise notice 'PASS: zapis grafiku - 42501 (dezaktywacja odebrala uprawnienie)';
end $$;

reset role;

do $$
declare
  v int;
begin
  select count(*) into v from public.bookings
  where (id in (current_setting('app.anna_14')::bigint, current_setting('app.piotr_13')::bigint) and status = 'pending')
     or (id = current_setting('app.piotr_15')::bigint and status = 'active' and horse_id is null);
  if v <> 3 or pg_temp.joanna_seats_at_10() is distinct from 1 then
    raise exception 'FAIL: po odmowach w bazie zmienily sie zapisy (% z 3 bez zmian) albo grafik (limit %)',
      v, pg_temp.joanna_seats_at_10();
  end if;
  raise notice 'PASS: po odmowach zapisy i grafik bez zmian';
end $$;

rollback;
