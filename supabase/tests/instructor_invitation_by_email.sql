-- Dowod zaproszenia instruktora samym adresem e-mail i jego przyjecia (#181, spec #177, ADR-0008,
-- GLOSSARY „Zaproszenie”, „Instruktor”, „Właściciel”).
--
-- Gwarancje w bazie, nie w aplikacji:
--   * public.invite_instructor(email) wystawia zaproszenie osrodka na adres (bez instruktora): zaproszenie
--     oczekujace nie jest instruktorem - nie ma go w instructors, wiec nie trafi do grafiku; najwyzej jedno
--     otwarte zaproszenie na adres w osrodku (bez wielkosci liter i spacji) - ponowne wystawienie wycofuje
--     poprzednie (stary link: SB018); odmowy SB104 (adres aktywnego instruktora osrodka), SB105 (adres
--     wlasciciela), 23514 (zly adres), 42501 (nie-wlasciciel); niczego wtedy nie zmienia,
--   * baza przechowuje tylko skrot tokenu (sha256), token zwraca funkcja raz; zaproszenie nieprzyjete nie wskazuje
--     instruktora, a przyjete wskazuje zawsze (CHECK); tabeli zaproszen nie czyta ani nie zmienia nikt poza
--     funkcjami, a funkcji wlasciciela nie wola instruktor nie-wlasciciel ani jezdziec (42501),
--   * public.list_instructor_invitations() oddaje zaproszenia oczekujace z id, adresem i waznoscia (takze
--     wygasle); public.revoke_invitation(id) wycofuje tylko zaproszenie wlasnego osrodka,
--   * public.mark_invitation_email_sent(id) zapisuje, kiedy dostawca przyjal e-mail (#186): tylko wlasciciel osrodka
--     zaproszenia, raz; nowe zaproszenie na adres zaczyna bez e-maila,
--   * przyjecie (z sesji i z rejestracji z linku) tworzy instruktora konta z nazwa z profilu; konto, ktore bylo
--     instruktorem tego osrodka (odlaczone „Przestań uczyć” albo zdezaktywowane przez wlasciciela), wraca jako
--     TEN SAM instruktor, aktywny; konto uczace w innym osrodku przechodzi tylko z potwierdzeniem (SB093),
--   * public.list_instructor_accounts() pokazuje wlascicielowi adres e-mail konta instruktora; jezdziec go nie
--     dostaje (42501).
--
-- Konta z seeda: wlasciciele 1111... (Pod Dębem, osrodek.debem@) i 2222... (Nad Rzeką), Joanna Wrona 9999...
-- (aktywna instruktorka Pod Dębem), Karol Jasny 1313... (Pod Dębem), Anna Kowalska 3333... (jezdziec). Konta
-- tymczasowe 1810... i wszystkie zmiany powstaja w transakcjach z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructor_invitation_by_email.sql

\set ON_ERROR_STOP on

create function pg_temp.back_to_postgres() returns void
language plpgsql
as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Wystawienie z sesji wlasciciela p_owner. Zwraca SQLSTATE odmowy albo NULL; token zostaje w app.t_<klucz>,
-- id zaproszenia w app.v_<klucz>.
create function pg_temp.invite(p_key text, p_owner uuid, p_email text) returns text
language plpgsql
as $$
declare
  v_state text;
  v_id bigint;
  v_token text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    select invitation_id, token into v_id, v_token from public.invite_instructor(p_email);
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.back_to_postgres();
  if v_state is null then
    perform set_config('app.t_' || p_key, v_token, true);
    perform set_config('app.v_' || p_key, v_id::text, true);
  end if;
  return v_state;
end;
$$;

-- Przyjecie z sesji konta p_account. Zwraca SQLSTATE odmowy albo NULL; instruktor w app.accepted. Wynik do zmiennej
-- przed sprawdzeniem: w jednym wyrazeniu Postgres moze odczytac app.accepted przed wywolaniem przyjecia.
create function pg_temp.accept_as(p_account uuid, p_token text, p_confirmed boolean default false) returns text
language plpgsql
as $$
declare
  v_state text;
  v_instructor bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_account, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    v_instructor := public.accept_instructor_invitation(p_token, p_confirmed);
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  perform pg_temp.back_to_postgres();
  perform set_config('app.accepted', coalesce(v_instructor::text, ''), true);
  return v_state;
end;
$$;

create function pg_temp.account(p_id uuid, p_email text, p_name text) returns void
language sql
as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          jsonb_build_object('role', 'rider', 'full_name', p_name), now(), now());
$$;

