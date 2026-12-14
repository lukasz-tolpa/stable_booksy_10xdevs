-- Dowod przyjecia zaproszenia instruktora przez zalogowane konto (#171, spec #162, ADR-0007,
-- GLOSSARY „Zaproszenie”, „Konto”, „Instruktor”, „Właściciel”).
--
-- Gwarancje w bazie, nie w aplikacji - public.accept_instructor_invitation(token) wolane z sesji:
--   * tworzy instruktora konta z sesji w osrodku zaproszenia i oznacza zaproszenie jako przyjete; adres zaproszenia
--     porownuje z adresem konta z sesji (auth.users) bez wielkosci liter i spacji na brzegach - wolajacy
--     adresu nie podaje; bez sesji funkcji nie da sie wywolac (42501),
--   * odmawia tak samo jak przyjecie przy rejestracji, kazdym powodem osobno: SB016 nieznany token,
--     SB017 wygaslo, SB018 wycofane, SB019 wykorzystane, SB020 inny adres - i niczego wtedy nie zmienia,
--   * SB092: konto zalozone do prowadzenia osrodka (rodzaj `instructor`) nie przyjmuje zaproszenia - takze
--     wlasciciel, ktorego rozpoznaje sie po osrodku, nie tylko po rodzaju konta,
--   * SB093: konto powiazane juz z innym instruktorem (aktywnym albo zdezaktywowanym) dostaje osobny kod
--     i nic sie nie zmienia, gdy brak potwierdzenia (zmiana osrodka z potwierdzeniem: instructor_change_of_stable.sql, #172),
--   * odczyt po tokenie (public.invitation_by_token, dostepny anonimowo) mowi dodatkowo, czy adres zywego
--     zaproszenia ma juz konto - po tym strona rozroznia rejestracje od logowania; nic wiecej nie ujawnia.
--     Zalogowanemu mowi tez, czy zaprasza go osrodek, z ktorego instruktorem jest juz powiazany (own_stable, #182):
--     przyjecie nie jest wtedy zmiana osrodka.
--
-- Zaproszenia i konta tymczasowe (1710...) powstaja w transakcjach z ROLLBACK. Konta z seeda:
-- wlasciciele 1111... (Stadnina Pod Dębem) i 2222... (Stajnia Nad Rzeką), Joanna Wrona 9999... (konto osoby
-- powiazane z instruktorka Pod Dębem). Rownolegle przyjecia jednego linku: concurrent_invitation_acceptance.sh.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructor_invitation_session_acceptance.sql

\set ON_ERROR_STOP on

-- Konto tak, jak zaklada je GoTrue: wiersz auth.users z metadanymi formularza (profil tworzy handle_new_user).
create function pg_temp.account(p_id uuid, p_email text, p_role text) returns void
language sql
as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          jsonb_build_object('role', p_role, 'full_name', 'Konto ' || p_role), now(), now());
$$;

-- Koniec sesji: z powrotem postgres i bez konta w request.jwt.claims - inaczej auth.uid() dalej wskazywaloby
-- ostatnie konto, a wyzwalacze, ktore pytaja o sesje (np. niezmienny rodzaj konta), braly przygotowanie za nia.
create function pg_temp.back_to_postgres() returns void
language plpgsql
as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Zaproszenie na p_email, wystawione z sesji wlasciciela p_owner: token w app.t_<klucz>, id w app.v_<klucz>.
create function pg_temp.invite(p_key text, p_owner uuid, p_email text) returns void
language plpgsql
as $$
declare
  v_id bigint;
  v_token text;
begin
  if not exists (select 1 from public.stables where owner_id = p_owner) then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', p_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select invitation_id, token into v_id, v_token from public.invite_instructor(p_email);
  perform pg_temp.back_to_postgres();

  perform set_config('app.v_' || p_key, v_id::text, true);
  perform set_config('app.t_' || p_key, v_token, true);
end;
$$;

-- Przyjecie z sesji konta p_account - tak jak wola je aplikacja (bez drugiego argumentu, gdy p_confirmed jest
-- NULL). Zwraca SQLSTATE odmowy albo NULL, gdy funkcja oddala instruktora.
create function pg_temp.accept_as(p_account uuid, p_token text, p_confirmed boolean default null) returns text
language plpgsql
as $$
declare
  v_state text;
  v_instructor bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_account, 'role', 'authenticated')::text, true);
  set local role authenticated;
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

