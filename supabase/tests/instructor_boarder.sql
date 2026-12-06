-- Dowod: instruktorka jest pensjonariuszka (#169, spec #162, ADR-0007, GLOSSARY „Konto”, „Pensjonariusz”,
-- „Kon pensjonatowy”, „Slot treningowy”, „Zajetosc placow”, „Stawka”, „Podsumowanie miesiaca”).
--
-- Gwarancje w bazie, nie w aplikacji - o tym, kim jest osoba, decyduja jej relacje (kon, zapis, powiazanie
-- z instruktorem), nie rodzaj konta:
--   * wyszukanie po adresie e-mail znajduje konto osoby powiazane z instruktorem, a konta zalozonego do
--     prowadzenia osrodka nadal nie (SB040) - takze gdy to konto wlasciciela, ktory sam jest instruktorem
--     swojego osrodka, i gdy konto osrodka jeszcze nie zalozylo; add_boarding_horse odmawia tak samo i nie
--     zostawia konia,
--   * wlasciciel dodaje konia pensjonatowego po adresie instruktorki; od dnia przyjazdu jest ona jezdzcem
--     osrodka: wlasciciel czyta jej profil (lista jezdzcow do rozliczen), zapisuje jej stawke indywidualna
--     (przed koniem - 42501), koszt dodatkowy i oplate za pensjonat jej konia,
--   * instruktorka czyta swojego konia i swoj pobyt - i nic wiecej: nie cudze konie pensjonatowe, nie liste
--     osrodka, nie wyszukanie po e-mailu (42501) - powiazanie z instruktorem niczego tu nie poszerza,
--   * Zajetosc placow widzi w dniach pobytu konia; przed koniem, przed przyjazdem i w innym osrodku - SB054,
--   * zapisuje sie na slot treningowy innego instruktora na swoim koniu (zapis oczekujacy, kon z zapisu);
--     przed koniem - SB050; na wlasny slot treningowy - SB087 (#165); na slot rekreacyjny swojego osrodka -
--     SB049, jak kazdy pensjonariusz; w innym osrodku zapisuje sie jak jezdziec rekreacyjny,
--   * Podsumowanie miesiaca liczy ja osobno po kazdej stronie: get_my_month_bookings z jej sesji zwraca
--     jazdy na jej slotach (bez jej wlasnej jazdy), jej wlasne zapisy to jej jazda u innego instruktora,
--     a instruktor, u ktorego jezdzi, i wlasciciel widza ja jako pensjonariuszke (boarder).
--
-- Persony z seeda: wlasciciel Pod Dębem Marek Dębowski (1111..., takze instruktor swojego osrodka),
-- wlascicielka Nad Rzeką (2222...), Joanna Wrona (9999..., konto osoby powiazane z instruktorka Pod Dębem,
-- w seedzie bez konia pensjonatowego), Anna (3333...), Katarzyna Zając (1212..., pensjonariuszka, Hrabia),
-- Karol Jasny i Tomasz Lis (instruktorzy bez kont). Sloty seeda: za 5 dni Pod Dębem sloty treningowe Karola
-- o 16 i Joanny o 17 (blok #169), za 4 dni slot rekreacyjny Karola o 8 (blok #168), jutro Nad Rzeką slot
-- Tomasza o 11. Skrypt dokleja dzien sprzed 3 dni: slot treningowy Marka o 10 i slot rekreacyjny Joanny o 11.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructor_boarder.sql
--
-- Calosc w jednej transakcji zakonczonej ROLLBACK - skrypt nie zostawia zmian.

\set ON_ERROR_STOP on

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

-- Zajetosc placow dnia jako tekst: plac@godzina instruktor rodzaj=liczba aktywnych zapisow.
create function pg_temp.occupancy(p_stable bigint, p_day date) returns text
language sql
as $$
  select coalesce(string_agg(
    p.name || '@' || o.hour || ' ' || o.instructor_name || ' ' || o.kind || '=' || o.taken,
    ', ' order by p.name, o.hour, o.instructor_name), '(brak)')
  from public.get_place_occupancy(p_stable, p_day) o
  join public.places p on p.id = o.place_id;
$$;

\echo '=== Instruktorka-pensjonariuszka: setup (postgres) ==='

begin;

do $$
declare
  v_debem bigint;
  v_rzeka bigint;
  v_joanna bigint;
  v_karol bigint;
  v_marek bigint;
  v_tomasz bigint;
  v_bella bigint;
  v_training bigint;
  v_recreation bigint;
  v_rzeka_day bigint;
  v_past bigint;
  v_place bigint;
begin
  select id into v_debem from public.stables where owner_id = '11111111-1111-1111-1111-111111111111';
  select id into v_rzeka from public.stables where owner_id = '22222222-2222-2222-2222-222222222222';
  select id into v_joanna from public.instructors
  where stable_id = v_debem and account_id = '99999999-9999-9999-9999-999999999999' and active;
  select id into v_marek from public.instructors
  where stable_id = v_debem and account_id = '11111111-1111-1111-1111-111111111111';
  -- Karol jest tu instruktorem bez konta (jak przed #178): konto z seeda usuwamy w transakcji
  -- (profil znika, instructors.account_id -> null, adres karol.jasny@example.com wolny).
  delete from auth.users where id = '13131313-1313-1313-1313-131313131313';
  select id into v_karol from public.instructors
  where stable_id = v_debem and name = 'Karol Jasny' and account_id is null and active;
  select id into v_tomasz from public.instructors where stable_id = v_rzeka and name = 'Tomasz Lis';
  select id into v_bella from public.horses where stable_id = v_debem and name = 'Bella';
  select id into v_training from public.schedule_days where stable_id = v_debem and day = current_date + 5;
  select id into v_recreation from public.schedule_days where stable_id = v_debem and day = current_date + 4;
  select id into v_rzeka_day from public.schedule_days where stable_id = v_rzeka and day = current_date + 1;

  if v_joanna is null or v_marek is null or v_karol is null or v_tomasz is null or v_bella is null
     or v_training is null or v_recreation is null or v_rzeka_day is null then
    raise exception 'Brak danych seeda albo seed nieaktualny - uruchom npx supabase db reset';
  end if;
  -- Sloty, na ktorych stoi dowod: rodzaj i limit prosto z seeda.
  if (select string_agg(i.name || '@' || s.hour || ' ' || s.kind || ' ' || s.seats, ', ' order by s.hour, i.name)
      from public.schedule_slots s join public.instructors i on i.id = s.instructor_id
      where s.schedule_day_id = v_training and s.seats > 0)
     is distinct from 'Karol Jasny@16 training 1, Joanna Wrona@17 training 1'
     or not exists (select 1 from public.schedule_slots
                    where schedule_day_id = v_recreation and instructor_id = v_karol and hour = 8
                      and kind = 'recreation' and seats = 1)
     or not exists (select 1 from public.schedule_slots
                    where schedule_day_id = v_rzeka_day and instructor_id = v_tomasz and hour = 11
                      and kind = 'recreation' and seats = 1) then
    raise exception 'Sloty seeda (bloki #168 i #169) sa inne, niz zaklada dowod - uruchom npx supabase db reset';
  end if;
  if (select role from public.profiles where id = '99999999-9999-9999-9999-999999999999') is distinct from 'rider' then
    raise exception 'Instruktorka z seeda nie ma konta osoby (profiles.role <> rider)';
  end if;
  if exists (select 1 from public.horse_owners where rider_id = '99999999-9999-9999-9999-999999999999')
     or exists (select 1 from public.bookings where rider_id = '99999999-9999-9999-9999-999999999999')
     or exists (select 1 from public.rates)
     or exists (select 1 from public.schedule_days where stable_id = v_debem and day = current_date - 3) then
    raise exception 'Baza nie jest swiezym seedem (kon albo zapis instruktorki, stawki, historia demo?) - uruchom npx supabase db reset';
  end if;

  -- Konto zalozone do prowadzenia osrodka, ktore osrodka jeszcze nie zalozylo (rodzaj `instructor`).
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', '77777777-7777-7777-7777-777777777777', 'authenticated',
          'authenticated', 'bez.osrodka@example.com', '{"role":"instructor","full_name":"Bez Osrodka"}', now(), now());
  -- Odmowa SB040 ma dotyczyc ISTNIEJACYCH kont do prowadzenia osrodka - nie adresow, pod ktorymi nikogo nie ma.
  if (select count(*) from auth.users u join public.profiles p on p.id = u.id
      where p.role = 'instructor'
        and u.email in ('osrodek.debem@example.com', 'osrodek.rzeka@example.com', 'bez.osrodka@example.com')) <> 3 then
    raise exception 'Konta do prowadzenia osrodka nie istnieja pod adresami, ktore sprawdza dowod';
  end if;

  -- Dzien sprzed 3 dni: slot treningowy wlasciciela Marka o 10 (1 miejsce) i slot rekreacyjny Joanny o 11
  -- (1 miejsce, pracuje Bella); pelna siatka, wiec pozostale sloty maja limit zero.
  v_place := private.default_place_id(v_debem);
  insert into public.schedule_days (stable_id, day, open_hour, close_hour)
  values (v_debem, current_date - 3, 10, 12)
  returning id into v_past;
  insert into public.schedule_day_horses (schedule_day_id, horse_id, stable_id) values (v_past, v_bella, v_debem);
  insert into public.schedule_day_instructors (schedule_day_id, instructor_id, stable_id)
  values (v_past, v_marek, v_debem), (v_past, v_joanna, v_debem);
  insert into public.schedule_slots (schedule_day_id, instructor_id, hour, seats, place_id, kind)
  values (v_past, v_marek, 10, 1, v_place, 'training'),
         (v_past, v_marek, 11, 0, v_place, 'training'),
         (v_past, v_joanna, 10, 0, v_place, 'recreation'),
         (v_past, v_joanna, 11, 1, v_place, 'recreation');

  perform set_config('app.debem', v_debem::text, true);
  perform set_config('app.rzeka', v_rzeka::text, true);
  perform set_config('app.joanna', v_joanna::text, true);
  perform set_config('app.karol', v_karol::text, true);
  perform set_config('app.marek', v_marek::text, true);
  perform set_config('app.tomasz', v_tomasz::text, true);
  perform set_config('app.bella', v_bella::text, true);
  perform set_config('app.training_day', v_training::text, true);
  perform set_config('app.recreation_day', v_recreation::text, true);
  perform set_config('app.rzeka_day', v_rzeka_day::text, true);
  perform set_config('app.past_day', v_past::text, true);
  perform set_config('app.current', private.warsaw_month_start()::text, true);
end $$;

set local role authenticated;

\echo '=== Przed koniem pensjonatowym: instruktorka to jezdziec rekreacyjny swojego osrodka ==='

set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v_state text;
begin
  v_state := pg_temp.book(current_setting('app.training_day')::bigint, current_setting('app.karol')::bigint, 16);
  if v_state is distinct from 'SB050' then
    raise exception 'FAIL 1: instruktorka bez konia na slot treningowy: % zamiast SB050', coalesce(v_state, 'zapis przyjety');
  end if;
  begin
    perform public.get_place_occupancy(current_setting('app.debem')::bigint, current_date + 5);
    raise exception 'FAIL 1: instruktorka bez konia dostala zajetosc placow';
  exception when sqlstate 'SB054' then null;
  end;
  raise notice 'PASS 1: bez konia pensjonatowego instruktorka nie zapisze sie na slot treningowy (SB050) i nie widzi Zajetosci placow (SB054)';
end $$;

\echo '=== Wlasciciel: wyszukanie po adresie e-mail i kon pensjonatowy instruktorki ==='

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_debem bigint := current_setting('app.debem')::bigint;
  v_current date := current_setting('app.current')::date;
  v_arrival date := current_date - 10;
  v_horse bigint;
  v_id uuid;
  v int;
  v_text text;
  r record;
begin
  -- Przed koniem: konto instruktorki to nie jezdziec osrodka (jak settlement_rates.sql PASS 19).
  begin
    insert into public.rates (stable_id, rider_id, kind, from_month, amount)
    values (v_debem, '99999999-9999-9999-9999-999999999999', 'training', v_current, 9000);
    raise exception 'FAIL 2: stawka indywidualna instruktorki bez konia i bez zapisu przeszla';
  exception when insufficient_privilege then
    raise notice 'PASS 2: przed koniem pensjonatowym instruktorka nie jest jezdzcem osrodka (stawka indywidualna - 42501)';
  end;

  -- Konto osoby powiazane z instruktorem - znalezione, niezaleznie od wielkosci liter i spacji.
  if public.find_rider_by_email('  Joanna.Wrona@Example.com ') is distinct from '99999999-9999-9999-9999-999999999999' then
    raise exception 'FAIL 3: wyszukanie nie znalazlo konta osoby powiazanego z instruktorka';
  end if;
  -- Konto zalozone do prowadzenia osrodka - nie: cudzy osrodek, wlasne konto wlasciciela (sam jest instruktorem
  -- swojego osrodka), konto bez osrodka.
  for r in
    select * from (values
      ('osrodek.rzeka@example.com', 'wlascicielki innego osrodka'),
      ('osrodek.debem@example.com', 'wlasciciela, ktory sam jest instruktorem swojego osrodka'),
      ('bez.osrodka@example.com',   'konta, ktore osrodka jeszcze nie zalozylo')
    ) as t(email, who)
  loop
    begin
      v_id := public.find_rider_by_email(r.email);
      raise exception 'FAIL 3: wyszukanie znalazlo konto % (%)', r.who, v_id;
    exception when sqlstate 'SB040' then null;
    end;
    begin
      v_horse := public.add_boarding_horse('Przemyt', r.email, v_arrival);
      raise exception 'FAIL 3: kon pensjonatowy dodany po adresie %', r.who;
    exception when sqlstate 'SB040' then null;
    end;
  end loop;
  select count(*) into v from public.horses where stable_id = v_debem and name = 'Przemyt';
  if v <> 0 then
    raise exception 'FAIL 3: odmowa SB040 zostawila konia (% wierszy)', v;
  end if;
  raise notice 'PASS 3: wyszukanie znajduje konto osoby powiazane z instruktorem, a konta zalozonego do prowadzenia osrodka - nie (SB040, bez konia)';

  -- Kon pensjonatowy po adresie instruktorki; przyjazd 10 dni temu.
  v_horse := public.add_boarding_horse('Iskierka', 'joanna.wrona@example.com', v_arrival);
  select h.kind, h.name, h.stable_id, o.rider_id, s.arrival_day, s.departure_day into r
  from public.horses h
  join public.horse_owners o on o.horse_id = h.id
  join public.horse_stays s on s.horse_id = h.id
  where h.id = v_horse;
  if r.kind is distinct from 'boarding' or r.name <> 'Iskierka' or r.stable_id <> v_debem
     or r.rider_id <> '99999999-9999-9999-9999-999999999999' or r.arrival_day <> v_arrival
     or r.departure_day is not null then
    raise exception 'FAIL 4: add_boarding_horse zapisal %', r;
  end if;
  select string_agg(b.horse_name || ' - ' || b.rider_name || ' <' || b.rider_email || '>', ', ' order by b.horse_name)
  into v_text
  from public.get_stable_boarding_horses() b;
  if v_text is distinct from
     'Hrabia - Katarzyna Zając <katarzyna.zajac@example.com>, Iskierka - Joanna Wrona <joanna.wrona@example.com>' then
    raise exception 'FAIL 4: lista koni pensjonatowych osrodka: %', v_text;
  end if;
  raise notice 'PASS 4: wlasciciel dodal konia pensjonatowego po adresie instruktorki - jest na liscie „Pensjonariusze” obok Katarzyny';

  -- Od dnia przyjazdu instruktorka jest jezdzcem osrodka: profil do listy jezdzcow rozliczen.
  select count(*) into v from public.profiles
  where id = '99999999-9999-9999-9999-999999999999' and role = 'rider' and full_name = 'Joanna Wrona';
  if v <> 1 then
    raise exception 'FAIL 5: wlasciciel nie czyta profilu instruktorki-pensjonariuszki (% wierszy)', v;
  end if;
  raise notice 'PASS 5: wlasciciel czyta profil instruktorki-pensjonariuszki jako jezdzca osrodka';

  perform set_config('app.iskierka', v_horse::text, true);
end $$;

\echo '=== Minione jazdy (postgres): instruktorka jezdzi u wlasciciela, Anna jezdzi u instruktorki ==='

reset role;
set local request.jwt.claims = '';

do $$
declare
  v_past bigint := current_setting('app.past_day')::bigint;
  v_horse bigint;
begin
  -- Kon nie podany - wyzwalacz bookings_slot_rules przydziela jedynego konia pensjonariuszki z pobytem.
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (v_past, current_setting('app.marek')::bigint, 10, '99999999-9999-9999-9999-999999999999', 'active')
  returning horse_id into v_horse;
  if v_horse is distinct from current_setting('app.iskierka')::bigint then
    raise exception 'FAIL 6: miniona jazda instruktorki na slocie treningowym ma konia % zamiast jej konia pensjonatowego', v_horse;
  end if;
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, horse_id, status)
  values (v_past, current_setting('app.joanna')::bigint, 11, '33333333-3333-3333-3333-333333333333',
          current_setting('app.bella')::bigint, 'active');
  raise notice 'PASS 6: jazda instruktorki na slocie treningowym wlasciciela dostaje jej konia pensjonatowego';
end $$;

set local role authenticated;

\echo '=== Instruktorka-pensjonariuszka: Moje konie, Zajetosc placow, zapis na slot treningowy ==='

set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v_debem bigint := current_setting('app.debem')::bigint;
  v_training bigint := current_setting('app.training_day')::bigint;
  v_karol bigint := current_setting('app.karol')::bigint;
  v_iskierka bigint := current_setting('app.iskierka')::bigint;
  v int;
  v_id uuid;
  v_text text;
  v_state text;
  r record;
begin
  -- „Moje konie”: wlasny kon i wlasny pobyt; koni Katarzyny nie widzi, choc uczy w tym osrodku.
  select string_agg(h.name || ' od ' || (current_date - s.arrival_day), ', ' order by h.name) into v_text
  from public.horse_owners o
  join public.horses h on h.id = o.horse_id
  join public.horse_stays s on s.horse_id = o.horse_id
  where o.rider_id = (select auth.uid());
  select (select count(*) from public.horse_owners) + (select count(*) from public.horse_stays) into v;
  if v_text is distinct from 'Iskierka od 10' or v <> 2 then
    raise exception 'FAIL 7: instruktorka czyta konie „%”, wierszy wlasciciela i pobytow razem %', v_text, v;
  end if;
  select count(*) into v from public.get_stable_boarding_horses();
  if v <> 0 then
    raise exception 'FAIL 7: instruktorka czyta liste koni pensjonatowych osrodka (% wierszy)', v;
  end if;
  begin
    v_id := public.find_rider_by_email('katarzyna.zajac@example.com');
    raise exception 'FAIL 7: instruktorka wyszukala jezdzca po e-mailu';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS 7: instruktorka czyta swojego konia i swoj pobyt - nie cudze, nie liste osrodka, nie wyszukanie po e-mailu (42501)';

  -- Zajetosc placow: w dniach pobytu konia.
  v_text := pg_temp.occupancy(v_debem, current_date + 5);
  if v_text is distinct from 'Duży plac@16 Karol Jasny training=0, Duży plac@17 Joanna Wrona training=0' then
    raise exception 'FAIL 8: zajetosc placow instruktorki-pensjonariuszki: %', v_text;
  end if;
  begin
    perform public.get_place_occupancy(v_debem, current_date - 11);
    raise exception 'FAIL 8: zajetosc dnia sprzed przyjazdu konia';
  exception when sqlstate 'SB054' then null;
  end;
  begin
    perform public.get_place_occupancy(current_setting('app.rzeka')::bigint, current_date + 1);
    raise exception 'FAIL 8: zajetosc innego osrodka';
  exception when sqlstate 'SB054' then null;
  end;
  raise notice 'PASS 8: instruktorka-pensjonariuszka widzi Zajetosc placow w dniach pobytu konia (poza pobytem i w innym osrodku SB054)';

  -- Wlasny slot treningowy: zakaz wlasnego slotu wygrywa z regula rodzaju slotu.
  v_state := pg_temp.book(v_training, current_setting('app.joanna')::bigint, 17);
  if v_state is distinct from 'SB087' then
    raise exception 'FAIL 9: zapis na wlasny slot treningowy: % zamiast SB087', coalesce(v_state, 'zapis przyjety');
  end if;
  -- Slot rekreacyjny swojego osrodka: pensjonariusz sie na niego nie zapisuje.
  v_state := pg_temp.book(current_setting('app.recreation_day')::bigint, v_karol, 8);
  if v_state is distinct from 'SB049' then
    raise exception 'FAIL 9: zapis pensjonariuszki na slot rekreacyjny swojego osrodka: % zamiast SB049', coalesce(v_state, 'zapis przyjety');
  end if;
  raise notice 'PASS 9: wlasny slot treningowy - SB087, slot rekreacyjny swojego osrodka - SB049';

  -- Slot treningowy innego instruktora: zapis oczekujacy na jej koniu pensjonatowym.
  v_state := pg_temp.book(v_training, v_karol, 16);
  if v_state is not null then
    raise exception 'FAIL 10: zapis na slot treningowy innego instruktora odmowiony (%)', v_state;
  end if;
  select b.id, b.status, b.horse_id into r
  from public.bookings b
  where b.rider_id = (select auth.uid()) and b.schedule_day_id = v_training and b.instructor_id = v_karol and b.hour = 16;
  if r.status is distinct from 'pending' or r.horse_id is distinct from v_iskierka then
    raise exception 'FAIL 10: zapis na slot treningowy: stan %, kon %', r.status, r.horse_id;
  end if;
  perform set_config('app.booking', r.id::text, true);
  raise notice 'PASS 10: instruktorka zapisuje sie na slot treningowy innego instruktora na swoim koniu pensjonatowym (zapis oczekujacy)';

  -- Inny osrodek: tam nie jest pensjonariuszka - zapisuje sie na slot rekreacyjny jak dotad.
  v_state := pg_temp.book(current_setting('app.rzeka_day')::bigint, current_setting('app.tomasz')::bigint, 11);
  if v_state is not null then
    raise exception 'FAIL 11: zapis na slot rekreacyjny w innym osrodku odmowiony (%)', v_state;
  end if;
  raise notice 'PASS 11: w innym osrodku instruktorka-pensjonariuszka zapisuje sie na slot rekreacyjny';
end $$;

\echo '=== Wlasciciel: przyjecie zapisu, stawka indywidualna, koszt dodatkowy, oplata za pensjonat ==='

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_debem bigint := current_setting('app.debem')::bigint;
  v_current date := current_setting('app.current')::date;
  v_iskierka bigint := current_setting('app.iskierka')::bigint;
  v_booking bigint := current_setting('app.booking')::bigint;
  v int;
  v_amount int;
  v_text text;
  r record;
begin
  perform public.accept_booking(v_booking);
  select b.status, b.horse_id, b.accepted_at is not null as accepted into r from public.bookings b where b.id = v_booking;
  if r.status is distinct from 'active' or r.horse_id is distinct from v_iskierka or not r.accepted then
    raise exception 'FAIL 12: po przyjeciu zapis instruktorki: %', r;
  end if;
  v_text := pg_temp.occupancy(v_debem, current_date + 5);
  if v_text is distinct from 'Duży plac@16 Karol Jasny training=1, Duży plac@17 Joanna Wrona training=0' then
    raise exception 'FAIL 12: zajetosc placow po przyjeciu: %', v_text;
  end if;
  raise notice 'PASS 12: wlasciciel przyjmuje zapis instruktorki - aktywny, z jej koniem, liczy sie w Zajetosci placow';

  -- Stawka indywidualna (pensjonariusz: treningowa), koszt dodatkowy i oplata za pensjonat - zapis + odczyt.
  insert into public.rates (stable_id, rider_id, kind, from_month, amount)
  values (v_debem, '99999999-9999-9999-9999-999999999999', 'training', v_current, 9000);
  get diagnostics v = row_count;
  select amount into v_amount from public.rates
  where stable_id = v_debem and rider_id = '99999999-9999-9999-9999-999999999999' and kind = 'training'
    and from_month = v_current;
  if v <> 1 or v_amount is distinct from 9000 then
    raise exception 'FAIL 13: stawka indywidualna instruktorki: wierszy %, kwota %', v, v_amount;
  end if;

  insert into public.extra_costs (stable_id, rider_id, month, name, amount)
  values (v_debem, '99999999-9999-9999-9999-999999999999', v_current, 'Kowal', 25000);
  get diagnostics v = row_count;
  select amount into v_amount from public.extra_costs
  where stable_id = v_debem and rider_id = '99999999-9999-9999-9999-999999999999' and month = v_current;
  if v <> 1 or v_amount is distinct from 25000 then
    raise exception 'FAIL 13: koszt dodatkowy instruktorki: wierszy %, kwota %', v, v_amount;
  end if;

  insert into public.boarding_fees (horse_id, stable_id, from_month, amount)
  values (v_iskierka, v_debem, v_current, 120000);
  get diagnostics v = row_count;
  select amount into v_amount from public.boarding_fees where horse_id = v_iskierka and from_month = v_current;
  if v <> 1 or v_amount is distinct from 120000 then
    raise exception 'FAIL 13: oplata za pensjonat konia instruktorki: wierszy %, kwota %', v, v_amount;
  end if;
  raise notice 'PASS 13: wlasciciel zapisuje instruktorce-pensjonariuszce stawke indywidualna, koszt dodatkowy i oplate za pensjonat';
end $$;

\echo '=== Wlascicielka innego osrodka: instruktorka nie jest jej jezdzcem ==='

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  v int;
begin
  -- Zapis instruktorki Nad Rzeką czeka na przyjecie - to jeszcze nie jezdziec osrodka.
  begin
    insert into public.rates (stable_id, rider_id, from_month, amount)
    values (current_setting('app.rzeka')::bigint, '99999999-9999-9999-9999-999999999999',
            current_setting('app.current')::date, 9000);
    raise exception 'FAIL 14: wlascicielka innego osrodka zapisala stawke indywidualna instruktorki';
  exception when insufficient_privilege then null;
  end;
  select (select count(*) from public.horse_owners where rider_id = '99999999-9999-9999-9999-999999999999')
       + (select count(*) from public.get_stable_boarding_horses() where rider_id = '99999999-9999-9999-9999-999999999999')
       + (select count(*) from public.rates where rider_id = '99999999-9999-9999-9999-999999999999')
       + (select count(*) from public.extra_costs where rider_id = '99999999-9999-9999-9999-999999999999')
       + (select count(*) from public.boarding_fees where horse_id = current_setting('app.iskierka')::bigint) into v;
  if v <> 0 then
    raise exception 'FAIL 14: wlascicielka innego osrodka widzi % wierszy konia i rozliczen instruktorki', v;
  end if;
  raise notice 'PASS 14: wlascicielka innego osrodka nie widzi konia ani rozliczen instruktorki i nie zapisze jej stawki (42501)';
end $$;

\echo '=== Podsumowanie miesiaca: ta sama osoba osobno jako jezdziec i jako instruktor ==='

set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated"}';

do $$
declare
  v_past date := current_date - 3;
  v_text text;
begin
  -- „Uczę”: jazdy na jej slotach - Anna; jej wlasnej jazdy u Marka tu nie ma.
  select coalesce(string_agg(m.hour || ' ' || m.rider_name || ' ' || coalesce(m.horse_name, 'bez konia')
                             || ' boarder=' || m.boarder, ', ' order by m.hour), '(brak)') into v_text
  from public.get_my_month_bookings(v_past, v_past) m;
  if v_text is distinct from '11 Anna Kowalska Bella boarder=false' then
    raise exception 'FAIL 15: jazdy na slotach instruktorki: %', v_text;
  end if;

  -- „Jeżdżę”: jej wlasne zapisy (jawny filtr po koncie, jak getRiderBookings) - jazda u Marka na Iskierce.
  select coalesce(string_agg(b.hour || ' ' || i.name || ' ' || coalesce(h.name, 'bez konia') || ' ' || b.status,
                             ', ' order by b.hour), '(brak)') into v_text
  from public.bookings b
  join public.schedule_days sd on sd.id = b.schedule_day_id
  join public.instructors i on i.id = b.instructor_id
  left join public.horses h on h.id = b.horse_id
  where b.rider_id = (select auth.uid()) and sd.day = v_past;
  if v_text is distinct from '10 Marek Dębowski Iskierka active' then
    raise exception 'FAIL 15: wlasne jazdy instruktorki: %', v_text;
  end if;
  raise notice 'PASS 15: instruktorka ma osobno jazdy na swoich slotach (Anna) i swoja jazde u innego instruktora (na Iskierce)';
end $$;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_debem bigint := current_setting('app.debem')::bigint;
  v_past date := current_date - 3;
  v_text text;
begin
  -- Instruktor, u ktorego jezdzi (wlasciciel Marek): instruktorka jest u niego pensjonariuszka.
  select coalesce(string_agg(m.hour || ' ' || m.rider_name || ' ' || coalesce(m.horse_name, 'bez konia')
                             || ' boarder=' || m.boarder, ', ' order by m.hour), '(brak)') into v_text
  from public.get_my_month_bookings(v_past, v_past) m;
  if v_text is distinct from '10 Joanna Wrona Iskierka boarder=true' then
    raise exception 'FAIL 16: jazdy na slotach wlasciciela: %', v_text;
  end if;

  -- Wlasciciel: obie jazdy dnia; pensjonariuszka w miesiacu to instruktorka, nie Anna.
  select coalesce(string_agg(
           b.hour || ' ' || p.full_name || ' u ' || i.name || ' boarder='
             || private.is_boarder_in_month(b.rider_id, v_debem, sd.day), ', ' order by b.hour), '(brak)') into v_text
  from public.bookings b
  join public.schedule_days sd on sd.id = b.schedule_day_id
  join public.instructors i on i.id = b.instructor_id
  join public.profiles p on p.id = b.rider_id
  where sd.stable_id = v_debem and sd.day = v_past and b.status = 'active';
  if v_text is distinct from
     '10 Joanna Wrona u Marek Dębowski boarder=true, 11 Anna Kowalska u Joanna Wrona boarder=false' then
    raise exception 'FAIL 16: jazdy dnia u wlasciciela: %', v_text;
  end if;
  raise notice 'PASS 16: u wlasciciela instruktorka jest pensjonariuszka ze swoja jazda, a przy jezdzie Anny - instruktorka';
end $$;

rollback;

\echo '=== Instruktorka-pensjonariuszka: wszystkie asercje przeszly ==='
