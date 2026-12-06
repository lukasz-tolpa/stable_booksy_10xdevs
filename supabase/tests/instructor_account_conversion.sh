#!/usr/bin/env bash
#
# Dowod przeniesienia kont instruktorow na konta osoby i tego, co z rodzaju konta zostaje (#168, spec #162,
# ADR-0007, GLOSSARY "Konto").
#
# Gwarancje w bazie, nie w aplikacji:
#   * migracja 20261220090000 zamienia konto rodzaju `instructor` powiazane z instruktorem, ktory nie jest
#     wlascicielem (aktywnym albo zdezaktywowanym), na konto osoby (`rider`); konta wlascicieli, konto
#     zalozone do prowadzenia osrodka przed jego zalozeniem i konta osoby zostaja bez zmian,
#   * przeniesione konto dalej uczy (powiazanie z instruktorem zostaje), czyta katalog osrodkow i zapisuje
#     sie na jazde u innego instruktora,
#   * rodzaj konta jest niezmienny z sesji - dla konta osoby, konta sprzed zalozenia osrodka i wlasciciela (42501),
#   * konto zalozone do prowadzenia osrodka nadal nie zapisuje sie na jazdy (42501) - takze zanim zalozy osrodek.
#
# Dowod wykonuje TE SAMA instrukcje, ktora wykonuje migracja: wycina ja z pliku migracji po znacznikach
# `-- >>> przeniesienie-kont` / `-- <<< przeniesienie-kont` i uruchamia w transakcji z ROLLBACK na kontach
# tymczasowych (po `db reset` migracja ma juz za soba pusta baze, a seed zaklada konta w nowym modelu, wiec
# bez odtworzenia nie byloby czego przenosic). Dlatego .sh, a nie .sql: plik .sql idzie do psql przez stdin
# i nie wczyta drugiego pliku.
#
# Konta tymczasowe (tylko w transakcji): a1a1... dawne konto instruktora Karola Jasnego (aktywny, Stadnina
# Pod Dębem), a2a2... dawne konto instruktora zdezaktywowanego (Stajnia Nad Rzeką), a3a3... konto zalozone do
# prowadzenia osrodka, ktore osrodka jeszcze nie zalozylo. Konta z seeda: wlasciciele 1111.../2222...,
# Joanna Wrona 9999... (konto osoby powiazane z instruktorka), Anna 3333... (konto osoby).
#
# Uzycie:  npm run test:db                                        (wszystkie dowody, z runnerem)
#          bash supabase/tests/instructor_account_conversion.sh   (tylko ten skrypt)

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_psql.sh
source "$SCRIPT_DIR/_psql.sh" || exit 1

MIGRATION="$SCRIPT_DIR/../migrations/20261220090000_instructor_person_account.sql"
CONVERSION="$(sed -n '/^-- >>> przeniesienie-kont/,/^-- <<< przeniesienie-kont/p' "$MIGRATION" | tr -d '\r')"
case "$CONVERSION" in
  *"update public.profiles"*"-- <<< przeniesienie-kont"*) ;;
  *)
    echo "BLAD: w $MIGRATION nie ma bloku przeniesienia kont miedzy znacznikami >>> / <<< przeniesienie-kont." >&2
    exit 1
    ;;
esac

{
  cat <<'SQL'
\set ON_ERROR_STOP on

\echo '=== Przeniesienie kont: dawne konta instruktorow, ktorzy nie sa wlascicielami, staja sie kontami osoby ==='

begin;

-- Dawny model (ADR-0004): konto instruktora mialo rodzaj `instructor`. Konto bez tokenu zaproszenia
-- z rodzajem `instructor` w metadanych powstaje tak do dzis - powiazanie dokladamy jako postgres.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', 'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1', 'authenticated',
   'authenticated', 'dawny.instruktor@example.com', '{"role":"instructor","full_name":"Dawny Instruktor"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a2a2a2a2-a2a2-a2a2-a2a2-a2a2a2a2a2a2', 'authenticated',
   'authenticated', 'dawny.nieaktywny@example.com', '{"role":"instructor","full_name":"Dawny Nieaktywny"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a3a3a3a3-a3a3-a3a3-a3a3-a3a3a3a3a3a3', 'authenticated',
   'authenticated', 'przed.osrodkiem@example.com', '{"role":"instructor","full_name":"Przed Osrodkiem"}', now(), now());

do $$
declare
  v_stable_a bigint := (select id from public.stables where owner_id = '11111111-1111-1111-1111-111111111111');
  v_stable_b bigint := (select id from public.stables where owner_id = '22222222-2222-2222-2222-222222222222');
  v_karol bigint;
  v_inactive bigint;
