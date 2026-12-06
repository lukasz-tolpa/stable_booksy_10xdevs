-- Dowod nazwy instruktora z konta (#179, spec #177, ADR-0008, GLOSSARY "Instruktor").
--
-- Gwarancje w bazie, nie w aplikacji:
--   * przyjecie zaproszenia ustawia nazwe instruktora na imie i nazwisko z konta przyjmujacego,
--   * zmiana imienia i nazwiska w profilu zmienia nazwe wszystkich instruktorow tego konta;
--     profil bez imienia i nazwiska nazwy nie rusza,
--   * nazwa instruktora z kontem idzie za kontem takze przy zapisie wprost (jako postgres),
--   * dwoch instruktorow osrodka moze miec te sama nazwe (takze z kontem i bez),
--   * jezdziec czyta nazwe instruktora, ale nie jego profil.
--
-- Zakladanie osrodka z nazwa z konta dowodzi supabase/tests/stable_owner_account.sql.
--
-- Konto tymczasowe (acacacac...) i instruktorzy powstaja w transakcji z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructor_name_from_account.sql

\set ON_ERROR_STOP on

\echo '=== Nazwa instruktora z konta: przyjecie, zmiana profilu, brak unikalnosci ==='

begin;

-- Konto osoby (rejestracja bez tokenu) o tym samym imieniu i nazwisku co instruktor juz w osrodku.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'acacacac-acac-acac-acac-acacacacacac', 'authenticated',
        'authenticated', 'anna.nowicka@example.com', '{"role":"rider","full_name":"Anna Nowicka"}', now(), now());

do $$
declare
  v_a bigint := (select id from public.stables where owner_id = '11111111-1111-1111-1111-111111111111');
  v_id bigint;
begin
  if v_a is null then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;
  perform set_config('app.stable_a', v_a::text, true);
  insert into public.instructors (stable_id, name) values (v_a, 'Zaproszona Pod Debem') returning id into v_id;
  perform set_config('app.invited', v_id::text, true);
end $$;

-- Wlasciciel: druga "Anna Nowicka" w osrodku przechodzi (unikalnosci nazwy nie ma).
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v int;
  v_stable_a bigint := current_setting('app.stable_a')::bigint;
begin
  insert into public.instructors (stable_id, name) values (v_stable_a, 'Anna Nowicka');
  insert into public.instructors (stable_id, name) values (v_stable_a, '  anna NOWICKA ');
  select count(*) into v from public.instructors
  where stable_id = v_stable_a and lower(btrim(name)) = 'anna nowicka';
  if v <> 2 then
    raise exception 'FAIL: w osrodku jest % instruktorow o nazwie Anna Nowicka zamiast 2', v;
  end if;
  raise notice 'PASS: dwoch instruktorow osrodka moze miec te sama nazwe';

  perform set_config('app.token',
    (select token from public.issue_instructor_invitation(current_setting('app.invited')::bigint,
                                                          'anna.nowicka@example.com')),
    true);
end $$;

-- Przyjmujaca: przyjecie zaproszenia po zalogowaniu.
set local request.jwt.claims = '{"sub":"acacacac-acac-acac-acac-acacacacacac","role":"authenticated"}';

do $$
declare
  v_instructor bigint;
  v_name text;
  v int;
begin
  v_instructor := public.accept_instructor_invitation(current_setting('app.token'));
  if v_instructor is distinct from current_setting('app.invited')::bigint then
    raise exception 'FAIL: przyjecie powiazalo konto z instruktorem % zamiast %', v_instructor, current_setting('app.invited');
  end if;
  select name into v_name from public.instructors where id = v_instructor;
  if v_name is distinct from 'Anna Nowicka' then
    raise exception 'FAIL: po przyjeciu instruktor nazywa sie % zamiast Anna Nowicka', v_name;
  end if;
  select count(*) into v from public.instructors
  where stable_id = current_setting('app.stable_a')::bigint and name = 'Anna Nowicka';
  if v < 2 then
    raise exception 'FAIL: przyjecie z nazwa juz obecna w osrodku zostawilo % takich instruktorow', v;
  end if;
  raise notice 'PASS: przyjecie zaproszenia ustawia nazwe instruktora na imie i nazwisko z konta (takze zajete w osrodku)';

  -- Zmiana imienia i nazwiska w profilu (wlasny profil, profiles_update_own).
  update public.profiles set full_name = 'Anna Nowicka-Lis' where id = (select auth.uid());
  select name into v_name from public.instructors where id = v_instructor;
  if v_name is distinct from 'Anna Nowicka-Lis' then
    raise exception 'FAIL: po zmianie profilu instruktor nazywa sie %', v_name;
  end if;
  raise notice 'PASS: zmiana imienia i nazwiska w profilu zmienia nazwe instruktora konta';

  -- Profil bez imienia i nazwiska nie zeruje nazwy instruktora.
  update public.profiles set full_name = '   ' where id = (select auth.uid());
  select name into v_name from public.instructors where id = v_instructor;
  if v_name is distinct from 'Anna Nowicka-Lis' then
    raise exception 'FAIL: pusty profil zmienil nazwe instruktora na %', v_name;
  end if;
  update public.profiles set full_name = 'Anna Nowicka-Lis' where id = (select auth.uid());
  raise notice 'PASS: profil bez imienia i nazwiska nie rusza nazwy instruktora';
