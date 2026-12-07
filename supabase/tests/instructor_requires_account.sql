-- Dowod: instruktor zawsze ma konto, a usuniecie konta nie niszczy historii osrodka (#182, spec #177, ADR-0008,
-- ADR-0001, GLOSSARY „Instruktor”, „Konto”).
--
-- Gwarancje w bazie, nie w aplikacji:
--   * instruktora bez konta nie da sie utworzyc - z sesji nie ma INSERT-u do instructors (42501, takze wlasciciel),
--     a jako postgres odmawia wyzwalacz (SB108), takze dla instruktora od razu nieaktywnego i odlaczonego,
--   * istniejacego konta nie da sie instruktorowi odebrac (SB108) - powiazanie konczy odlaczenie (detached_at),
--     nie pusty account_id,
--   * usuniecia konta instruktora sie nie odmawia: jego instruktor staje sie nieaktywny i odlaczony, bez powiazania
--     z osoba, i zostaje w ulozonych dniach i przy zapisach - minionych i przyszlych; o przyszlych decyduje
--     wlasciciel; aktywowac go nie moze nikt (SB103),
--   * ta sama osoba z nowym kontem jest z zaproszenia nowym instruktorem,
--   * konto z dawnym, odlaczonym instruktorem w drugim osrodku usuwa sie tak samo,
--   * usuniecie konta wlasciciela usuwa jego osrodek razem z instruktorem wlasciciela (jak dotad).
--
-- Persony z seeda: wlasciciel Pod Dębem 1111..., Joanna Wrona 9999... (instruktorka Pod Dębem, jutro pracuje,
-- zapis Anny o 11), jezdzcy Anna 3333... i Piotr 4444.... Kazdy scenariusz we wlasnej transakcji z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructor_requires_account.sql

\set ON_ERROR_STOP on

create function pg_temp.as_account(p_account uuid) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_account, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end;
$$;

create function pg_temp.back_to_postgres() returns void
language plpgsql
as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- SQLSTATE odmowy polecenia albo 'ok'.
create function pg_temp.outcome(p_sql text) returns text
language plpgsql
as $$
declare
  v_state text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_state = returned_sqlstate;
  return v_state;
end;
$$;

create function pg_temp.expect(p_got text, p_want text, p_message text) returns void
language plpgsql
as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAIL: % - jest %, oczekiwano %', p_message, p_got, p_want;
  end if;
  raise notice 'PASS: % (%)', p_message, p_want;
end;
$$;

-- Historia osrodka przy instruktorze: dni, w ktorych pracuje, sloty i zapisy.
create function pg_temp.history(p_instructor bigint) returns text
language sql
as $$
  select concat_ws('|',
    (select string_agg(d.schedule_day_id::text, ',' order by d.schedule_day_id)
       from public.schedule_day_instructors d where d.instructor_id = p_instructor),
    (select string_agg(concat_ws(',', s.schedule_day_id, s.hour, s.seats, s.kind, s.place_id), ';'
                       order by s.schedule_day_id, s.hour)
       from public.schedule_slots s where s.instructor_id = p_instructor),
    (select string_agg(concat_ws(',', b.id, b.status, b.rider_id, b.horse_id, b.hour), ';' order by b.id)
       from public.bookings b where b.instructor_id = p_instructor));
$$;

\echo '=== Instruktora bez konta nie da sie utworzyc ani mu konta odebrac ==='

begin;

do $$
declare
  v_stable bigint := (select id from public.stables where owner_id = '11111111-1111-1111-1111-111111111111');
  v_joanna bigint := (select id from public.instructors where account_id = '99999999-9999-9999-9999-999999999999');
  v_count int := (select count(*) from public.instructors);
  v_state text;
