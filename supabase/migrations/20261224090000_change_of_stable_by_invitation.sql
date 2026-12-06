-- #172 Zmiana osrodka przez przyjecie zaproszenia (spec #162, ADR-0007, GLOSSARY „Zaproszenie”, „Konto”,
-- „Instruktor”)
--
-- Konto uczy w najwyzej jednym osrodku naraz (instructors_account_id_key). Konto powiazane juz z instruktorem
-- - aktywnym albo zdezaktywowanym - przyjmuje zaproszenie innego instruktora tylko z jawnym potwierdzeniem
-- (p_confirmed, dodane w #171):
--
--   * bez potwierdzenia: odmowa SB093 jak dotad, nic sie nie zmienia - po tym kodzie aplikacja pokazuje ekran
--     potwierdzenia z nazwami obu osrodkow,
--   * z potwierdzeniem: odlaczenie od dotychczasowego instruktora i powiazanie z nowym w tej samej funkcji, wiec
--     w jednej transakcji - kazdy blad po odlaczeniu cofa tez odlaczenie. Najpierw odlaczenie, potem powiazanie:
--     unikalnosc instructors.account_id nie jest odraczalna.
--
-- Skutki odlaczenia daja istniejace wyzwalacze na instructors, w tej samej transakcji:
--   * instructors_lost_standing_drops_schedule_permission (#78) zeruje uprawnienie do ukladania grafiku,
--   * instructors_lost_standing_deletes_notifications (#166) kasuje powiadomienia „Uczę” konta.
-- Dotychczasowy instruktor zostaje w swoim osrodku z dotychczasowa aktywnoscia, bez konta; jego sloty i zapisy
-- sie nie zmieniaja, a o zapisach na jego sloty decyduje wlasciciel (decides_on_booking patrzy na konto
-- instruktora). Wlasciciel moze go zaprosic ponownie (SB015 dotyczy tylko instruktora z kontem).
--
-- Wlasciciel osrodka i konto zalozone do prowadzenia osrodka dostaja SB092 przed tym krokiem - potwierdzenie
-- ich nie dotyczy. Sygnatura bez zmian (create or replace), wiec typy bazy tez.
--
-- Dowody: supabase/tests/instructor_change_of_stable.sql, supabase/tests/instructor_invitation_session_acceptance.sql.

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
    -- Najpierw odlaczenie (unikalnosc account_id nie jest odraczalna). Wyzwalacze odbieraja uprawnienie do
    -- ukladania grafiku i kasuja powiadomienia „Uczę”; blad dalej w tej funkcji cofa i to.
    update public.instructors set account_id = null where id = v_previous;
  end if;

  update public.instructors set account_id = p_account_id where id = v_instructor.id;
  update public.instructor_invitations set accepted_at = now() where id = v_invitation.id;

  return v_instructor.id;
end;
$$;

comment on function private.accept_instructor_invitation(uuid, text, text, boolean) is
  'Przyjecie zaproszenia instruktora (#75, #171, #172): wiaze konto z instruktorem i oznacza zaproszenie jako przyjete; konto powiazane z innym instruktorem przechodzi tylko z p_confirmed (odlaczenie i powiazanie w jednej transakcji). Wolana z handle_new_user (rejestracja z linku) i z public.accept_instructor_invitation (sesja). Kody: SB016-SB022, SB092, SB093.';

comment on function public.accept_instructor_invitation(text, boolean) is
  'Przyjecie zaproszenia instruktora przez zalogowane konto (#171, #172): konto i adres z sesji, wolajacy podaje token. Zwraca instruktora, z ktorym konto zostalo powiazane. p_confirmed - zgoda na zmiane osrodka: konto powiazane z innym instruktorem zostaje od niego odlaczone; bez zgody SB093. Kody: 42501 (brak sesji), SB016-SB022, SB092, SB093.';
