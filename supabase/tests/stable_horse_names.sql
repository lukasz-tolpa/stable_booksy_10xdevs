-- Dowod niepowtarzalnego imienia konia osrodka (#210, spec #206, GLOSSARY „Koń ośrodka”).
--
-- Gwarancje w bazie, nie w aplikacji:
--   * wsrod koni osrodka w sluzbie imie jest w osrodku niepowtarzalne bez wzgledu na wielkosc liter
--     i spacje na brzegach: dodanie drugiego konia o takim imieniu to SB097,
--   * kon pensjonatowy moze nosic imie konia osrodka albo innego konia pensjonatowego, a kon osrodka
--     imie konia pensjonatowego,
--   * imie konia wycofanego ze sluzby mozna nadac nowemu koniowi; przywrocenie do sluzby konia,
--     ktorego imie w miedzyczasie zajal inny, to SB097,
--   * to samo imie w innym osrodku jest dozwolone,
--   * zmiana imienia konia w sluzbie na zajete to SB097,
--   * konie o imionach powtorzonych przed regula przyjmuja zmiany i daja sie wycofac.
--
-- Persony z seeda: wlasciciel Pod Dębem (1111..., konie osrodka Bella, Kasztan, Iskra, kon pensjonatowy
-- Hrabia), wlascicielka Nad Rzeką (2222..., konie osrodka Grom, Luna), Anna (3333..., konto osoby).
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/stable_horse_names.sql
--
-- Calosc w jednej transakcji zakonczonej ROLLBACK - skrypt nie zostawia zmian.

\set ON_ERROR_STOP on

\echo '=== Imie konia osrodka: setup (postgres) ==='

begin;

do $$
declare
  v_debem bigint;
  v_rzeka bigint;
begin
  select id into v_debem from public.stables where owner_id = '11111111-1111-1111-1111-111111111111';
  select id into v_rzeka from public.stables where owner_id = '22222222-2222-2222-2222-222222222222';
  if v_debem is null or v_rzeka is null
     or (select count(*) from public.horses where stable_id = v_debem and name = 'Iskra' and kind = 'stable' and active) <> 1
     or (select count(*) from public.horses where stable_id = v_debem and lower(btrim(name)) = 'iskra') <> 1 then
    raise exception 'Brak danych seeda (jedna Iskra Pod Dębem) - uruchom npx supabase db reset';
  end if;

  -- Duplikaty sprzed reguly: dwa konie osrodka w sluzbie o tym samym imieniu, wstawione z wylaczonym
  -- wyzwalaczem - tak wygladaja osrodki, ktore powtorzyly imie przed #210.
  set local session_replication_role = replica;
  insert into public.horses (stable_id, name) values (v_debem, 'Siwek'), (v_debem, 'siwek');
  set local session_replication_role = origin;

  perform set_config('app.debem', v_debem::text, true);
  perform set_config('app.rzeka', v_rzeka::text, true);
end $$;

set local role authenticated;

\echo '=== Wlasciciel Pod Dębem dodaje konie osrodka ==='

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_debem bigint := current_setting('app.debem')::bigint;
  v_name text;
  v int;
begin
  foreach v_name in array array['Iskra', 'iskra', '  ISKRA  '] loop
    begin
      insert into public.horses (stable_id, name) values (v_debem, v_name);
      raise exception 'FAIL 1: druga „%” dodana do koni osrodka w sluzbie', v_name;
    exception when sqlstate 'SB097' then null;
    end;
  end loop;
  select count(*) into v from public.horses where stable_id = v_debem and lower(btrim(name)) = 'iskra';
  if v <> 1 then
    raise exception 'FAIL 1: po odmowach Pod Dębem ma % koni o imieniu Iskra zamiast 1', v;
  end if;
  raise notice 'PASS 1: druga „Iskra” (takze „iskra” i ze spacjami) odmowiona kodem SB097';

  insert into public.horses (stable_id, name) values (v_debem, 'Iskra II');
  insert into public.horses (stable_id, name) values (v_debem, 'Grom');
  raise notice 'PASS 2: imie z dopiskiem i imie konia innego osrodka przyjete';
end $$;

\echo '=== Konie pensjonatowe sa poza regula ==='

do $$
declare
  v_debem bigint := current_setting('app.debem')::bigint;
  v int;
begin
  perform public.add_boarding_horse('Iskra', 'anna.kowalska@example.com', private.warsaw_today());
  perform public.add_boarding_horse('iskra', 'anna.kowalska@example.com', private.warsaw_today());
  perform public.add_boarding_horse('Hrabia', 'anna.kowalska@example.com', private.warsaw_today());
  select count(*) into v from public.horses
  where stable_id = v_debem and kind = 'boarding' and lower(btrim(name)) in ('iskra', 'hrabia');
  if v <> 4 then
    raise exception 'FAIL 3: Pod Dębem ma % koni pensjonatowych Iskra / Hrabia zamiast 4', v;
  end if;
  raise notice 'PASS 3: kon pensjonatowy nosi imie konia osrodka i innego konia pensjonatowego';

  insert into public.horses (stable_id, name) values (v_debem, 'hrabia');
  raise notice 'PASS 4: kon osrodka moze nosic imie konia pensjonatowego';
end $$;

\echo '=== Inny osrodek ==='

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  v_rzeka bigint := current_setting('app.rzeka')::bigint;
begin
  insert into public.horses (stable_id, name) values (v_rzeka, 'Iskra');
  insert into public.horses (stable_id, name) values (v_rzeka, 'bella');
  begin
    insert into public.horses (stable_id, name) values (v_rzeka, 'LUNA');
    raise exception 'FAIL 5: druga „Luna” dodana Nad Rzeką';
  exception when sqlstate 'SB097' then null;
  end;
  raise notice 'PASS 5: imie konia z innego osrodka dozwolone, wlasne powtorzenie odmowione';
end $$;

\echo '=== Wycofanie ze sluzby zwalnia imie, przywrocenie na zajete imie jest odmawiane ==='

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_debem bigint := current_setting('app.debem')::bigint;
  v_old bigint;
  v_new bigint;
  v_active boolean;
begin
  select id into v_old from public.horses where stable_id = v_debem and name = 'Iskra' and kind = 'stable';
  update public.horses set active = false where id = v_old;
  insert into public.horses (stable_id, name) values (v_debem, 'iskra') returning id into v_new;
  raise notice 'PASS 6: imie konia wycofanego ze sluzby nadane nowemu koniowi';

  begin
    update public.horses set active = true where id = v_old;
    raise exception 'FAIL 7: kon przywrocony do sluzby na imie zajete przez innego';
  exception when sqlstate 'SB097' then null;
  end;
  select active into v_active from public.horses where id = v_old;
  if v_active then
    raise exception 'FAIL 7: po odmowie kon jest w sluzbie';
  end if;
  raise notice 'PASS 7: przywrocenie do sluzby konia o zajetym imieniu odmowione (SB097), kon zostaje wycofany';

  update public.horses set active = false where id = v_new;
  update public.horses set active = true where id = v_old;
  raise notice 'PASS 8: po wycofaniu nastepcy kon wraca do sluzby';
end $$;

\echo '=== Zmiana imienia konia w sluzbie ==='

do $$
declare
  v_debem bigint := current_setting('app.debem')::bigint;
  v_kasztan bigint;
begin
  select id into v_kasztan from public.horses where stable_id = v_debem and name = 'Kasztan';
  begin
    update public.horses set name = ' bella' where id = v_kasztan;
    raise exception 'FAIL 9: kon w sluzbie dostal imie innego konia w sluzbie';
  exception when sqlstate 'SB097' then null;
  end;
  update public.horses set name = 'KASZTAN' where id = v_kasztan;
  update public.horses set name = 'Kasztan II' where id = v_kasztan;
  raise notice 'PASS 9: zmiana imienia na zajete odmowiona (SB097), wlasne imie inna wielkoscia liter i wolne imie przyjete';
end $$;

\echo '=== Konie o imionach powtorzonych przed regula dzialaja bez zmian ==='

do $$
declare
  v_debem bigint := current_setting('app.debem')::bigint;
  v_first bigint;
  v_second bigint;
  v int;
begin
  select id into v_first from public.horses where stable_id = v_debem and name = 'Siwek';
  select id into v_second from public.horses where stable_id = v_debem and name = 'siwek';

  update public.horses set notes = 'Starszy z dwoch.' where id = v_first;
  update public.horses set notes = 'Mlodszy z dwoch.' where id = v_second;
  select count(*) into v from public.horses
  where stable_id = v_debem and lower(name) = 'siwek' and active and notes is not null;
  if v <> 2 then
    raise exception 'FAIL 10: notatke dostalo % z 2 koni o powtorzonym imieniu', v;
  end if;

  update public.horses set active = false where id = v_second;
  raise notice 'PASS 10: konie o powtorzonym imieniu przyjmuja notatke i daja sie wycofac';

  -- Wycofany z pary wraca dopiero wtedy, gdy imie jest wolne - regula przywrocenia jest jedna.
  begin
    update public.horses set active = true where id = v_second;
    raise exception 'FAIL 11: kon wrocil do sluzby na imie zajete przez drugiego z pary';
  exception when sqlstate 'SB097' then null;
  end;
  raise notice 'PASS 11: przywrocenie wycofanego konia z pary na zajete imie odmowione (SB097)';
end $$;

rollback;