begin
  if v_stable is null or v_joanna is null then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;

  perform pg_temp.as_account('11111111-1111-1111-1111-111111111111');
  v_state := pg_temp.outcome(format('insert into public.instructors (stable_id, name) values (%s, ''Sama Nazwa'')', v_stable));
  perform pg_temp.back_to_postgres();
  perform pg_temp.expect(v_state, '42501', 'wlasciciel nie doda instruktora sama nazwa');

  perform pg_temp.expect(
    pg_temp.outcome(format('insert into public.instructors (stable_id, name) values (%s, ''Sama Nazwa'')', v_stable)),
    'SB108', 'instruktor bez konta nie powstaje takze jako postgres');
  perform pg_temp.expect(
    pg_temp.outcome(format('insert into public.instructors (stable_id, name, active, detached_at) values (%s, ''Sama Nazwa'', false, now())', v_stable)),
    'SB108', 'takze nieaktywny i odlaczony');
  perform pg_temp.expect(
    pg_temp.outcome(format('update public.instructors set account_id = null where id = %s', v_joanna)),
    'SB108', 'instruktorowi nie da sie odebrac konta');
  perform pg_temp.expect(
    pg_temp.outcome(format('update public.instructors set account_id = null, active = false, detached_at = now() where id = %s', v_joanna)),
    'SB108', 'takze przy odlaczeniu - konto zostaje przy instruktorze');

  if (select count(*) from public.instructors) <> v_count
     or exists (select 1 from public.instructors where account_id is null) then
    raise exception 'FAIL: po odmowach zostal instruktor bez konta';
  end if;
  raise notice 'PASS: w bazie nie ma instruktora bez konta';
end $$;

rollback;

\echo '=== Usuniecie konta instruktorki: historia osrodka zostaje, instruktorka nieaktywna i bez powiazania ==='

begin;

do $$
declare
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
  v_account uuid := '99999999-9999-9999-9999-999999999999';
  v_new uuid := '18200000-0000-4000-8000-000000000001';
  v_stable bigint := (select id from public.stables where owner_id = '11111111-1111-1111-1111-111111111111');
  v_joanna bigint := (select id from public.instructors where account_id = '99999999-9999-9999-9999-999999999999');
  v_tomorrow bigint := (select sd.id from public.schedule_days sd
                        where sd.stable_id = (select id from public.stables where owner_id = '11111111-1111-1111-1111-111111111111')
                          and sd.day = current_date + 1);
  v_past bigint;
  v_pending bigint;
  v_history text;
  v_state text;
  v_token text;
  v_again bigint;
  r record;
begin
  -- Miniony dzien z odbyta jazda Anny u Joanny, jutro aktywny zapis Anny (seed) i oczekujacy Piotra.
  insert into public.schedule_days (stable_id, day, open_hour, close_hour)
  values (v_stable, current_date - 40, 10, 12) returning id into v_past;
  insert into public.schedule_day_instructors (schedule_day_id, instructor_id, stable_id) values (v_past, v_joanna, v_stable);
  insert into public.schedule_slots (schedule_day_id, instructor_id, hour, seats, place_id)
  values (v_past, v_joanna, 10, 1, private.default_place_id(v_stable)),
         (v_past, v_joanna, 11, 0, private.default_place_id(v_stable));
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (v_past, v_joanna, 10, '33333333-3333-3333-3333-333333333333', 'active');
  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id, status)
  values (v_tomorrow, v_joanna, 13, '44444444-4444-4444-4444-444444444444', 'pending')
  returning id into v_pending;
  update public.instructors set arranges_schedule = true where id = v_joanna;
  v_history := pg_temp.history(v_joanna);

  perform pg_temp.expect(pg_temp.outcome(format('delete from auth.users where id = %L', v_account)), 'ok',
    'konto instruktorki z przyszlymi i minionymi jazdami da sie usunac');

  select i.active, i.account_id, i.arranges_schedule, i.detached_at, i.name into r
  from public.instructors i where i.id = v_joanna;
  if r.active is distinct from false or r.account_id is not null or r.arranges_schedule
     or r.detached_at is null or r.name <> 'Joanna Wrona' then
    raise exception 'FAIL: instruktorka po usunieciu konta: %', row_to_json(r);
  end if;
  raise notice 'PASS: instruktorka jest nieaktywna, odlaczona, bez powiazania z kontem i bez uprawnienia';
  perform pg_temp.expect(pg_temp.history(v_joanna), v_history, 'ulozone dni, sloty i zapisy - minione i przyszle - bez zmian');

  -- Wlasciciel: widzi ja wsrod nieaktywnych, bez adresu; nie aktywuje; decyduje o zapisie na jej slot.
  perform pg_temp.as_account(v_owner);
  if (select active from public.instructors where id = v_joanna) is distinct from false
     or exists (select 1 from public.list_instructor_accounts() where instructor_id = v_joanna) then
    raise exception 'FAIL: wlasciciel nie widzi instruktorki wsrod nieaktywnych albo widzi konto, ktorego nie ma';
  end if;
  v_state := pg_temp.outcome(format('update public.instructors set active = true where id = %s', v_joanna));
  perform public.accept_booking(v_pending);
  select token into v_token from public.invite_instructor('joanna.wrona@example.com');
  perform pg_temp.back_to_postgres();
  perform pg_temp.expect(v_state, 'SB103', 'wlasciciel nie aktywuje instruktora osoby, ktora usunela konto');
  perform pg_temp.expect(
    pg_temp.outcome(format('update public.instructors set active = true, detached_at = null where id = %s', v_joanna)),
    '23514', 'nie aktywuje go nawet postgres ze zdjetym odlaczeniem (CHECK)');
  perform pg_temp.expect((select status from public.bookings where id = v_pending), 'active',
    'o zapisie na slot takiego instruktora decyduje wlasciciel');

  -- Ta sama osoba zaklada nowe konto na ten sam adres i przyjmuje zaproszenie: nowy instruktor.
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_new, 'authenticated', 'authenticated', 'joanna.wrona@example.com',
          jsonb_build_object('full_name', 'Joanna Wrona', 'invitation_token', v_token), now(), now());
  v_again := (select id from public.instructors where account_id = v_new and active);
  if v_again is null or v_again = v_joanna then
    raise exception 'FAIL: nowe konto jest instruktorem % (dawny: %)', v_again, v_joanna;
  end if;
  raise notice 'PASS: nowe konto tej samej osoby jest z zaproszenia nowym instruktorem; dawny zostaje bez konta';
