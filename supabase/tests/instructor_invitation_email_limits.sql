-- Dowod limitow wysylki e-maili z zaproszeniami (#187, spec #184, GLOSSARY „Zaproszenie”).
--
-- Gwarancje w bazie, nie w aplikacji - public.reserve_invitation_email(id) daje prawo do wysylki (true) albo odmawia:
--   * 1 e-mail na adres na 5 minut, lacznie dla wszystkich osrodkow,
--   * 20 e-maili na osrodek w ostatnich 24 godzinach,
--   * licza sie rezerwacje, takze gdy e-mail nie wyszedl; wycofanie, usuniecie zaproszenia, konta ani osrodka nie
--     zwalnia limitu adresu,
--   * najwyzej raz na zaproszenie, tylko otwarte zaproszenie wlasnego osrodka, tylko wlasciciel (42501),
--   * rejestru prob nie czyta ani nie zmienia nikt poza funkcja; nie ma w nim adresow, tylko skroty, a wpisy starsze
--     niz 24 godziny kasuje kolejna rezerwacja dowolnego osrodka.
--
-- Uplyw czasu: postarzamy wpisy rejestru jako postgres. Wspolbieznosc: concurrent_invitation_email_limits.sh.
-- Konta z seeda: wlasciciele 1111... (Pod Dębem) i 2222... (Nad Rzeką), Joanna Wrona 9999... (instruktorka), Anna
-- Kowalska 3333... (jezdziec). Konto tymczasowe 1870... i wszystkie zmiany powstaja w transakcjach z ROLLBACK.
--
-- Uzycie:  npm run test:db
--          docker exec -i supabase_db_<project_id> psql -U postgres -d postgres -q < supabase/tests/instructor_invitation_email_limits.sql

\set ON_ERROR_STOP on

create function pg_temp.back_to_postgres() returns void
language plpgsql
as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

create function pg_temp.act_as(p_account uuid) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_account, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

-- Zaproszenie z sesji wlasciciela; zwraca jego id.
create function pg_temp.invite(p_owner uuid, p_email text) returns bigint
language plpgsql
as $$
declare
  v_id bigint;
begin
  perform pg_temp.act_as(p_owner);
  select invitation_id into strict v_id from public.invite_instructor(p_email);
  perform pg_temp.back_to_postgres();
  return v_id;
end;
$$;

-- Rezerwacja z sesji konta: 'true' / 'false' albo SQLSTATE odmowy.
create function pg_temp.reserve(p_account uuid, p_invitation bigint) returns text
language plpgsql
as $$
declare
  v_result text;
begin
  perform pg_temp.act_as(p_account);
  begin
    v_result := public.reserve_invitation_email(p_invitation)::text;
  exception when others then
    get stacked diagnostics v_result = returned_sqlstate;
  end;
  perform pg_temp.back_to_postgres();
  return v_result;
end;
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

\echo '=== Limit adresu: 1 e-mail na 5 minut, lacznie dla wszystkich osrodkow ==='

begin;
delete from public.invitation_email_attempts;

do $$
declare
  v_debem uuid := '11111111-1111-1111-1111-111111111111';
  v_rzeka uuid := '22222222-2222-2222-2222-222222222222';
  v_first bigint := pg_temp.invite(v_debem, 'limit.adresu@example.com');
  v_again bigint;
  v_other bigint;
begin
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_first) = 'true', 'pierwszy e-mail na adres ma prawo wyjsc');
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_first) = 'false', 'to samo zaproszenie nie wysle drugiego e-maila');

  v_again := pg_temp.invite(v_debem, 'limit.adresu@example.com');
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_again) = 'false', '„Zaproś ponownie” nie zeruje limitu adresu');

  perform pg_temp.act_as(v_debem);
  perform public.revoke_invitation(v_again);
  perform pg_temp.back_to_postgres();
  v_again := pg_temp.invite(v_debem, 'limit.adresu@example.com');
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_again) = 'false', '„Wycofaj” nie zeruje limitu adresu');

  v_other := pg_temp.invite(v_rzeka, ' Limit.Adresu@Example.com ');
  perform pg_temp.expect(pg_temp.reserve(v_rzeka, v_other) = 'false', 'limit adresu obowiazuje takze inny osrodek');

  v_other := pg_temp.invite(v_rzeka, 'inny.adres@example.com');
  perform pg_temp.expect(pg_temp.reserve(v_rzeka, v_other) = 'true', 'inny adres ma wlasny limit');

  -- Sekunde przed uplywem 5 minut i dokladnie po nich.
  update public.invitation_email_attempts set attempted_at = now() - interval '4 minutes 59 seconds';
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_again) = 'false', 'przed uplywem 5 minut adres nadal jest zajety');
  update public.invitation_email_attempts set attempted_at = now() - interval '5 minutes';
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_again) = 'true',
    'po 5 minutach na adres znow mozna wyslac; odmowa nie zuzyla prawa zaproszenia');