-- Instruktor, ktorego utworzylo albo aktywowalo przyjecie zaproszenia (NULL przed przyjeciem), czytany jako postgres.
create function pg_temp.invited_instructor(p_key text) returns bigint
language sql
as $$
  select instructor_id from public.instructor_invitations
  where token_hash = sha256(convert_to(current_setting('app.t_' || p_key), 'UTF8'));
$$;

-- Stan po probie, czytany jako postgres: konto instruktora z zaproszenia (NULL - nieprzyjete).
create function pg_temp.linked_account(p_key text) returns uuid
language sql
as $$
  select account_id from public.instructors where id = pg_temp.invited_instructor(p_key);
$$;

create function pg_temp.accepted(p_key text) returns boolean
language sql
as $$
  select accepted_at is not null from public.instructor_invitations
  where token_hash = sha256(convert_to(current_setting('app.t_' || p_key), 'UTF8'));
$$;

-- Instruktor, z ktorym powiazane jest konto (NULL - z zadnym), czytany jako postgres.
create function pg_temp.instructor_of(p_account uuid) returns bigint
language sql
as $$
  select id from public.instructors where account_id = p_account;
$$;

\echo '=== Przyjecie z sesji: powiazanie konta z instruktorem, zaproszenie przyjete, adres bez wielkosci liter ==='

begin;

-- Konto osoby z zapisem: Anna (3333..., zapis u Joanny o 11) - jezdziec zaproszony do uczenia w Stajni Nad Rzeką.
-- Drugie konto ma adres zapisany inna wielkoscia liter i ze spacjami niz adres zaproszenia.
do $$
begin
  perform pg_temp.account('17100000-0000-4000-8000-000000000001', '  Wielkosc.Liter@Example.COM ', 'rider');
  perform pg_temp.invite('anna', '22222222-2222-2222-2222-222222222222', 'anna.kowalska@example.com');
  perform pg_temp.invite('case', '22222222-2222-2222-2222-222222222222', 'wielkosc.liter@example.com');
end $$;

-- Bez sesji funkcji nie ma komu wywolac.
do $$
begin
  set local role anon;
  begin
    perform public.accept_instructor_invitation(current_setting('app.t_anna'));
    raise exception 'FAIL: anonim przyjal zaproszenie';
  exception when insufficient_privilege then
    null;
  end;
  reset role;
  if pg_temp.linked_account('anna') is not null or pg_temp.accepted('anna') then
    raise exception 'FAIL: proba anonima zmienila zaproszenie';
  end if;
  raise notice 'PASS: bez sesji przyjecia nie da sie wywolac (42501)';
end $$;

do $$
declare
  v_bookings int := (select count(*) from public.bookings where rider_id = '33333333-3333-3333-3333-333333333333');
  v_state text;
  r record;
begin
  if v_bookings < 1 then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;

  v_state := pg_temp.accept_as('33333333-3333-3333-3333-333333333333', current_setting('app.t_anna'));
  if v_state is not null then
    raise exception 'FAIL: przyjecie z sesji konta o adresie zaproszenia - odmowa %', v_state;
  end if;
  if current_setting('app.accepted_instructor')::bigint is distinct from pg_temp.invited_instructor('anna') then
    raise exception 'FAIL: funkcja oddala instruktora % zamiast %',
      current_setting('app.accepted_instructor'), pg_temp.invited_instructor('anna');
  end if;
  if pg_temp.linked_account('anna') is distinct from '33333333-3333-3333-3333-333333333333' then
    raise exception 'FAIL: instruktor zaproszenia powiazany z %', pg_temp.linked_account('anna');
  end if;
  if not pg_temp.accepted('anna') then
    raise exception 'FAIL: zaproszenie nie jest oznaczone jako przyjete';
  end if;
  if (select role from public.profiles where id = '33333333-3333-3333-3333-333333333333') <> 'rider' then
    raise exception 'FAIL: przyjecie zmienilo rodzaj konta';
  end if;
  if (select count(*) from public.bookings where rider_id = '33333333-3333-3333-3333-333333333333') <> v_bookings then
    raise exception 'FAIL: przyjecie zmienilo zapisy konta';
  end if;
  raise notice 'PASS: przyjecie z sesji tworzy instruktora konta i oznacza zaproszenie jako przyjete; zapisy konta zostaja';

  -- Konto widzi swojego instruktora i osrodek, wlasciciel - tego instruktora.
  perform set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
  set local role authenticated;
  select count(*) as n, min(id) as id, bool_and(active) as active, min(stable_name) as stable_name into r
  from public.my_instructor();
  if r.n <> 1 or r.id <> current_setting('app.accepted_instructor')::bigint or r.active is distinct from true
     or r.stable_name is distinct from 'Stajnia Nad Rzeką' then
    raise exception 'FAIL: my_instructor konta po przyjeciu: %', row_to_json(r);
  end if;
  perform set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
  if not exists (select 1 from public.list_instructor_accounts()
                 where instructor_id = current_setting('app.accepted_instructor')::bigint and not owner) then
    raise exception 'FAIL: wlasciciel nie widzi nowego instruktora';
  end if;
  perform pg_temp.back_to_postgres();
  raise notice 'PASS: konto ma swojego instruktora w osrodku zaproszenia, wlasciciel widzi nowego instruktora';
