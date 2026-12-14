-- Dowod odczytu wlasnych zaproszen konta (#207, spec #206, po #181/#182 - ADR-0008, GLOSSARY „Zaproszenie”,
-- „Konto”).
--
-- Baner w panelu jezdzca mowi kontu, ze osrodek je zaprosil. Gwarancje w bazie, nie w aplikacji -
-- public.my_instructor_invitations() wolane z sesji:
--   * zwraca nazwy osrodkow, ktore maja ZYWE zaproszenie (nieprzyjete, niewycofane, niewygasle) na adres
--     konta z sesji; adres bierze z auth.users, bez wielkosci liter i spacji na brzegach - funkcja nie ma
--     argumentow, wiec nikt nie sprawdzi cudzego adresu,
--   * zaproszenie jest samym adresem (#181): zywe zaproszenie nie wskazuje instruktora (instruktor powstaje
--     dopiero z przyjecia, #182), a odczyt i tak je oddaje,
--   * konto zaproszone przez dwa osrodki dostaje oba - takze wtedy, gdy osrodki nazywaja sie tak samo,
--   * nic dla innego konta, nic dla zaproszenia wycofanego, wygaslego i przyjetego,
--   * nic bez sesji: niezalogowany funkcji nie wywola (42501), a rola bez konta dostaje pusty wynik,
--   * tabela zaproszen pozostaje zamknieta dla zalogowanych kont (42501) - takze dla zaproszonego.
--
-- Zaproszenia i konto tymczasowe (2070...) powstaja w transakcji z ROLLBACK. Konta z seeda:
-- wlasciciele 1111... (Stadnina Pod Dębem) i 2222... (Stajnia Nad Rzeką), jezdziec 3333...
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructor_invitations_own_read.sql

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

-- Zaproszenie na p_email wystawione z sesji wlasciciela p_owner; zwraca token, id zostaje w app.invitation.
create function pg_temp.invite(p_owner uuid, p_email text) returns text
language plpgsql
as $$
declare
  v_id bigint;
  v_token text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select invitation_id, token into v_id, v_token from public.invite_instructor(p_email);
  perform pg_temp.back_to_postgres();
  perform set_config('app.invitation', v_id::text, true);
  return v_token;
end;
$$;

-- Odczyt z sesji konta p_account - tak jak wola go aplikacja. Nazwy osrodkow w kolejnosci wyniku.
create function pg_temp.read_as(p_account uuid) returns text[]
language plpgsql
as $$
declare
  v_names text[];
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_account, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select coalesce(array_agg(m.stable_name), '{}') into v_names from public.my_instructor_invitations() m;
  perform pg_temp.back_to_postgres();
  return v_names;
end;
$$;

create function pg_temp.expect(p_what text, p_got text[], p_want text[]) returns void
language plpgsql
as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAIL: % - odczyt zwrocil %, oczekiwano %', p_what, p_got, p_want;
  end if;
  raise notice 'PASS: %', p_what;
end;
$$;

\echo '=== Wlasne zaproszenia: zywe na adres konta z sesji, nic poza nimi ==='

begin;

-- Konto zaproszonej osoby; adres w auth.users celowo z wielkimi literami.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '20700000-0000-0000-0000-000000000001', 'authenticated',
        'authenticated', 'Zaproszona.Osoba@Example.com', '{"role":"rider","full_name":"Zaproszona Osoba"}', now(), now());

do $$
declare
  c_owner_a constant uuid := '11111111-1111-1111-1111-111111111111';
  c_owner_b constant uuid := '22222222-2222-2222-2222-222222222222';
  c_invitee constant uuid := '20700000-0000-0000-0000-000000000001';
  c_rider constant uuid := '33333333-3333-3333-3333-333333333333';
  c_email constant text := 'zaproszona.osoba@example.com';
  v_a bigint := (select id from public.stables where owner_id = c_owner_a);
  v_b bigint := (select id from public.stables where owner_id = c_owner_b);
  v_name_a text := (select name from public.stables where owner_id = c_owner_a);
  v_name_b text := (select name from public.stables where owner_id = c_owner_b);
  v_instructors int := (select count(*) from public.instructors);
  v_invitation bigint;
  v_token text;
  v_linked bigint;
  v_revoked boolean;
  v int;
