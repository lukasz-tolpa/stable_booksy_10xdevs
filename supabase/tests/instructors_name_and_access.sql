-- Dowod regul instruktorow (#39, ADR-0002, GLOSSARY "Instruktor").
--
-- Gwarancje w bazie, nie w aplikacji:
--   * instruktora nie dodaje sie z aplikacji (#182, ADR-0008): INSERT do instructors - 42501, takze dla
--     wlasciciela; powstaje z przyjecia zaproszenia (instructor_invitation_by_email.sql) albo zalozenia osrodka
--     (stable_owner_account.sql). Nazwa z konta i jej brak unikalnosci: instructor_name_from_account.sql,
--   * nazwy nie da sie zmienic (UPDATE kolumny `name` odebrany - 42501); zmienia sie
--     tylko `active`, a dezaktywacja nigdy nie jest odmawiana,
--   * instruktora sie nie usuwa (brak polityki DELETE - 0 wierszy),
--   * instruktorami zarzadza wylacznie osrodek, do ktorego naleza; czytac moga zalogowani
--     (jezdziec widzi nazwe przy slocie), niezalogowani nie widza nic.
--
-- Dezaktywacje wlasciciela (SB012) dowodzi supabase/tests/stable_owner_account.sql.
--
-- Jako kto: mutacje ida przez RLS jako wlasciciel osrodka (konto `instructor` powiazane z
-- instruktorem, #71; rola authenticated z `sub` z seeda),
-- przygotowanie danych jako postgres. Kazda persona we wlasnej transakcji z ROLLBACK -
-- skrypt nie zostawia zmian.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructors_name_and_access.sql

\set ON_ERROR_STOP on

-- Instruktor zawsze ma konto (ADR-0008, SB108): konto tymczasowe i jego instruktor, z nazwa z konta.
create function pg_temp.instructor(p_stable bigint, p_name text, p_active boolean default true) returns bigint
language plpgsql
as $$
declare
  v_account uuid := gen_random_uuid();
  v_id bigint;
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_account, 'authenticated', 'authenticated',
          v_account || '@example.com', jsonb_build_object('role', 'rider', 'full_name', p_name), now(), now());
  insert into public.instructors (stable_id, name, account_id, active)
  values (p_stable, p_name, v_account, p_active)
  returning id into v_id;
  return v_id;
end;
$$;

\echo '=== Instruktorzy: wlasciciel osrodka "Stadnina Pod Dębem" ==='

begin;

do $$
declare
  v_stable_b bigint;
  v_marek bigint;
begin
  perform set_config('app.stable_a', (select id::text from public.stables where owner_id = '11111111-1111-1111-1111-111111111111'), true);
  select id into v_stable_b from public.stables where owner_id = '22222222-2222-2222-2222-222222222222';
  if current_setting('app.stable_a') = '' or v_stable_b is null then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;

  v_marek := pg_temp.instructor(v_stable_b, 'Marek Zielinski');
  perform set_config('app.ania', pg_temp.instructor(current_setting('app.stable_a')::bigint, 'Ania Nowicka')::text, true);

  perform set_config('app.stable_b', v_stable_b::text, true);
  perform set_config('app.marek', v_marek::text, true);
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v int;
  v_ania bigint := current_setting('app.ania')::bigint;
  v_active boolean;
  v_name text;
  v_stable_a bigint := current_setting('app.stable_a')::bigint;
  v_stable_b bigint := current_setting('app.stable_b')::bigint;
  v_marek bigint := current_setting('app.marek')::bigint;
begin
  -- 1. Instruktora nie dodaje nawet wlasciciel we wlasnym osrodku.
  begin
    insert into public.instructors (stable_id, name) values (v_stable_a, 'Sama Nazwa');
    raise exception 'FAIL: wlasciciel dodal instruktora sama nazwa';
  exception when insufficient_privilege then
    raise notice 'PASS: wlasciciel nie doda instruktora do swojego osrodka (42501)';
  end;

  -- 2. Dezaktywacja przechodzi i dotyka dokladnie jednego wiersza.
  update public.instructors set active = false where id = v_ania;
  get diagnostics v = row_count;
  select active into v_active from public.instructors where id = v_ania;
  if v <> 1 or v_active is distinct from false then
    raise exception 'FAIL: dezaktywacja dotknela % wierszy, active=%', v, v_active;
  end if;
  raise notice 'PASS: osrodek dezaktywuje wlasnego instruktora';

  -- 3. Ponowna aktywacja.
  update public.instructors set active = true where id = v_ania;
  get diagnostics v = row_count;
  select active into v_active from public.instructors where id = v_ania;
  if v <> 1 or v_active is distinct from true then
    raise exception 'FAIL: ponowna aktywacja dotknela % wierszy, active=%', v, v_active;
  end if;
  raise notice 'PASS: osrodek ponownie aktywuje instruktora';

  -- 4. Zmiany nazwy nie ma - takze we wlasnym osrodku.
  begin
    update public.instructors set name = 'Anna Nowicka' where id = v_ania;
    raise exception 'FAIL: osrodek zmienil nazwe instruktora';
  exception when insufficient_privilege then
    select name into v_name from public.instructors where id = v_ania;
    if v_name <> 'Ania Nowicka' then
      raise exception 'FAIL: po odmowie nazwa to %', v_name;
    end if;
    raise notice 'PASS: zmiana nazwy odrzucona (42501), nazwa nietknieta';
  end;

  -- 5. Instruktora sie nie usuwa.
  delete from public.instructors where id = v_ania;
  get diagnostics v = row_count;
  if v <> 0 then
    raise exception 'FAIL: osrodek usunal % instruktorow', v;
  end if;
  raise notice 'PASS: usuniecie instruktora dotknelo 0 wierszy';

  -- 6. Izolacja: cudzy osrodek.
  begin
    insert into public.instructors (stable_id, name) values (v_stable_b, 'Intruz');
    raise exception 'FAIL: osrodek A dodal instruktora do cudzego osrodka';
  exception when insufficient_privilege then
    raise notice 'PASS: dodanie instruktora do cudzego osrodka odrzucone (42501)';
  end;

  update public.instructors set active = false where id = v_marek;
  get diagnostics v = row_count;
  select active into v_active from public.instructors where id = v_marek;
  if v <> 0 or v_active is distinct from true then
    raise exception 'FAIL: osrodek A zmienil % cudzych instruktorow, active=%', v, v_active;
  end if;
  raise notice 'PASS: dezaktywacja cudzego instruktora dotknela 0 wierszy';
end $$;

rollback;

\echo '=== Instruktorzy: jezdziec Anna Kowalska ==='

begin;

do $$
declare
  v_ania bigint;
begin
  perform set_config('app.stable_a', (select id::text from public.stables where owner_id = '11111111-1111-1111-1111-111111111111'), true);
  v_ania := pg_temp.instructor(current_setting('app.stable_a')::bigint, 'Ania Nowicka');
  perform set_config('app.ania', v_ania::text, true);
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  v int;
  v_active boolean;
  v_stable_a bigint := current_setting('app.stable_a')::bigint;
  v_ania bigint := current_setting('app.ania')::bigint;
begin
  select count(*) into v from public.instructors where id = v_ania and name = 'Ania Nowicka';
  if v <> 1 then
    raise exception 'FAIL: jezdziec nie widzi instruktora osrodka';
  end if;
  raise notice 'PASS: jezdziec czyta instruktorow osrodka';

  begin
    insert into public.instructors (stable_id, name) values (v_stable_a, 'Podszywka');
    raise exception 'FAIL: jezdziec dodal instruktora';
  exception when insufficient_privilege then
    raise notice 'PASS: dodanie instruktora przez jezdzca odrzucone (42501)';
  end;

  update public.instructors set active = false where id = v_ania;
  get diagnostics v = row_count;
  select active into v_active from public.instructors where id = v_ania;
  if v <> 0 or v_active is distinct from true then
    raise exception 'FAIL: jezdziec zmienil % instruktorow, active=%', v, v_active;
  end if;
  raise notice 'PASS: dezaktywacja instruktora przez jezdzca dotknela 0 wierszy';
end $$;

rollback;

\echo '=== Instruktorzy: niezalogowany ==='

begin;

do $$
begin
  perform pg_temp.instructor(id, 'Ania Nowicka') from public.stables where owner_id = '11111111-1111-1111-1111-111111111111';
end $$;

set local role anon;

do $$
declare
  v int;
begin
  select count(*) into v from public.instructors;
  if v <> 0 then
    raise exception 'FAIL: niezalogowany widzi % instruktorow', v;
  end if;
  raise notice 'PASS: niezalogowany nie widzi instruktorow';
end $$;

rollback;