begin
  select id into v_karol from public.instructors where stable_id = v_stable_a and name = 'Karol Jasny';
  if v_stable_a is null or v_stable_b is null or v_karol is null then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;
  if (select count(*) from public.profiles
      where id in ('a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1', 'a2a2a2a2-a2a2-a2a2-a2a2-a2a2a2a2a2a2',
                   'a3a3a3a3-a3a3-a3a3-a3a3-a3a3a3a3a3a3')
        and role = 'instructor') <> 3 then
    raise exception 'FAIL: konta tymczasowe nie powstaly z rodzajem instructor';
  end if;

  update public.instructors set account_id = 'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1' where id = v_karol;
  insert into public.instructors (stable_id, name, account_id)
  values (v_stable_b, 'Dawny Nieaktywny', 'a2a2a2a2-a2a2-a2a2-a2a2-a2a2a2a2a2a2')
  returning id into v_inactive;
  update public.instructors set active = false where id = v_inactive;

  perform set_config('app.karol', v_karol::text, true);
  perform set_config('app.stable_b', v_stable_b::text, true);
  perform set_config('app.day_b',
    (select id::text from public.schedule_days where stable_id = v_stable_b and day = current_date + 1), true);
  perform set_config('app.tomasz',
    (select id::text from public.instructors where stable_id = v_stable_b and name = 'Tomasz Lis'), true);
  perform set_config('app.instructor_kind_before',
    (select count(*)::text from public.profiles where role = 'instructor'), true);
end $$;

-- Instrukcja z migracji (wycieta po znacznikach), wykonana jak w migracji: jako postgres, bez sesji.
SQL
  printf '%s\n' "$CONVERSION"
  cat <<'SQL'

do $$
declare
  v int;
  v_role text;
  v_case record;
begin
  for v_case in
    select * from (values
      ('a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1'::uuid, 'rider', 'dawne konto instruktora aktywnego'),
      ('a2a2a2a2-a2a2-a2a2-a2a2-a2a2a2a2a2a2'::uuid, 'rider', 'dawne konto instruktora zdezaktywowanego'),
      ('a3a3a3a3-a3a3-a3a3-a3a3-a3a3a3a3a3a3'::uuid, 'instructor', 'konto sprzed zalozenia osrodka'),
      ('11111111-1111-1111-1111-111111111111'::uuid, 'instructor', 'wlasciciel Stadniny Pod Dębem'),
      ('22222222-2222-2222-2222-222222222222'::uuid, 'instructor', 'wlascicielka Stajni Nad Rzeką'),
      ('99999999-9999-9999-9999-999999999999'::uuid, 'rider', 'konto osoby powiazane z instruktorka (seed)'),
      ('33333333-3333-3333-3333-333333333333'::uuid, 'rider', 'konto osoby bez powiazania')
    ) as c(id, expected, label)
  loop
    select role into v_role from public.profiles where id = v_case.id;
    if v_role is distinct from v_case.expected then
      raise exception 'FAIL: % ma po przeniesieniu rodzaj % zamiast %', v_case.label, v_role, v_case.expected;
    end if;
  end loop;
  raise notice 'PASS: dawne konta instruktorow (aktywnego i zdezaktywowanego) sa kontami osoby';
  raise notice 'PASS: konta wlascicieli, konto sprzed zalozenia osrodka i konta osoby - bez zmian';

  select current_setting('app.instructor_kind_before')::int - count(*) into v
  from public.profiles where role = 'instructor';
  if v <> 2 then
    raise exception 'FAIL: przeniesienie zmienilo rodzaj % kont zamiast 2', v;
  end if;
  raise notice 'PASS: przeniesienie zmienilo rodzaj dokladnie dwoch kont';

  -- Powiazania z instruktorami zostaja: przeniesienie zmienia rodzaj konta, nie to, kogo uczy.
  select count(*) into v from public.instructors
  where account_id in ('a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1', 'a2a2a2a2-a2a2-a2a2-a2a2-a2a2a2a2a2a2');
  if v <> 2 then
    raise exception 'FAIL: po przeniesieniu zostalo % z 2 powiazan z instruktorami', v;
  end if;
  raise notice 'PASS: powiazania przeniesionych kont z instruktorami zostaja';
end $$;

\echo '=== Przeniesione konto: uczy, czyta katalog, zapisuje sie na jazde; rodzaju z sesji nie zmieni ==='

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1","role":"authenticated"}';

do $$
declare
  v int;
  v_role text;