begin
  if v_a is null or v_b is null then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;
  if v_name_a >= v_name_b then
    raise exception 'Seed zmienil nazwy osrodkow (% i %) - popraw oczekiwana kolejnosc', v_name_a, v_name_b;
  end if;

  perform pg_temp.expect('konto bez zaproszen nie dostaje nic', pg_temp.read_as(c_invitee), '{}');

  -- Dwa osrodki zapraszaja ten sam adres; trzecie zaproszenie (osrodek A) idzie na cudzy adres.
  perform pg_temp.invite(c_owner_a, c_email);
  v_invitation := current_setting('app.invitation')::bigint;
  perform pg_temp.invite(c_owner_b, '  ' || upper(c_email) || ' ');
  perform pg_temp.invite(c_owner_a, 'ktos.inny@example.com');

  perform pg_temp.expect('konto zaproszone przez dwa osrodki dostaje nazwy obu, po nazwie',
                         pg_temp.read_as(c_invitee), array[v_name_a, v_name_b]);

  -- Zaproszenie samym adresem: instruktora przed przyjeciem nie ma, a odczyt nie moze od niego zalezec.
  if (select count(*) from public.instructors) <> v_instructors
     or exists (select 1 from public.instructor_invitations
                where email = c_email and accepted_at is null and instructor_id is not null) then
    raise exception 'FAIL: zywe zaproszenie samym adresem wskazuje instruktora albo go utworzylo';
  end if;
  raise notice 'PASS: odczyt oddaje zaproszenie, ktore nie wskazuje instruktora (instruktor powstaje z przyjecia)';

  perform pg_temp.expect('inne konto (jezdziec z seeda) nie dostaje cudzych zaproszen',
                         pg_temp.read_as(c_rider), '{}');
  perform pg_temp.expect('wlasciciel, ktory zaprosil, nie dostaje zaproszen wystawionych na cudzy adres',
                         pg_temp.read_as(c_owner_a), '{}');

  -- Dwa osrodki o tej samej nazwie to nadal dwa zaproszenia: wiersz na osrodek, nie na nazwe.
  update public.stables set name = v_name_a where id = v_b;
  perform pg_temp.expect('dwa zapraszajace osrodki o tej samej nazwie daja dwa wiersze',
                         pg_temp.read_as(c_invitee), array[v_name_a, v_name_a]);
  update public.stables set name = v_name_b where id = v_b;

  -- Wycofane.
  perform set_config('request.jwt.claims', json_build_object('sub', c_owner_a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_revoked := public.revoke_invitation(v_invitation);
  perform pg_temp.back_to_postgres();
  if not coalesce(v_revoked, false) then
    raise exception 'FAIL: wlasciciel nie wycofal zaproszenia swojego osrodka';
  end if;
  perform pg_temp.expect('wycofane zaproszenie znika z odczytu (zaproszenie osrodka A na cudzy adres nie wchodzi w jego miejsce)',
                         pg_temp.read_as(c_invitee), array[v_name_b]);

  -- Wygasle: wystawione ponownie, potem przesuniete o 8 dni wstecz.
  perform pg_temp.invite(c_owner_a, c_email);
  v_invitation := current_setting('app.invitation')::bigint;
  perform pg_temp.expect('ponowne zaproszenie wraca do odczytu', pg_temp.read_as(c_invitee), array[v_name_a, v_name_b]);
  update public.instructor_invitations
  set created_at = now() - interval '8 days', expires_at = now() - interval '1 day'
  where id = v_invitation;
  perform pg_temp.expect('wygasle zaproszenie znika z odczytu', pg_temp.read_as(c_invitee), array[v_name_b]);

  -- Przyjete: nowe zaproszenie osrodka A konto przyjmuje linkiem (z sesji), zaproszenie osrodka B zostaje zywe.
  v_token := pg_temp.invite(c_owner_a, c_email);
  perform pg_temp.expect('zaproszenie wystawione po wygaslym wraca do odczytu',
                         pg_temp.read_as(c_invitee), array[v_name_a, v_name_b]);
  perform set_config('request.jwt.claims', json_build_object('sub', c_invitee, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_linked := public.accept_instructor_invitation(v_token);
  perform pg_temp.back_to_postgres();
  if not exists (select 1 from public.instructors i
                 where i.id = v_linked and i.stable_id = v_a and i.account_id = c_invitee and i.active) then
    raise exception 'FAIL: przyjecie zaproszenia nie dalo kontu aktywnego instruktora osrodka A (instruktor %)', v_linked;
  end if;
  perform pg_temp.expect('przyjete zaproszenie znika z odczytu, zywe zaproszenie drugiego osrodka zostaje',
                         pg_temp.read_as(c_invitee), array[v_name_b]);

  -- Bez sesji: rola zalogowana bez konta w tokenie - pusty wynik.
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  set local role authenticated;
  select count(*) into v from public.my_instructor_invitations();
  perform pg_temp.back_to_postgres();
  if v <> 0 then
    raise exception 'FAIL: odczyt bez konta w sesji zwrocil % wierszy', v;
  end if;
  raise notice 'PASS: bez konta w sesji odczyt jest pusty';

  -- Zaproszone konto nadal nie czyta tabeli zaproszen.
  perform set_config('request.jwt.claims', json_build_object('sub', c_invitee, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    select count(*) into v from public.instructor_invitations;
    raise exception 'FAIL: zaproszone konto czyta tabele zaproszen (% wierszy)', v;
  exception when insufficient_privilege then
    null;
  end;
  perform pg_temp.back_to_postgres();
  raise notice 'PASS: tabela zaproszen pozostaje zamknieta dla zaproszonego konta (42501)';
end $$;

-- Odczyt nie przyjmuje adresu: jedyna funkcja o tej nazwie nie ma argumentow i zwraca sama nazwe osrodka.
do $$
declare
  v_count int;
  v_args int;
  v_result text;
begin
  select count(*), max(p.pronargs), max(pg_get_function_result(p.oid)) into v_count, v_args, v_result
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname = 'my_instructor_invitations';
  if v_count <> 1 or v_args <> 0 or v_result <> 'TABLE(stable_name text)' then
    raise exception 'FAIL: my_instructor_invitations - % wariantow, % argumentow, wynik %', v_count, v_args, v_result;
  end if;
  raise notice 'PASS: odczyt nie ma argumentow i zwraca tylko nazwe osrodka';
end $$;

set local role anon;

do $$
begin
  begin
    perform count(*) from public.my_instructor_invitations();
    raise exception 'FAIL: niezalogowany wywolal my_instructor_invitations';
  exception when insufficient_privilege then
    raise notice 'PASS: niezalogowany nie wywola odczytu wlasnych zaproszen (42501)';
  end;
end $$;

rollback;

\echo '--- WSZYSTKIE ASERCJE ODCZYTU WLASNYCH ZAPROSZEN PRZESZLY ---'