end $$;

do $$
declare
  v_state text;
begin
  v_state := pg_temp.accept_as('17100000-0000-4000-8000-000000000001', current_setting('app.t_case'));
  if v_state is not null then
    raise exception 'FAIL: adres konta rozniacy sie wielkoscia liter i spacjami - odmowa %', v_state;
  end if;
  if pg_temp.linked_account('case') is distinct from '17100000-0000-4000-8000-000000000001'
     or not pg_temp.accepted('case') then
    raise exception 'FAIL: przyjecie przy adresie w innej wielkosci liter nie powiazalo konta';
  end if;
  raise notice 'PASS: adres zaproszenia porownywany z adresem konta bez wielkosci liter i spacji na brzegach';
end $$;

rollback;

\echo '=== Odmowy takie same jak przy rejestracji - kazda osobno, bez zadnej zmiany ==='

begin;

do $$
declare
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
  v_key text;
begin
  -- Wolajacy wszystkich odmow: konto osoby bez instruktora. Drugie konto zuzywa link „used”.
  perform pg_temp.account('17100000-0000-4000-8000-000000000002', 'odmowa.sesja@example.com', 'rider');
  perform pg_temp.account('17100000-0000-4000-8000-000000000003', 'used.sesja@example.com', 'rider');

  foreach v_key in array array['expired', 'revoked', 'used'] loop
    perform pg_temp.invite(v_key, v_owner, v_key || '.sesja@example.com');
  end loop;
  perform pg_temp.invite('other', v_owner, 'ktos.inny@example.com');

  -- Wygaslo dzien temu; wycofane przez wlasciciela.
  update public.instructor_invitations
  set created_at = now() - interval '8 days', expires_at = now() - interval '1 day'
  where id = current_setting('app.v_expired')::bigint;

  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.revoke_invitation(current_setting('app.v_revoked')::bigint);
  perform pg_temp.back_to_postgres();

  -- Wykorzystane: przyjelo je konto, na ktorego adres je wystawiono.
  if pg_temp.accept_as('17100000-0000-4000-8000-000000000003', current_setting('app.t_used')) is not null then
    raise exception 'FAIL: przygotowanie - zaproszenie „used” nie dalo sie przyjac';
  end if;
end $$;

do $$
declare
  v_caller uuid := '17100000-0000-4000-8000-000000000002';
  v_case text[];
  -- nazwa, token, oczekiwany kod, klucz zaproszenia (pusty - nieznany token), konto instruktora po odmowie
  v_cases text[][] := array[
    array['nieznany token', repeat('0', 64), 'SB016', '', ''],
    array['pusty token', '', 'SB016', '', ''],
    array['wygasle', current_setting('app.t_expired'), 'SB017', 'expired', ''],
    array['wycofane', current_setting('app.t_revoked'), 'SB018', 'revoked', ''],
    array['wykorzystane', current_setting('app.t_used'), 'SB019', 'used', '17100000-0000-4000-8000-000000000003'],
    array['inny adres', current_setting('app.t_other'), 'SB020', 'other', '']
  ];
  v_state text;
