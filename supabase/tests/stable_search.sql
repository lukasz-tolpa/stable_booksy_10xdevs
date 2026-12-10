-- Dowod wyszukiwarki osrodkow bez polskich znakow (#211, spec #206).
--
-- Jezdziec wpisuje nazwe albo miejscowosc tak, jak ma pod palcem na telefonie. Gwarancje w bazie, nie
-- w aplikacji - public.search_stables(p_term) wolane z sesji:
--   * dopasowanie nazwy i miejscowosci ignoruje polskie znaki diakrytyczne w OBIE strony (fraza bez znakow
--     znajduje nazwe ze znakami i odwrotnie), takze „ł” <-> „l”, oraz wielkosc liter,
--   * wszystkie polskie litery: ą ć ę ł ń ó ś ź ż, male i wielkie,
--   * fraza, ktora nie pasuje do zadnego osrodka, daje pusty wynik,
--   * fraza jest fragmentem wzorca LIKE przygotowanym przez aplikacje (prepareSearchTerm): ekranowany znak
--     wzorca szuka samego znaku, a nie calego katalogu,
--   * funkcja czyta katalog prawami wolajacego (RLS na stables); niezalogowany jej nie wywola (42501).
--
-- Osrodki „Ośrodek Jeździecki Żółw” (Łódź) i „Zażółć Gęślą Jaźń” (Lodz) oraz ich konta (2110...) powstaja
-- w transakcji z ROLLBACK. Z seeda: „Stadnina Pod Dębem” (Kraków), „Stajnia Nad Rzeką” (Wieliczka),
-- jezdziec Anna (3333...).
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/stable_search.sql

\set ON_ERROR_STOP on

-- Wyszukiwanie z sesji Anny - tak jak wola je aplikacja. Nazwy osrodkow alfabetycznie.
create function pg_temp.search(p_term text) returns text[]
language plpgsql
as $$
declare
  v_names text[];
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}',
    true
  );
  set local role authenticated;
  select coalesce(array_agg(s.name order by s.name collate "C"), '{}') into v_names
  from public.search_stables(p_term) s;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_names;
end;
$$;

-- Asercja: fraza p_term znajduje dokladnie p_expected.
create function pg_temp.expect(p_term text, p_expected text[]) returns void
language plpgsql
as $$
declare
  v_found text[] := pg_temp.search(p_term);
begin
  if v_found is distinct from p_expected then
    raise exception 'FAIL: fraza „%” znalazla % zamiast %', p_term, v_found, p_expected;
  end if;
end;
$$;

\echo '=== Wyszukiwarka osrodkow: setup (postgres) ==='

begin;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', '21100000-0000-0000-0000-000000000001', 'authenticated',
   'authenticated', 'zolw.211@example.com', '{"role":"instructor","full_name":"Żaneta Żółwińska"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '21100000-0000-0000-0000-000000000002', 'authenticated',
   'authenticated', 'jazn.211@example.com', '{"role":"instructor","full_name":"Łucja Jaźń"}', now(), now());

insert into public.stables (owner_id, name, city)
values
  ('21100000-0000-0000-0000-000000000001', 'Ośrodek Jeździecki Żółw', 'Łódź'),
  ('21100000-0000-0000-0000-000000000002', 'Zażółć Gęślą Jaźń', 'Lodz');

do $$
begin
  if (select count(*) from public.stables where name = 'Stadnina Pod Dębem' and city = 'Kraków') <> 1
     or (select count(*) from public.stables where name = 'Stajnia Nad Rzeką' and city = 'Wieliczka') <> 1 then
    raise exception 'Brak danych seeda (Stadnina Pod Dębem, Stajnia Nad Rzeką) - uruchom npx supabase db reset';
  end if;
end $$;

\echo '=== Nazwa: z polskimi znakami i bez ==='

do $$
begin
  perform pg_temp.expect('Pod Dębem', array['Stadnina Pod Dębem']);
  perform pg_temp.expect('pod debem', array['Stadnina Pod Dębem']);
  perform pg_temp.expect('POD DEBEM', array['Stadnina Pod Dębem']);
  perform pg_temp.expect('pod dębem', array['Stadnina Pod Dębem']);
  raise notice 'PASS 1: „pod debem” i „Pod Dębem” daja ten sam wynik, bez wzgledu na wielkosc liter';

  perform pg_temp.expect('rzeka', array['Stajnia Nad Rzeką']);
  perform pg_temp.expect('zolw', array['Ośrodek Jeździecki Żółw']);
  perform pg_temp.expect('ŻÓŁW', array['Ośrodek Jeździecki Żółw']);
  raise notice 'PASS 2: nazwa znajdowana bez „ą”, „ż”, „ó”, „ł”';
