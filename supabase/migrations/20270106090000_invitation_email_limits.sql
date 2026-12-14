-- Limity wysylki e-maili z zaproszeniami (#187, spec #184, GLOSSARY „Zaproszenie”).
--
-- Aplikacja przed wyslaniem rezerwuje prawo do wysylki: public.reserve_invitation_email(id). Limity: 1 e-mail na adres
-- na 5 minut (lacznie dla wszystkich osrodkow) i 20 e-maili na osrodek w ostatnich 24 godzinach. Licza sie
-- rezerwacje, takze gdy e-mail potem nie wyszedl. Odmowa nie uniewaznia zaproszenia: link przekazuje wlasciciel.
--
-- Rejestr prob jest osobny od zaproszen i bez kluczy obcych, wiec usuniecie zaproszenia, konta ani osrodka nie
-- zwalnia limitu. Adresu w nim nie ma, jest skrot. Wpisy starsze niz 24 godziny nie wplywaja juz na zaden limit:
-- kasuje je kazda rezerwacja, dla wszystkich osrodkow naraz, wiec sprzatanie nie potrzebuje harmonogramu.
--
-- Dowody: supabase/tests/instructor_invitation_email_limits.sql, supabase/tests/concurrent_invitation_email_limits.sh.

-- Bez indeksow poza kluczem: rejestr miesci tylko proby z ostatniej doby.
create table public.invitation_email_attempts (
  id bigint generated always as identity primary key,
  stable_id bigint not null,
  email_hash bytea not null,
  attempted_at timestamptz not null default now()
);

comment on table public.invitation_email_attempts is
  'Rejestr prob wysylki e-maili z zaproszeniami (#187), podstawa limitow. Celowo bez kluczy obcych: przezywa usuniecie zaproszenia, konta i osrodka. Dostep wylacznie przez public.reserve_invitation_email, ktora kasuje wpisy starsze niz 24 godziny.';
comment on column public.invitation_email_attempts.email_hash is
  'sha256(convert_to(adres, ''UTF8'')) adresu zaproszenia (male litery, bez spacji na brzegach).';

alter table public.invitation_email_attempts enable row level security;
revoke all on public.invitation_email_attempts from anon, authenticated;

alter table public.instructor_invitations add column email_reserved_at timestamptz;

comment on column public.instructor_invitations.email_reserved_at is
  'Kiedy zaproszenie dostalo prawo do wysylki e-maila (#187) - najwyzej raz. NULL - nie dostalo. Zapisuje tylko public.reserve_invitation_email.';

create function public.reserve_invitation_email(p_invitation_id bigint)
returns boolean
language plpgsql
-- SECURITY DEFINER celowo: zaproszenia i rejestr prob sa zamkniete dla authenticated. Osrodek bierze z sesji
-- (private.owned_stable_id), adres z zaproszenia, a chwile z zegara bazy - wolajacy podaje tylko zaproszenie.
security definer
set search_path = ''
as $$
declare
  v_stable bigint := private.owned_stable_id();
  v_email text;
  v_hash bytea;
begin
  if v_stable is null then
    raise exception 'Wysylke zaproszenia rezerwuje wylacznie wlasciciel osrodka' using errcode = '42501';
  end if;

  -- Rezerwacje osrodka ida po kolei, a pod nimi rezerwacje adresu. Kolejnosc blokad jest zawsze ta sama.
  perform pg_advisory_xact_lock(hashtextextended('invitation_email_stable:' || v_stable, 0));

  select inv.email into v_email
  from public.instructor_invitations inv
  where inv.id = p_invitation_id
    and inv.stable_id = v_stable
    and inv.accepted_at is null
    and inv.revoked_at is null
    and inv.expires_at > now()
    and inv.email_reserved_at is null
  for update;
  if not found then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('invitation_email_address:' || v_email, 0));
  v_hash := sha256(convert_to(v_email, 'UTF8'));

  -- SKIP LOCKED: rownolegla rezerwacja innego osrodka kasuje te same wpisy, nie ma na co czekac.
  delete from public.invitation_email_attempts
  where id in (
    select old.id from public.invitation_email_attempts old
    where old.attempted_at <= now() - interval '24 hours'
    for update skip locked
  );

  if exists (
    select 1 from public.invitation_email_attempts a
    where a.email_hash = v_hash and a.attempted_at > now() - interval '5 minutes'
  ) or (
    select count(*) from public.invitation_email_attempts a
    where a.stable_id = v_stable and a.attempted_at > now() - interval '24 hours'
  ) >= 20 then
    return false;
  end if;

  insert into public.invitation_email_attempts (stable_id, email_hash) values (v_stable, v_hash);
  update public.instructor_invitations set email_reserved_at = now() where id = p_invitation_id;
  return true;
end;
$$;

comment on function public.reserve_invitation_email(bigint) is
  'Rezerwacja prawa do wysylki e-maila z zaproszeniem (#187), przed wyslaniem: wylacznie wlasciciel, otwarte i niewygasle zaproszenie wlasnego osrodka, najwyzej raz na zaproszenie. true - wolno wyslac; false - limit (1 na adres na 5 minut lacznie dla wszystkich osrodkow, 20 na osrodek na 24 godziny) albo brak takiego zaproszenia; powodu nie podaje, bo limit adresu zdradzalby zaproszenie innego osrodka. Kod: 42501.';

revoke execute on function public.reserve_invitation_email(bigint) from public, anon;
grant execute on function public.reserve_invitation_email(bigint) to authenticated;