end $$;

rollback;

\echo '=== Usuniecie zaproszenia, konta i osrodka nie zwalnia limitu adresu ==='

begin;
delete from public.invitation_email_attempts;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '18700000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
        'znikajacy.osrodek@example.com', '{"role":"instructor","full_name":"Znikajacy Wlasciciel"}', now(), now());

do $$
declare
  v_owner uuid := '18700000-0000-4000-8000-000000000001';
  v_debem uuid := '11111111-1111-1111-1111-111111111111';
  v_id bigint;
begin
  perform pg_temp.act_as(v_owner);
  perform public.create_stable('Znikajacy Osrodek', 'Tarnów');
  perform pg_temp.back_to_postgres();
  v_id := pg_temp.invite(v_owner, 'po.usunieciu@example.com');
  perform pg_temp.expect(pg_temp.reserve(v_owner, v_id) = 'true', 'osrodek tymczasowy wysyla na adres');

  delete from public.instructor_invitations where id = v_id;
  v_id := pg_temp.invite(v_owner, 'po.usunieciu@example.com');
  perform pg_temp.expect(pg_temp.reserve(v_owner, v_id) = 'false', 'usuniecie zaproszenia nie zeruje limitu adresu');

  delete from auth.users where id = v_owner;
  perform pg_temp.expect(not exists (select 1 from public.stables where name = 'Znikajacy Osrodek'),
    'usuniecie konta wlasciciela usunelo osrodek');
  v_id := pg_temp.invite(v_debem, 'po.usunieciu@example.com');
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_id) = 'false', 'usuniecie konta i osrodka nie zeruje limitu adresu');
end $$;

rollback;

\echo '=== Limit osrodka: 20 e-maili w ostatnich 24 godzinach; sprzatanie rejestru ==='

begin;
delete from public.invitation_email_attempts;

do $$
declare
  v_debem uuid := '11111111-1111-1111-1111-111111111111';
  v_rzeka uuid := '22222222-2222-2222-2222-222222222222';
  v_stable bigint := (select id from public.stables where owner_id = '11111111-1111-1111-1111-111111111111');
  v_granted int := 0;
  v_id bigint;
begin
  for i in 1..20 loop
    v_id := pg_temp.invite(v_debem, format('seria.%s@example.com', i));
    if pg_temp.reserve(v_debem, v_id) = 'true' then
      v_granted := v_granted + 1;
    end if;
    -- Co drugie zaproszenie wycofane: proba i tak sie liczy.
    if i % 2 = 0 then
      perform pg_temp.act_as(v_debem);
      perform public.revoke_invitation(v_id);
      perform pg_temp.back_to_postgres();
    end if;
  end loop;
  perform pg_temp.expect(v_granted = 20, 'osrodek wysyla 20 e-maili');

  v_id := pg_temp.invite(v_debem, 'seria.21@example.com');
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_id) = 'false', 'dwudziesty pierwszy e-mail nie wychodzi');
  perform pg_temp.expect(
    pg_temp.reserve(v_rzeka, pg_temp.invite(v_rzeka, 'seria.21@example.com')) = 'true',
    'limit osrodka nie dotyczy innego osrodka, a odmowa nie zajela adresu');

  -- Okno jest kroczace: najstarsza proba zwalnia miejsce dokladnie po 24 godzinach.
  update public.invitation_email_attempts set attempted_at = now() - interval '23 hours 59 minutes 59 seconds'
   where stable_id = v_stable;
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_id) = 'false', 'przed uplywem 24 godzin limit osrodka trwa');
  update public.invitation_email_attempts set attempted_at = now() - interval '24 hours'
   where id = (select min(id) from public.invitation_email_attempts where stable_id = v_stable);
  v_id := pg_temp.invite(v_debem, 'seria.22@example.com');
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_id) = 'true', 'proba sprzed 24 godzin zwalnia jedno miejsce');
  v_id := pg_temp.invite(v_debem, 'seria.23@example.com');
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_id) = 'false', 'i tylko jedno');

  -- Sprzatanie: wpisy jednego osrodka kasuje rezerwacja innego, takze odmowna.
  update public.invitation_email_attempts set attempted_at = now() - interval '24 hours' where stable_id = v_stable;
  perform pg_temp.expect(
    pg_temp.reserve(v_rzeka, pg_temp.invite(v_rzeka, 'seria.21@example.com')) = 'false', 'rezerwacja odmowna drugiego osrodka');
  perform pg_temp.expect(
    not exists (select 1 from public.invitation_email_attempts where attempted_at <= now() - interval '24 hours')
    and (select count(*) from public.invitation_email_attempts) = 1,
    'kolejna rezerwacja kasuje z rejestru wpisy starsze niz 24 godziny, a nowszych nie rusza');