create function pg_temp.expect(p_ok boolean, p_message text) returns void
language plpgsql
as $$
begin
  if not coalesce(p_ok, false) then
    raise exception 'FAIL: %', p_message;
  end if;
  raise notice 'PASS: %', p_message;
end;
$$;

\echo '=== Wystawienie samym adresem: zaproszenie oczekujace, jedno na adres, odmowy ==='

begin;

do $$
declare
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
  v_stable bigint := (select id from public.stables where owner_id = '11111111-1111-1111-1111-111111111111');
  v_instructors int := (select count(*) from public.instructors);
  v_state text;
  v_count int;
  v_first text;
  v_email text;
begin
  if v_stable is null then
    raise exception 'Brak danych demo albo seed nieaktualny - uruchom npx supabase db reset';
  end if;

  v_state := pg_temp.invite('a', v_owner, '  Nowa.Osoba@Example.COM ');
  perform pg_temp.expect(v_state is null and current_setting('app.t_a') ~ '^[0-9a-f]{64}$',
    'wlasciciel wystawia zaproszenie samym adresem i dostaje token');
  perform pg_temp.expect(
    (select instructor_id is null and email = 'nowa.osoba@example.com' and stable_id = v_stable
            and expires_at - created_at = interval '7 days'
       from public.instructor_invitations where id = current_setting('app.v_a')::bigint),
    'zaproszenie nalezy do osrodka i adresu (malymi literami), bez instruktora, wazne 7 dni');
  perform pg_temp.expect(
    (select token_hash = sha256(convert_to(current_setting('app.t_a'), 'UTF8'))
            and to_jsonb(i)::text not like '%' || current_setting('app.t_a') || '%'
       from public.instructor_invitations i where id = current_setting('app.v_a')::bigint),
    'baza przechowuje tylko skrot tokenu (sha256)');
  perform pg_temp.expect((select count(*) from public.instructors) = v_instructors,
    'zaproszenie oczekujace nie jest instruktorem (nie ma go w grafiku)');

  -- Lista wlasciciela: id, adres, waznosc.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.list_instructor_invitations() l
  where l.id = current_setting('app.v_a')::bigint and l.email = 'nowa.osoba@example.com';
  perform pg_temp.back_to_postgres();
  perform pg_temp.expect(v_count = 1, 'lista zaproszen oczekujacych pokazuje zaproszenie z id i adresem');

  -- Cudzy osrodek nie widzi tego zaproszenia.
  perform set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
  set local role authenticated;
  select count(*) into v_count from public.list_instructor_invitations() l where l.id = current_setting('app.v_a')::bigint;
  perform pg_temp.back_to_postgres();
  perform pg_temp.expect(v_count = 0, 'wlasciciel innego osrodka nie widzi cudzego zaproszenia');

  -- „Zaproś ponownie”: nowy link, poprzedni wycofany; otwarte jest jedno.
  v_first := current_setting('app.t_a');
  v_state := pg_temp.invite('b', v_owner, 'nowa.osoba@example.com');
  perform pg_temp.expect(v_state is null and current_setting('app.t_b') <> v_first,
    'ponowne zaproszenie na ten sam adres daje nowy link');
  perform pg_temp.expect(
    (select count(*) from public.instructor_invitations
      where stable_id = v_stable and email = 'nowa.osoba@example.com'
        and accepted_at is null and revoked_at is null) = 1
    and (select state from public.invitation_by_token(v_first)) = 'revoked',
    'najwyzej jedno otwarte zaproszenie na adres - poprzedni link jest wycofany');

  -- Ten sam adres w innym osrodku to osobne zaproszenie.
  v_state := pg_temp.invite('c', '22222222-2222-2222-2222-222222222222', 'nowa.osoba@example.com');
  perform pg_temp.expect(v_state is null, 'inny osrodek zaprasza ten sam adres niezaleznie');

  -- Odmowy.
  perform pg_temp.expect(pg_temp.invite('x', v_owner, ' Osrodek.Debem@example.com') = 'SB105',
    'adres wlasciciela - SB105');
  perform pg_temp.expect(pg_temp.invite('x', v_owner, 'JOANNA.WRONA@example.com') = 'SB104',
    'adres aktywnego instruktora osrodka - SB104');
  foreach v_email in array array['', '   ', 'bez-malpy', 'dwa slowa@example.com', '@example.com'] loop
    perform pg_temp.expect(pg_temp.invite('x', v_owner, v_email) = '23514', format('adres "%s" - 23514', v_email));
  end loop;
  -- Adres aktywnej instruktorki Pod Dębem w innym osrodku jest zwyklym adresem (przyjecie zapyta o zmiane osrodka).
  perform pg_temp.expect(pg_temp.invite('y', '22222222-2222-2222-2222-222222222222', 'joanna.wrona@example.com') is null,
    'adres instruktora innego osrodka da sie zaprosic');
