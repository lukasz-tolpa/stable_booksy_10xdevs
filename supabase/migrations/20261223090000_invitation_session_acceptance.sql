-- #171 Zaproszenie przyjmuje istniejace konto (spec #162, ADR-0007, GLOSSARY „Zaproszenie”, „Konto”)
--
-- Dotad zaproszenie instruktora dalo sie przyjac wylacznie przy zakladaniu konta (trigger handle_new_user,
-- #75). Osoba, ktora konto juz ma, przyjmuje je teraz z sesji:
--
--   * public.accept_instructor_invitation(token) - przyjecie przez zalogowane konto. Konto i jego adres
--     funkcja bierze z sesji (auth.uid(), auth.users); wolajacy podaje wylacznie token. Powtarza kazda obrone
--     przyjecia przy rejestracji (SB016-SB022), bo obie sciezki wolaja te sama funkcje wewnetrzna,
--   * private.accept_instructor_invitation(konto, adres, token, potwierdzenie) - wspolne przyjecie; dochodza
--     dwie odmowy dla samego konta, sprawdzane PO obronach zaproszenia i instruktora,
--   * public.invitation_by_token(token) - odczyt dla strony zaproszenia (dostepny anonimowo) mowi dodatkowo,
--     czy adres ZYWEGO zaproszenia ma juz konto (email_registered): wtedy strona pokazuje logowanie zamiast
--     rejestracji. Poza tym nadal zwraca wylacznie nazwe osrodka, adres zaproszenia i jego stan.
--
-- Nowe kody odmow:
--   SB092  konto zalozone do prowadzenia osrodka (rodzaj `instructor`) albo konto wlasciciela osrodka
--   SB093  konto powiazane juz z innym instruktorem (aktywnym albo zdezaktywowanym); nic sie nie zmienia.
--          Argument p_confirmed jest zaczepem dla #172 (zmiana osrodka po potwierdzeniu) - w tej migracji
--          niczego nie zmienia: odmowa pada z potwierdzeniem i bez niego.
--
-- Dowody: supabase/tests/instructor_invitation_session_acceptance.sql,
-- supabase/tests/concurrent_invitation_acceptance.sh (rownolegle przyjecia),
-- supabase/tests/instructor_invitation_acceptance.sql (rejestracja z linku - bez zmian w zachowaniu).

-- ---------------------------------------------------------------------------
-- Wspolne przyjecie: rejestracja z linku (handle_new_user) i sesja
-- ---------------------------------------------------------------------------

-- Nowy argument zmienia sygnature, wiec funkcja powstaje od nowa. handle_new_user wola ja dalej trzema
-- argumentami (potwierdzenie ma wartosc domyslna) - jego definicji ta migracja nie rusza.
drop function private.accept_instructor_invitation(uuid, text, text);

create function private.accept_instructor_invitation(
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
  -- drugie widzi powiazanie zalozone przez pierwsze, zamiast wpasc na unikalnosc instructors.account_id.
  select p.role into v_role
  from public.profiles p
  where p.id = p_account_id
  for update;

  if v_role is null then
    raise exception 'Konto bez profilu nie przyjmuje zaproszenia' using errcode = '42501';
  end if;

  -- Konto zalozone do prowadzenia osrodka nie laczy sie z instruktorem cudzego osrodka (ADR-0007). Wlasciciela
  -- rozpoznaje sie takze po osrodku: jego powiazanie z wlasnym instruktorem nie jest „innym instruktorem”,
  -- ktorego daloby sie zmienic potwierdzeniem.
  if v_role = 'instructor'
     or exists (select 1 from public.stables s where s.owner_id = p_account_id) then
    raise exception 'Konto zalozone do prowadzenia osrodka nie przyjmuje zaproszenia' using errcode = 'SB092';
  end if;

  -- Konto moze byc powiazane z jednym instruktorem naraz (instructors_account_id_key). Powiazanie z innym
  -- instruktorem - aktywnym albo zdezaktywowanym - to osobna odmowa, zeby aplikacja mogla zapytac o zmiane
  -- osrodka. p_confirmed to miejsce na te zgode: #172 dopisze tu rozlaczenie z dotychczasowym instruktorem,
  -- gdy p_confirmed jest prawda. Do tego czasu potwierdzenie niczego nie zmienia.
  if exists (select 1 from public.instructors i where i.account_id = p_account_id) then
    raise exception 'Konto jest juz powiazane z innym instruktorem' using errcode = 'SB093';
  end if;

  update public.instructors set account_id = p_account_id where id = v_instructor.id;
  update public.instructor_invitations set accepted_at = now() where id = v_invitation.id;

  return v_instructor.id;
end;
$$;

comment on function private.accept_instructor_invitation(uuid, text, text, boolean) is
  'Przyjecie zaproszenia instruktora (#75, #171): wiaze konto z instruktorem i oznacza zaproszenie jako przyjete. Wolana z handle_new_user (rejestracja z linku) i z public.accept_instructor_invitation (sesja). Kody: SB016-SB022, SB092, SB093.';

revoke execute on function private.accept_instructor_invitation(uuid, text, text, boolean)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Przyjecie z sesji
-- ---------------------------------------------------------------------------

create function public.accept_instructor_invitation(p_token text, p_confirmed boolean default false)
returns bigint
language plpgsql
-- SECURITY DEFINER celowo: tabela zaproszen i kolumna instructors.account_id sa zamkniete dla authenticated.
-- Konto i jego adres funkcja bierze z sesji (auth.uid(), auth.users) - wolajacy podaje wylacznie token,
-- wiec nie przyjmie zaproszenia na cudzy adres ani dla cudzego konta.
security definer
set search_path = ''
as $$
declare
  v_account uuid := (select auth.uid());
  v_email text;
begin
  if v_account is null then
    raise exception 'Zaproszenie przyjmuje zalogowane konto' using errcode = '42501';
  end if;

  select u.email into v_email from auth.users u where u.id = v_account;

  return private.accept_instructor_invitation(v_account, v_email, p_token, coalesce(p_confirmed, false));
end;
$$;

comment on function public.accept_instructor_invitation(text, boolean) is
  'Przyjecie zaproszenia instruktora przez zalogowane konto (#171): konto i adres z sesji, wolajacy podaje token. Zwraca instruktora, z ktorym konto zostalo powiazane. Kody: 42501 (brak sesji), SB016-SB022, SB092, SB093. p_confirmed - zgoda na zmiane osrodka (#172), na razie bez skutku.';

revoke execute on function public.accept_instructor_invitation(text, boolean) from public, anon;
grant execute on function public.accept_instructor_invitation(text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Odczyt po tokenie: czy adres zaproszenia ma juz konto
-- ---------------------------------------------------------------------------

-- Nowa kolumna zmienia typ wyniku, wiec funkcja powstaje od nowa (uprawnienia nadajemy ponownie).
drop function public.invitation_by_token(text);

create function public.invitation_by_token(p_token text)
returns table (stable_name text, email text, state text, email_registered boolean)
language sql
stable
-- SECURITY DEFINER celowo: tabela zaproszen jest zamknieta dla anon i authenticated, a auth.users nie czyta
-- nikt z aplikacji. Zwraca tylko to, co strona zaproszenia pokazuje; znajomosc tokenu jest jedynym kluczem.
security definer
set search_path = ''
as $$
  select
    v.stable_name,
    v.email,
    v.state,
    -- Tylko dla zywego zaproszenia: po tym strona rozroznia rejestracje od logowania. Zaproszenie, ktorego
    -- nie da sie juz przyjac, nie mowi o adresie nic ponad to, co mowilo dotad. CASE, zeby auth.users nie
    -- bylo czytane dla pozostalych stanow.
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
        when not i.active then 'inactive'
        when i.account_id is not null then 'has_account'
        else 'live'
      end as state
    from public.instructor_invitations inv
    join public.instructors i on i.id = inv.instructor_id
    join public.stables s on s.id = inv.stable_id
    where inv.token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) v;
$$;

comment on function public.invitation_by_token(text) is
  'Zaproszenie instruktora po tokenie dla strony zaproszenia (#75, #171): nazwa osrodka, adres, stan (live, expired, revoked, accepted, inactive, has_account) i - tylko dla zywego - czy adres ma juz konto (email_registered). Nieznany token - brak wiersza. Dostepna anonimowo.';

revoke execute on function public.invitation_by_token(text) from public;
grant execute on function public.invitation_by_token(text) to anon, authenticated;
