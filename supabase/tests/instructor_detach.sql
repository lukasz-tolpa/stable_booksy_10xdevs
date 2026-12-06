-- Dowod: osoba sama odlacza konto od instruktora - „Przestań uczyć w tym ośrodku” (#173, spec #162, ADR-0007,
-- GLOSSARY „Instruktor”, „Konto”).
--
-- Gwarancje w bazie, nie w aplikacji:
--   * public.detach_my_instructor() odlacza wylacznie konto z sesji od jego instruktora - nie przyjmuje
--     argumentu, wiec cudzego powiazania nie ma jak wskazac; powiazania innych kont zostaja,
--   * dziala takze, gdy instruktor jest nieaktywny (po dezaktywacji powiazanie zostaje); aktywacji odlaczonego
--     instruktora wlasciciel nie zrobi (SB103) - do uczenia wraca sie tylko z nowego zaproszenia (#180),
--   * odmowy: SB095 konto bez powiazania (takze drugie wywolanie), SB096 wlasciciel osrodka, bez sesji 42501,
--   * z sesji kolumny instructors.account_id nadal nie da sie zapisac wprost (42501) - funkcja jest jedyna droga,
--   * odlaczenie dezaktywuje instruktora (#180, ADR-0008): zostaje w osrodku nieaktywny, na stale przypisany do
--     konta osoby (account_id bez zmian, detached_at ustawione), bez uprawnienia do ukladania grafiku; powiadomienia
--     konta z przestrzeni „Uczę” sa skasowane, powiadomienia o wlasnych zapisach konta i powiadomienia
--     wlasciciela zostaja - wszystko w jednej transakcji (cofniecie odlaczenia cofa calosc),
--   * zapisy jezdzcow na sloty tego instruktora sie nie zmieniaja, a decyduje o nich osrodek: wlasciciel
--     przyjmuje zapis oczekujacy, odlaczone konto juz nie (SB066) - nie czyta tez zapisow na tych slotach,
--     jezdzcow ani zapisow do przyjecia,
--   * wlasne zapisy konta (jako jezdzca) zostaja,
--   * wlasciciel widzi instruktora wsrod nieaktywnych swojego osrodka (ponowne zaproszenie - #181).
--
-- Persony: konto osoby 0a0a0a0a... (tylko w transakcji) powiazane jako postgres z Karolem Jasnym (Stadnina
-- Pod Dębem, w seedzie bez konta i bez grafiku) - tak jak w person_account_instructor_link.sql; wlasciciel
-- 1111..., wlascicielka innego osrodka 2222..., jezdzcy Anna 3333... i Piotr 4444..., Joanna Wrona 9999...
-- (inne konto powiazane z instruktorem tego samego osrodka). Kazdy scenariusz we wlasnej transakcji z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructor_detach.sql

\set ON_ERROR_STOP on

-- Wspolne przygotowanie (jako postgres): konto osoby powiazane z Karolem; Karol pracuje jutro z 1 miejscem
-- o 13, 14 i 15 (suma z Joanna w kazdej godzinie = 2 konie dnia).
create function pg_temp.detach_setup() returns void
language plpgsql
as $$
declare
  v_stable bigint;
  v_day bigint;
  v_joanna bigint;
  v_karol bigint;
begin
  select id into v_stable from public.stables where name = 'Stadnina Pod Dębem';
  select id into v_day from public.schedule_days where stable_id = v_stable and day = current_date + 1;
  select id into v_joanna from public.instructors
  where stable_id = v_stable and name = 'Joanna Wrona' and account_id = '99999999-9999-9999-9999-999999999999';
  -- Karol jest tu instruktorem bez konta (jak przed #178): konto z seeda usuwamy w transakcji
  -- (profil znika, instructors.account_id -> null, adres karol.jasny@example.com wolny).
  delete from auth.users where id = '13131313-1313-1313-1313-131313131313';
  select id into v_karol from public.instructors
  where stable_id = v_stable and name = 'Karol Jasny' and account_id is null and active;
  if v_day is null or v_joanna is null or v_karol is null then
    raise exception 'Brak danych seeda albo seed nieaktualny - uruchom npx supabase db reset';
  end if;
  if exists (select 1 from public.notifications) then
    raise exception 'Swiezy seed ma powiadomienia - uruchom npx supabase db reset';
  end if;

  -- Konto osoby: rejestracja jak z formularza (profil tworzy handle_new_user).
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

  perform set_config('app.stable_a', v_stable::text, true);
  perform set_config('app.day_a', v_day::text, true);
  perform set_config('app.joanna', v_joanna::text, true);
  perform set_config('app.karol', v_karol::text, true);
end;
$$;

-- Zapis na slot Stadniny Pod Dębem (jutro) z sesji - tak jak sklada go strona osrodka; id trafia do app.<p_name>.
create function pg_temp.book_a(p_name text, p_instructor text, p_hour int) returns void
language plpgsql
as $$
declare
  v_id bigint;
begin
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
  values (current_setting('app.day_a')::bigint, current_setting('app.' || p_instructor)::bigint, p_hour, (select auth.uid()))
  returning id into v_id;
  perform set_config('app.' || p_name, v_id::text, true);
end;
$$;

-- Odlaczenie konta z sesji: musi oddac dokladnie jeden wiersz z nazwa instruktora i osrodka.
create function pg_temp.detach(p_instructor text, p_stable text) returns void
language plpgsql
as $$
declare
  v int;
  v_instructor text;
  v_stable text;
begin
  select count(*), min(d.instructor_name), min(d.stable_name) into v, v_instructor, v_stable
  from public.detach_my_instructor() d;
  if v <> 1 or v_instructor is distinct from p_instructor or v_stable is distinct from p_stable then
    raise exception 'FAIL: odlaczenie oddalo % wierszy (%, %) zamiast jednego (%, %)',
      v, v_instructor, v_stable, p_instructor, p_stable;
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

-- Ponizsze odczyty robi sie jako postgres (bez RLS).
-- Liczba powiadomien odbiorcy z jednej strony zapisu: 'stable' - o zapisach na sloty (nowy zapis oczekujacy,
-- odwolanie przez jezdzca; u instruktora przestrzen „Uczę”), 'rider' - o wlasnych zapisach.
create function pg_temp.side_count(p_recipient uuid, p_side text) returns int
language sql
as $$
  select count(*)::int from public.notifications n
  where n.recipient_id = p_recipient
    and (n.kind in ('booking_pending', 'booking_cancelled_by_rider')) = (p_side = 'stable');
$$;

-- Zapisy na sloty Karola - wszystko, co odlaczenie mogloby ruszyc, w jednym napisie do porownania.
create function pg_temp.karol_bookings() returns text
language sql
as $$
  select coalesce(string_agg(
    format('%s:%s:%s:%s:%s:%s', b.id, b.hour, b.rider_id, b.status, coalesce(b.horse_id::text, '-'),
           coalesce(b.accepted_at::text, '-')),
    ',' order by b.id), '')
  from public.bookings b
  where b.instructor_id = current_setting('app.karol')::bigint;
$$;

-- Powiazanie instruktora: konto, aktywnosc, uprawnienie do ukladania grafiku i czy konto sie od niego odlaczylo.
create function pg_temp.link_of(p_instructor bigint) returns text
language sql
as $$
  select format('%s:%s:%s:%s', coalesce(i.account_id::text, 'bez konta'), i.active::text,
                i.arranges_schedule::text, case when i.detached_at is null then 'powiazany' else 'odlaczony' end)
  from public.instructors i where i.id = p_instructor;
$$;

\echo '=== Odlaczenie: tylko wlasne powiazanie; instruktor staje sie nieaktywny i zostaje przypisany do konta ==='

begin;
do $$ begin perform pg_temp.detach_setup(); end $$;

-- Wlasciciel nadaje Karolowi uprawnienie do ukladania grafiku.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$ begin perform public.set_schedule_permission(current_setting('app.karol')::bigint, true); end $$;

-- Na sloty Karola zapisuja sie Anna (13, czeka) i Piotr (14, konto go przyjmuje).
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('anna_13', 'karol', 13); end $$;

set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';
do $$ begin perform pg_temp.book_a('piotr_14', 'karol', 14); end $$;

-- Konto: przyjmuje Piotra na swoim slocie i samo zapisuje sie u Joanny o 12 (wlasny zapis, jako jezdziec).
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$
begin
  if public.accept_booking(current_setting('app.piotr_14')::bigint) is distinct from 'active' then
    raise exception 'FAIL: konto nie przyjelo zapisu na swoj slot';
  end if;
  perform pg_temp.book_a('own_joanna_12', 'joanna', 12);
end $$;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$
begin
  if public.accept_booking(current_setting('app.own_joanna_12')::bigint) is distinct from 'active' then
    raise exception 'FAIL: wlasciciel nie przyjal zapisu konta u Joanny';
  end if;
end $$;
reset role;

-- Stan przed odlaczeniem (jako postgres).
do $$
declare
  v_account constant uuid := '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
  v_karol bigint := current_setting('app.karol')::bigint;
begin
  if pg_temp.link_of(v_karol) is distinct from v_account::text || ':true:true:powiazany' then
    raise exception 'FAIL: przed odlaczeniem Karol ma powiazanie % zamiast konta z uprawnieniem', pg_temp.link_of(v_karol);
  end if;
  -- Konto: nowy zapis Anny i Piotra na jego sloty („Uczę”) oraz przyjecie wlasnego zapisu („Jeżdżę”).
  if pg_temp.side_count(v_account, 'stable') <> 2 or pg_temp.side_count(v_account, 'rider') <> 1 then
    raise exception 'FAIL: przed odlaczeniem konto ma % powiadomien o swoich slotach i % o wlasnych zapisach (oczekiwane 2 i 1)',
      pg_temp.side_count(v_account, 'stable'), pg_temp.side_count(v_account, 'rider');
  end if;
  perform set_config('app.owner_before',
    pg_temp.side_count('11111111-1111-1111-1111-111111111111', 'stable')::text, true);
  perform set_config('app.others_before', (select count(*)::text from public.notifications
    where recipient_id not in (v_account, '11111111-1111-1111-1111-111111111111')), true);
  perform set_config('app.karol_bookings', pg_temp.karol_bookings(), true);
  perform set_config('app.joanna_link', pg_temp.link_of(current_setting('app.joanna')::bigint), true);
end $$;

-- Odlaczenie jest jedna zmiana: cofniete oddaje powiazanie, uprawnienie i powiadomienia.
savepoint before_detach;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$ begin perform pg_temp.detach('Karol Jasny', 'Stadnina Pod Dębem'); end $$;
reset role;

do $$
begin
  if pg_temp.link_of(current_setting('app.karol')::bigint)
       is distinct from '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a:false:false:odlaczony'
     or pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable') <> 0 then
    raise exception 'FAIL: tuz po odlaczeniu Karol ma powiazanie %, a konto % powiadomien o jego slotach',
      pg_temp.link_of(current_setting('app.karol')::bigint),
      pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable');
  end if;
end $$;

rollback to savepoint before_detach;

do $$
begin
  if pg_temp.link_of(current_setting('app.karol')::bigint)
       is distinct from '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a:true:true:powiazany'
     or pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable') <> 2 then
    raise exception 'FAIL: cofniete odlaczenie nie przywrocilo powiazania, uprawnienia albo powiadomien (%, %)',
      pg_temp.link_of(current_setting('app.karol')::bigint),
      pg_temp.side_count('0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', 'stable');
  end if;
  raise notice 'PASS: odlaczenie (dezaktywacja), wyzerowanie uprawnienia i skasowanie powiadomien to jedna zmiana - cofnieta w calosci';
end $$;

-- Konto odlacza sie od instruktora.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$ begin perform pg_temp.detach('Karol Jasny', 'Stadnina Pod Dębem'); end $$;
reset role;

do $$
declare
  v_account constant uuid := '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
  v_owner constant uuid := '11111111-1111-1111-1111-111111111111';
  v int;
begin
  if pg_temp.link_of(current_setting('app.karol')::bigint) is distinct from v_account::text || ':false:false:odlaczony' then
    raise exception 'FAIL: po odlaczeniu Karol ma powiazanie % zamiast: to samo konto, nieaktywny, bez uprawnienia, odlaczony',
      pg_temp.link_of(current_setting('app.karol')::bigint);
  end if;
  raise notice 'PASS: po odlaczeniu instruktor jest nieaktywny i bez uprawnienia, na stale przypisany do konta osoby';

  if pg_temp.link_of(current_setting('app.joanna')::bigint) is distinct from current_setting('app.joanna_link') then
    raise exception 'FAIL: odlaczenie konta zmienilo powiazanie Joanny z % na %',
      current_setting('app.joanna_link'), pg_temp.link_of(current_setting('app.joanna')::bigint);
  end if;
  select count(*) into v from public.instructors i
  join public.stables s on s.id = i.stable_id and s.owner_id = i.account_id
  where i.active;
  if v <> 2 then
    raise exception 'FAIL: po odlaczeniu % z 2 osrodkow ma aktywnego wlasciciela z kontem', v;
  end if;
  raise notice 'PASS: powiazania innych kont - instruktorki tego samego osrodka i wlascicieli - zostaja';

  if pg_temp.side_count(v_account, 'stable') <> 0 then
    raise exception 'FAIL: po odlaczeniu konto ma dalej % powiadomien o slotach instruktora',
      pg_temp.side_count(v_account, 'stable');
  end if;
  raise notice 'PASS: powiadomienia konta z przestrzeni „Uczę” sa skasowane';

  select count(*) into v from public.notifications
  where recipient_id not in (v_account, v_owner);
  if pg_temp.side_count(v_account, 'rider') <> 1
     or pg_temp.side_count(v_owner, 'stable') <> current_setting('app.owner_before')::int
     or v <> current_setting('app.others_before')::int then
    raise exception 'FAIL: odlaczenie skasowalo powiadomienia konta o wlasnych zapisach, wlasciciela albo innych kont';
  end if;
  raise notice 'PASS: powiadomienia konta o wlasnych zapisach, wlasciciela i innych kont zostaja';

  if pg_temp.karol_bookings() is distinct from current_setting('app.karol_bookings') then
    raise exception 'FAIL: odlaczenie zmienilo zapisy na sloty instruktora: % -> %',
      current_setting('app.karol_bookings'), pg_temp.karol_bookings();
  end if;
  select count(*) into v from public.bookings
  where id = current_setting('app.own_joanna_12')::bigint and rider_id = v_account and status = 'active';
  if v <> 1 then
    raise exception 'FAIL: odlaczenie ruszylo wlasny zapis konta u Joanny';
  end if;
  raise notice 'PASS: zapisy jezdzcow na sloty instruktora i wlasny zapis konta sa bez zmian';
end $$;

-- Odlaczone konto: nie ma juz instruktora ani niczego, co instruktorskie; zostaje mu to, co ma jezdziec.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';

do $$
declare
  v int;
  v_kinds text[];
begin
  select count(*) into v from public.my_instructor();
  if v <> 0 then
    raise exception 'FAIL: po odlaczeniu my_instructor oddaje kontu % wierszy', v;
  end if;
  raise notice 'PASS: odlaczone konto nie ma juz instruktora (my_instructor bez wiersza)';

  -- Przez RLS zostaje tylko wlasny zapis; aktywnego zapisu Piotra na slocie Karola konto juz nie czyta.
  select count(*) into v from public.bookings;
  if v <> 1 or public.count_pending_bookings() <> 0
     or (select count(*) from public.get_pending_bookings()) <> 0
     or (select count(*) from public.get_my_slot_bookings(current_date)) <> 0 then
    raise exception 'FAIL: odlaczone konto czyta % zapisow (oczekiwany 1 wlasny), do przyjecia %, na swoich slotach %',
      v, public.count_pending_bookings(), (select count(*) from public.get_my_slot_bookings(current_date));
  end if;
  raise notice 'PASS: odlaczone konto nie czyta zapisow na slotach instruktora, jezdzcow ani zapisow do przyjecia';

  begin
    perform public.accept_booking(current_setting('app.anna_13')::bigint);
    raise exception 'FAIL: odlaczone konto przyjelo zapis na slot dawnego instruktora';
  exception when sqlstate 'SB066' then
    raise notice 'PASS: odlaczone konto nie decyduje o zapisie na slot dawnego instruktora - SB066';
  end;

  select array_agg(kind order by kind) into v_kinds from public.get_my_notifications();
  if v_kinds is distinct from array['booking_accepted'] then
    raise exception 'FAIL: odlaczone konto czyta powiadomienia % zamiast samego przyjecia wlasnego zapisu', v_kinds;
  end if;
  raise notice 'PASS: odlaczone konto czyta tylko powiadomienia o wlasnych zapisach';

  begin
    perform public.detach_my_instructor();
    raise exception 'FAIL: drugie odlaczenie przeszlo bez odmowy';
  exception when sqlstate 'SB095' then
    raise notice 'PASS: drugie odlaczenie - konto nie ma juz powiazania - SB095';
  end;
end $$;

-- O zapisach na sloty odlaczonego instruktora decyduje osrodek; wlasciciel widzi go wsrod nieaktywnych, a aktywowac
-- go nie moze - osoba wraca do uczenia tylko z nowego zaproszenia (#181).
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_active boolean;
begin
  if public.accept_booking(current_setting('app.anna_13')::bigint) is distinct from 'active' then
    raise exception 'FAIL: wlasciciel nie przyjal zapisu oczekujacego na slot odlaczonego instruktora';
  end if;
  raise notice 'PASS: o zapisie oczekujacym na slot odlaczonego instruktora decyduje osrodek (wlasciciel przyjmuje)';

  -- Ten sam odczyt co strona „Instruktorzy” (przez RLS).
  select i.active into v_active from public.instructors i where i.id = current_setting('app.karol')::bigint;
  if v_active is distinct from false then
    raise exception 'FAIL: wlasciciel nie widzi odlaczonego instruktora wsrod nieaktywnych (active = %)', v_active;
  end if;
  raise notice 'PASS: wlasciciel widzi odlaczonego instruktora wsrod nieaktywnych swojego osrodka';

  begin
    perform pg_temp.set_karol_active(true);
    raise exception 'FAIL: wlasciciel aktywowal instruktora, od ktorego osoba odlaczyla konto';
  exception when sqlstate 'SB103' then
    raise notice 'PASS: aktywacja odlaczonego instruktora odmowiona - SB103 (wraca sie z nowego zaproszenia)';
  end;
end $$;

rollback;

\echo '=== Odlaczenie dziala takze przy instruktorze nieaktywnym ==='

begin;
do $$ begin perform pg_temp.detach_setup(); end $$;

-- Wlasciciel dezaktywuje Karola: powiazanie zostaje, instruktor jest nieaktywny.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$ begin perform pg_temp.set_karol_active(false); end $$;

set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$
declare
  v_active boolean;
begin
  select active into v_active from public.my_instructor();
  if v_active is distinct from false then
    raise exception 'FAIL: przed odlaczeniem konto nie widzi swojego nieaktywnego instruktora (active = %)', v_active;
  end if;
  perform pg_temp.detach('Karol Jasny', 'Stadnina Pod Dębem');
  if (select count(*) from public.my_instructor()) <> 0 then
    raise exception 'FAIL: po odlaczeniu od nieaktywnego instruktora konto nadal go ma';
  end if;
end $$;
reset role;

do $$
begin
  if pg_temp.link_of(current_setting('app.karol')::bigint)
       is distinct from '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a:false:false:odlaczony' then
    raise exception 'FAIL: po odlaczeniu nieaktywny Karol ma powiazanie % zamiast: to samo konto, nieaktywny, odlaczony',
      pg_temp.link_of(current_setting('app.karol')::bigint);
  end if;
  raise notice 'PASS: konto odlacza sie takze od nieaktywnego instruktora; o jego aktywnosci dalej decyduje wlasciciel';
end $$;

-- Wlasciciel nie aktywuje odlaczonego instruktora: do uczenia wraca sie tylko z nowego zaproszenia.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$
begin
  perform pg_temp.set_karol_active(true);
  raise exception 'FAIL: wlasciciel aktywowal odlaczonego instruktora';
exception when sqlstate 'SB103' then
  raise notice 'PASS: aktywacja odlaczonego (wczesniej nieaktywnego) instruktora odmowiona - SB103';
end $$;

set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.my_instructor()) <> 0 then
    raise exception 'FAIL: odmowiona aktywacja przywrocila kontu odlaczonego instruktora';
  end if;
  raise notice 'PASS: konto dalej nie ma instruktora - tylko „Jeżdżę”';
end $$;

rollback;

\echo '=== Odmowy: wlasciciel, konto bez powiazania, brak sesji, zapis kolumny wprost ==='

begin;
do $$ begin perform pg_temp.detach_setup(); end $$;

-- Wlasciciel: konta nie da sie od niego odlaczyc.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
do $$
declare
  v int;
begin
  begin
    perform public.detach_my_instructor();
    raise exception 'FAIL: wlasciciel odlaczyl konto od swojego instruktora';
  exception when sqlstate 'SB096' then
    null;
  end;
  -- Po odmowie wlasciciel dalej jest wlascicielem: zna swojego instruktora i czyta konta instruktorow osrodka.
  select count(*) into v from public.my_instructor() where stable_owner_id = '11111111-1111-1111-1111-111111111111';
  if v <> 1 or (select count(*) from public.list_instructor_accounts() where owner) <> 1 then
    raise exception 'FAIL: po odmowie wlasciciel nie ma juz swojego instruktora albo praw wlasciciela';
  end if;
  raise notice 'PASS: odlaczenie odmowione wlascicielowi - SB096, powiazanie i prawa wlasciciela bez zmian';
end $$;

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
do $$
begin
  perform public.detach_my_instructor();
  raise exception 'FAIL: wlascicielka drugiego osrodka odlaczyla konto od swojego instruktora';
exception when sqlstate 'SB096' then
  raise notice 'PASS: odlaczenie odmowione wlascicielce drugiego osrodka - SB096';
end $$;

-- Konto bez powiazania nie ma czego odlaczac - i niczego nie odlacza innym.
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
do $$
begin
  perform public.detach_my_instructor();
  raise exception 'FAIL: konto bez powiazania przeszlo odlaczenie bez odmowy';
exception when sqlstate 'SB095' then
  raise notice 'PASS: konto bez powiazania z instruktorem - SB095';
end $$;

-- Powiazane konto nie zapisze kolumny wprost - ani swojej, ani cudzej.
set local request.jwt.claims = '{"sub":"0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a","role":"authenticated"}';
do $$
begin
  update public.instructors set account_id = null where id = current_setting('app.karol')::bigint;
  raise exception 'FAIL: konto zapisalo instructors.account_id wprost';
exception when insufficient_privilege then
  raise notice 'PASS: zapis instructors.account_id z sesji - 42501 (odlacza tylko funkcja)';
end $$;
reset role;

-- Bez sesji funkcji nie da sie wywolac.
set local role anon;
do $$
begin
  perform public.detach_my_instructor();
  raise exception 'FAIL: niezalogowany wywolal odlaczenie';
exception when insufficient_privilege then
  raise notice 'PASS: odlaczenie bez sesji - 42501';
end $$;
reset role;

do $$
declare
  v int;
begin
  -- Zadna z odmow niczego nie zmienila: Karol i Joanna maja swoje konta, osrodki swoich wlascicieli.
  if pg_temp.link_of(current_setting('app.karol')::bigint)
       is distinct from '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a:true:false:powiazany'
     or pg_temp.link_of(current_setting('app.joanna')::bigint)
       is distinct from '99999999-9999-9999-9999-999999999999:true:false:powiazany' then
    raise exception 'FAIL: odmowy zmienily powiazania (Karol %, Joanna %)',
      pg_temp.link_of(current_setting('app.karol')::bigint), pg_temp.link_of(current_setting('app.joanna')::bigint);
  end if;
  select count(*) into v from public.instructors i
  join public.stables s on s.id = i.stable_id and s.owner_id = i.account_id
  where i.active;
  if v <> 2 then
    raise exception 'FAIL: po odmowach % z 2 osrodkow ma aktywnego wlasciciela z kontem', v;
  end if;
  raise notice 'PASS: odmowy niczego nie zmieniaja';
end $$;

-- Inne powiazane konto (Joanna) odlacza wylacznie siebie: powiazanie konta z Karolem zostaje.
set local role authenticated;
set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';
do $$ begin perform pg_temp.detach('Joanna Wrona', 'Stadnina Pod Dębem'); end $$;
reset role;

do $$
begin
  if pg_temp.link_of(current_setting('app.joanna')::bigint)
       is distinct from '99999999-9999-9999-9999-999999999999:false:false:odlaczony'
     or pg_temp.link_of(current_setting('app.karol')::bigint)
       is distinct from '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a:true:false:powiazany' then
    raise exception 'FAIL: odlaczenie Joanny dalo powiazania: Joanna %, Karol %',
      pg_temp.link_of(current_setting('app.joanna')::bigint), pg_temp.link_of(current_setting('app.karol')::bigint);
  end if;
  raise notice 'PASS: kazde konto odlacza tylko wlasne powiazanie';
end $$;

rollback;

\echo '=== Konto ma najwyzej jednego aktywnego instruktora (gwarancja bazy) ==='

begin;
do $$ begin perform pg_temp.detach_setup(); end $$;

do $$
declare
  v_rzeka bigint := (select id from public.stables where owner_id = '22222222-2222-2222-2222-222222222222');
  v_former bigint;
begin
  -- Nawet z pominieciem funkcji (jako postgres) drugi aktywny instruktor tego samego konta sie nie zapisze.
  begin
    insert into public.instructors (stable_id, name, account_id)
    values (v_rzeka, 'Karol drugi', '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a');
    raise exception 'FAIL: konto dostalo drugiego aktywnego instruktora';
  exception when unique_violation then
    raise notice 'PASS: drugi aktywny instruktor jednego konta - 23505 (unikalnosc w bazie)';
  end;

  -- Dawny instruktor tego konta w innym osrodku - nieaktywny i odlaczony - moze istniec obok aktywnego.
  insert into public.instructors (stable_id, name, account_id, active, detached_at)
  values (v_rzeka, 'Karol dawny', '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a', false, now())
  returning id into v_former;
  perform set_config('app.karol_dawny', v_former::text, true);
  raise notice 'PASS: konto moze miec obok aktywnego dawnych instruktorow - nieaktywnych i odlaczonych';

  begin
    update public.instructors set detached_at = null
     where id = v_former;
    raise exception 'FAIL: konto dostalo drugie powiazanie z instruktorem';
  exception when unique_violation then
    raise notice 'PASS: drugie powiazanie (nieodlaczony instruktor) jednego konta - 23505';
  end;

  begin
    update public.instructors set active = true, detached_at = now()
     where id = current_setting('app.karol')::bigint;
    raise exception 'FAIL: instruktor jest aktywny i odlaczony naraz';
  exception when check_violation then
    raise notice 'PASS: aktywny instruktor nie jest odlaczony - 23514';
  end;
end $$;

-- Wlascicielka Stajni Nad Rzeką aktywuje dawnego instruktora konta, ktore uczy u Karola: odmowa SB102.
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
do $$
declare
  v int;
begin
  begin
    update public.instructors set active = true where id = current_setting('app.karol_dawny')::bigint;
    raise exception 'FAIL: wlascicielka aktywowala instruktora, ktorego konto uczy w innym osrodku';
  exception when sqlstate 'SB102' then
    raise notice 'PASS: aktywacja instruktora, ktorego konto uczy gdzie indziej - SB102';
  end;
  select count(*) into v from public.instructors where id = current_setting('app.karol_dawny')::bigint and not active;
  if v <> 1 then
    raise exception 'FAIL: po odmowie dawny instruktor nie jest nieaktywny';
  end if;
end $$;
reset role;

-- Usuniecie konta osoby dziala takze z dawnym, odlaczonym instruktorem (FK on delete set null).
do $$
begin
  delete from auth.users where id = '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a';
  if exists (select 1 from public.instructors where account_id = '0a0a0a0a-0a0a-0a0a-0a0a-0a0a0a0a0a0a') then
    raise exception 'FAIL: po usunieciu konta instruktorzy dalej wskazuja konto';
  end if;
  raise notice 'PASS: konto osoby z dawnym, odlaczonym instruktorem da sie usunac';
end $$;

rollback;

\echo '=== Odlaczenie konta od instruktora: koniec (ROLLBACK) ==='