end $$;

-- Instruktorka nie-wlascicielka tego osrodka i jezdziec: zadnej funkcji wlasciciela; tabela zamknieta.
do $$
declare
  v_sub text;
  v_sql text;
  v_state text;
begin
  foreach v_sub in array array['99999999-9999-9999-9999-999999999999', '33333333-3333-3333-3333-333333333333'] loop
    foreach v_sql in array array[
      $q$select public.invite_instructor('przejete@example.com')$q$,
      format('select public.revoke_invitation(%s)', current_setting('app.v_b')),
      'select public.list_instructor_invitations()',
      'select 1 from public.instructor_invitations',
      'update public.instructor_invitations set revoked_at = now()',
      'delete from public.instructor_invitations'
    ] loop
      perform set_config('request.jwt.claims', json_build_object('sub', v_sub, 'role', 'authenticated')::text, true);
      set local role authenticated;
      v_state := null;
      begin
        execute v_sql;
      exception when others then
        get stacked diagnostics v_state = returned_sqlstate;
      end;
      perform pg_temp.back_to_postgres();
      if v_state is distinct from '42501' then
        raise exception 'FAIL: % jako % - % zamiast 42501', v_sql, v_sub, coalesce(v_state, 'bez odmowy');
      end if;
    end loop;
  end loop;
  raise notice 'PASS: instruktor nie-wlasciciel i jezdziec nie wystawiaja, nie wycofuja, nie listuja; tabela zamknieta (42501)';
end $$;

-- Zaproszenie wskazuje instruktora wtedy i tylko wtedy, gdy jest przyjete.
do $$
declare
  v_joanna bigint := (select id from public.instructors where account_id = '99999999-9999-9999-9999-999999999999');
begin
  begin
    update public.instructor_invitations set instructor_id = v_joanna where id = current_setting('app.v_b')::bigint;
    raise exception 'FAIL: nieprzyjete zaproszenie wskazuje instruktora';
  exception when check_violation then null;
  end;
  begin
    update public.instructor_invitations set accepted_at = now() where id = current_setting('app.v_b')::bigint;
    raise exception 'FAIL: przyjete zaproszenie bez instruktora';
  exception when check_violation then null;
  end;
  raise notice 'PASS: zaproszenie wskazuje instruktora wtedy i tylko wtedy, gdy jest przyjete (23514)';
end $$;

-- Wycofanie: tylko wlasne zaproszenie.
do $$
declare
  v_revoked boolean;
begin
  perform set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
  set local role authenticated;
  v_revoked := public.revoke_invitation(current_setting('app.v_b')::bigint);
  perform pg_temp.back_to_postgres();
  perform pg_temp.expect(not v_revoked and (select state from public.invitation_by_token(current_setting('app.t_b'))) = 'live',
    'wlasciciel innego osrodka nie wycofa cudzego zaproszenia');

  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
  set local role authenticated;
  v_revoked := public.revoke_invitation(current_setting('app.v_b')::bigint);
  perform pg_temp.back_to_postgres();
  perform pg_temp.expect(v_revoked and (select state from public.invitation_by_token(current_setting('app.t_b'))) = 'revoked',
    '„Wycofaj” - link przestaje dzialac');

  -- Anonim nie wola zadnej z funkcji wlasciciela.
  set local role anon;
  begin
    perform public.invite_instructor('anonim@example.com');
    raise exception 'FAIL: anonim wystawil zaproszenie';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.revoke_invitation(1);
    raise exception 'FAIL: anonim wycofal zaproszenie';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.list_instructor_invitations();
    raise exception 'FAIL: anonim wylistowal zaproszenia';
  exception when insufficient_privilege then null;
  end;
  reset role;
  raise notice 'PASS: niezalogowany nie wystawia, nie wycofuje i nie listuje zaproszen';
end $$;