end $$;

-- Jezdziec: nazwa instruktora tak, ale profil instruktora nie.
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  v_name text;
  v int;
begin
  select name into v_name from public.instructors where id = current_setting('app.invited')::bigint;
  if v_name is distinct from 'Anna Nowicka-Lis' then
    raise exception 'FAIL: jezdziec widzi nazwe instruktora %', v_name;
  end if;
  select count(*) into v from public.profiles where id = 'acacacac-acac-acac-acac-acacacacacac';
  if v <> 0 then
    raise exception 'FAIL: jezdziec czyta profil instruktora';
  end if;
  raise notice 'PASS: jezdziec czyta nazwe instruktora z konta, a profilu instruktora nie';
end $$;

reset role;

-- Postgres: drugi instruktor tego samego konta (inny osrodek, jak po odlaczeniu i zmianie osrodka)
-- i zapis nazwy wprost - nazwa idzie za kontem.
do $$
declare
  v_b bigint := (select id from public.stables where owner_id = '22222222-2222-2222-2222-222222222222');
  v_second bigint;
  v_former bigint;
  v_name text;
begin
  update public.instructors set name = 'Ktos Inny' where id = current_setting('app.invited')::bigint;
  select name into v_name from public.instructors where id = current_setting('app.invited')::bigint;
  if v_name is distinct from 'Anna Nowicka-Lis' then
    raise exception 'FAIL: zapis wprost dal instruktorowi z kontem nazwe %', v_name;
  end if;
  raise notice 'PASS: nazwy instruktora z kontem nie da sie wpisac obok konta';

  -- Instruktor utworzony od razu z kontem (tak utworzy go przyjecie zaproszenia bez instruktora)
  -- dostaje nazwe z profilu, nie te podana przy zapisie.
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', 'adadadad-adad-adad-adad-adadadadadad', 'authenticated',
          'authenticated', 'bartosz.lis@example.com', '{"role":"rider","full_name":"Bartosz Lis"}', now(), now());
  insert into public.instructors (stable_id, name, account_id)
  values (v_b, 'Wpisana Recznie', 'adadadad-adad-adad-adad-adadadadadad')
  returning id into v_second;
  select name into v_name from public.instructors where id = v_second;
  if v_name is distinct from 'Bartosz Lis' then
    raise exception 'FAIL: instruktor utworzony z kontem nazywa sie %', v_name;
  end if;
  raise notice 'PASS: instruktor utworzony z kontem dostaje nazwe z konta';

  -- Dawny instruktor tego samego konta (odlaczony, #180) - konto ma wtedy dwoch instruktorow.
  insert into public.instructors (stable_id, name, account_id, active, detached_at)
  values ((select id from public.stables where owner_id = '11111111-1111-1111-1111-111111111111'),
          'Dawny Wpis', 'adadadad-adad-adad-adad-adadadadadad', false, now())
  returning id into v_former;

  update public.profiles set full_name = 'Bartosz Lis-Nowicki' where id = 'adadadad-adad-adad-adad-adadadadadad';
  select name into v_name from public.instructors where id = v_second;
  if v_name is distinct from 'Bartosz Lis-Nowicki' then
    raise exception 'FAIL: po zmianie profilu instruktor z kontem nazywa sie %', v_name;
  end if;
  select name into v_name from public.instructors where id = v_former;
  if v_name is distinct from 'Bartosz Lis-Nowicki' then
    raise exception 'FAIL: po zmianie profilu dawny instruktor konta nazywa sie %', v_name;
  end if;
  select name into v_name from public.instructors where id = current_setting('app.invited')::bigint;
  if v_name is distinct from 'Anna Nowicka-Lis' then
    raise exception 'FAIL: zmiana cudzego profilu przepisala instruktora na %', v_name;
  end if;
  raise notice 'PASS: zmiana profilu przepisuje nazwe wszystkich instruktorow tego konta (takze dawnego) i tylko ich';
end $$;

rollback;

\echo '--- WSZYSTKIE ASERCJE NAZWY INSTRUKTORA Z KONTA PRZESZLY ---'
