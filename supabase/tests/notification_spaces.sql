-- Dowod: powiadomienia konta po obu stronach (#166, spec #162, ADR-0007, GLOSSARY „Powiadomienie”, „Instruktor”).
--
-- Gwarancje w bazie, nie w aplikacji - dla konta osoby (profiles.role = 'rider') powiazanego z instruktorem:
--   * konto dostaje oba rodzaje powiadomien, kazde raz: o zapisach na swoje sloty (nowy zapis oczekujacy,
--     odwolanie przez jezdzca - przestrzen „Uczę”) i o wlasnych zapisach (przyjecie, odrzucenie z powodem,
--     odwolanie przez osrodek - przestrzen „Jeżdżę”); public.get_my_notifications() oddaje mu jedne i drugie,
--   * nikt nie dostaje powiadomienia o wlasnym dzialaniu: jezdziec zapisu nie jest odbiorca powiadomien osrodka
--     o tym zapisie - takze gdy jest kontem instruktora slotu (zapis sprzed powiazania) albo wlascicielem osrodka,
--   * dezaktywacja instruktora kasuje w tej samej transakcji powiadomienia przestrzeni „Uczę” powiazanego konta
--     (zawieraja nazwiska jezdzcow osrodka); powiadomienia o wlasnych zapisach konta i powiadomienia wlasciciela
--     zostaja; zdezaktywowany nie dostaje nowych, a ponowna aktywacja nie przywraca skasowanych,
--   * utrata powiazania konta z instruktorem (odlaczenie albo przejscie instruktora na inne konto) kasuje te same
--     powiadomienia; nowe konto instruktora ich nie dziedziczy; wlasciciel swoich nie traci.
--
-- Konta po obu stronach nie da sie jeszcze utworzyc z aplikacji (#168, #171) - skrypt buduje je sam, tak jak
-- booking_both_sides.sql: jako postgres, `update instructors set account_id`. Persony: konto osoby 0a0a0a0a...
-- (tylko w transakcji) powiazane z Karolem Jasnym (Stadnina Pod Dębem, w seedzie bez konta i bez grafiku),
-- wlasciciel 1111..., jezdzcy Anna 3333... i Piotr 4444..., Joanna Wrona 9999... (inny instruktor tego samego
-- osrodka), Tomasz Lis i wlascicielka 2222... (Stajnia Nad Rzeką - inny osrodek). Kazdy scenariusz we wlasnej
-- transakcji z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/notification_spaces.sql

\set ON_ERROR_STOP on

-- Wspolne przygotowanie (jako postgres): konto osoby Karola; Karol pracuje jutro z 1 miejscem o 13, 14 i 15
-- (suma z Joanna w kazdej godzinie = 2 konie dnia). p_linked - czy konto jest juz powiazane z instruktorem
-- (scenariusz „zapis sprzed powiazania” wiaze je sam, po zapisie).
create function pg_temp.spaces_setup(p_linked boolean) returns void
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
  if exists (select 1 from public.notifications) then
    raise exception 'Swiezy seed ma powiadomienia - uruchom npx supabase db reset';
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

  if p_linked then
    perform pg_temp.link_karol_to('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a');
  end if;
end;
$$;

-- Powiazanie jak w seedzie (Joanna): z sesji kolumny account_id nie da sie zapisac. NULL - instruktor bez konta.
create function pg_temp.link_karol_to(p_account uuid) returns void
language sql
as $$
  update public.instructors set account_id = p_account where id = current_setting('app.karol')::bigint;
$$;

-- Zapis z sesji - tak jak sklada go strona osrodka (stan domyslny, jezdziec z sesji). Zwraca id zapisu.
create function pg_temp.book(p_day bigint, p_instructor bigint, p_hour int) returns bigint
language plpgsql
as $$
declare
  v_id bigint;
begin
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
  values (p_day, p_instructor, p_hour, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- Zapis na slot Stadniny Pod Dębem (jutro) z sesji; id trafia do ustawienia app.<p_name>.
create function pg_temp.book_a(p_name text, p_instructor text, p_hour int) returns void
language sql
as $$
  select set_config('app.' || p_name,
    pg_temp.book(current_setting('app.day_a')::bigint, current_setting('app.' || p_instructor)::bigint, p_hour)::text,
    true);
$$;

-- Odwolanie zapisu z sesji - tym samym UPDATE co aplikacja; musi dotknac dokladnie jednego wiersza.
create function pg_temp.cancel(p_booking bigint, p_by text) returns void
language plpgsql
as $$
declare
  v int;
begin
  update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = p_by where id = p_booking;
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: odwolanie zapisu % jako % dotknelo % wierszy', p_booking, p_by, v;
  end if;
end;
$$;

-- Wlasciciel zmienia aktywnosc Karola - tym samym UPDATE co strona Instruktorzy, przez RLS.
create function pg_temp.set_karol_active(p_active boolean) returns void
language plpgsql
as $$
declare
  v int;
begin
  update public.instructors set active = p_active
   where id = current_setting('app.karol')::bigint and stable_id = current_setting('app.stable_a')::bigint;
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: wlasciciel nie zmienil aktywnosci instruktora (% wierszy)', v;
  end if;
end;
$$;

-- Ponizsze liczniki czyta sie jako postgres (bez RLS).
-- Liczba powiadomien odbiorcy o danym rodzaju dla zapisu.
create function pg_temp.notified(p_recipient uuid, p_kind text, p_booking bigint) returns int
language sql
as $$
  select count(*)::int from public.notifications n
  where n.recipient_id = p_recipient and n.kind = p_kind and n.booking_id = p_booking;
$$;

-- Liczba powiadomien odbiorcy z jednej strony zapisu: 'stable' - o zapisach na sloty (nowy zapis oczekujacy,
-- odwolanie przez jezdzca), 'rider' - o wlasnych zapisach (pozostale rodzaje).
create function pg_temp.side_count(p_recipient uuid, p_side text) returns int
language sql
as $$
  select count(*)::int from public.notifications n
  where n.recipient_id = p_recipient
    and (n.kind in ('booking_pending', 'booking_cancelled_by_rider')) = (p_side = 'stable');
$$;

\echo '=== Konto po obu stronach dostaje oba rodzaje powiadomien, kazde raz ==='

begin;
do $$ begin perform pg_temp.spaces_setup(true); end $$;

-- Anna czeka u Karola o 13.
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('anna_13', 'karol', 13); end $$;

-- Konto zapisuje sie jak kazdy jezdziec: u Joanny o 12 i u Tomasza Lisa (inny osrodek) o 11.
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$
begin
  perform pg_temp.book_a('own_joanna_12', 'joanna', 12);
  perform set_config('app.own_tomasz_11',
    pg_temp.book(current_setting('app.day_b')::bigint, current_setting('app.tomasz')::bigint, 11)::text, true);
end $$;

-- Wlasciciel przyjmuje zapis konta u Joanny; wlascicielka drugiego osrodka odrzuca jego zapis u Tomasza.
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$
begin
  if public.accept_booking(current_setting('app.own_joanna_12')::bigint) is distinct from 'active' then
    raise exception 'FAIL: wlasciciel nie przyjal zapisu konta u Joanny';
  end if;
end $$;

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
do $$
begin
  if public.reject_booking(current_setting('app.own_tomasz_11')::bigint, 'Grupa jest pelna') is distinct from 'rejected' then
    raise exception 'FAIL: wlascicielka drugiego osrodka nie odrzucila zapisu konta';
  end if;
end $$;

-- Konto - jako instruktor slotu - przyjmuje zapis Anny; Anna go potem odwoluje.
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$
begin
  if public.accept_booking(current_setting('app.anna_13')::bigint) is distinct from 'active' then
    raise exception 'FAIL: konto nie przyjelo zapisu na swoj slot';
  end if;
end $$;

set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
do $$ begin perform pg_temp.cancel(current_setting('app.anna_13')::bigint, 'rider'); end $$;

-- Wlasciciel odwoluje przyjety zapis konta u Joanny.
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$ begin perform pg_temp.cancel(current_setting('app.own_joanna_12')::bigint, 'stable'); end $$;

reset role;

do $$
declare
  v_account constant uuid := '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
  v_anna_13 bigint := current_setting('app.anna_13')::bigint;
  v_own_joanna_12 bigint := current_setting('app.own_joanna_12')::bigint;
  v_own_tomasz_11 bigint := current_setting('app.own_tomasz_11')::bigint;
  v int;
begin
  if pg_temp.notified(v_account, 'booking_pending', v_anna_13) <> 1
     or pg_temp.notified(v_account, 'booking_cancelled_by_rider', v_anna_13) <> 1 then
    raise exception 'FAIL: konto nie dostalo po jednym powiadomieniu o zapisie Anny na swoj slot (nowy: %, odwolany: %)',
      pg_temp.notified(v_account, 'booking_pending', v_anna_13),
      pg_temp.notified(v_account, 'booking_cancelled_by_rider', v_anna_13);
  end if;
  raise notice 'PASS: zapis na swoj slot - konto dostaje nowy zapis oczekujacy i odwolanie przez jezdzca, kazde raz';

  if pg_temp.notified(v_account, 'booking_accepted', v_own_joanna_12) <> 1
     or pg_temp.notified(v_account, 'booking_cancelled_by_stable', v_own_joanna_12) <> 1
     or pg_temp.notified(v_account, 'booking_rejected', v_own_tomasz_11) <> 1 then
    raise exception 'FAIL: konto nie dostalo po jednym powiadomieniu o wlasnych zapisach (przyjecie: %, odwolanie przez osrodek: %, odrzucenie: %)',
      pg_temp.notified(v_account, 'booking_accepted', v_own_joanna_12),
      pg_temp.notified(v_account, 'booking_cancelled_by_stable', v_own_joanna_12),
      pg_temp.notified(v_account, 'booking_rejected', v_own_tomasz_11);
  end if;
  raise notice 'PASS: wlasne zapisy - konto dostaje przyjecie, odwolanie przez osrodek i odrzucenie, kazde raz';

  select count(*) into v from public.notifications where recipient_id = v_account;
  if v <> 5 then
    raise exception 'FAIL: konto ma % powiadomien zamiast 5 (dwa o swoim slocie, trzy o wlasnych zapisach)', v;
  end if;
  raise notice 'PASS: nic ponad te piec - o wlasnym zapisie konto nie dostaje powiadomien osrodka';

  -- Druga strona kazdego zdarzenia dostaje swoje jak dotad.
  if pg_temp.notified('11111111-1111-1111-1111-111111111111', 'booking_pending', v_own_joanna_12) <> 1
     or pg_temp.notified('99999999-9999-9999-9999-999999999999', 'booking_pending', v_own_joanna_12) <> 1
     or pg_temp.notified('22222222-2222-2222-2222-222222222222', 'booking_pending', v_own_tomasz_11) <> 1
     or pg_temp.notified('33333333-3333-3333-3333-333333333333', 'booking_accepted', v_anna_13) <> 1
     or pg_temp.notified('11111111-1111-1111-1111-111111111111', 'booking_cancelled_by_rider', v_anna_13) <> 1 then
    raise exception 'FAIL: druga strona zapisow konta albo zapisu na jego slot nie dostala swoich powiadomien';
  end if;
  raise notice 'PASS: osrodki, instruktorka i jezdzczyni po drugiej stronie dostaja swoje powiadomienia jak dotad';
end $$;

-- Konto czyta jedne i drugie jednym odczytem.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  r record;
  v_total int;
  v_stable int;
begin
  select count(*), count(*) filter (where kind in ('booking_pending', 'booking_cancelled_by_rider'))
  into v_total, v_stable
  from public.get_my_notifications();
  if v_total <> 5 or v_stable <> 2 then
    raise exception 'FAIL: konto czyta % powiadomien, w tym % o swoim slocie (oczekiwane 5 i 2)', v_total, v_stable;
  end if;

  select * into r from public.get_my_notifications() n
  where n.kind = 'booking_pending' and n.booking_id = current_setting('app.anna_13')::bigint;
  if r.rider_name is distinct from 'Anna Kowalska' or r.instructor_name <> 'Karol Jasny'
     or r.stable_name <> 'Stadnina Pod Dębem' or r.hour <> 13 then
    raise exception 'FAIL: powiadomienie o zapisie na swoj slot bez jezdzca albo slotu: %', row_to_json(r);
  end if;

  select * into r from public.get_my_notifications() n where n.kind = 'booking_rejected';
  if r.booking_id <> current_setting('app.own_tomasz_11')::bigint or r.reason <> 'Grupa jest pelna'
     or r.instructor_name <> 'Tomasz Lis' or r.stable_name <> 'Stajnia Nad Rzeką' or r.hour <> 11 then
    raise exception 'FAIL: powiadomienie o odrzuceniu wlasnego zapisu bez slotu albo powodu: %', row_to_json(r);
  end if;
  raise notice 'PASS: get_my_notifications oddaje kontu oba rodzaje - z jezdzcem przy swoim slocie i osrodkiem przy wlasnym zapisie';
end $$;

rollback;

\echo '=== Nikt nie dostaje powiadomienia o wlasnym dzialaniu ==='

begin;
do $$ begin perform pg_temp.spaces_setup(false); end $$;

-- Konto jeszcze bez powiazania zapisuje sie u Karola o 14; wlasciciel przyjmuje.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('own_14', 'karol', 14); end $$;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$
begin
  if public.accept_booking(current_setting('app.own_14')::bigint) is distinct from 'active' then
    raise exception 'FAIL: wlasciciel nie przyjal zapisu konta sprzed powiazania';
  end if;
end $$;

-- Konto zostaje powiazane z Karolem (jak przyjecie zaproszenia, #171) i odwoluje swoj zapis na - teraz wlasnym - slocie.
reset role;
do $$ begin perform pg_temp.link_karol_to('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a'); end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$ begin perform pg_temp.cancel(current_setting('app.own_14')::bigint, 'rider'); end $$;
reset role;

do $$
declare
  v_account constant uuid := '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
  v_owner constant uuid := '11111111-1111-1111-1111-111111111111';
  v_own_14 bigint := current_setting('app.own_14')::bigint;
  v int;
begin
  if pg_temp.notified(v_owner, 'booking_cancelled_by_rider', v_own_14) <> 1 then
    raise exception 'FAIL: odwolanie zapisu przez jezdzca nie powiadomilo wlasciciela';
  end if;
  if pg_temp.side_count(v_account, 'stable') <> 0 then
    raise exception 'FAIL: konto dostalo powiadomienie osrodka o odwolaniu wlasnego zapisu na swoim slocie (%)',
      pg_temp.side_count(v_account, 'stable');
  end if;
  select count(*) into v from public.notifications where booking_id = v_own_14;
  if v <> 3 or pg_temp.notified(v_account, 'booking_accepted', v_own_14) <> 1 then
    raise exception 'FAIL: zapis konta ma % powiadomien zamiast 3 (wlasciciel: nowy i odwolany, konto: przyjety)', v;
  end if;
  raise notice 'PASS: odwolanie wlasnego zapisu na swoim slocie powiadamia wlasciciela, nie odwolujacego';
end $$;

-- Regula wynika z relacji do zapisu, nie z rodzaju konta: wlasciciel z wlasnym zapisem w swoim osrodku (cel
-- ADR-0007 - ostatni krok; z aplikacji jeszcze niedostepny, wiec zapis wstawia dowod jako postgres).
do $$
declare
  v_owner constant uuid := '11111111-1111-1111-1111-111111111111';
  v_before int := pg_temp.side_count('11111111-1111-1111-1111-111111111111', 'stable');
  v_id bigint;
begin
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (current_setting('app.day_a')::bigint, current_setting('app.joanna')::bigint, 10, v_owner, 'pending')
  returning id into v_id;

  if pg_temp.notified('99999999-9999-9999-9999-999999999999', 'booking_pending', v_id) <> 1 then
    raise exception 'FAIL: zapis oczekujacy wlasciciela nie powiadomil instruktorki slotu';
  end if;
  if pg_temp.side_count(v_owner, 'stable') <> v_before then
    raise exception 'FAIL: wlasciciel dostal powiadomienie osrodka o wlasnym zapisie';
  end if;
  raise notice 'PASS: wlasny zapis wlasciciela powiadamia instruktorke slotu, nie jego samego';
end $$;

rollback;

\echo '=== Dezaktywacja instruktora kasuje powiadomienia przestrzeni „Uczę” powiazanego konta ==='

begin;
do $$ begin perform pg_temp.spaces_setup(true); end $$;

-- Na sloty Karola czekaja Anna (13) i Piotr (14); konto przyjmuje Piotra, Piotr odwoluje.
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('anna_13', 'karol', 13); end $$;

set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('piotr_14', 'karol', 14); end $$;

set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$
begin
  if public.accept_booking(current_setting('app.piotr_14')::bigint) is distinct from 'active' then
    raise exception 'FAIL: konto nie przyjelo zapisu na swoj slot';
  end if;
  -- Wlasny zapis konta u Joanny o 12.
  perform pg_temp.book_a('own_joanna_12', 'joanna', 12);
end $$;

set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';
do $$ begin perform pg_temp.cancel(current_setting('app.piotr_14')::bigint, 'rider'); end $$;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$
begin
  if public.accept_booking(current_setting('app.own_joanna_12')::bigint) is distinct from 'active' then
    raise exception 'FAIL: wlasciciel nie przyjal zapisu konta u Joanny';
  end if;
end $$;
reset role;

do $$
declare
  v_account constant uuid := '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
begin
  -- Konto: nowy zapis Anny i Piotra, odwolanie Piotra („Uczę”) oraz przyjecie wlasnego zapisu („Jeżdżę”).
  if pg_temp.side_count(v_account, 'stable') <> 3 or pg_temp.side_count(v_account, 'rider') <> 1 then
    raise exception 'FAIL: przed dezaktywacja konto ma % powiadomien o swoich slotach i % o wlasnych zapisach (oczekiwane 3 i 1)',
      pg_temp.side_count(v_account, 'stable'), pg_temp.side_count(v_account, 'rider');
  end if;
  perform set_config('app.owner_before',
    pg_temp.side_count('11111111-1111-1111-1111-111111111111', 'stable')::text, true);
  perform set_config('app.others_before', (select count(*)::text from public.notifications
    where recipient_id not in (v_account, '11111111-1111-1111-1111-111111111111')), true);
end $$;

-- W tej samej transakcji: cofniecie dezaktywacji cofa takze skasowanie - to jedna zmiana, nie dwie.
savepoint before_deactivation;

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$ begin perform pg_temp.set_karol_active(false); end $$;
reset role;

do $$
begin
  if pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable') <> 0 then
    raise exception 'FAIL: tuz po dezaktywacji konto ma dalej % powiadomien o slotach instruktora',
      pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable');
  end if;
end $$;

rollback to savepoint before_deactivation;

do $$
begin
  if not (select active from public.instructors where id = current_setting('app.karol')::bigint)
     or pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable') <> 3 then
    raise exception 'FAIL: cofnieta dezaktywacja nie przywrocila powiadomien konta (%)',
      pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable');
  end if;
  raise notice 'PASS: skasowanie powiadomien jest czescia dezaktywacji - cofniete razem z nia';
end $$;

-- Wlasciciel dezaktywuje instruktora.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$ begin perform pg_temp.set_karol_active(false); end $$;
reset role;

do $$
declare
  v_account constant uuid := '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
  v int;
begin
  if pg_temp.side_count(v_account, 'stable') <> 0 then
    raise exception 'FAIL: po dezaktywacji konto ma dalej % powiadomien o slotach instruktora',
      pg_temp.side_count(v_account, 'stable');
  end if;
  raise notice 'PASS: dezaktywacja instruktora kasuje powiadomienia powiazanego konta o zapisach na jego sloty';

  if pg_temp.side_count(v_account, 'rider') <> 1
     or pg_temp.notified(v_account, 'booking_accepted', current_setting('app.own_joanna_12')::bigint) <> 1 then
    raise exception 'FAIL: dezaktywacja skasowala powiadomienia konta o wlasnych zapisach';
  end if;
  raise notice 'PASS: powiadomienia konta o wlasnych zapisach zostaja';

  select count(*) into v from public.notifications
  where recipient_id not in (v_account, '11111111-1111-1111-1111-111111111111');
  if pg_temp.side_count('11111111-1111-1111-1111-111111111111', 'stable') <> current_setting('app.owner_before')::int
     or v <> current_setting('app.others_before')::int then
    raise exception 'FAIL: dezaktywacja skasowala powiadomienia wlasciciela albo innych kont';
  end if;
  raise notice 'PASS: powiadomienia wlasciciela o tych samych zapisach i powiadomienia innych kont zostaja';
end $$;

-- Konto czyta juz tylko powiadomienia o wlasnych zapisach - bez nazwisk jezdzcow osrodka.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v_kinds text[];
  v_riders text[];
  v int;
begin
  select array_agg(kind order by kind), array_agg(distinct rider_name) into v_kinds, v_riders
  from public.get_my_notifications();
  select count(*) into v from public.notifications;
  if v_kinds is distinct from array['booking_accepted'] or v_riders is distinct from array['Karol Jasny'] or v <> 1 then
    raise exception 'FAIL: zdezaktywowany czyta powiadomienia % z jezdzcami % (% wierszy przez RLS)', v_kinds, v_riders, v;
  end if;
  raise notice 'PASS: zdezaktywowany czyta tylko powiadomienia o wlasnych zapisach';
end $$;

-- Nowy zapis na slot zdezaktywowanego nie powiadamia jego konta; po ponownej aktywacji - znowu tak.
set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('piotr_15', 'karol', 15); end $$;
reset role;

do $$
begin
  if pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable') <> 0
     or pg_temp.notified('11111111-1111-1111-1111-111111111111', 'booking_pending',
                         current_setting('app.piotr_15')::bigint) <> 1 then
    raise exception 'FAIL: zapis na slot zdezaktywowanego instruktora powiadomil jego konto albo pominal wlasciciela';
  end if;
  raise notice 'PASS: zdezaktywowany nie dostaje nowych powiadomien o swoich slotach - dostaje je wlasciciel';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$ begin perform pg_temp.set_karol_active(true); end $$;
reset role;

do $$
begin
  if pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable') <> 0 then
    raise exception 'FAIL: ponowna aktywacja przywrocila skasowane powiadomienia';
  end if;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('anna_15', 'karol', 15); end $$;
reset role;

do $$
begin
  if pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable') <> 1
     or pg_temp.notified('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'booking_pending',
                         current_setting('app.anna_15')::bigint) <> 1 then
    raise exception 'FAIL: po ponownej aktywacji konto nie dostalo powiadomienia o nowym zapisie na swoj slot';
  end if;
  raise notice 'PASS: ponowna aktywacja nie przywraca skasowanych powiadomien, a nowe zapisy powiadamiaja konto jak dotad';
end $$;

rollback;

\echo '=== Utrata powiazania konta z instruktorem kasuje te same powiadomienia ==='

begin;
do $$ begin perform pg_temp.spaces_setup(true); end $$;

-- Anna czeka u Karola o 13; konto ma wlasny zapis u Joanny o 12, przyjety przez wlasciciela.
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('anna_13', 'karol', 13); end $$;

set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('own_joanna_12', 'joanna', 12); end $$;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$
begin
  if public.accept_booking(current_setting('app.own_joanna_12')::bigint) is distinct from 'active' then
    raise exception 'FAIL: wlasciciel nie przyjal zapisu konta u Joanny';
  end if;
end $$;
reset role;

do $$
declare
  v_account constant uuid := '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
  v_owner constant uuid := '11111111-1111-1111-1111-111111111111';
  v_owner_before int;
begin
  if pg_temp.side_count(v_account, 'stable') <> 1 or pg_temp.side_count(v_account, 'rider') <> 1 then
    raise exception 'FAIL: przed odlaczeniem konto ma % powiadomien o swoim slocie i % o wlasnych zapisach (oczekiwane 1 i 1)',
      pg_temp.side_count(v_account, 'stable'), pg_temp.side_count(v_account, 'rider');
  end if;
  v_owner_before := pg_temp.side_count(v_owner, 'stable');

  -- Odlaczenie konta od instruktora (#173 zrobi to funkcja wolana z sesji); instruktor zostaje aktywny, bez konta.
  perform pg_temp.link_karol_to(null);

  if pg_temp.side_count(v_account, 'stable') <> 0 then
    raise exception 'FAIL: po odlaczeniu konto ma dalej % powiadomien o slotach instruktora',
      pg_temp.side_count(v_account, 'stable');
  end if;
  if pg_temp.side_count(v_account, 'rider') <> 1 or pg_temp.side_count(v_owner, 'stable') <> v_owner_before then
    raise exception 'FAIL: odlaczenie skasowalo powiadomienia konta o wlasnych zapisach albo powiadomienia wlasciciela';
  end if;
  if not (select active from public.instructors where id = current_setting('app.karol')::bigint) then
    raise exception 'FAIL: odlaczenie konta zdezaktywowalo instruktora';
  end if;
  raise notice 'PASS: odlaczenie konta od instruktora kasuje jego powiadomienia o slotach; wlasne i wlasciciela zostaja';
end $$;

-- Instruktor przechodzi na inne konto: dotychczasowe traci powiadomienia, nowe ich nie dziedziczy.
do $$ begin perform pg_temp.link_karol_to('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a'); end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('anna_14', 'karol', 14); end $$;
reset role;

do $$
declare
  v_account constant uuid := '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
  v_piotr constant uuid := '44444444-4444-4444-4444-444444444444';
begin
  if pg_temp.notified(v_account, 'booking_pending', current_setting('app.anna_14')::bigint) <> 1 then
    raise exception 'FAIL: ponownie powiazane konto nie dostalo powiadomienia o nowym zapisie na swoj slot';
  end if;

  perform pg_temp.link_karol_to(v_piotr);

  if pg_temp.side_count(v_account, 'stable') <> 0 or pg_temp.side_count(v_piotr, 'stable') <> 0 then
    raise exception 'FAIL: po przejsciu instruktora na inne konto - dawne konto ma % powiadomien o jego slotach, nowe %',
      pg_temp.side_count(v_account, 'stable'), pg_temp.side_count(v_piotr, 'stable');
  end if;
  if pg_temp.side_count(v_account, 'rider') <> 1 then
    raise exception 'FAIL: zmiana konta instruktora skasowala powiadomienia dawnego konta o wlasnych zapisach';
  end if;
  raise notice 'PASS: przejscie instruktora na inne konto kasuje powiadomienia dawnego konta; nowe ich nie dziedziczy';
end $$;

-- Wlasciciel dostaje powiadomienia jako wlasciciel osrodka, nie przez powiazanie z instruktorem: gdyby je stracil
-- (z aplikacji sie nie da - tu jako postgres), jego powiadomienia zostaja.
do $$
declare
  v_owner constant uuid := '11111111-1111-1111-1111-111111111111';
  v_before int := pg_temp.side_count('11111111-1111-1111-1111-111111111111', 'stable');
  v int;
begin
  if v_before = 0 then
    raise exception 'FAIL: wlasciciel nie ma powiadomien, na ktorych dowod mialby sie oprzec';
  end if;
  update public.instructors set account_id = null where account_id = v_owner;
  get diagnostics v = row_count;
  if v <> 1 or pg_temp.side_count(v_owner, 'stable') <> v_before then
    raise exception 'FAIL: utrata powiazania wlasciciela (% wierszy) zmienila liczbe jego powiadomien z % na %',
      v, v_before, pg_temp.side_count(v_owner, 'stable');
  end if;
  raise notice 'PASS: powiadomienia wlasciciela nie zaleza od jego powiazania z instruktorem';
end $$;

rollback;

\echo '=== Powiadomienia konta po obu stronach: koniec (ROLLBACK) ==='