-- Wygasle zaproszenie zostaje na liscie oczekujacych (oznaczone przez aplikacje) i da sie zaprosic ponownie.
do $$
declare
  v_count int;
begin
  perform pg_temp.invite('old', '11111111-1111-1111-1111-111111111111', 'wygasle@example.com');
  update public.instructor_invitations
     set created_at = now() - interval '8 days', expires_at = now() - interval '1 day'
   where id = current_setting('app.v_old')::bigint;
  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
  set local role authenticated;
  select count(*) into v_count from public.list_instructor_invitations()
  where id = current_setting('app.v_old')::bigint and expires_at < now();
  perform pg_temp.back_to_postgres();
  perform pg_temp.expect(v_count = 1, 'wygasle zaproszenie samym adresem zostaje na liscie oczekujacych');
  perform pg_temp.expect(pg_temp.invite('renew', '11111111-1111-1111-1111-111111111111', 'wygasle@example.com') is null,
    'wygasle zaproszenie da sie odnowic');
end $$;

rollback;

\echo '=== Stan wysylki e-maila: zapisuje go tylko wlasciciel osrodka zaproszenia (#186) ==='

begin;

-- Zapis stanu z sesji konta p_account: 'true' / 'false' (wynik funkcji) albo SQLSTATE odmowy.
create function pg_temp.mark_sent(p_account uuid, p_invitation bigint) returns text
language plpgsql
as $$
declare
  v_result text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_account, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    v_result := public.mark_invitation_email_sent(p_invitation)::text;
  exception when others then
    get stacked diagnostics v_result = returned_sqlstate;
  end;
  perform pg_temp.back_to_postgres();
  return v_result;
end;
$$;

-- Stan wysylki na liscie zaproszen wlasciciela Pod Dębem.
create function pg_temp.listed_sent_at(p_invitation bigint) returns timestamptz
language plpgsql
as $$
declare
  v_sent timestamptz;
begin
  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
  set local role authenticated;
  select l.email_sent_at into strict v_sent from public.list_instructor_invitations() l where l.id = p_invitation;
  perform pg_temp.back_to_postgres();
  return v_sent;
end;
$$;

do $$
declare
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
  v_id bigint;
  v_again bigint;
  v_result text;
begin
  perform pg_temp.expect(pg_temp.invite('mail', v_owner, 'stan.wysylki@example.com') is null, 'zaproszenie do stanu wysylki');
  v_id := current_setting('app.v_mail')::bigint;
  perform pg_temp.expect(pg_temp.listed_sent_at(v_id) is null, 'nowe zaproszenie nie ma wyslanego e-maila');

  v_result := pg_temp.mark_sent('22222222-2222-2222-2222-222222222222', v_id);
  perform pg_temp.expect(v_result = 'false', 'wlasciciel innego osrodka nie zapisze stanu (false)');
  v_result := pg_temp.mark_sent('99999999-9999-9999-9999-999999999999', v_id);
  perform pg_temp.expect(v_result = '42501', 'instruktorka nie-wlascicielka nie zapisze stanu (42501)');
  v_result := pg_temp.mark_sent('33333333-3333-3333-3333-333333333333', v_id);
  perform pg_temp.expect(v_result = '42501', 'jezdziec nie zapisze stanu (42501)');
  set local role anon;
  begin
    perform public.mark_invitation_email_sent(v_id);
    raise exception 'FAIL: anonim zapisal stan wysylki';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform pg_temp.expect(pg_temp.listed_sent_at(v_id) is null, 'po odmowach zaproszenie nadal jest bez e-maila');

  -- Tabela jest zamknieta takze dla wlasciciela: stan zapisuje tylko funkcja.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    update public.instructor_invitations set email_sent_at = now();
    raise exception 'FAIL: wlasciciel zapisal stan wprost w tabeli';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.back_to_postgres();

  v_result := pg_temp.mark_sent(v_owner, v_id);
  perform pg_temp.expect(v_result = 'true' and pg_temp.listed_sent_at(v_id) = now(),
    'wlasciciel zapisuje chwile przyjecia e-maila przez dostawce i widzi ja na liscie');

  update public.instructor_invitations
     set created_at = now() - interval '2 hours', email_sent_at = now() - interval '1 hour'
   where id = v_id;
  v_result := pg_temp.mark_sent(v_owner, v_id);
  perform pg_temp.expect(v_result = 'true' and pg_temp.listed_sent_at(v_id) = now() - interval '1 hour',
    'ponowny zapis nie przesuwa chwili wysylki');

  perform pg_temp.expect(pg_temp.invite('mail2', v_owner, 'stan.wysylki@example.com') is null, '„Zaproś ponownie”');
  v_again := current_setting('app.v_mail2')::bigint;
  perform pg_temp.expect(pg_temp.listed_sent_at(v_again) is null,
    '„Zaproś ponownie” zaczyna bez e-maila - nie dziedziczy stanu poprzedniej wysylki');
