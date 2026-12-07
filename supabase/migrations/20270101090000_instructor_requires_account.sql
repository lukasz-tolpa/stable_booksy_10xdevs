-- Koniec z instruktorem bez konta (#182, spec #177, ADR-0008, GLOSSARY „Instruktor”, „Zaproszenie”).
--
-- Instruktor zawsze ma konto: powstaje tylko z przyjecia zaproszenia (private.accept_instructor_invitation) albo
-- z zalozenia osrodka (public.create_stable). Znika cala droga „najpierw nazwa, potem konto”:
--   * INSERT do instructors z aplikacji (polityka instructors_insert_own_stable i uprawnienie do kolumn),
--   * zaproszenie istniejacego instruktora: issue_instructor_invitation, revoke_instructor_invitation,
--     owned_instructor_for_invitation, wycofanie zaproszenia przy dezaktywacji, indeks jednego otwartego na
--     instruktora; kody SB014, SB015, SB021, SB022 i stany 'inactive' / 'has_account',
--   * odmowa SB023 w set_schedule_permission: aktywny instruktor zawsze ma konto.
--
-- Gwarancja bazy (takze dla postgres), dowod supabase/tests/instructor_requires_account.sql:
--   * SB108 - instruktor nie powstaje bez konta i nie traci konta, ktore istnieje
--     (wyzwalacz instructors_requires_account),
--   * CHECK instructors_account_check - bez konta zostaje tylko instruktor odlaczony, czyli nieaktywny.
--
-- Usuniecie konta osoby. Zwykle NOT NULL wymagaloby przy usunieciu konta odmowy (RESTRICT) albo skasowania
-- instruktora (CASCADE) razem z dniami i zapisami osrodka. Usuniecia konta nigdy sie nie odmawia (GLOSSARY, polityka
-- prywatnosci), a zapisy zostaja w historii osrodka bez powiazania z osoba (ADR-0001), dlatego klucz obcy zostaje
-- ON DELETE SET NULL, a wyzwalacz profiles_detach_instructors najpierw odlacza konto tak jak „Przestań uczyć”:
-- instruktor jest nieaktywny, zostaje w ulozonych dniach i przy dawnych zapisach i nikt go juz nie aktywuje (SB103).
-- To jedyny instruktor z pustym account_id. Nowe konto tej samej osoby jest z zaproszenia nowym instruktorem.
--
-- public.invitation_by_token dostaje own_stable: zalogowane konto jest juz powiazane z instruktorem TEGO osrodka
-- (np. zdezaktywowanym przez wlasciciela), wiec przyjecie nie jest zmiana osrodka.
--
-- Migracja zaklada brak instruktorow bez konta (spec #177: dane demo budujemy od nowa) - inaczej CHECK ja przerwie.

-- ---------------------------------------------------------------------------
-- 1. Instruktora nie dodaje sie z aplikacji
-- ---------------------------------------------------------------------------

drop policy instructors_insert_own_stable on public.instructors;
revoke insert on public.instructors from anon, authenticated;
revoke insert (stable_id, name) on public.instructors from anon, authenticated;

comment on table public.instructors is
  'Instruktor prowadzacy jazdy w osrodku. Zawsze ma konto (ADR-0008), nazwa pochodzi z konta; powstaje z przyjecia zaproszenia albo zalozenia osrodka; dezaktywowany, nigdy usuwany.';

-- ---------------------------------------------------------------------------
-- 2. Usuniecie konta odlacza jego instruktorow
-- ---------------------------------------------------------------------------

create function private.detach_instructors_of_deleted_profile()
returns trigger
language plpgsql
-- SECURITY DEFINER celowo: regula ma zadzialac niezaleznie od tego, kto i jaka sciezka usuwa konto.
security definer
set search_path = ''
as $$
begin
  -- Osrodek wlasciciela znika razem z kontem (stables.owner_id ON DELETE CASCADE) - tu przed odpieciem konta od
  -- instruktorow: kolejnosc kluczy obcych nie jest gwarantowana, a wlasciciela nie da sie dezaktywowac (SB012).
  delete from public.stables s where s.owner_id = old.id;

  update public.instructors i
     set active = false,
         detached_at = now()
   where i.account_id = old.id
     and i.detached_at is null;

  -- Konto odpina klucz obcy instructors.account_id (ON DELETE SET NULL).
  return old;
end;
$$;

comment on function private.detach_instructors_of_deleted_profile() is
  'Usuniecie konta osoby (#182, ADR-0001, ADR-0008): jej instruktor staje sie nieaktywny i odlaczony, jak po „Przestań uczyć”; zostaje w ulozonych dniach i przy dawnych zapisach, bez powiazania z kontem (klucz obcy ON DELETE SET NULL). Osrodek wlasciciela znika jak dotad, razem z jego instruktorem.';

revoke execute on function private.detach_instructors_of_deleted_profile() from public, anon, authenticated;

create trigger profiles_detach_instructors
before delete on public.profiles
for each row execute function private.detach_instructors_of_deleted_profile();

-- ---------------------------------------------------------------------------
-- 3. Instruktor zawsze ma konto
-- ---------------------------------------------------------------------------

create function private.enforce_instructor_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- Konto usunieto (klucz obcy ON DELETE SET NULL) - profilu juz nie ma; albo nie bylo go juz wczesniej.
    if old.account_id is null or not exists (select 1 from public.profiles p where p.id = old.account_id) then
      return new;
    end if;
  end if;

  raise exception 'Instruktor zawsze ma konto' using errcode = 'SB108';
end;
$$;

comment on function private.enforce_instructor_account() is
  'SB108 (#182, ADR-0008): instruktor nie powstaje bez konta i nie traci istniejacego konta, takze jako postgres. account_id zeruje tylko usuniecie konta.';

revoke execute on function private.enforce_instructor_account() from public, anon, authenticated;

create trigger instructors_requires_account
before insert or update of account_id on public.instructors
for each row
when (new.account_id is null)
execute function private.enforce_instructor_account();

alter table public.instructors
  add constraint instructors_account_check
  check (account_id is not null or detached_at is not null);

comment on constraint instructors_account_check on public.instructors is
  'Bez konta zostaje tylko instruktor odlaczony - osoba usunela konto (#182). Z instructors_detached_inactive_check: aktywny instruktor zawsze ma konto.';

comment on column public.instructors.account_id is
  'Konto osoby, do ktorej instruktor nalezy - obowiazkowe i na stale (ADR-0008, SB108); powiazaniem konta jest tylko instruktor bez detached_at. NULL wylacznie po usunieciu konta (#182). Zamkniete dla anon i authenticated (odczyt i zapis).';

comment on column public.instructors.detached_at is
  'Kiedy konto odlaczylo sie od instruktora („Przestań uczyć”, zmiana osrodka, usuniecie konta; #180, #182). Instruktor jest nieaktywny i wlasciciel go nie aktywuje (SB103). NULL - powiazanie konta: instruktor aktywny albo zdezaktywowany przez wlasciciela.';

-- Aktywacja instruktora osoby, ktora usunela konto: ta sama odmowa co po „Przestań uczyć” (SB103).
drop trigger instructors_activation_by_account on public.instructors;

create trigger instructors_activation_by_account
before update of active on public.instructors
for each row
when (not old.active and new.active)
execute function private.enforce_activation_by_account();

-- ---------------------------------------------------------------------------
-- 4. Stara droga zaproszenia znika
-- ---------------------------------------------------------------------------

drop function public.issue_instructor_invitation(bigint, text);
drop function public.revoke_instructor_invitation(bigint);
drop function private.owned_instructor_for_invitation(bigint);

drop trigger instructors_deactivation_revokes_invitation on public.instructors;
drop function private.revoke_invitation_on_deactivation();

drop index public.instructor_invitations_open_key;

-- Otwarte zaproszenia instruktorow (#74) przestaja dzialac; nieprzyjete zaproszenie nie wskazuje instruktora.
update public.instructor_invitations
   set revoked_at = now()
 where instructor_id is not null
   and accepted_at is null
   and revoked_at is null;

update public.instructor_invitations
   set instructor_id = null
 where instructor_id is not null
   and accepted_at is null;

alter table public.instructor_invitations
  add constraint instructor_invitations_instructor_when_accepted_check
  check ((instructor_id is not null) = (accepted_at is not null));

comment on constraint instructor_invitations_instructor_when_accepted_check on public.instructor_invitations is
  'Przed przyjeciem zaproszenia instruktora nie ma; przyjete wskazuje instruktora, ktorego utworzylo albo aktywowalo (ADR-0008).';

comment on table public.instructor_invitations is
  'Zaproszenia instruktorow do osrodka, wystawione na adres e-mail (#74, #181). Sam token nie jest przechowywany - tylko skrot sha256. Zywe = nieprzyjete, niewycofane i niewygasle. Dostep wylacznie przez funkcje security definer.';

comment on column public.instructor_invitations.instructor_id is
  'Instruktor utworzony albo aktywowany przyjeciem zaproszenia; pusty do przyjecia.';

-- ---------------------------------------------------------------------------
-- 5. Lista zaproszen: tylko zaproszenia na adres
-- ---------------------------------------------------------------------------

drop function public.list_instructor_invitations();

create function public.list_instructor_invitations()
returns table (id bigint, email text, expires_at timestamptz)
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
  select inv.id, inv.email, inv.expires_at
  from public.instructor_invitations inv
  where inv.stable_id = v_stable
    and inv.accepted_at is null
    and inv.revoked_at is null
  order by inv.id;
end;
$$;

comment on function public.list_instructor_invitations() is
  'Zaproszenia oczekujace osrodka wlasciciela (nieprzyjete i niewycofane, takze wygasle): id, adres, waznosc. Bez tokenu i skrotu. Kod: 42501 dla nie-wlasciciela.';

revoke execute on function public.list_instructor_invitations() from public, anon;
grant execute on function public.list_instructor_invitations() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Odczyt po tokenie: stan samego zaproszenia i to, czy to osrodek konta z sesji
-- ---------------------------------------------------------------------------

drop function public.invitation_by_token(text);

create function public.invitation_by_token(p_token text)
returns table (stable_name text, email text, state text, email_registered boolean, own_stable boolean)
language sql
stable
-- SECURITY DEFINER celowo: tabela zaproszen, adresy kont i instructors.account_id sa zamkniete dla anon
-- i authenticated. Token jest jedynym kluczem odczytu.
security definer
set search_path = ''
as $$
  select
    v.stable_name,
    v.email,
    v.state,
    v.state = 'live'
      and exists (select 1 from auth.users u where lower(btrim(u.email)) = v.email),
    -- Powiazanie konta z sesji (bez odlaczonych, #180); bez sesji auth.uid() jest NULL, wiec false.
    v.state = 'live'
      and exists (
        select 1 from public.instructors i
        where i.account_id = (select auth.uid())
          and i.stable_id = v.stable_id
          and i.detached_at is null
      )
  from (
    select
      inv.stable_id,
      s.name as stable_name,
      inv.email,
      case
        when inv.accepted_at is not null then 'accepted'
        when inv.revoked_at is not null then 'revoked'
        when inv.expires_at <= now() then 'expired'
        else 'live'
      end as state
    from public.instructor_invitations inv
    join public.stables s on s.id = inv.stable_id
    where inv.token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) v;
$$;

comment on function public.invitation_by_token(text) is
  'Zaproszenie po tokenie z linku, takze bez sesji: nazwa osrodka, adres, stan (live, expired, revoked, accepted), email_registered - adres zywego zaproszenia ma juz konto (#171), own_stable - konto z sesji jest juz powiazane z instruktorem tego osrodka, wiec przyjecie nie jest zmiana osrodka (#182). Zero wierszy - nieznany token.';

revoke execute on function public.invitation_by_token(text) from public;
grant execute on function public.invitation_by_token(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Przyjecie: bez galezi zaproszenia instruktora (reszta bez zmian, 20261231090000)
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
  v_role text;
  v_linked_stable bigint;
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
  select i.stable_id into v_linked_stable
  from public.instructors i
  where i.account_id = p_account_id
    and i.detached_at is null
  for update;

  -- Powiazanie w osrodku zaproszenia to nie zmiana osrodka: przyjecie aktywuje tego instruktora.
  if v_linked_stable <> v_invitation.stable_id then
    if not coalesce(p_confirmed, false) then
      raise exception 'Konto jest juz powiazane z innym instruktorem' using errcode = 'SB093';
    end if;
    -- Najpierw odlaczenie (dezaktywacja dawnego instruktora, #180) - tym samym rdzeniem co „Przestań uczyć”.
    perform private.detach_account_from_instructor(p_account_id);
  end if;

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

  update public.instructor_invitations
     set accepted_at = now(),
         instructor_id = v_id
   where id = v_invitation.id;

  return v_id;
end;
$$;

comment on function private.accept_instructor_invitation(uuid, text, text, boolean) is
  'Przyjecie zaproszenia instruktora (#75, #171, #172, #181): tworzy instruktora konta (nazwa z profilu) albo aktywuje tego samego instruktora, ktorym konto juz bylo w tym osrodku. Konto powiazane z instruktorem innego osrodka przechodzi tylko z p_confirmed (odlaczenie i przyjecie w jednej transakcji). Wolana z handle_new_user (rejestracja z linku) i z public.accept_instructor_invitation (sesja). Kody: SB016-SB020, SB092, SB093, SB101.';

comment on function public.accept_instructor_invitation(text, boolean) is
  'Przyjecie zaproszenia instruktora przez zalogowane konto (#171, #172, #181): konto i adres z sesji, wolajacy podaje token i zgode na zmiane osrodka. Zwraca instruktora, ktorego przyjecie utworzylo albo aktywowalo. Kody: 42501, SB016-SB020, SB092, SB093, SB101.';

-- ---------------------------------------------------------------------------
-- 8. Uprawnienie do ukladania grafiku: aktywny instruktor zawsze ma konto, wiec SB023 znika
-- ---------------------------------------------------------------------------

create or replace function public.set_schedule_permission(p_instructor_id bigint, p_granted boolean)
returns void
language plpgsql
-- SECURITY DEFINER celowo: authenticated nie ma zapisu do kolumny arranges_schedule. Osrodek
-- bierze z sesji (private.owned_stable_id), nigdy z argumentu.
security definer
set search_path = ''
as $$
declare
  v_stable bigint := private.owned_stable_id();
  v_instructor public.instructors;
begin
  if v_stable is null then
    raise exception 'Uprawnienie do ukladania grafiku nadaje wylacznie wlasciciel osrodka' using errcode = '42501';
  end if;

  -- Blokada wiersza serializuje nadanie z rownoczesna dezaktywacja tego instruktora.
  select * into v_instructor
  from public.instructors i
  where i.id = p_instructor_id and i.stable_id = v_stable
  for update;

  if v_instructor.id is null then
    raise exception 'Instruktor spoza osrodka' using errcode = 'SB013';
  end if;
  if v_instructor.account_id = (select auth.uid()) then
    raise exception 'Wlasciciel ma wszystkie uprawnienia' using errcode = 'SB025';
  end if;
  if not v_instructor.active then
    raise exception 'Instruktor nieaktywny' using errcode = 'SB024';
  end if;

  update public.instructors
     set arranges_schedule = p_granted
   where id = v_instructor.id;
end;
$$;

comment on function public.set_schedule_permission(bigint, boolean) is
  'Wlasciciel nadaje (true) albo odbiera (false) instruktorowi swojego osrodka uprawnienie do ukladania grafiku. Kody: 42501 nie-wlasciciel, SB013 instruktor spoza osrodka, SB024 nieaktywny, SB025 sam wlasciciel.';
