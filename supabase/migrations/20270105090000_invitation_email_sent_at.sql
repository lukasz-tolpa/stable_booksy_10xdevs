-- Stan wysylki e-maila przy zaproszeniu instruktora (#186, spec #184, GLOSSARY „Zaproszenie”).
--
-- Zaproszenie pamieta, kiedy dostawca poczty przyjal e-mail z linkiem („wyslany” nie znaczy „dostarczony”). E-mail
-- idzie najwyzej raz na zaproszenie: „Zaproś ponownie” tworzy nowe zaproszenie, wiec i nowy stan. Puste pole znaczy,
-- ze e-maila nie ma (awaria, brak konfiguracji, zaproszenie sprzed wysylki) i link przekazuje wlasciciel. To stan
-- zaproszenia, nie rejestr prob wysylki.
--
-- Dowod: supabase/tests/instructor_invitation_by_email.sql.

alter table public.instructor_invitations add column email_sent_at timestamptz;

comment on column public.instructor_invitations.email_sent_at is
  'Kiedy dostawca poczty przyjal e-mail z zaproszeniem (#186) - nie znaczy „dostarczony”. NULL - e-mail niewyslany. Zapisuje tylko public.mark_invitation_email_sent.';

create function public.mark_invitation_email_sent(p_invitation_id bigint)
returns boolean
language plpgsql
-- SECURITY DEFINER celowo: tabela zaproszen jest zamknieta dla authenticated. Osrodek bierze z sesji
-- (private.owned_stable_id), a chwile z zegara bazy - wolajacy podaje tylko zaproszenie.
security definer
set search_path = ''
as $$
declare
  v_stable bigint := private.owned_stable_id();
begin
  if v_stable is null then
    raise exception 'Stan wysylki zapisuje wylacznie wlasciciel osrodka' using errcode = '42501';
  end if;

  -- Takze zaproszenie przyjete albo wycofane w czasie wysylki: dostawca i tak e-mail przyjal.
  update public.instructor_invitations as inv
     set email_sent_at = coalesce(inv.email_sent_at, now())
   where inv.id = p_invitation_id
     and inv.stable_id = v_stable;
  return found;
end;
$$;

comment on function public.mark_invitation_email_sent(bigint) is
  'Zapis, ze dostawca poczty przyjal e-mail z zaproszeniem (#186): wylacznie wlasciciel, zaproszenie wlasnego osrodka; ponowny zapis nie przesuwa chwili. true - zapisane, false - osrodek nie ma takiego zaproszenia. Kod: 42501.';

revoke execute on function public.mark_invitation_email_sent(bigint) from public, anon;
grant execute on function public.mark_invitation_email_sent(bigint) to authenticated;

-- Nowa kolumna zmienia typ wyniku, wiec lista powstaje od nowa (uprawnienia nadajemy ponownie).
drop function public.list_instructor_invitations();

create function public.list_instructor_invitations()
returns table (id bigint, email text, expires_at timestamptz, email_sent_at timestamptz)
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
  select inv.id, inv.email, inv.expires_at, inv.email_sent_at
  from public.instructor_invitations inv
  where inv.stable_id = v_stable
    and inv.accepted_at is null
    and inv.revoked_at is null
  order by inv.id;
end;
$$;

comment on function public.list_instructor_invitations() is
  'Zaproszenia oczekujace osrodka wlasciciela (nieprzyjete i niewycofane, takze wygasle): id, adres, waznosc i chwila przyjecia e-maila przez dostawce (NULL - niewyslany, #186). Bez tokenu i skrotu. Kod: 42501 dla nie-wlasciciela.';

revoke execute on function public.list_instructor_invitations() from public, anon;
grant execute on function public.list_instructor_invitations() to authenticated;