begin
  if (select private.current_instructor_id()) is distinct from current_setting('app.karol')::bigint then
    raise exception 'FAIL: przeniesione konto ma kontekst instruktora %', (select private.current_instructor_id());
  end if;
  select count(*) into v from public.stables where name in ('Stadnina Pod Dębem', 'Stajnia Nad Rzeką');
  if v <> 2 then
    raise exception 'FAIL: przeniesione konto czyta % z 2 osrodkow katalogu', v;
  end if;
  raise notice 'PASS: przeniesione konto dalej uczy (kontekst swojego instruktora) i czyta katalog osrodkow';

  insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
  values (current_setting('app.day_b')::bigint, current_setting('app.tomasz')::bigint, 11,
          'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1');
  get diagnostics v = row_count;
  if v <> 1 then
    raise exception 'FAIL: przeniesione konto nie zapisalo sie na jazde (% wierszy)', v;
  end if;
  select count(*) into v from public.bookings
  where rider_id = 'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1' and status = 'pending';
  if v <> 1 then
    raise exception 'FAIL: przeniesione konto czyta % swoich zapisow oczekujacych zamiast 1', v;
  end if;
  raise notice 'PASS: przeniesione konto zapisuje sie na jazde u innego instruktora (Tomasz Lis, 11:00)';

  begin
    update public.profiles set role = 'instructor' where id = 'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1';
    raise exception 'FAIL: konto osoby zmienilo swoj rodzaj z sesji';
  exception when insufficient_privilege then
    select role into v_role from public.profiles where id = 'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1';
    if v_role is distinct from 'rider' then
      raise exception 'FAIL: po odmowie konto osoby ma rodzaj %', v_role;
    end if;
    raise notice 'PASS: konto osoby nie zmieni swojego rodzaju z sesji (42501), zostaje rider';
  end;
end $$;

\echo '=== Konto zalozone do prowadzenia osrodka: nie zapisuje sie na jazdy, rodzaju z sesji nie zmieni ==='

set local request.jwt.claims = '{"sub":"a3a3a3a3-a3a3-a3a3-a3a3-a3a3a3a3a3a3","role":"authenticated"}';

do $$
declare
  v_role text;
begin
  -- Slot poprawny i wolny (Tomasz Lis o 12), zeby jedyna odmowa byla brama rodzaju konta.
  begin
    insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
    values (current_setting('app.day_b')::bigint, current_setting('app.tomasz')::bigint, 12,
            'a3a3a3a3-a3a3-a3a3-a3a3-a3a3a3a3a3a3');
    raise exception 'FAIL: konto sprzed zalozenia osrodka zapisalo sie na jazde';
  exception when insufficient_privilege then
    raise notice 'PASS: konto zalozone do prowadzenia osrodka nie zapisuje sie na jazde, zanim zalozy osrodek (42501)';
  end;

  begin
    update public.profiles set role = 'rider' where id = 'a3a3a3a3-a3a3-a3a3-a3a3-a3a3a3a3a3a3';
    raise exception 'FAIL: konto sprzed zalozenia osrodka zmienilo swoj rodzaj z sesji';
  exception when insufficient_privilege then
    select role into v_role from public.profiles where id = 'a3a3a3a3-a3a3-a3a3-a3a3-a3a3a3a3a3a3';
    if v_role is distinct from 'instructor' then
      raise exception 'FAIL: po odmowie konto sprzed zalozenia osrodka ma rodzaj %', v_role;
    end if;
    raise notice 'PASS: konto sprzed zalozenia osrodka nie zmieni swojego rodzaju z sesji (42501)';
  end;
end $$;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_role text;
begin
  begin
    insert into public.bookings (schedule_day_id, instructor_id, hour, rider_id)
    values (current_setting('app.day_b')::bigint, current_setting('app.tomasz')::bigint, 12,
            '11111111-1111-1111-1111-111111111111');
    raise exception 'FAIL: wlasciciel zapisal sie na jazde w innym osrodku';
  exception when insufficient_privilege then
    raise notice 'PASS: wlasciciel nie zapisuje sie na jazde, takze w innym osrodku (42501)';
  end;

  begin
    update public.profiles set role = 'rider' where id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: wlasciciel zmienil swoj rodzaj konta z sesji';
  exception when insufficient_privilege then
    select role into v_role from public.profiles where id = '11111111-1111-1111-1111-111111111111';
    if v_role is distinct from 'instructor' then
      raise exception 'FAIL: po odmowie wlasciciel ma rodzaj %', v_role;
    end if;
    raise notice 'PASS: wlasciciel nie zmieni swojego rodzaju konta z sesji (42501)';
  end;
end $$;

rollback;
SQL
} | psql_run -v ON_ERROR_STOP=1 -q