end $$;

\echo '=== Miejscowosc: „lodz” i „Łódź” ==='

do $$
begin
  -- Oba osrodki: jeden lezy w „Łódź”, drugi ma miejscowosc wpisana bez znakow („Lodz”) - dopasowanie
  -- dziala w obie strony, wiec kazda pisownia znajduje oba.
  perform pg_temp.expect('lodz', array['Ośrodek Jeździecki Żółw', 'Zażółć Gęślą Jaźń']);
  perform pg_temp.expect('Łódź', array['Ośrodek Jeździecki Żółw', 'Zażółć Gęślą Jaźń']);
  perform pg_temp.expect('ŁÓDŹ', array['Ośrodek Jeździecki Żółw', 'Zażółć Gęślą Jaźń']);
  perform pg_temp.expect('łódź', array['Ośrodek Jeździecki Żółw', 'Zażółć Gęślą Jaźń']);
  perform pg_temp.expect('Lódz', array['Ośrodek Jeździecki Żółw', 'Zażółć Gęślą Jaźń']);
  raise notice 'PASS 3: „lodz” znajduje „Łódź”, „Łódź” znajduje „Łódź” i „Lodz” („ł” <-> „l” w obie strony)';

  perform pg_temp.expect('krakow', array['Stadnina Pod Dębem']);
  perform pg_temp.expect('Kraków', array['Stadnina Pod Dębem']);
  perform pg_temp.expect('więliczką', array['Stajnia Nad Rzeką']);
  raise notice 'PASS 4: miejscowosc znajdowana z „ó” i bez; znaki we frazie nie przeszkadzaja nazwie bez znakow';
end $$;

\echo '=== Wszystkie polskie litery ==='

do $$
begin
  perform pg_temp.expect('zazolc gesla jazn', array['Zażółć Gęślą Jaźń']);
  perform pg_temp.expect('ZAZOLC GESLA JAZN', array['Zażółć Gęślą Jaźń']);
  perform pg_temp.expect('ZAŻÓŁĆ GĘŚLĄ JAŹŃ', array['Zażółć Gęślą Jaźń']);
  perform pg_temp.expect('osrodek jezdziecki', array['Ośrodek Jeździecki Żółw']);
  raise notice 'PASS 5: ą ć ę ł ń ó ś ź ż, male i wielkie, dopasowane do liter bez znakow';
end $$;

\echo '=== Brak dopasowania i znaki wzorca ==='

do $$
begin
  perform pg_temp.expect('nie ma takiego osrodka', '{}');
  perform pg_temp.expect('dębem lodz', '{}');
  raise notice 'PASS 6: fraza, ktora nie pasuje do zadnego osrodka, daje pusty wynik';

  -- Aplikacja ekranuje znaki wzorca (prepareSearchTerm): ekranowanie musi przetrwac usuwanie znakow.
  perform pg_temp.expect('\%', '{}');
  perform pg_temp.expect('\_', '{}');
  perform pg_temp.expect('pod\_debem', '{}');
  raise notice 'PASS 7: ekranowany znak wzorca szuka samego znaku, nie calego katalogu';
end $$;

\echo '=== Prawa: katalog czyta wolajacy, niezalogowany nie wola ==='

do $$
declare
  v int;
begin
  if (select p.prosecdef from pg_proc p where p.oid = 'public.search_stables(text)'::regprocedure) then
    raise exception 'FAIL 8: search_stables jest SECURITY DEFINER - ominelaby RLS na stables';
  end if;

  set local role anon;
  begin
    select count(*) into v from public.search_stables('pod debem');
    raise exception 'FAIL 8: niezalogowany wywolal wyszukiwarke (% wierszy)', v;
  exception when insufficient_privilege then null;
  end;
  reset role;
  raise notice 'PASS 8: funkcja dziala prawami wolajacego (RLS na stables), niezalogowany dostaje 42501';
end $$;

rollback;

\echo '=== Wyszukiwarka osrodkow: wszystkie asercje przeszly ==='
