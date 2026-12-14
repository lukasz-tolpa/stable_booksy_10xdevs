-- Zaproszenie instruktora samym adresem e-mail (#181, spec #177, ADR-0008, GLOSSARY „Zaproszenie”, „Instruktor”).
--
-- Zaproszenie nalezy do osrodka i adresu, nie do istniejacego instruktora: do przyjecia instruktora nie ma.
-- Wskazanie instruktora (instructor_id) uzupelnia sie przy przyjeciu - wtedy powstaje instruktor konta z nazwa
-- z profilu (wyzwalacz instructors_name_from_account, #179) albo, gdy konto bylo juz instruktorem tego osrodka
-- (dawny, odlaczony albo zdezaktywowany przez wlasciciela), aktywuje sie TEGO SAMEGO instruktora z jego historia.
--
--   * public.invite_instructor(email) - wystawienie; najwyzej jedno otwarte (nieprzyjete i niewycofane)
--     zaproszenie na adres w osrodku (indeks instructor_invitations_open_email_key, adres po lower(btrim));
--     wystawienie na adres z otwartym zaproszeniem wycofuje poprzednie („Zaproś ponownie” - stary link przestaje
--     dzialac). Odmowy: 42501 nie-wlasciciel, SB104 adres konta, ktore jest aktywnym instruktorem tego osrodka,
--     SB105 adres wlasciciela, 23514 adres pusty albo niepoprawny.
--   * public.revoke_invitation(id) - „Wycofaj” po zaproszeniu; false, gdy osrodek wlasciciela nie ma takiego
--     otwartego zaproszenia (bez wyroczni istnienia).
--   * public.list_instructor_invitations() - teraz z id zaproszenia; zaproszenia samym adresem takze wygasle
--     (sekcja „Zaproszenia oczekujące” oznacza je i pozwala zaprosic ponownie), zaproszenia instruktora (#74)
--     jak dotad: tylko zywe, aktywnego instruktora bez konta.
--   * public.list_instructor_accounts() - dodatkowo adres e-mail konta instruktora (tylko wlasciciel osrodka;
--     jezdziec dostaje 42501 i adresow instruktorow nie widzi nigdzie).
--   * private.accept_instructor_invitation - zaproszenie samym adresem tworzy albo aktywuje instruktora; kontrole
--     tokenu, adresu, waznosci, konta wlasciciela (SB092) i potwierdzenia zmiany osrodka (SB093) bez zmian.
--     Konto, ktorego powiazaniem jest instruktor TEGO osrodka, przyjmuje bez potwierdzenia (to nie zmiana osrodka).
--
-- Stara droga (zaproszenie instruktora bez konta, issue_instructor_invitation / revoke_instructor_invitation) zostaje
-- do #182; jej zaproszenia tez licza sie do „jednego otwartego na adres”.
--
-- Dowod: supabase/tests/instructor_invitation_by_email.sql.

-- ---------------------------------------------------------------------------
-- Tabela: instruktor opcjonalny, jedno otwarte zaproszenie na adres w osrodku
-- ---------------------------------------------------------------------------

alter table public.instructor_invitations alter column instructor_id drop not null;

comment on column public.instructor_invitations.instructor_id is
  'Instruktor zaproszenia: przy zaproszeniu samym adresem (#181) pusty do przyjecia, potem instruktor utworzony albo aktywowany przyjeciem; przy zaproszeniu instruktora (#74, do #182) - ten instruktor.';

-- Przed indeksem: z kilku otwartych zaproszen na ten sam adres w osrodku zostaje najnowsze.
update public.instructor_invitations inv
   set revoked_at = now()
 where inv.accepted_at is null
   and inv.revoked_at is null
   and exists (
     select 1 from public.instructor_invitations newer
     where newer.stable_id = inv.stable_id
       and newer.email = inv.email
       and newer.accepted_at is null
       and newer.revoked_at is null
       and newer.id > inv.id
   );

create unique index instructor_invitations_open_email_key
  on public.instructor_invitations (stable_id, email)
  where accepted_at is null and revoked_at is null;

comment on index public.instructor_invitations_open_email_key is
  'Najwyzej jedno otwarte (nieprzyjete i niewycofane) zaproszenie na adres w osrodku (#181); wystawienie wycofuje poprzednie przed wstawieniem.';

-- ---------------------------------------------------------------------------
-- Wystawienie samym adresem
-- ---------------------------------------------------------------------------

create function public.invite_instructor(p_email text)
returns table (invitation_id bigint, token text, expires_at timestamptz)
language plpgsql
-- SECURITY DEFINER celowo: tabela zaproszen jest zamknieta dla authenticated, a adresy kont (auth.users) czyta
-- tylko baza. Osrodek bierze z sesji (private.owned_stable_id), nigdy z argumentu.
security definer
set search_path = ''
as $$
declare
  v_stable bigint := private.owned_stable_id();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if v_stable is null then
    raise exception 'Zaproszenia wystawia wylacznie wlasciciel osrodka' using errcode = '42501';
  end if;

  -- Rownolegle wystawienia na ten sam adres ida po kolei: drugie wycofa zaproszenie pierwszego, zamiast wpasc
  -- na unikalnosc otwartego zaproszenia.
  perform pg_advisory_xact_lock(hashtextextended('instructor_invitation:' || v_stable || ':' || v_email, 0));

  -- Wlasciciel jest instruktorem swojego osrodka od jego zalozenia - osobny komunikat.
  if exists (
    select 1
    from public.stables s
    join auth.users u on u.id = s.owner_id
    where s.id = v_stable and lower(btrim(u.email)) = v_email
  ) then
    raise exception 'Adres wlasciciela osrodka' using errcode = 'SB105';
  end if;

  if exists (
    select 1
    from public.instructors i
    join auth.users u on u.id = i.account_id
    where i.stable_id = v_stable and i.active and lower(btrim(u.email)) = v_email
  ) then
    raise exception 'Adres aktywnego instruktora osrodka' using errcode = 'SB104';
  end if;

  -- „Zaproś ponownie”: poprzednie otwarte zaproszenie na adres (takze wygasle) przestaje dzialac.
  update public.instructor_invitations as inv
     set revoked_at = now()
   where inv.stable_id = v_stable
     and inv.email = v_email
     and inv.accepted_at is null
     and inv.revoked_at is null;

  return query
  insert into public.instructor_invitations as inv (stable_id, email, token_hash)
  values (v_stable, v_email, sha256(convert_to(v_token, 'UTF8')))
  returning inv.id, v_token, inv.expires_at;
end;
$$;

comment on function public.invite_instructor(text) is
  'Zaproszenie instruktora samym adresem e-mail (#181): wylacznie wlasciciel, do wlasnego osrodka. Wycofuje poprzednie otwarte zaproszenie na ten adres w osrodku. Zwraca id zaproszenia, token (64 znaki hex, jedyny raz) i wygasniecie. Kody: 42501, SB104 (adres aktywnego instruktora osrodka), SB105 (adres wlasciciela), 23514.';

revoke execute on function public.invite_instructor(text) from public, anon;
grant execute on function public.invite_instructor(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Wycofanie po zaproszeniu
-- ---------------------------------------------------------------------------

create function public.revoke_invitation(p_invitation_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stable bigint := private.owned_stable_id();
  v_count int;
begin
  if v_stable is null then
    raise exception 'Zaproszenia wycofuje wylacznie wlasciciel osrodka' using errcode = '42501';
  end if;

  update public.instructor_invitations as inv
     set revoked_at = now()
   where inv.id = p_invitation_id
     and inv.stable_id = v_stable
     and inv.accepted_at is null
     and inv.revoked_at is null;
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

comment on function public.revoke_invitation(bigint) is
  '„Wycofaj” zaproszenie oczekujace (#181): wylacznie wlasciciel, zaproszenie wlasnego osrodka, otwarte (takze wygasle). true - wycofane, false - osrodek nie ma takiego otwartego zaproszenia. Kod: 42501.';

revoke execute on function public.revoke_invitation(bigint) from public, anon;
grant execute on function public.revoke_invitation(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- Stara droga (#74): jedno otwarte zaproszenie na adres obejmuje tez zaproszenia instruktora
-- ---------------------------------------------------------------------------

create or replace function public.issue_instructor_invitation(p_instructor_id bigint, p_email text)
returns table (token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_instructor public.instructors := private.owned_instructor_for_invitation(p_instructor_id);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if not v_instructor.active then
    raise exception 'Instruktor nieaktywny' using errcode = 'SB014';
  end if;

  if v_instructor.account_id is not null then
    raise exception 'Instruktor ma juz konto' using errcode = 'SB015';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('instructor_invitation:' || v_instructor.stable_id || ':' || v_email, 0));

  -- Nowe zaproszenie uniewaznia poprzednie otwarte instruktora i poprzednie otwarte na ten adres w osrodku (#181).
  update public.instructor_invitations as inv
  set revoked_at = now()
  where (inv.instructor_id = v_instructor.id
         or (inv.stable_id = v_instructor.stable_id and inv.email = v_email))
    and inv.accepted_at is null
    and inv.revoked_at is null;

  return query
  insert into public.instructor_invitations as inv (stable_id, instructor_id, email, token_hash)
  values (v_instructor.stable_id, v_instructor.id, v_email, sha256(convert_to(v_token, 'UTF8')))
  returning v_token, inv.expires_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lista zaproszen osrodka
-- ---------------------------------------------------------------------------

-- Nowa kolumna (id) zmienia typ wyniku, wiec funkcja powstaje od nowa (uprawnienia nadajemy ponownie).
drop function public.list_instructor_invitations();

create function public.list_instructor_invitations()
returns table (id bigint, instructor_id bigint, email text, expires_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_stable bigint := private.owned_stable_id();
begin
  if v_stable is null then
    raise exception 'Zaproszenia widzi wylacznie wlasciciel osrodka' using errcode = '42501';
  end if;

  return query
  select inv.id, inv.instructor_id, inv.email, inv.expires_at
  from public.instructor_invitations inv
  left join public.instructors i on i.id = inv.instructor_id
  where inv.stable_id = v_stable
    and inv.accepted_at is null
    and inv.revoked_at is null
    and (
      -- Zaproszenie samym adresem (#181): oczekujace, takze wygasle.
      inv.instructor_id is null
      -- Zaproszenie instruktora (#74): tylko zywe, aktywnego instruktora bez konta.
      or (inv.expires_at > now() and i.active and i.account_id is null)
    )
  order by inv.id;
end;
$$;

comment on function public.list_instructor_invitations() is
  'Otwarte zaproszenia osrodka wlasciciela: samym adresem (#181, instructor_id pusty) - takze wygasle; instruktora (#74) - tylko zywe, aktywnego i bez konta. Bez tokenu i skrotu. Kod: 42501 dla nie-wlasciciela.';

revoke execute on function public.list_instructor_invitations() from public, anon;
grant execute on function public.list_instructor_invitations() to authenticated;

-- ---------------------------------------------------------------------------
-- Konta instruktorow z adresem e-mail (tylko wlasciciel)
-- ---------------------------------------------------------------------------

drop function public.list_instructor_accounts();

create function public.list_instructor_accounts()
returns table (instructor_id bigint, owner boolean, arranges_schedule boolean, email text)
language plpgsql
stable
-- SECURITY DEFINER celowo: kolumny account_id i arranges_schedule sa zamkniete dla authenticated, a adresy kont
-- (auth.users) czyta tylko baza. Adres widzi wylacznie wlasciciel osrodka instruktora.
security definer
set search_path = ''
as $$
declare
  v_stable bigint := private.owned_stable_id();
begin
  if v_stable is null then
    raise exception 'Konta instruktorow widzi wylacznie wlasciciel osrodka' using errcode = '42501';
  end if;

  return query
  select i.id, i.account_id = (select auth.uid()), i.arranges_schedule, u.email::text
  from public.instructors i
  join auth.users u on u.id = i.account_id
  where i.stable_id = v_stable
  order by i.id;
end;
$$;

comment on function public.list_instructor_accounts() is
  'Instruktorzy osrodka wlasciciela, ktorzy maja konto; owner - konto samego wlasciciela, arranges_schedule - uprawnienie do ukladania grafiku, email - adres konta (#181: rozroznia osoby o tej samej nazwie). Bez UUID kont. Kod: 42501 dla nie-wlasciciela.';

revoke execute on function public.list_instructor_accounts() from public, anon;
grant execute on function public.list_instructor_accounts() to authenticated;

-- ---------------------------------------------------------------------------
-- Odczyt po tokenie: zaproszenie samym adresem nie ma instruktora
-- ---------------------------------------------------------------------------

create or replace function public.invitation_by_token(p_token text)
returns table (stable_name text, email text, state text, email_registered boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    v.stable_name,
    v.email,
    v.state,
    case
      when v.state = 'live'
        then exists (select 1 from auth.users u where lower(btrim(u.email)) = v.email)
      else false
    end
  from (
    select
      s.name as stable_name,
      inv.email,
      case
        when inv.accepted_at is not null then 'accepted'
        when inv.revoked_at is not null then 'revoked'
        when inv.expires_at <= now() then 'expired'
        -- Stany instruktora tylko dla zaproszenia instruktora (#74); zaproszenie samym adresem (#181) go nie ma.
        when inv.instructor_id is not null and not i.active then 'inactive'
        when inv.instructor_id is not null and i.account_id is not null then 'has_account'
        else 'live'
      end as state
    from public.instructor_invitations inv
    left join public.instructors i on i.id = inv.instructor_id
    join public.stables s on s.id = inv.stable_id
    where inv.token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) v;
$$;

-- ---------------------------------------------------------------------------
-- Przyjecie: tworzy instruktora albo aktywuje dawnego
-- ---------------------------------------------------------------------------

create or replace function private.accept_instructor_invitation(
  p_account_id uuid,
  p_email text,
  p_token text,
  p_confirmed boolean default false
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.instructor_invitations;
  v_instructor public.instructors;
  v_role text;
  v_previous public.instructors;
  v_id bigint;
begin
  -- Blokada wiersza zaproszenia: dwa rownolegle przyjecia jednego linku - drugie zobaczy zaproszenie
  -- przyjete (SB019).
  select * into v_invitation
  from public.instructor_invitations inv
  where inv.token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8'))
  for update;

  if v_invitation.id is null then
    raise exception 'Nieznany token zaproszenia' using errcode = 'SB016';
  end if;
  if v_invitation.accepted_at is not null then
    raise exception 'Zaproszenie juz wykorzystane' using errcode = 'SB019';
  end if;
  if v_invitation.revoked_at is not null then
    raise exception 'Zaproszenie wycofane' using errcode = 'SB018';
  end if;
  if v_invitation.expires_at <= now() then
    raise exception 'Zaproszenie wygaslo' using errcode = 'SB017';
  end if;
  if lower(btrim(coalesce(p_email, ''))) <> v_invitation.email then
    raise exception 'Adres konta inny niz adres zaproszenia' using errcode = 'SB020';
  end if;

  -- Zaproszenie instruktora (#74, do #182): ten instruktor musi byc aktywny i bez konta.
  if v_invitation.instructor_id is not null then
    select * into v_instructor
    from public.instructors i
    where i.id = v_invitation.instructor_id
    for update;

    if not v_instructor.active then
      raise exception 'Instruktor nieaktywny' using errcode = 'SB021';
    end if;
    if v_instructor.account_id is not null then
      raise exception 'Instruktor ma juz konto' using errcode = 'SB022';
    end if;
  end if;

  -- Blokada wiersza konta: dwa rownolegle przyjecia ROZNYCH linkow przez jedno konto ida po kolei, wiec
  -- drugie widzi powiazanie zalozone przez pierwsze, zamiast wpasc na unikalnosc powiazania konta.
  select p.role into v_role
  from public.profiles p
  where p.id = p_account_id
  for update;

  if v_role is null then
    raise exception 'Konto bez profilu nie przyjmuje zaproszenia' using errcode = '42501';
  end if;

  if v_role = 'instructor'
     or exists (select 1 from public.stables s where s.owner_id = p_account_id) then
    raise exception 'Konto zalozone do prowadzenia osrodka nie przyjmuje zaproszenia' using errcode = 'SB092';
  end if;

  -- Powiazanie konta (instruktor bez detached_at, #180): aktywny albo zdezaktywowany przez wlasciciela.
  select i.* into v_previous
  from public.instructors i
  where i.account_id = p_account_id
    and i.detached_at is null
  for update;

  -- Powiazanie w osrodku zaproszenia samym adresem to nie zmiana osrodka: przyjecie aktywuje tego instruktora.
  if v_previous.id is not null
     and not (v_invitation.instructor_id is null and v_previous.stable_id = v_invitation.stable_id) then
    if not coalesce(p_confirmed, false) then
      raise exception 'Konto jest juz powiazane z innym instruktorem' using errcode = 'SB093';
    end if;
    -- Najpierw odlaczenie (dezaktywacja dawnego instruktora, #180) - tym samym rdzeniem co „Przestań uczyć”.
    perform private.detach_account_from_instructor(p_account_id);
  end if;

  if v_invitation.instructor_id is not null then
    update public.instructors set account_id = p_account_id where id = v_instructor.id;
    v_id := v_instructor.id;
  else
    -- Konto bylo juz instruktorem tego osrodka: wraca TEN SAM instruktor, z historia. Najpierw powiazanie
    -- (zdezaktywowany przez wlasciciela), potem ostatnio odlaczony.
    select i.id into v_id
    from public.instructors i
    where i.account_id = p_account_id
      and i.stable_id = v_invitation.stable_id
    order by i.detached_at desc nulls first, i.id desc
    limit 1
    for update;

    if v_id is not null then
      -- Jeden UPDATE: aktywacja i zdjecie odlaczenia razem przechodza przez instructors_activation_by_account
      -- (SB103 dotyczy tylko aktywacji przez wlasciciela, po ktorej instruktor zostaje odlaczony).
      update public.instructors
         set active = true,
             detached_at = null
       where id = v_id
         and not (active and detached_at is null);
    else
      -- Nowy instruktor konta; nazwe wpisuje wyzwalacz instructors_name_from_account z profilu (#179, SB101).
      insert into public.instructors (stable_id, name, account_id)
      values (v_invitation.stable_id, '', p_account_id)
      returning id into v_id;
    end if;
  end if;

  update public.instructor_invitations
     set accepted_at = now(),
         instructor_id = v_id
   where id = v_invitation.id;

  return v_id;
end;
$$;

comment on function private.accept_instructor_invitation(uuid, text, text, boolean) is
  'Przyjecie zaproszenia instruktora (#75, #171, #172, #181). Zaproszenie samym adresem tworzy instruktora konta (nazwa z profilu) albo aktywuje tego samego instruktora, ktorym konto juz bylo w tym osrodku; zaproszenie instruktora (#74) wiaze z nim konto. Konto powiazane z instruktorem innego osrodka przechodzi tylko z p_confirmed (odlaczenie i przyjecie w jednej transakcji). Wolana z handle_new_user (rejestracja z linku) i z public.accept_instructor_invitation (sesja). Kody: SB016-SB022, SB092, SB093, SB101.';