begin
  foreach v_case slice 1 in array v_cases loop
    v_state := pg_temp.accept_as(v_caller, v_case[2]);
    if v_state is distinct from v_case[3] then
      raise exception 'FAIL: % - % zamiast %', v_case[1], coalesce(v_state, 'przyjecie'), v_case[3];
    end if;
    if pg_temp.instructor_of(v_caller) is not null then
      raise exception 'FAIL: odmowa (%) powiazala konto z instruktorem %', v_case[1], pg_temp.instructor_of(v_caller);
    end if;
    if v_case[4] <> '' then
      if pg_temp.linked_account(v_case[4])::text is distinct from nullif(v_case[5], '') then
        raise exception 'FAIL: odmowa (%) - instruktor powiazany z %', v_case[1], pg_temp.linked_account(v_case[4]);
      end if;
      if pg_temp.accepted(v_case[4]) is distinct from (v_case[4] = 'used') then
        raise exception 'FAIL: odmowa (%) zmienila przyjecie zaproszenia', v_case[1];
      end if;
    end if;
    raise notice 'PASS: % - odmowa (%), nic sie nie zmienia', v_case[1], v_case[3];
  end loop;
end $$;

rollback;

\echo '=== Konto zalozone do prowadzenia osrodka nie przyjmuje zaproszenia (SB092) ==='

begin;

do $$
declare
  v_owner_a uuid := '11111111-1111-1111-1111-111111111111';
  v_owner_b uuid := '22222222-2222-2222-2222-222222222222';
  v_founder uuid := '17100000-0000-4000-8000-000000000005';
  v_own bigint := pg_temp.instructor_of('22222222-2222-2222-2222-222222222222');
  v_state text;