end $$;

rollback;

\echo '=== Przyjecie: nowy instruktor z nazwa z konta, z sesji i z rejestracji ==='

begin;

do $$
declare
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
  v_stable bigint := (select id from public.stables where owner_id = '11111111-1111-1111-1111-111111111111');
  v_instructor public.instructors;
  v_count int;
begin
  -- Z sesji: Anna (jezdziec z zapisami) przyjmuje zaproszenie do Pod Dębem.
  perform pg_temp.invite('anna', v_owner, 'anna.kowalska@example.com');
  perform pg_temp.expect(pg_temp.accept_as('33333333-3333-3333-3333-333333333333', current_setting('app.t_anna')) is null,
    'konto przyjmuje zaproszenie samym adresem z sesji');
  select * into v_instructor from public.instructors where id = current_setting('app.accepted')::bigint;
  perform pg_temp.expect(
    v_instructor.stable_id = v_stable and v_instructor.account_id = '33333333-3333-3333-3333-333333333333'
    and v_instructor.active and v_instructor.detached_at is null
    and v_instructor.name = (select btrim(full_name) from public.profiles where id = '33333333-3333-3333-3333-333333333333'),
    'przyjecie tworzy aktywnego instruktora konta z nazwa z profilu');
  perform pg_temp.expect(
    (select instructor_id = v_instructor.id and accepted_at is not null from public.instructor_invitations
      where id = current_setting('app.v_anna')::bigint),
    'zaproszenie po przyjeciu wskazuje utworzonego instruktora');

  -- Wlasciciel widzi adres konta instruktora; zaproszenie zniknelo z oczekujacych.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.list_instructor_accounts()
  where instructor_id = v_instructor.id and email = 'anna.kowalska@example.com' and not owner;
  perform pg_temp.expect(v_count = 1, 'wlasciciel widzi adres e-mail konta instruktora');
  select count(*) into v_count from public.list_instructor_invitations() where id = current_setting('app.v_anna')::bigint;
  perform pg_temp.back_to_postgres();
  perform pg_temp.expect(v_count = 0, 'przyjete zaproszenie znika z oczekujacych');

  -- Teraz adres jest adresem aktywnego instruktora osrodka.
  perform pg_temp.expect(pg_temp.invite('again', v_owner, 'anna.kowalska@example.com') = 'SB104',
    'po przyjeciu adres aktywnego instruktora - SB104');

  -- Jezdziec nie czyta adresow instruktorow.
  perform set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
  set local role authenticated;
  begin
    perform public.list_instructor_accounts();
    raise exception 'FAIL: jezdziec przeczytal adresy instruktorow';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.back_to_postgres();
  raise notice 'PASS: jezdziec nie widzi adresow instruktorow (42501)';
end $$;

-- Z rejestracji z linku (handle_new_user): konto osoby i nowy instruktor z imieniem i nazwiskiem z formularza.
do $$
declare
  v_instructor public.instructors;
begin
  perform pg_temp.invite('signup', '22222222-2222-2222-2222-222222222222', 'nowy.instruktor@example.com');
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', '18100000-0000-4000-8000-000000000001', 'authenticated',
          'authenticated', 'Nowy.Instruktor@example.com',
          jsonb_build_object('full_name', ' Nowy Instruktor ', 'invitation_token', current_setting('app.t_signup')),
          now(), now());
  select * into v_instructor from public.instructors where account_id = '18100000-0000-4000-8000-000000000001';
  perform pg_temp.expect(
    v_instructor.name = 'Nowy Instruktor' and v_instructor.active
    and v_instructor.stable_id = (select id from public.stables where owner_id = '22222222-2222-2222-2222-222222222222')
    and (select role from public.profiles where id = '18100000-0000-4000-8000-000000000001') = 'rider',
    'rejestracja z linku tworzy konto osoby i instruktora z nazwa z formularza');
end $$;

rollback;

\echo '=== Ponowne zaproszenie dawnego instruktora: ten sam instruktor wraca ==='

begin;

