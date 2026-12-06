-- Jedno odlaczenie konta od instruktora (przeglad spec #162, #172, #173, ADR-0007, GLOSSARY „Instruktor”).
--
-- Zmiana osrodka przez przyjecie zaproszenia (#172) odlaczala konto od dotychczasowego instruktora wlasnym
-- UPDATE-em, a „Przestań uczyć w tym ośrodku” (#173) ma na to rdzen private.detach_account_from_instructor(uuid).
-- Teraz potwierdzona zmiana osrodka wola ten rdzen, wiec obie drogi wyjscia z osrodka odlaczaja konto tak samo:
-- te same wyzwalacze (uprawnienie do ukladania grafiku, powiadomienia „Uczę”), w tej samej transakcji co nowe
-- powiazanie. Odmowy rdzenia tu nie wystepuja: konto ma powiazanie (v_previous), a wlasciciel osrodka dostaje
-- SB092 wczesniej. Reszta funkcji bez zmian; sygnatura bez zmian (create or replace), wiec typy bazy tez.
--
-- Dowody: supabase/tests/instructor_change_of_stable.sql, supabase/tests/instructor_detach.sql.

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

  -- Zmiana osrodka (#172): konto powiazane z innym instruktorem - aktywnym albo zdezaktywowanym - przechodzi
  -- do nowego tylko z potwierdzeniem; bez niego osobna odmowa, po ktorej aplikacja pyta o zgode.
  select i.id into v_previous
  from public.instructors i
  where i.account_id = p_account_id
  for update;

  if v_previous is not null then
    if not coalesce(p_confirmed, false) then
      raise exception 'Konto jest juz powiazane z innym instruktorem' using errcode = 'SB093';
    end if;
    -- Najpierw odlaczenie (unikalnosc account_id nie jest odraczalna) - tym samym rdzeniem co „Przestań uczyć”
    -- (#173). Wyzwalacze odbieraja uprawnienie do ukladania grafiku i kasuja powiadomienia „Uczę”; blad dalej
    -- w tej funkcji cofa i to.
    perform private.detach_account_from_instructor(p_account_id);
  end if;

  update public.instructors set account_id = p_account_id where id = v_instructor.id;
  update public.instructor_invitations set accepted_at = now() where id = v_invitation.id;

  return v_instructor.id;
end;
$$;

comment on function private.detach_account_from_instructor(uuid) is
  'Odlacza konto od jego instruktora (#173): instruktor zostaje w osrodku bez konta, wyzwalacze zdejmuja uprawnienie do ukladania grafiku i kasuja powiadomienia „Uczę”. SB095 konto bez powiazania, SB096 wlasciciel osrodka. Uzywaja jej public.detach_my_instructor() i potwierdzona zmiana osrodka w private.accept_instructor_invitation (#172).';