end $$;

rollback;

\echo '=== Usuniecie konta z dawnym, odlaczonym instruktorem w drugim osrodku ==='

begin;

do $$
declare
  v_account uuid := '99999999-9999-9999-9999-999999999999';
  v_former bigint;
  v_joanna bigint := (select id from public.instructors where account_id = '99999999-9999-9999-9999-999999999999');
  v_detached timestamptz := now() - interval '30 days';
begin
  insert into public.instructors (stable_id, name, account_id, active, detached_at)
  select id, '', v_account, false, v_detached from public.stables where owner_id = '22222222-2222-2222-2222-222222222222'
  returning id into v_former;

  delete from auth.users where id = v_account;
  if (select count(*) from public.instructors
      where id in (v_former, v_joanna) and account_id is null and not active and detached_at is not null) <> 2
     or (select detached_at from public.instructors where id = v_former) is distinct from v_detached then
    raise exception 'FAIL: po usunieciu konta jego instruktorzy nie sa nieaktywni i odlaczeni';
  end if;
  raise notice 'PASS: usuniecie konta obejmuje takze jego dawnego instruktora; data jego odlaczenia bez zmian';
end $$;

rollback;

\echo '=== Usuniecie konta wlasciciela usuwa jego osrodek z instruktorem ==='

begin;

do $$
declare
  v_owner uuid := '18200000-0000-4000-8000-000000000002';
  v_stable bigint;
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_owner, 'authenticated', 'authenticated',
          'wlasciciel.usuwany@example.com', '{"role":"instructor","full_name":"Usuwany Właściciel"}', now(), now());
  perform pg_temp.as_account(v_owner);
  v_stable := public.create_stable('Stajnia Do Usunięcia', 'Tarnów');
  perform pg_temp.back_to_postgres();

  perform pg_temp.expect(pg_temp.outcome(format('delete from auth.users where id = %L', v_owner)), 'ok',
    'konto wlasciciela osrodka bez zapisow da sie usunac');
  if exists (select 1 from public.stables where id = v_stable)
     or exists (select 1 from public.instructors where stable_id = v_stable) then
    raise exception 'FAIL: po usunieciu konta wlasciciela zostal osrodek albo jego instruktor';
  end if;
  raise notice 'PASS: osrodek i instruktor wlasciciela znikaja razem z jego kontem';
end $$;

rollback;

\echo '--- WSZYSTKIE ASERCJE „INSTRUKTOR ZAWSZE MA KONTO” PRZESZLY ---'