do $$
declare
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
  v_joanna bigint := (select id from public.instructors where account_id = '99999999-9999-9999-9999-999999999999'
                        and detached_at is null);
  v_state text;
begin
  -- Joanna przestaje uczyc (jadro „Przestań uczyć”), wlasciciel zaprasza ja ponownie.
  perform private.detach_account_from_instructor('99999999-9999-9999-9999-999999999999');
  perform pg_temp.expect(pg_temp.invite('back', v_owner, 'joanna.wrona@example.com') is null,
    'odlaczona instruktorka nie jest aktywna - adres da sie zaprosic');
  v_state := pg_temp.accept_as('99999999-9999-9999-9999-999999999999', current_setting('app.t_back'));
  perform pg_temp.expect(v_state is null and current_setting('app.accepted')::bigint = v_joanna,
    'przyjecie przez dawna instruktorke oddaje TEGO SAMEGO instruktora');
  perform pg_temp.expect(
    (select active and detached_at is null from public.instructors where id = v_joanna)
    and (select count(*) from public.instructors where account_id = '99999999-9999-9999-9999-999999999999') = 1,
    'dawny instruktor jest znow aktywny i nie odlaczony; nowy nie powstal');

  -- Zdezaktywowany przez wlasciciela: zaproszenie tez go aktywuje, bez pytania o zmiane osrodka.
  update public.instructors set active = false where id = v_joanna;
  v_state := pg_temp.invite('owner_off', v_owner, 'joanna.wrona@example.com');
  perform pg_temp.expect(v_state is null, 'adres instruktorki zdezaktywowanej przez wlasciciela da sie zaprosic: ' || coalesce(v_state, 'ok'));
  v_state := pg_temp.accept_as('99999999-9999-9999-9999-999999999999', current_setting('app.t_owner_off'));
  perform pg_temp.expect(v_state is null
    and current_setting('app.accepted')::bigint = v_joanna
    and (select active from public.instructors where id = v_joanna),
    'zaproszenie aktywuje instruktora zdezaktywowanego przez wlasciciela, bez potwierdzenia zmiany osrodka: '
      || coalesce(v_state, 'ok'));
end $$;

rollback;

\echo '=== Przyjecie przez konto uczace w innym osrodku: potwierdzenie i powrot do dawnego instruktora ==='

begin;

do $$
declare
  v_rzeka uuid := '22222222-2222-2222-2222-222222222222';
  v_joanna bigint := (select id from public.instructors where account_id = '99999999-9999-9999-9999-999999999999'
                        and detached_at is null);
  v_new bigint;
  v_state text;
begin
  perform pg_temp.invite('move', v_rzeka, 'joanna.wrona@example.com');
  v_state := pg_temp.accept_as('99999999-9999-9999-9999-999999999999', current_setting('app.t_move'));
  perform pg_temp.expect(v_state = 'SB093' and (select active from public.instructors where id = v_joanna),
    'bez potwierdzenia konto uczace gdzie indziej dostaje SB093 i nic sie nie zmienia');
  perform pg_temp.expect(pg_temp.accept_as('99999999-9999-9999-9999-999999999999', current_setting('app.t_move'), true) is null,
    'z potwierdzeniem konto zmienia osrodek');
  v_new := current_setting('app.accepted')::bigint;
  perform pg_temp.expect(
    (select not active and detached_at is not null from public.instructors where id = v_joanna)
    and (select active and stable_id = (select id from public.stables where owner_id = v_rzeka)
           from public.instructors where id = v_new),
    'dawny instruktor odlaczony, nowy aktywny w osrodku zaproszenia');

  -- Powrot do Pod Dębem: ponowne zaproszenie przywraca pierwszego instruktora.
  v_state := pg_temp.invite('home', '11111111-1111-1111-1111-111111111111', 'joanna.wrona@example.com');
  perform pg_temp.expect(v_state is null, 'dawny osrodek zaprasza ponownie: ' || coalesce(v_state, 'ok'));
  v_state := pg_temp.accept_as('99999999-9999-9999-9999-999999999999', current_setting('app.t_home'), true);
  perform pg_temp.expect(v_state is null
    and current_setting('app.accepted')::bigint = v_joanna
    and (select active from public.instructors where id = v_joanna)
    and (select not active and detached_at is not null from public.instructors where id = v_new),
    'powrot do dawnego osrodka aktywuje tego samego instruktora, a ten z drugiego osrodka odlacza');
end $$;

rollback;