end $$;

rollback;

\echo '=== Kto i co rezerwuje; rejestr zamkniety ==='

begin;
delete from public.invitation_email_attempts;

do $$
declare
  v_debem uuid := '11111111-1111-1111-1111-111111111111';
  v_rzeka uuid := '22222222-2222-2222-2222-222222222222';
  v_id bigint := pg_temp.invite(v_debem, 'kto.rezerwuje@example.com');
  v_closed bigint;
  v_statement text;
begin
  perform pg_temp.expect(pg_temp.reserve(v_rzeka, v_id) = 'false', 'wlasciciel innego osrodka nie rezerwuje cudzego zaproszenia');
  perform pg_temp.expect(pg_temp.reserve('99999999-9999-9999-9999-999999999999', v_id) = '42501',
    'instruktorka nie-wlascicielka nie rezerwuje (42501)');
  perform pg_temp.expect(pg_temp.reserve('33333333-3333-3333-3333-333333333333', v_id) = '42501',
    'jezdziec nie rezerwuje (42501)');
  set local role anon;
  begin
    perform public.reserve_invitation_email(v_id);
    raise exception 'FAIL: anonim zarezerwowal wysylke';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Zaproszenie zamkniete albo wygasle: link juz nie dziala, wiec e-mail nie ma po co wychodzic.
  v_closed := pg_temp.invite(v_debem, 'zamkniete@example.com');
  update public.instructor_invitations set revoked_at = now() where id = v_closed;
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_closed) = 'false', 'zaproszenie wycofane nie wysle e-maila');
  v_closed := pg_temp.invite(v_debem, 'wygasle@example.com');
  update public.instructor_invitations
     set created_at = now() - interval '8 days', expires_at = now() - interval '1 day' where id = v_closed;
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_closed) = 'false', 'zaproszenie wygasle nie wysle e-maila');

  perform pg_temp.expect(not exists (select 1 from public.invitation_email_attempts), 'odmowy nie zuzywaja limitu');
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_id) = 'true', 'wlasciciel rezerwuje wysylke swojego zaproszenia');

  -- Raz na zaproszenie takze po tym, jak rejestr zapomni probe.
  delete from public.invitation_email_attempts;
  perform pg_temp.expect(pg_temp.reserve(v_debem, v_id) = 'false', 'raz na zaproszenie takze po sprzataniu rejestru');

  perform pg_temp.expect(pg_temp.reserve(v_debem, pg_temp.invite(v_debem, 'skrot@example.com')) = 'true', 'rezerwacja do odczytu rejestru');
  perform pg_temp.expect((select to_jsonb(a)::text not like '%skrot%' from public.invitation_email_attempts a),
    'rejestr trzyma skrot adresu, nie adres');

  foreach v_statement in array array[
    'select count(*) from public.invitation_email_attempts',
    'insert into public.invitation_email_attempts (stable_id, email_hash) values (1, ''\x00'')',
    'update public.invitation_email_attempts set attempted_at = now() - interval ''1 day''',
    'delete from public.invitation_email_attempts',
    'truncate public.invitation_email_attempts',
    'update public.instructor_invitations set email_reserved_at = null'
  ] loop
    perform pg_temp.act_as(v_debem);
    begin
      execute v_statement;
      raise exception 'FAIL: wlasciciel wykonal: %', v_statement;
    exception when insufficient_privilege then null;
    end;
    perform pg_temp.back_to_postgres();
  end loop;
  raise notice 'PASS: wlasciciel nie czyta, nie zmienia ani nie usuwa rejestru prob (42501)';
end $$;

rollback;