begin
  -- Konto zalozone do prowadzenia osrodka, ktore osrodka jeszcze nie zalozylo, i wlasciciel innego osrodka -
  -- oba zaproszone na swoj adres przez wlasciciela Stadniny Pod Dębem.
  perform pg_temp.account(v_founder, 'zalozyciel.sesja@example.com', 'instructor');
  if (select role from public.profiles where id = v_founder) is distinct from 'instructor' or v_own is null then
    raise exception 'Brak danych demo albo konto testowe nie jest kontem do prowadzenia osrodka';
  end if;
  perform pg_temp.invite('founder', v_owner_a, 'zalozyciel.sesja@example.com');
  perform pg_temp.invite('owner', v_owner_a, 'osrodek.rzeka@example.com');

  v_state := pg_temp.accept_as(v_founder, current_setting('app.t_founder'));
  if v_state is distinct from 'SB092' then
    raise exception 'FAIL: konto do prowadzenia osrodka (bez osrodka) - % zamiast SB092', coalesce(v_state, 'przyjecie');
  end if;
  if pg_temp.instructor_of(v_founder) is not null or pg_temp.linked_account('founder') is not null
     or pg_temp.accepted('founder') then
    raise exception 'FAIL: odmowa SB092 (konto bez osrodka) cos zmienila';
  end if;
  raise notice 'PASS: konto zalozone do prowadzenia osrodka, przed jego zalozeniem - odmowa SB092, nic sie nie zmienia';

  v_state := pg_temp.accept_as(v_owner_b, current_setting('app.t_owner'));
  if v_state is distinct from 'SB092' then
    raise exception 'FAIL: wlasciciel - % zamiast SB092', coalesce(v_state, 'przyjecie');
  end if;
  -- Potwierdzenie zmiany osrodka (#172) wlasciciela nie dotyczy: jego osrodek nie zostaje bez prowadzacego.
  v_state := pg_temp.accept_as(v_owner_b, current_setting('app.t_owner'), true);
  if v_state is distinct from 'SB092' then
    raise exception 'FAIL: wlasciciel z potwierdzeniem - % zamiast SB092', coalesce(v_state, 'przyjecie');
  end if;
  if pg_temp.instructor_of(v_owner_b) is distinct from v_own or pg_temp.linked_account('owner') is not null
     or pg_temp.accepted('owner') then
    raise exception 'FAIL: odmowa SB092 (wlasciciel) cos zmienila';
  end if;
  raise notice 'PASS: wlasciciel osrodka - odmowa SB092 (takze z potwierdzeniem), zostaje instruktorem swojego osrodka';

  -- Wlasciciela rozpoznaje sie po osrodku, nie tylko po rodzaju konta: nawet z rodzajem konta osoby
  -- (jako postgres - z sesji rodzaj jest niezmienny) nie przyjmie zaproszenia i nie zostawi osrodka.
  update public.profiles set role = 'rider' where id = v_owner_b;
  v_state := pg_temp.accept_as(v_owner_b, current_setting('app.t_owner'), true);
  if v_state is distinct from 'SB092' then
    raise exception 'FAIL: wlasciciel z rodzajem konta osoby - % zamiast SB092', coalesce(v_state, 'przyjecie');
  end if;
  if pg_temp.instructor_of(v_owner_b) is distinct from v_own or pg_temp.accepted('owner') then
    raise exception 'FAIL: odmowa SB092 (wlasciciel z rodzajem konta osoby) cos zmienila';
  end if;
  raise notice 'PASS: wlasciciel jest rozpoznawany po osrodku - odmowa SB092 bez wzgledu na rodzaj konta';
end $$;

rollback;

\echo '=== Konto powiazane z innym instruktorem dostaje osobny kod (SB093) i nic sie nie zmienia ==='

begin;

do $$
declare
  v_owner_a uuid := '11111111-1111-1111-1111-111111111111';
  v_owner_b uuid := '22222222-2222-2222-2222-222222222222';
  v_joanna uuid := '99999999-9999-9999-9999-999999999999';
  v_former uuid := '17100000-0000-4000-8000-000000000006';
  v_joanna_instructor bigint := pg_temp.instructor_of('99999999-9999-9999-9999-999999999999');
  v_former_instructor bigint;
  v_confirmed boolean;
  v_state text;
begin
  if v_joanna_instructor is null then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;
  -- Joanna uczy Pod Dębem; zaprasza ja wlasciciel Stajni Nad Rzeką. Drugie konto jest powiazane
  -- z instruktorem ZDEZAKTYWOWANYM Nad Rzeką (powiazanie zostaje po dezaktywacji) i dostaje zaproszenie Pod Dębem.
  perform pg_temp.invite('joanna', v_owner_b, 'joanna.wrona@example.com');
  perform pg_temp.account(v_former, 'dawny.sesja@example.com', 'rider');
  insert into public.instructors (stable_id, name, account_id)
  select id, 'Sesja dawny', v_former from public.stables where owner_id = v_owner_b
  returning id into v_former_instructor;
  update public.instructors set active = false where id = v_former_instructor;
  perform pg_temp.invite('former', v_owner_a, 'dawny.sesja@example.com');

  -- Bez drugiego argumentu (tak wola aplikacja) i z jawnym brakiem potwierdzenia. Z potwierdzeniem konto zmienia
  -- osrodek (#172) - dowod w instructor_change_of_stable.sql.
  foreach v_confirmed in array array[null, false] loop
    v_state := pg_temp.accept_as(v_joanna, current_setting('app.t_joanna'), v_confirmed);
    if v_state is distinct from 'SB093' then
      raise exception 'FAIL: konto powiazane z innym instruktorem (potwierdzenie: %) - % zamiast SB093',
        coalesce(v_confirmed::text, 'brak'), coalesce(v_state, 'przyjecie');
    end if;
    if pg_temp.instructor_of(v_joanna) is distinct from v_joanna_instructor
       or pg_temp.linked_account('joanna') is not null or pg_temp.accepted('joanna') then
      raise exception 'FAIL: odmowa SB093 (potwierdzenie: %) cos zmienila', coalesce(v_confirmed::text, 'brak');
    end if;
  end loop;
  raise notice 'PASS: konto powiazane z aktywnym instruktorem innego osrodka - odmowa SB093, powiazanie i zaproszenie bez zmian';

  v_state := pg_temp.accept_as(v_former, current_setting('app.t_former'));
  if v_state is distinct from 'SB093' then
    raise exception 'FAIL: konto powiazane ze zdezaktywowanym instruktorem - % zamiast SB093', coalesce(v_state, 'przyjecie');
  end if;
  if pg_temp.instructor_of(v_former) is distinct from v_former_instructor
     or pg_temp.linked_account('former') is not null or pg_temp.accepted('former') then
    raise exception 'FAIL: odmowa SB093 (instruktor zdezaktywowany) cos zmienila';
  end if;
  raise notice 'PASS: konto powiazane ze zdezaktywowanym instruktorem - odmowa SB093, nic sie nie zmienia';
end $$;

rollback;

\echo '=== Odczyt po tokenie: czy adres zywego zaproszenia ma juz konto ==='

begin;

do $$
declare
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
begin
  -- Adres z kontem (Anna z seeda, wpisany inna wielkoscia liter), adres bez konta, i zaproszenie wycofane
  -- na adres z kontem.
  perform pg_temp.invite('known', v_owner, '  Anna.Kowalska@Example.com ');
  perform pg_temp.invite('fresh', v_owner, 'nikt.taki@example.com');
  perform pg_temp.invite('closed', v_owner, 'piotr.nowak@example.com');
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.revoke_invitation(current_setting('app.v_closed')::bigint);
  perform pg_temp.back_to_postgres();
end $$;

set local role anon;

do $$
declare
  v_row jsonb;
begin
  select to_jsonb(r) into v_row from public.invitation_by_token(current_setting('app.t_known')) r;
  if v_row is distinct from jsonb_build_object('stable_name', 'Stadnina Pod Dębem',
                                               'email', 'anna.kowalska@example.com',
                                               'state', 'live',
                                               'email_registered', true,
                                               'own_stable', false) then
    raise exception 'FAIL: zywe zaproszenie na adres z kontem: %', v_row;
  end if;
  raise notice 'PASS: anonim czyta po tokenie, ze adres zywego zaproszenia ma juz konto - i nic poza nazwa osrodka, adresem i stanem';

  select to_jsonb(r) into v_row from public.invitation_by_token(current_setting('app.t_fresh')) r;
  if v_row is distinct from jsonb_build_object('stable_name', 'Stadnina Pod Dębem',
                                               'email', 'nikt.taki@example.com',
                                               'state', 'live',
                                               'email_registered', false,
                                               'own_stable', false) then
    raise exception 'FAIL: zywe zaproszenie na adres bez konta: %', v_row;
  end if;
  raise notice 'PASS: adres bez konta - zaproszenie prowadzi do rejestracji';

  select to_jsonb(r) into v_row from public.invitation_by_token(current_setting('app.t_closed')) r;
  if v_row is distinct from jsonb_build_object('stable_name', 'Stadnina Pod Dębem',
                                               'email', 'piotr.nowak@example.com',
                                               'state', 'revoked',
                                               'email_registered', false,
                                               'own_stable', false) then
    raise exception 'FAIL: wycofane zaproszenie na adres z kontem: %', v_row;
  end if;
  raise notice 'PASS: zaproszenie, ktore nie jest zywe, nie mowi, czy adres ma konto';
end $$;

reset role;

rollback;

\echo '=== Odczyt po tokenie: zaproszenie do osrodka, z ktorego instruktorem konto jest juz powiazane (own_stable) ==='

begin;

do $$
declare
  v_owner_a uuid := '11111111-1111-1111-1111-111111111111';
  v_owner_b uuid := '22222222-2222-2222-2222-222222222222';
  v_joanna uuid := '99999999-9999-9999-9999-999999999999';
  v_own boolean;
  v_other boolean;
  v_stranger boolean;
  v_detached boolean;
begin
  -- Wlasciciel zdezaktywowal Joanne i zaprasza ja ponownie; zaprasza ja tez drugi osrodek.
  update public.instructors set active = false where account_id = v_joanna;
  perform pg_temp.invite('own', v_owner_a, 'joanna.wrona@example.com');
  perform pg_temp.invite('move', v_owner_b, 'joanna.wrona@example.com');

  perform set_config('request.jwt.claims', json_build_object('sub', v_joanna, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_own := (select own_stable from public.invitation_by_token(current_setting('app.t_own')));
  v_other := (select own_stable from public.invitation_by_token(current_setting('app.t_move')));
  perform set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
  v_stranger := (select own_stable from public.invitation_by_token(current_setting('app.t_own')));
  perform pg_temp.back_to_postgres();

  -- Po „Przestań uczyć” konto nie jest powiazane z zadnym osrodkiem.
  perform private.detach_account_from_instructor(v_joanna);
  perform set_config('request.jwt.claims', json_build_object('sub', v_joanna, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_detached := (select own_stable from public.invitation_by_token(current_setting('app.t_own')));
  perform pg_temp.back_to_postgres();

  if v_own is distinct from true or v_other is distinct from false
     or v_stranger is distinct from false or v_detached is distinct from false then
    raise exception 'FAIL: own_stable - swoj osrodek %, inny osrodek %, cudze konto %, po odlaczeniu %',
      v_own, v_other, v_stranger, v_detached;
  end if;
  raise notice 'PASS: own_stable jest prawda tylko dla konta powiazanego z instruktorem osrodka zaproszenia';
end $$;

rollback;
