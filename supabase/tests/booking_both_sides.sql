-- Dowod: reguly zapisu dla osoby po obu stronach (#165, spec #162, ADR-0007, GLOSSARY „Jeździec”, „Odwołanie”,
-- „Przyjęcie zapisu”, „Przydział konia”).
--
-- Gwarancje w bazie, nie w aplikacji - dla konta osoby (profiles.role = 'rider') powiazanego z instruktorem:
--   * nikt nie zapisuje sie na slot instruktora, z ktorym powiazane jest jego konto (SB087) - takze gdy slot
--     nie ma wolnych miejsc i gdy instruktor jest nieaktywny; u innego instruktora w tym samym osrodku i w innym
--     osrodku to samo konto zapisuje sie jak kazdy jezdziec,
--   * zapis zlozony przed powiazaniem konta zostaje nietkniety, ale konto o nim nie decyduje: nie przyjmuje go,
--     nie odrzuca (SB066, nie ma go w Zapisach do przyjecia) i nie przydziela sobie konia (42501) - decyduje
--     wlasciciel; odwolac go moze, jako jezdziec; public.get_my_slot_bookings oznacza taki zapis (own), zeby
--     „Moje sloty” nie pokazywaly przy nim przydzialu konia (#168),
--   * cudzego zapisu na swoim slocie - oczekujacego ani aktywnego - konto nie odwola (0 wierszy); przyjmuje go
--     i odrzuca jak dotad,
--   * odwolanie wlasnego zapisu jest zapisane jako odwolanie przez jezdzca (wpis osrodka - 42501), odwolanie
--     cudzego przez wlasciciela - jako odwolanie przez osrodek (wpis jezdzca - 42501),
--   * strone zapisu wyznacza relacja do zapisu, nie rodzaj konta (profiles.role): tak samo dziala wlasciciel
--     z kontem osoby i konto rodzaju instructor z wlasnym zapisem.
--
-- Konta po obu stronach nie da sie jeszcze utworzyc z aplikacji (#168, #171) - skrypt buduje je sam, tak jak
-- person_account_instructor_link.sql: jako postgres, `update instructors set account_id`. Persony: konto osoby
-- 0a0a0a0a... (tylko w transakcji) powiazane z Karolem Jasnym (Stadnina Pod Dębem, w seedzie bez konta i bez
-- grafiku), wlasciciel 1111..., jezdzcy Anna 3333... i Piotr 4444..., Joanna Wrona (inny instruktor tego samego
-- osrodka), Tomasz Lis (Stajnia Nad Rzeką - inny osrodek). Kazdy scenariusz we wlasnej transakcji z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/booking_both_sides.sql

\set ON_ERROR_STOP on

-- Wspolne przygotowanie (jako postgres): konto osoby Karola; Karol pracuje jutro z 1 miejscem o 13, 14 i 15
-- (suma z Joanna w kazdej godzinie = 2 konie dnia). p_linked - czy konto jest juz powiazane z instruktorem
-- (scenariusz „zapis sprzed powiazania” wiaze je sam, po zapisie).
create function pg_temp.both_sides_setup(p_linked boolean) returns void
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
begin
  select id into v_stable from public.stables where name = 'Stadnina Pod Dębem';
  select id into v_stable_b from public.stables where name = 'Stajnia Nad Rzeką';
  select id into v_day from public.schedule_days where stable_id = v_stable and day = current_date + 1;
  select id into v_day_b from public.schedule_days where stable_id = v_stable_b and day = current_date + 1;
  select id into v_joanna from public.instructors where stable_id = v_stable and name = 'Joanna Wrona';
  -- Karol jest tu instruktorem bez konta (jak przed #178): konto z seeda usuwamy w transakcji
  -- (profil znika, instructors.account_id -> null, adres karol.jasny@example.com wolny).
  delete from auth.users where id = '13131313-1313-1313-1313-131313131313';
  select id into v_karol from public.instructors
  where stable_id = v_stable and name = 'Karol Jasny' and account_id is null and active;
  select id into v_tomasz from public.instructors where stable_id = v_stable_b and name = 'Tomasz Lis';
  if v_day is null or v_day_b is null or v_joanna is null or v_karol is null or v_tomasz is null then
    raise exception 'Brak danych seeda albo seed nieaktualny - uruchom npx supabase db reset';
  end if;

  -- Konto osoby: rejestracja jak z formularza „Jeździec” (profil tworzy handle_new_user).
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'authenticated',
          'authenticated', 'karol.jasny@example.com', '{"role":"rider","full_name":"Karol Jasny"}', now(), now());
  if (select role from public.profiles where id = '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a') is distinct from 'rider' then
    raise exception 'Konto testowe nie jest kontem osoby (profiles.role <> rider)';
  end if;

  insert into public.schedule_day_instructors (schedule_day_id, instructor_id, stable_id)
  values (v_day, v_karol, v_stable);
  insert into public.schedule_slots (schedule_day_id, instructor_id, hour, seats, place_id)
  select v_day, v_karol, h, case when h >= 13 then 1 else 0 end, private.default_place_id(v_stable)
  from generate_series(10, 15) h;

  perform set_config('app.stable_a', v_stable::text, true);
  perform set_config('app.day_a', v_day::text, true);
  perform set_config('app.day_b', v_day_b::text, true);
  perform set_config('app.joanna', v_joanna::text, true);
  perform set_config('app.karol', v_karol::text, true);
  perform set_config('app.tomasz', v_tomasz::text, true);
  perform set_config('app.bella', (select id::text from public.horses where stable_id = v_stable and name = 'Bella'), true);
  perform set_config('app.kasztan', (select id::text from public.horses where stable_id = v_stable and name = 'Kasztan'), true);

  if p_linked then
    perform pg_temp.link_account_to_karol();
  end if;
end;
$$;

-- Powiazanie jak w seedzie (Joanna): z sesji kolumny account_id nie da sie zapisac.
create function pg_temp.link_account_to_karol() returns void
language sql
as $$
  update public.instructors set account_id = '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a'
  where id = current_setting('app.karol')::bigint;
$$;

-- Zapis wstawiony jako postgres (poza RLS i maszyna stanow) - tlo scenariusza: cudze zapisy na slotach Karola.
create function pg_temp.seed_booking(p_instructor bigint, p_hour int, p_rider uuid, p_status text) returns bigint
language sql
as $$
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (current_setting('app.day_a')::bigint, p_instructor, p_hour, p_rider, p_status)
  returning id;
$$;

-- Zapis z sesji - tak jak sklada go strona osrodka (stan domyslny, jezdziec z sesji). Zwraca SQLSTATE odmowy
-- albo NULL, gdy wiersz powstal.
create function pg_temp.book(p_day bigint, p_instructor bigint, p_hour int) returns text
language plpgsql
as $$
declare
  v int;
  v_state text;
begin
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
  values (p_day, p_instructor, p_hour, (select auth.uid()));
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: zapis z sesji wstawil % wierszy', v;
  end if;
  return null;
exception when others then
  get stacked diagnostics v_state = returned_sqlstate;
  -- Blad samego dowodu (raise exception 'FAIL: ...') ma isc dalej, nie udawac odmowy bazy.
  if v_state = 'P0001' then
    raise;
  end if;
  return v_state;
end;
$$;

\echo '=== Zakaz wlasnego slotu: konto powiazane z instruktorem nie zapisuje sie na jego slot (SB087) ==='

begin;
do $$ begin perform pg_temp.both_sides_setup(true); end $$;

-- Slot Karola o 15 bez wolnych miejsc: aktywny zapis Piotra.
do $$
begin
  perform pg_temp.seed_booking(current_setting('app.karol')::bigint, 15, '44444444-4444-4444-4444-444444444444', 'active');
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v int;
  v_state text;
  v_day_a bigint := current_setting('app.day_a')::bigint;
  v_karol bigint := current_setting('app.karol')::bigint;
begin
  v_state := pg_temp.book(v_day_a, v_karol, 13);
  if v_state is distinct from 'SB087' then
    raise exception 'FAIL: zapis na wlasny slot (wolne miejsce) - % zamiast SB087', coalesce(v_state, 'zapis powstal');
  end if;
  raise notice 'PASS: zapis na slot instruktora powiazanego z kontem - SB087';

  -- Regula jest bezwzgledna: odpowiada przed limitem miejsc, zeby komunikat mowil prawdziwy powod.
  v_state := pg_temp.book(v_day_a, v_karol, 15);
  if v_state is distinct from 'SB087' then
    raise exception 'FAIL: zapis na wlasny slot bez wolnych miejsc - % zamiast SB087', coalesce(v_state, 'zapis powstal');
  end if;
  raise notice 'PASS: takze na wlasnym slocie bez wolnych miejsc odmowa to SB087, nie SB009';

  select count(*) into v from public.bookings where rider_id = '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
  if v <> 0 then
    raise exception 'FAIL: po odmowach konto ma % zapisow', v;
  end if;
  raise notice 'PASS: po odmowach konto nie ma zadnego zapisu';
end $$;

\echo '=== To samo konto zapisuje sie u innego instruktora: w tym samym osrodku i w innym osrodku ==='

do $$
declare
  v int;
  v_state text;
  v_joanna bigint := current_setting('app.joanna')::bigint;
  v_tomasz bigint := current_setting('app.tomasz')::bigint;
begin
  v_state := pg_temp.book(current_setting('app.day_a')::bigint, v_joanna, 12);
  if v_state is not null then
    raise exception 'FAIL: zapis u innego instruktora tego samego osrodka odmowiony (%)', v_state;
  end if;
  raise notice 'PASS: zapis na slot innego instruktora w tym samym osrodku (Joanna Wrona, 12:00)';

  v_state := pg_temp.book(current_setting('app.day_b')::bigint, v_tomasz, 11);
  if v_state is not null then
    raise exception 'FAIL: zapis w innym osrodku odmowiony (%)', v_state;
  end if;
  raise notice 'PASS: zapis na slot w innym osrodku (Tomasz Lis, 11:00)';

  select count(*) into v from public.bookings
  where rider_id = '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a' and status = 'pending'
    and ((instructor_id = v_joanna and hour = 12) or (instructor_id = v_tomasz and hour = 11));
  if v <> 2 then
    raise exception 'FAIL: konto czyta % swoich zapisow oczekujacych zamiast 2', v;
  end if;
  raise notice 'PASS: oba zapisy sa oczekujace i konto je czyta';
end $$;

\echo '=== Zakaz wlasnego slotu dotyczy takze powiazania z instruktorem nieaktywnym ==='

-- Wlasciciel dezaktywuje instruktora - tym samym UPDATE co strona Instruktorzy, przez RLS.
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v int;
begin
  update public.instructors set active = false
   where id = current_setting('app.karol')::bigint and stable_id = current_setting('app.stable_a')::bigint;
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: wlasciciel nie zdezaktywowal instruktora (% wierszy)', v;
  end if;
end $$;

set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v_state text;
  v_active boolean;
begin
  select active into v_active from public.my_instructor();
  if v_active is distinct from false then
    raise exception 'FAIL: konto nie widzi swojego instruktora jako nieaktywnego (%)', v_active;
  end if;

  v_state := pg_temp.book(current_setting('app.day_a')::bigint, current_setting('app.karol')::bigint, 13);
  if v_state is distinct from 'SB087' then
    raise exception 'FAIL: zapis na slot nieaktywnego instruktora powiazanego z kontem - % zamiast SB087',
      coalesce(v_state, 'zapis powstal');
  end if;
  raise notice 'PASS: powiazanie z instruktorem nieaktywnym - zapis na jego slot to dalej SB087';
end $$;

-- To nie dezaktywacja odmawia: slot zostaje w ulozonym dniu i jezdziec bez powiazania sie na niego zapisuje.
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  v_state text;
begin
  v_state := pg_temp.book(current_setting('app.day_a')::bigint, current_setting('app.karol')::bigint, 13);
  if v_state is not null then
    raise exception 'FAIL: jezdziec bez powiazania nie zapisal sie na slot nieaktywnego instruktora (%)', v_state;
  end if;
  raise notice 'PASS: ten sam slot przyjmuje zapis jezdzca bez powiazania (odmawia regula, nie dezaktywacja)';
end $$;

rollback;

\echo '=== Zapis zlozony przed powiazaniem konta z instruktorem zostaje nietkniety ==='

begin;
do $$ begin perform pg_temp.both_sides_setup(false); end $$;

-- Tlo: na slot Karola o 13 czeka tez Piotr (cudzy zapis oczekujacy - o nim konto bedzie decydowac).
do $$
begin
  perform set_config('app.piotr_13', pg_temp.seed_booking(
    current_setting('app.karol')::bigint, 13, '44444444-4444-4444-4444-444444444444', 'pending')::text, true);
end $$;

-- Konto jeszcze bez powiazania zapisuje sie u Karola jak kazdy jezdziec: o 13 i o 14.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v_state text;
  v_day_a bigint := current_setting('app.day_a')::bigint;
  v_karol bigint := current_setting('app.karol')::bigint;
begin
  v_state := coalesce(pg_temp.book(v_day_a, v_karol, 13), pg_temp.book(v_day_a, v_karol, 14));
  if v_state is not null then
    raise exception 'FAIL: konto bez powiazania nie zapisalo sie na slot Karola (%)', v_state;
  end if;
  perform set_config('app.own_13', (select id::text from public.bookings
    where rider_id = (select auth.uid()) and instructor_id = v_karol and hour = 13), true);
  perform set_config('app.own_14', (select id::text from public.bookings
    where rider_id = (select auth.uid()) and instructor_id = v_karol and hour = 14), true);
  raise notice 'PASS: konto bez powiazania zapisuje sie na sloty Karola (13:00 i 14:00, oczekujace)';
end $$;

-- Wlasciciel przyjmuje zapis o 14; potem konto zostaje powiazane z Karolem (jak przyjecie zaproszenia, #171).
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
begin
  if public.accept_booking(current_setting('app.own_14')::bigint) is distinct from 'active' then
    raise exception 'FAIL: wlasciciel nie przyjal zapisu konta sprzed powiazania';
  end if;
end $$;

reset role;
do $$ begin perform pg_temp.link_account_to_karol(); end $$;

do $$
declare
  v int;
begin
  select count(*) into v from public.bookings
  where rider_id = '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a' and cancelled_at is null and cancelled_by is null
    and rejected_at is null
    and ((id = current_setting('app.own_13')::bigint and status = 'pending')
      or (id = current_setting('app.own_14')::bigint and status = 'active' and accepted_at is not null));
  if v <> 2 then
    raise exception 'FAIL: powiazanie konta z instruktorem zmienilo zapisy zlozone wczesniej (% z 2 bez zmian)', v;
  end if;
  raise notice 'PASS: po powiazaniu zapis oczekujacy i aktywny na slot tego instruktora sa bez zmian';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v int;
  v_state text;
begin
  select count(*) into v from public.bookings
  where rider_id = (select auth.uid()) and status in ('pending', 'active');
  if v <> 2 then
    raise exception 'FAIL: po powiazaniu konto czyta % swoich zapisow zamiast 2', v;
  end if;
  raise notice 'PASS: konto dalej czyta oba swoje zapisy';

  -- Zakaz dziala od powiazania: nowego zapisu na ten slot juz nie zlozy.
  v_state := pg_temp.book(current_setting('app.day_a')::bigint, current_setting('app.karol')::bigint, 15);
  if v_state is distinct from 'SB087' then
    raise exception 'FAIL: nowy zapis na wlasny slot po powiazaniu - % zamiast SB087', coalesce(v_state, 'zapis powstal');
  end if;
  raise notice 'PASS: nowy zapis na wlasny slot po powiazaniu - SB087';
end $$;

\echo '=== O wlasnym zapisie na swoim slocie konto nie decyduje: nie przyjmuje, nie odrzuca, nie przydziela sobie konia ==='

do $$
declare
  v int;
  v_own boolean;
  v_ids bigint[];
  v_own_13 bigint := current_setting('app.own_13')::bigint;
  v_own_14 bigint := current_setting('app.own_14')::bigint;
  v_kasztan bigint := current_setting('app.kasztan')::bigint;
begin
  begin
    perform public.accept_booking(v_own_13);
    raise exception 'FAIL: konto przyjelo wlasny zapis na swoim slocie';
  exception when sqlstate 'SB066' then
    raise notice 'PASS: przyjecie wlasnego zapisu na swoim slocie - SB066';
  end;
  begin
    perform public.reject_booking(v_own_13, 'Sam sobie odmawiam');
    raise exception 'FAIL: konto odrzucilo wlasny zapis na swoim slocie';
  exception when sqlstate 'SB066' then
    raise notice 'PASS: odrzucenie wlasnego zapisu na swoim slocie - SB066';
  end;

  -- Wlasnego zapisu nie ma wsrod zapisow do przyjecia; cudzy zapis na tym samym slocie jest (o nim konto decyduje).
  select array_agg(booking_id order by booking_id) into v_ids from public.get_pending_bookings();
  if v_ids is distinct from array[current_setting('app.piotr_13')::bigint] or public.count_pending_bookings() <> 1 then
    raise exception 'FAIL: zapisy do przyjecia konta: % (licznik %), oczekiwany tylko zapis Piotra',
      v_ids, public.count_pending_bookings();
  end if;
  raise notice 'PASS: zapisy do przyjecia - cudzy zapis na swoim slocie tak, wlasny nie (lista i licznik)';

  -- „Moje sloty” dostaja ten zapis oznaczony jako wlasny - strona nie pokazuje przy nim przydzialu konia (#168).
  select count(*), bool_and(own) into v, v_own from public.get_my_slot_bookings(current_date);
  if v <> 1 or v_own is distinct from true
     or (select booking_id from public.get_my_slot_bookings(current_date)) is distinct from v_own_14 then
    raise exception 'FAIL: get_my_slot_bookings zwraca % zapisow, own = % - oczekiwany jeden, wlasny', v, v_own;
  end if;
  raise notice 'PASS: wlasny zapis na swoim slocie jest w get_my_slot_bookings oznaczony jako wlasny (own)';

  begin
    perform public.assign_my_slot_horse(v_own_14, v_kasztan);
    raise exception 'FAIL: konto przydzielilo sobie konia przez assign_my_slot_horse';
  exception when insufficient_privilege then
    raise notice 'PASS: przydzial konia wlasnemu zapisowi przez assign_my_slot_horse - 42501';
  end;
  begin
    update public.bookings set horse_id = v_kasztan where id = v_own_14;
    get diagnostics v = row_count;
    raise exception 'FAIL: konto przydzielilo sobie konia bezposrednim UPDATE (% wierszy)', v;
  exception when insufficient_privilege then
    raise notice 'PASS: przydzial konia wlasnemu zapisowi bezposrednim UPDATE - 42501';
  end;
end $$;

reset role;

do $$
declare
  v int;
begin
  select count(*) into v from public.bookings
  where (id = current_setting('app.own_13')::bigint and status = 'pending')
     or (id = current_setting('app.own_14')::bigint and status = 'active' and horse_id is null);
  if v <> 2 then
    raise exception 'FAIL: po odmowach wlasne zapisy konta zmienily sie w bazie (% z 2 bez zmian)', v;
  end if;
  raise notice 'PASS: po odmowach w bazie - zapis o 13 dalej oczekujacy, zapis o 14 aktywny bez konia';
end $$;

-- O takim zapisie decyduje wlasciciel: przyjmuje go i przydziela konia.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v int;
  v_status text;
begin
  v_status := public.accept_booking(current_setting('app.own_13')::bigint);
  if v_status is distinct from 'active' then
    raise exception 'FAIL: wlasciciel nie przyjal zapisu konta na slot jego instruktora (%)', v_status;
  end if;
  update public.bookings set horse_id = current_setting('app.bella')::bigint
   where id = current_setting('app.own_14')::bigint;
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: wlasciciel nie przydzielil konia zapisowi konta (% wierszy)', v;
  end if;
  raise notice 'PASS: o zapisie konta na slot jego instruktora decyduje wlasciciel (przyjecie, przydzial konia)';
end $$;

-- Wlasny zapis - takze na swoim slocie - konto odwoluje jako jezdziec.
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v int;
  v_by text;
begin
  update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'rider'
   where id = current_setting('app.own_14')::bigint;
  get diagnostics v = row_count;
  select cancelled_by into v_by from public.bookings where id = current_setting('app.own_14')::bigint;
  if v <> 1 or v_by is distinct from 'rider' then
    raise exception 'FAIL: odwolanie wlasnego zapisu na swoim slocie: % wierszy, odwolal %', v, v_by;
  end if;
  raise notice 'PASS: wlasny zapis na swoim slocie konto odwoluje jako jezdziec';
end $$;

rollback;

\echo '=== Kto dziala na zapisie: cudzego zapisu na swoim slocie konto nie odwola - przyjmuje go albo odrzuca ==='

begin;
do $$ begin perform pg_temp.both_sides_setup(true); end $$;

-- Cudze zapisy na slotach Karola: aktywny Piotra o 15, oczekujace Piotra o 13 i Anny o 14.
do $$
declare
  v_karol bigint := current_setting('app.karol')::bigint;
begin
  perform set_config('app.piotr_15', pg_temp.seed_booking(v_karol, 15, '44444444-4444-4444-4444-444444444444', 'active')::text, true);
  perform set_config('app.piotr_13', pg_temp.seed_booking(v_karol, 13, '44444444-4444-4444-4444-444444444444', 'pending')::text, true);
  perform set_config('app.anna_14', pg_temp.seed_booking(v_karol, 14, '33333333-3333-3333-3333-333333333333', 'pending')::text, true);
end $$;

-- Wlasne zapisy konta u innych instruktorow: Joanna o 12 (wlasciciel go przyjmie) i Tomasz o 11 (zostaje oczekujacy).
set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v_state text;
  v_joanna bigint := current_setting('app.joanna')::bigint;
  v_tomasz bigint := current_setting('app.tomasz')::bigint;
begin
  v_state := coalesce(pg_temp.book(current_setting('app.day_a')::bigint, v_joanna, 12),
                      pg_temp.book(current_setting('app.day_b')::bigint, v_tomasz, 11));
  if v_state is not null then
    raise exception 'FAIL: konto nie zapisalo sie u innych instruktorow (%)', v_state;
  end if;
  perform set_config('app.own_joanna_12', (select id::text from public.bookings
    where rider_id = (select auth.uid()) and instructor_id = v_joanna and hour = 12), true);
  perform set_config('app.own_tomasz_11', (select id::text from public.bookings
    where rider_id = (select auth.uid()) and instructor_id = v_tomasz and hour = 11), true);
end $$;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
begin
  if public.accept_booking(current_setting('app.own_joanna_12')::bigint) is distinct from 'active' then
    raise exception 'FAIL: wlasciciel nie przyjal zapisu konta u Joanny';
  end if;
end $$;

set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v int;
  v_total int := 0;
  v_by text;
  v_status text;
begin
  -- Aktywny zapis na swoim slocie konto czyta (RLS), ale odwolac go nie moze - ani jako osrodek, ani jako jezdziec.
  select count(*) into v from public.bookings where id = current_setting('app.piotr_15')::bigint and status = 'active';
  if v <> 1 then
    raise exception 'FAIL: konto nie czyta aktywnego zapisu na swoim slocie (% wierszy)', v;
  end if;
  -- Cudzy zapis na swoim slocie nie jest w „Moich slotach” oznaczony jako wlasny - przy nim konto przydziela konia.
  select count(*) into v from public.get_my_slot_bookings(current_date)
  where booking_id = current_setting('app.piotr_15')::bigint and not own;
  if v <> 1 then
    raise exception 'FAIL: cudzy zapis na swoim slocie jest w get_my_slot_bookings oznaczony jako wlasny';
  end if;
  foreach v_by in array array['stable', 'rider'] loop
    update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = v_by
     where id in (current_setting('app.piotr_15')::bigint, current_setting('app.piotr_13')::bigint);
    get diagnostics v = row_count;
    v_total := v_total + v;
  end loop;
  if v_total <> 0 then
    raise exception 'FAIL: konto odwolalo % cudzych zapisow na swoim slocie', v_total;
  end if;
  raise notice 'PASS: odwolanie cudzego zapisu na swoim slocie - aktywnego i oczekujacego - dotyka 0 wierszy';

  -- Przyjecie i odrzucenie dzialaja jak dotad.
  v_status := public.accept_booking(current_setting('app.anna_14')::bigint);
  if v_status is distinct from 'active' then
    raise exception 'FAIL: konto nie przyjelo cudzego zapisu na swoim slocie (%)', v_status;
  end if;
  v_status := public.reject_booking(current_setting('app.piotr_13')::bigint, 'Zmiana planu dnia');
  if v_status is distinct from 'rejected' then
    raise exception 'FAIL: konto nie odrzucilo cudzego zapisu na swoim slocie (%)', v_status;
  end if;
  raise notice 'PASS: cudzy zapis na swoim slocie konto przyjmuje i odrzuca jak dotad';
end $$;

\echo '=== Wlasny zapis konto odwoluje jako jezdziec, wlasciciel cudzy - jako osrodek ==='

do $$
declare
  v int;
  v_joanna_12 bigint := current_setting('app.own_joanna_12')::bigint;
  v_tomasz_11 bigint := current_setting('app.own_tomasz_11')::bigint;
begin
  -- „Kto odwolal” mowi prawde: przy wlasnym zapisie konto nie wpisze osrodka.
  begin
    update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'stable'
     where id = v_joanna_12;
    raise exception 'FAIL: konto odwolalo wlasny zapis jako osrodek';
  exception when insufficient_privilege then
    raise notice 'PASS: wlasnego zapisu konto nie odwola jako osrodek (42501)';
  end;

  update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'rider'
   where id in (v_joanna_12, v_tomasz_11);
  get diagnostics v = row_count;
  if v <> 2 then
    raise exception 'FAIL: konto odwolalo % wlasnych zapisow zamiast 2 (aktywny i oczekujacy)', v;
  end if;
  select count(*) into v from public.bookings
  where id in (v_joanna_12, v_tomasz_11) and status = 'cancelled' and cancelled_by = 'rider';
  if v <> 2 then
    raise exception 'FAIL: odwolanie wlasnych zapisow zapisane inaczej niz przez jezdzca (% z 2)', v;
  end if;
  raise notice 'PASS: wlasny zapis - aktywny i oczekujacy - konto odwoluje jako jezdziec (cancelled_by = rider)';
end $$;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v int;
  v_by text;
  v_piotr_15 bigint := current_setting('app.piotr_15')::bigint;
begin
  begin
    update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'rider'
     where id = v_piotr_15;
    raise exception 'FAIL: wlasciciel odwolal cudzy zapis jako jezdziec';
  exception when insufficient_privilege then
    raise notice 'PASS: wlasciciel nie odwola cudzego zapisu jako jezdziec (42501)';
  end;

  update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'stable'
   where id = v_piotr_15;
  get diagnostics v = row_count;
  select cancelled_by into v_by from public.bookings where id = v_piotr_15;
  if v <> 1 or v_by is distinct from 'stable' then
    raise exception 'FAIL: odwolanie przez wlasciciela: % wierszy, odwolal %', v, v_by;
  end if;
  raise notice 'PASS: odwolanie przez wlasciciela to dalej odwolanie przez osrodek (cancelled_by = stable)';
end $$;

reset role;

do $$
declare
  v int;
begin
  select count(*) into v from public.bookings
  where (id = current_setting('app.piotr_15')::bigint and status = 'cancelled' and cancelled_by = 'stable')
     or (id = current_setting('app.anna_14')::bigint and status = 'active')
     or (id = current_setting('app.piotr_13')::bigint and status = 'rejected' and rejection_source = 'stable')
     or (id in (current_setting('app.own_joanna_12')::bigint, current_setting('app.own_tomasz_11')::bigint)
         and status = 'cancelled' and cancelled_by = 'rider');
  if v <> 5 then
    raise exception 'FAIL: stan zapisow w bazie po scenariuszu: % z 5 zgodnych', v;
  end if;
  raise notice 'PASS: w bazie - kazdy zapis ma strone, ktora naprawde na nim dzialala';
end $$;

rollback;

\echo '=== Strone wyznacza relacja do zapisu, nie rodzaj konta ==='

-- Rodzaj konta (profiles.role) nie mowi, po ktorej stronie zapisu jest konto: tu wlasciciel ma konto osoby
-- (cel ADR-0007 - ostatni krok; z aplikacji jeszcze niedostepny, wiec rodzaj zmienia sam dowod jako postgres),
-- a konto powiazane z instruktorem ma rodzaj instructor (jak dzisiejsze konta instruktorow przed #168).
begin;
do $$ begin perform pg_temp.both_sides_setup(true); end $$;

do $$
declare
  v_karol bigint := current_setting('app.karol')::bigint;
begin
  perform set_config('app.piotr_15', pg_temp.seed_booking(v_karol, 15, '44444444-4444-4444-4444-444444444444', 'active')::text, true);
  perform set_config('app.piotr_13', pg_temp.seed_booking(v_karol, 13, '44444444-4444-4444-4444-444444444444', 'pending')::text, true);
  -- Wlasny zapis konta u Joanny (oczekujacy) - zlozony, zanim konto zmienilo rodzaj.
  perform set_config('app.own_joanna_12', pg_temp.seed_booking(
    current_setting('app.joanna')::bigint, 12, '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'pending')::text, true);

  update public.profiles set role = 'rider' where id = '11111111-1111-1111-1111-111111111111';
  update public.profiles set role = 'instructor' where id = '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v int;
  v_by text;
  v_status text;
  v_piotr_13 bigint := current_setting('app.piotr_13')::bigint;
  v_piotr_15 bigint := current_setting('app.piotr_15')::bigint;
begin
  -- Zapis oczekujacy osrodek odrzuca, nie odwoluje - takze gdy wlasciciel ma konto osoby.
  foreach v_by in array array['rider', 'stable'] loop
    begin
      update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = v_by
       where id = v_piotr_13;
      raise exception 'FAIL: wlasciciel z kontem osoby odwolal cudzy zapis oczekujacy (jako %)', v_by;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  select status into v_status from public.bookings where id = v_piotr_13;
  if v_status is distinct from 'pending' then
    raise exception 'FAIL: cudzy zapis oczekujacy zmienil stan na %', v_status;
  end if;
  raise notice 'PASS: wlasciciel z kontem osoby nie odwola cudzego zapisu oczekujacego (42501)';

  begin
    update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'rider'
     where id = v_piotr_15;
    raise exception 'FAIL: wlasciciel z kontem osoby odwolal cudzy zapis jako jezdziec';
  exception when insufficient_privilege then
    raise notice 'PASS: wlasciciel z kontem osoby nie odwola cudzego zapisu jako jezdziec (42501)';
  end;

  update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'stable'
   where id = v_piotr_15;
  get diagnostics v = row_count;
  select cancelled_by into v_by from public.bookings where id = v_piotr_15;
  if v <> 1 or v_by is distinct from 'stable' then
    raise exception 'FAIL: odwolanie przez wlasciciela z kontem osoby: % wierszy, odwolal %', v, v_by;
  end if;
  raise notice 'PASS: wlasciciel z kontem osoby odwoluje cudzy zapis aktywny jako osrodek';
end $$;

set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v int;
  v_by text;
  v_own bigint := current_setting('app.own_joanna_12')::bigint;
begin
  begin
    update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'stable' where id = v_own;
    raise exception 'FAIL: konto rodzaju instructor odwolalo wlasny zapis jako osrodek';
  exception when insufficient_privilege then
    raise notice 'PASS: konto rodzaju instructor nie odwola wlasnego zapisu jako osrodek (42501)';
  end;

  update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'rider' where id = v_own;
  get diagnostics v = row_count;
  select cancelled_by into v_by from public.bookings where id = v_own;
  if v <> 1 or v_by is distinct from 'rider' then
    raise exception 'FAIL: wlasny zapis oczekujacy konta rodzaju instructor: % wierszy, odwolal %', v, v_by;
  end if;
  raise notice 'PASS: konto rodzaju instructor odwoluje wlasny zapis oczekujacy jako jezdziec';
end $$;

rollback;
