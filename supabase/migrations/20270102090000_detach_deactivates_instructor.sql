-- Odlaczenie konta dezaktywuje instruktora (#180, spec #177, ADR-0008, GLOSSARY „Instruktor”, „Konto”).
--
-- Instruktor zostaje na stale przypisany do konta osoby (instructors.account_id sie nie zmienia): pamieta, kim byl,
-- zostaje w ulozonych dniach i przy dawnych zapisach. „Przestań uczyć w tym ośrodku” i potwierdzona zmiana
-- osrodka (jadro private.detach_account_from_instructor) nie zeruja juz account_id - dezaktywuja instruktora
-- i oznaczaja go jako odlaczonego (detached_at). Uprawnienie do ukladania grafiku i powiadomienia „Uczę” znikaja
-- przy tym przez te same wyzwalacze co przy dezaktywacji przez wlasciciela (instructors_lost_standing_*), bo
-- obie drogi sa teraz dezaktywacja; aktywacja niczego nie przywraca.
--
-- Powiazanie konta z instruktorem = instruktor konta, od ktorego konto sie nie odlaczylo (detached_at is null):
-- aktywny albo zdezaktywowany przez wlasciciela. Konto ma najwyzej jedno powiazanie (unikalny indeks czesciowy
-- instructors_account_link_key zastepuje instructors_account_id_key), a aktywny instruktor nigdy nie jest
-- odlaczony (CHECK instructors_detached_inactive_check) - wiec konto ma najwyzej jednego aktywnego instruktora,
-- takze przy wspolbieznych zapisach. public.my_instructor() oddaje to powiazanie (zero albo jeden wiersz), wiec
-- stan konta i przestrzenie w aplikacji sie nie zmieniaja; odlaczony instruktor nie daje kontu „Uczę”.
--
-- Aktywacja przez wlasciciela (UPDATE active, jak dotad) jest odmawiana:
--   SB102 - konto instruktora uczy juz w innym osrodku (ma aktywnego instruktora gdzie indziej),
--   SB103 - osoba odlaczyla konto od tego instruktora; do uczenia wraca sie tylko z nowego zaproszenia (#181).
-- Przywrocenie odlaczonego instruktora z ponownego zaproszenia (#181) zdejmie detached_at w tym samym UPDATE co
-- aktywacje - wyzwalacz przepuszcza aktywacje, po ktorej instruktor nie jest odlaczony.
--
-- Dowody: supabase/tests/instructor_detach.sql, supabase/tests/instructor_change_of_stable.sql,
-- supabase/tests/concurrent_invitation_acceptance.sh.

alter table public.instructors add column detached_at timestamptz;

comment on column public.instructors.detached_at is
  'Kiedy osoba odlaczyla konto od instruktora („Przestań uczyć”, zmiana osrodka; #180). Instruktor zostaje przypisany do konta (account_id), ale nie jest jego powiazaniem: jest nieaktywny i wlasciciel go nie aktywuje (SB103). NULL - powiazanie konta (aktywny albo zdezaktywowany przez wlasciciela) albo instruktor bez konta.';

-- Bez warunku na account_id: usuniecie konta osoby zeruje je (FK on delete set null) takze u dawnych instruktorow.
alter table public.instructors
  add constraint instructors_detached_inactive_check
  check (detached_at is null or not active);

alter table public.instructors drop constraint instructors_account_id_key;

create unique index instructors_account_link_key on public.instructors (account_id) where detached_at is null;

comment on index public.instructors_account_link_key is
  'Konto ma najwyzej jedno powiazanie z instruktorem (#180): dawni, odlaczeni instruktorzy zostaja przy koncie. Z CHECK instructors_detached_inactive_check: najwyzej jeden aktywny instruktor konta.';

comment on column public.instructors.account_id is
  'Konto osoby, do ktorej instruktor nalezy - na stale (#180, ADR-0008); powiazaniem konta jest tylko instruktor bez detached_at. Zamkniete dla anon i authenticated (odczyt i zapis).';

-- Jadro odlaczenia: dezaktywacja zamiast zdjecia konta.
create or replace function private.detach_account_from_instructor(p_account uuid)
returns table (instructor_name text, stable_name text)
language plpgsql
set search_path = ''
as $$
declare
  v_instructor public.instructors;
  v_stable public.stables;
begin
  select i.* into v_instructor
  from public.instructors i
  where i.account_id = p_account
    and i.detached_at is null
  for update;

  if v_instructor.id is null then
    raise exception 'Konto nie jest powiazane z instruktorem' using errcode = 'SB095';
  end if;

  select s.* into v_stable from public.stables s where s.id = v_instructor.stable_id;

  if v_stable.owner_id = p_account then
    raise exception 'Konta nie da sie odlaczyc od wlasciciela osrodka' using errcode = 'SB096';
  end if;

  -- Dezaktywacja: wyzwalacze zdejmuja uprawnienie do ukladania grafiku, kasuja powiadomienia „Uczę” i wycofuja
  -- otwarte zaproszenie instruktora - w tej samej transakcji. Instruktor zdezaktywowany juz przez wlasciciela
  -- stracil to wczesniej; tu zostaje tylko oznaczony jako odlaczony.
  update public.instructors
     set active = false,
         detached_at = now()
   where id = v_instructor.id;

  return query select v_instructor.name, v_stable.name;
end;
$$;

comment on function private.detach_account_from_instructor(uuid) is
  'Odlacza konto od jego instruktora (#173, #180): dezaktywuje go i oznacza detached_at; instruktor zostaje przypisany do konta, w ulozonych dniach i przy dawnych zapisach. Wyzwalacze dezaktywacji zdejmuja uprawnienie do ukladania grafiku i kasuja powiadomienia „Uczę”. SB095 konto bez powiazania, SB096 wlasciciel osrodka. Uzywaja jej public.detach_my_instructor() i potwierdzona zmiana osrodka w private.accept_instructor_invitation (#172).';

comment on function public.detach_my_instructor() is
  '„Przestań uczyć w tym ośrodku” (#173, #180): dezaktywuje instruktora powiazanego z kontem z sesji (takze juz nieaktywnego) i odlacza od niego konto; oddaje nazwe instruktora i osrodka. SB095 konto bez powiazania, SB096 wlasciciel osrodka, 42501 bez sesji.';

-- Przyjecie zaproszenia: powiazaniem konta jest tylko instruktor bez detached_at - dawni, odlaczeni instruktorzy
-- innych osrodkow nie wymagaja potwierdzenia zmiany osrodka. Reszta bez zmian (20261227091000).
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
  v_previous bigint;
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

  -- Zmiana osrodka (#172): konto powiazane z innym instruktorem - aktywnym albo zdezaktywowanym przez
  -- wlasciciela - przechodzi do nowego tylko z potwierdzeniem. Odlaczeni instruktorzy powiazaniem nie sa.
  select i.id into v_previous
  from public.instructors i
  where i.account_id = p_account_id
    and i.detached_at is null
  for update;

  if v_previous is not null then
    if not coalesce(p_confirmed, false) then
      raise exception 'Konto jest juz powiazane z innym instruktorem' using errcode = 'SB093';
    end if;
    -- Najpierw odlaczenie (dezaktywacja dawnego instruktora, #180) - tym samym rdzeniem co „Przestań uczyć”.
    perform private.detach_account_from_instructor(p_account_id);
  end if;

  update public.instructors set account_id = p_account_id where id = v_instructor.id;
  update public.instructor_invitations set accepted_at = now() where id = v_invitation.id;

  return v_instructor.id;
end;
$$;

-- Aktywacja przez wlasciciela: odmowa dla konta uczacego gdzie indziej (SB102) i dla odlaczonego instruktora
-- (SB103). SECURITY DEFINER celowo: account_id i detached_at sa zamkniete dla authenticated, a aktywnego
-- instruktora konta trzeba szukac takze w cudzym osrodku.
create function private.enforce_activation_by_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.instructors i
    where i.account_id = new.account_id
      and i.id <> new.id
      and i.active
  ) then
    raise exception 'Osoba uczy juz w innym osrodku' using errcode = 'SB102';
  end if;

  if new.detached_at is not null then
    raise exception 'Osoba przestala uczyc w tym osrodku' using errcode = 'SB103';
  end if;

  return new;
end;
$$;

comment on function private.enforce_activation_by_account() is
  'Aktywacja instruktora (#180): SB102 - jego konto ma aktywnego instruktora w innym osrodku, SB103 - osoba odlaczyla od niego konto (wraca sie tylko z nowego zaproszenia). Ostateczna gwarancja jednego aktywnego instruktora konta: instructors_account_link_key i instructors_detached_inactive_check.';

revoke execute on function private.enforce_activation_by_account() from public, anon, authenticated;

create trigger instructors_activation_by_account
before update of active on public.instructors
for each row
when (not old.active and new.active and new.account_id is not null)
execute function private.enforce_activation_by_account();

-- Powiazanie konta to instruktor bez detached_at (zero albo jeden wiersz). Reszta bez zmian (20261222090000).
create or replace function public.my_instructor()
returns table (id bigint, name text, active boolean, stable_name text, stable_owner_id uuid, arranges_schedule boolean)
language sql
stable
-- SECURITY DEFINER celowo: kolumny account_id i arranges_schedule sa zamkniete dla authenticated.
security definer
set search_path = ''
as $$
  -- Nazwa osrodka takze dla nieaktywnego (zdanie na Starcie, #170). Wlasciciel osrodka tylko dla aktywnego.
  -- Odlaczeni instruktorzy (#180) nie sa powiazaniem: konto, ktore przestalo uczyc, ma tylko „Jeżdżę”.
  select
    i.id,
    i.name,
    i.active,
    s.name,
    case when i.active then s.owner_id end,
    i.arranges_schedule
  from public.instructors i
  join public.stables s on s.id = i.stable_id
  where i.account_id = (select auth.uid())
    and i.detached_at is null;
$$;

comment on function public.my_instructor() is
  'Instruktor powiazany z zalogowanym kontem (zero albo jeden wiersz; bez odlaczonych, #180), takze zdezaktywowany przez wlasciciela - z nazwa osrodka (#170); wlasciciel osrodka tylko dla aktywnego; arranges_schedule - uprawnienie do ukladania grafiku.';

-- Konto nie zapisuje sie na slot instruktora, z ktorym jest powiazane (SB087) - odlaczony instruktor (#180) nie
-- jest powiazaniem, tak jak dotad instruktor po odlaczeniu nie mial konta.
create or replace function public.enforce_booking_not_on_own_slot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Bez warunku na i.active: zakaz dotyczy kazdego powiazania, takze z instruktorem zdezaktywowanym przez
  -- wlasciciela (private.current_instructor_id() widzi tylko aktywnego - dlatego odczyt wprost).
  if exists (
    select 1
    from public.instructors i
    where i.id = new.instructor_id
      and i.account_id = new.rider_id
      and i.detached_at is null
  ) then
    raise exception 'Konto nie zapisuje sie na slot instruktora, z ktorym jest powiazane' using errcode = 'SB087';
  end if;

  return new;
end;
$$;
