-- Dowod zmiany osrodka przez przyjecie zaproszenia (#172, spec #162, ADR-0007, GLOSSARY „Zaproszenie”,
-- „Konto”, „Instruktor”, „Właściciel”).
--
-- Konto uczy w najwyzej jednym osrodku naraz. Gwarancje w bazie, nie w aplikacji -
-- public.accept_instructor_invitation(token, potwierdzenie) wolane z sesji konta powiazanego juz z instruktorem:
--   * bez potwierdzenia: odmowa osobnym kodem SB093 i nic sie nie zmienia (powiazanie, zaproszenie, uprawnienie
--     do ukladania grafiku, powiadomienia),
--   * z potwierdzeniem: konto odlaczone od dotychczasowego instruktora i powiazane z nowym w jednej transakcji;
--     przyjecie, ktore nie dochodzi do konca, cofa tez odlaczenie,
--   * dotychczasowy instruktor staje sie nieaktywny (#180, ADR-0008) - na stale przypisany do konta, odlaczony,
--     bez uprawnienia do ukladania grafiku; jego sloty i zapisy sa nietkniete, o zapisach na jego sloty decyduje
--     wlasciciel, ktory widzi go wsrod nieaktywnych, a aktywowac go nie moze, dopoki konto uczy gdzie indziej (SB102),
--   * po zmianie konto nie czyta zapisow, slotow „Uczę” ani powiadomien dawnego osrodka (katalog osrodkow
--     czyta dalej jak kazde konto osoby - to nie jest odczyt „Uczę”),
--   * instruktor zdezaktywowany w jednym osrodku przyjmuje zaproszenie innego ta sama droga.
--
-- Persony z seeda: Joanna Wrona 9999... (konto osoby powiazane z instruktorka Joanna Wrona, Stadnina Pod Dębem,
-- wlasciciel 1111...), wlascicielka Stajni Nad Rzeką 2222..., Anna 3333... (aktywny zapis u Joanny o 11 jutro),
-- Piotr 4444.... Instruktor zapraszajacy i konto tymczasowe (1720...) powstaja w transakcjach z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructor_change_of_stable.sql

\set ON_ERROR_STOP on

-- Koniec sesji: z powrotem postgres i bez konta w request.jwt.claims.
create function pg_temp.back_to_postgres() returns void
language plpgsql
as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Sesja konta p_account (rola authenticated) do konca biezacego bloku albo do back_to_postgres.
create function pg_temp.as_account(p_account uuid) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_account, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end;
$$;

-- Instruktor bez konta w osrodku wlasciciela p_owner i zaproszenie na p_email, wystawione z sesji tego
-- wlasciciela. Id instruktora zostaje w app.i_<klucz>, token w app.t_<klucz>.
create function pg_temp.invite(p_key text, p_owner uuid, p_email text) returns void
language plpgsql
as $$
declare
  v_stable bigint := (select id from public.stables where owner_id = p_owner);
  v_id bigint;
  v_token text;
begin
  if v_stable is null then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;
  insert into public.instructors (stable_id, name) values (v_stable, 'Zmiana ' || p_key) returning id into v_id;

  perform pg_temp.as_account(p_owner);
  select token into v_token from public.issue_instructor_invitation(v_id, p_email);
  perform pg_temp.back_to_postgres();

  perform set_config('app.i_' || p_key, v_id::text, true);
  perform set_config('app.t_' || p_key, v_token, true);
end;
$$;

-- Przyjecie z sesji konta p_account. Zwraca SQLSTATE odmowy albo NULL, gdy funkcja oddala instruktora
-- (ten trafia do app.accepted_instructor).
create function pg_temp.accept_as(p_account uuid, p_token text, p_confirmed boolean default null) returns text
language plpgsql
as $$
declare
  v_state text;
  v_instructor bigint;
begin
  perform pg_temp.as_account(p_account);
  begin
    if p_confirmed is null then
      v_instructor := public.accept_instructor_invitation(p_token);
    else
      v_instructor := public.accept_instructor_invitation(p_token, p_confirmed);
    end if;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.back_to_postgres();

  if v_state is null and v_instructor is null then
    raise exception 'FAIL: przyjecie bez odmowy nie oddalo instruktora';
  end if;
  perform set_config('app.accepted_instructor', coalesce(v_instructor::text, ''), true);
  return v_state;
end;
$$;

-- Stan czytany jako postgres: instruktor, z ktorym konto jest powiazane (dawni, odlaczeni, zostaja przy koncie).
create function pg_temp.instructor_of(p_account uuid) returns bigint
language sql
as $$
  select id from public.instructors where account_id = p_account and detached_at is null;
$$;

create function pg_temp.accepted(p_key text) returns boolean
language sql
as $$
  select accepted_at is not null from public.instructor_invitations
  where token_hash = sha256(convert_to(current_setting('app.t_' || p_key), 'UTF8'));
$$;

-- Odcisk tego, co zmiana osrodka ma zostawic w dawnym osrodku: sloty i zapisy instruktora (stan, jezdziec,
-- kon, godzina), jego nazwa i aktywnosc.
create function pg_temp.old_stable_print(p_instructor bigint) returns text
language sql
as $$
  select concat_ws('|',
    (select i.name || ':' || i.active from public.instructors i where i.id = p_instructor),
    (select string_agg(concat_ws(',', s.schedule_day_id, s.hour, s.seats, s.kind, s.place_id), ';'
                       order by s.schedule_day_id, s.hour)
       from public.schedule_slots s where s.instructor_id = p_instructor),
    (select string_agg(concat_ws(',', b.id, b.status, b.rider_id, b.horse_id, b.hour), ';' order by b.id)
       from public.bookings b where b.instructor_id = p_instructor));
$$;

-- Wspolne przygotowanie: Joanna ma uprawnienie do ukladania grafiku, Piotr czeka na decyzje o zapisie u niej
-- jutro o 13 (powiadomienie „Uczę” dla Joanny), a wlascicielka Stajni Nad Rzeką zaprasza ja jako nowego
-- instruktora (klucz `nowy`).
create function pg_temp.change_setup() returns void
language plpgsql
as $$
declare
  v_joanna_instructor bigint := pg_temp.instructor_of('99999999-9999-9999-9999-999999999999');
  v_day bigint;
  v_pending bigint;
begin
  select sd.id into v_day
  from public.schedule_days sd join public.stables s on s.id = sd.stable_id
  where s.name = 'Stadnina Pod Dębem' and sd.day = current_date + 1;
  if v_joanna_instructor is null or v_day is null
     or not exists (select 1 from public.bookings
                    where instructor_id = v_joanna_instructor and rider_id = '33333333-3333-3333-3333-333333333333'
                      and status = 'active') then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;

  update public.instructors set arranges_schedule = true where id = v_joanna_instructor;

  perform pg_temp.as_account('44444444-4444-4444-4444-444444444444');
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
  values (v_day, v_joanna_instructor, 13, '44444444-4444-4444-4444-444444444444')
  returning id into v_pending;
  perform pg_temp.back_to_postgres();

  perform pg_temp.invite('nowy', '22222222-2222-2222-2222-222222222222', 'joanna.wrona@example.com');

  perform set_config('app.old', v_joanna_instructor::text, true);
  perform set_config('app.pending', v_pending::text, true);
  perform set_config('app.print', pg_temp.old_stable_print(v_joanna_instructor), true);
end;
$$;

\echo '=== Bez potwierdzenia: odmowa SB093 i nic sie nie zmienia ==='

begin;

do $$
declare
  v_joanna uuid := '99999999-9999-9999-9999-999999999999';
  v_notifications int;
  v_confirmed boolean;
  v_state text;
begin
  perform pg_temp.change_setup();
  v_notifications := (select count(*) from public.notifications where recipient_id = v_joanna);
  if v_notifications < 1 then
    raise exception 'FAIL: przygotowanie - Joanna nie ma powiadomienia o zapisie na swoj slot';
  end if;

  foreach v_confirmed in array array[null, false] loop
    v_state := pg_temp.accept_as(v_joanna, current_setting('app.t_nowy'), v_confirmed);
    if v_state is distinct from 'SB093' then
      raise exception 'FAIL: bez potwierdzenia (%) - % zamiast SB093',
        coalesce(v_confirmed::text, 'brak argumentu'), coalesce(v_state, 'przyjecie');
    end if;
    if pg_temp.instructor_of(v_joanna) is distinct from current_setting('app.old')::bigint
       or (select account_id from public.instructors where id = current_setting('app.i_nowy')::bigint) is not null
       or pg_temp.accepted('nowy')
       or not (select arranges_schedule from public.instructors where id = current_setting('app.old')::bigint)
       or (select count(*) from public.notifications where recipient_id = v_joanna) <> v_notifications
       or pg_temp.old_stable_print(current_setting('app.old')::bigint) <> current_setting('app.print') then
      raise exception 'FAIL: odmowa SB093 bez potwierdzenia (%) cos zmienila', coalesce(v_confirmed::text, 'brak');
    end if;
  end loop;
  raise notice 'PASS: bez potwierdzenia - SB093; powiazanie, zaproszenie, uprawnienie i powiadomienia bez zmian';
end $$;

rollback;

\echo '=== Z potwierdzeniem: odlaczenie od dawnego instruktora i powiazanie z nowym ==='

begin;

do $$
declare
  v_joanna uuid := '99999999-9999-9999-9999-999999999999';
  v_owner_a uuid := '11111111-1111-1111-1111-111111111111';
  v_old bigint;
  v_state text;
  v_seen int;
  r record;
begin
  perform pg_temp.change_setup();
  v_old := current_setting('app.old')::bigint;

  -- Przed zmiana konto czyta „Uczę” dawnego osrodka: zapisy na swoje sloty i powiadomienia o nich.
  perform pg_temp.as_account(v_joanna);
  if (select count(*) from public.get_my_slot_bookings(current_date)) < 1
     or (select count(*) from public.bookings where instructor_id = v_old and rider_id <> v_joanna) < 1
     or (select count(*) from public.get_my_notifications() where stable_name = 'Stadnina Pod Dębem') < 1 then
    raise exception 'FAIL: przygotowanie - konto nie czyta „Uczę” dawnego osrodka przed zmiana';
  end if;
  perform pg_temp.back_to_postgres();

  v_state := pg_temp.accept_as(v_joanna, current_setting('app.t_nowy'), true);
  if v_state is not null then
    raise exception 'FAIL: przyjecie z potwierdzeniem - odmowa %', v_state;
  end if;
  if current_setting('app.accepted_instructor') <> current_setting('app.i_nowy') then
    raise exception 'FAIL: funkcja oddala instruktora % zamiast nowego', current_setting('app.accepted_instructor');
  end if;
  if pg_temp.instructor_of(v_joanna) is distinct from current_setting('app.i_nowy')::bigint
     or not pg_temp.accepted('nowy') then
    raise exception 'FAIL: konto nie jest powiazane z nowym instruktorem albo zaproszenie nie jest przyjete';
  end if;
  if (select role from public.profiles where id = v_joanna) <> 'rider' then
    raise exception 'FAIL: zmiana osrodka zmienila rodzaj konta';
  end if;
  raise notice 'PASS: z potwierdzeniem konto jest powiazane z nowym instruktorem, zaproszenie przyjete';

  -- Dawny instruktor: nieaktywny, przy tym samym koncie, odlaczony, bez uprawnienia; sloty i zapisy nietkniete.
  select i.active, i.account_id, i.arranges_schedule, i.detached_at into r from public.instructors i where i.id = v_old;
  if r.active is distinct from false or r.account_id is distinct from v_joanna or r.arranges_schedule
     or r.detached_at is null then
    raise exception 'FAIL: dawny instruktor po zmianie: %', row_to_json(r);
  end if;
  if pg_temp.old_stable_print(v_old) <> replace(current_setting('app.print'), ':true|', ':false|') then
    raise exception 'FAIL: zmiana osrodka ruszyla sloty albo zapisy dawnego instruktora';
  end if;
  raise notice 'PASS: dawny instruktor jest nieaktywny, przy koncie, bez uprawnienia; jego sloty i zapisy nietkniete';

  -- Konto po zmianie: nic z dawnego osrodka w „Uczę” ani w powiadomieniach.
  perform pg_temp.as_account(v_joanna);
  select count(*) as n, min(id) as id, min(stable_name) as stable_name into r from public.my_instructor();
  if r.n <> 1 or r.id <> current_setting('app.i_nowy')::bigint or r.stable_name is distinct from 'Stajnia Nad Rzeką' then
    raise exception 'FAIL: my_instructor po zmianie: %', row_to_json(r);
  end if;
  v_seen := (select count(*) from public.get_my_slot_bookings(current_date))
          + (select count(*) from public.get_my_slot_horse_options(current_date))
          + (select count(*) from public.bookings where instructor_id = v_old and rider_id <> v_joanna)
          + (select count(*) from public.get_pending_bookings())
          + public.count_pending_bookings()
          + (select count(*) from public.get_my_notifications() where stable_name = 'Stadnina Pod Dębem')
          + (select count(*) from public.notifications where recipient_id <> v_joanna);
  perform pg_temp.back_to_postgres();
  if v_seen <> 0 then
    raise exception 'FAIL: po zmianie konto czyta % wierszy „Uczę” dawnego osrodka', v_seen;
  end if;
  if exists (select 1 from public.notifications n
             where n.recipient_id = v_joanna and n.kind in ('booking_pending', 'booking_cancelled_by_rider')) then
    raise exception 'FAIL: powiadomienia „Uczę” dawnego osrodka zostaly na koncie';
  end if;
  raise notice 'PASS: po zmianie konto nie czyta zapisow, slotow „Uczę” ani powiadomien dawnego osrodka';

  -- Wlasciciel dawnego osrodka: instruktor wsrod nieaktywnych, aktywacja odmowiona (konto uczy gdzie indziej),
  -- decyzja o zapisie na jego slot.
  perform pg_temp.as_account(v_owner_a);
  if (select i.active from public.instructors i where i.id = v_old) is distinct from false then
    raise exception 'FAIL: wlasciciel nie widzi dawnego instruktora wsrod nieaktywnych';
  end if;
  begin
    update public.instructors set active = true where id = v_old;
    raise exception 'FAIL: wlasciciel aktywowal instruktora, ktorego konto uczy w innym osrodku';
  exception when sqlstate 'SB102' then
    null;
  end;
  perform public.accept_booking(current_setting('app.pending')::bigint);
  perform pg_temp.back_to_postgres();
  if (select active from public.instructors where id = v_old) then
    raise exception 'FAIL: po odmowie SB102 dawny instruktor jest aktywny';
  end if;
  if (select status from public.bookings where id = current_setting('app.pending')::bigint) <> 'active' then
    raise exception 'FAIL: wlasciciel nie przyjal zapisu na slot dawnego instruktora';
  end if;
  raise notice 'PASS: wlasciciel widzi dawnego instruktora wsrod nieaktywnych, aktywacja - SB102, o zapisach decyduje sam';
end $$;

rollback;

\echo '=== Nieudane przyjecie z potwierdzeniem cofa tez odlaczenie ==='

begin;

-- Awaria wstrzyknieta po odlaczeniu: powiazanie konta z NOWYM instruktorem konczy sie bledem. Wyzwalacz zyje
-- tylko w tej transakcji.
create function public.zmiana_osrodka_awaria() returns trigger
language plpgsql
as $$
begin
  if new.id = current_setting('app.i_nowy')::bigint and new.account_id is not null then
    raise exception 'wstrzyknieta awaria powiazania' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

do $$
declare
  v_joanna uuid := '99999999-9999-9999-9999-999999999999';
  v_notifications int;
  v_state text;
begin
  perform pg_temp.change_setup();
  v_notifications := (select count(*) from public.notifications where recipient_id = v_joanna);
  create trigger zmiana_osrodka_awaria before update on public.instructors
    for each row execute function public.zmiana_osrodka_awaria();

  v_state := pg_temp.accept_as(v_joanna, current_setting('app.t_nowy'), true);
  if v_state is distinct from 'P0001' then
    raise exception 'FAIL: wstrzyknieta awaria nie przerwala przyjecia (%)', coalesce(v_state, 'przyjecie');
  end if;
  if pg_temp.instructor_of(v_joanna) is distinct from current_setting('app.old')::bigint
     or (select account_id from public.instructors where id = current_setting('app.i_nowy')::bigint) is not null
     or pg_temp.accepted('nowy')
     or not (select arranges_schedule from public.instructors where id = current_setting('app.old')::bigint)
     or (select count(*) from public.notifications where recipient_id = v_joanna) <> v_notifications then
    raise exception 'FAIL: nieudane przyjecie nie cofnelo odlaczenia od dawnego instruktora';
  end if;
  raise notice 'PASS: nieudane przyjecie cofa odlaczenie - powiazanie, uprawnienie i powiadomienia jak przed proba';
end $$;

rollback;

\echo '=== Instruktor zdezaktywowany w jednym osrodku przyjmuje zaproszenie innego ==='

begin;

do $$
declare
  v_former uuid := '17200000-0000-4000-8000-000000000001';
  v_former_instructor bigint;
  v_state text;
  r record;
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_former, 'authenticated', 'authenticated',
          'dawny.zmiana@example.com', '{"role":"rider","full_name":"Dawny Zmiana"}', now(), now());
  insert into public.instructors (stable_id, name, account_id)
  select id, 'Zmiana dawny', v_former from public.stables where owner_id = '22222222-2222-2222-2222-222222222222'
  returning id into v_former_instructor;
  update public.instructors set active = false where id = v_former_instructor;
  perform pg_temp.invite('pod_debem', '11111111-1111-1111-1111-111111111111', 'dawny.zmiana@example.com');

  v_state := pg_temp.accept_as(v_former, current_setting('app.t_pod_debem'));
  if v_state is distinct from 'SB093' then
    raise exception 'FAIL: zdezaktywowany bez potwierdzenia - % zamiast SB093', coalesce(v_state, 'przyjecie');
  end if;

  v_state := pg_temp.accept_as(v_former, current_setting('app.t_pod_debem'), true);
  if v_state is not null then
    raise exception 'FAIL: zdezaktywowany z potwierdzeniem - odmowa %', v_state;
  end if;
  if pg_temp.instructor_of(v_former) is distinct from current_setting('app.i_pod_debem')::bigint then
    raise exception 'FAIL: konto zdezaktywowanego nie jest powiazane z nowym instruktorem';
  end if;
  select i.active, i.account_id, i.detached_at into r from public.instructors i where i.id = v_former_instructor;
  if r.active or r.account_id is distinct from v_former or r.detached_at is null then
    raise exception 'FAIL: dawny zdezaktywowany instruktor po zmianie: %', row_to_json(r);
  end if;

  perform pg_temp.as_account(v_former);
  select count(*) as n, bool_and(active) as active, min(stable_name) as stable_name into r from public.my_instructor();
  perform pg_temp.back_to_postgres();
  if r.n <> 1 or r.active is distinct from true or r.stable_name is distinct from 'Stadnina Pod Dębem' then
    raise exception 'FAIL: my_instructor zdezaktywowanego po zmianie: %', row_to_json(r);
  end if;
  raise notice 'PASS: zdezaktywowany instruktor przyjmuje z potwierdzeniem zaproszenie innego osrodka; dawny zostaje nieaktywny, przy koncie, odlaczony';
end $$;

rollback;
