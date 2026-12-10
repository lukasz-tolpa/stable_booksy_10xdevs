-- #207 Baner zaproszenia w panelu jezdzca (spec #206, GLOSSARY „Zaproszenie”, „Konto”)
--
-- Osoba zaproszona przez osrodek dowiadywala sie o zaproszeniu wylacznie z linku: zgubiony link znaczyl, ze
-- nic w aplikacji nie mowilo jej, ze zaproszenie istnieje. Konto czyta teraz wlasne zaproszenia:
--
--   * public.my_instructor_invitations() - nazwy osrodkow, ktore maja ZYWE zaproszenie na adres konta
--     z sesji. Funkcja nie ma argumentow: konto bierze z auth.uid(), adres z auth.users, wiec nikt nie
--     sprawdzi, czy zaproszono cudzy adres. Zwraca sama nazwe osrodka - bez tokenu (baza zna tylko jego
--     skrot), bez instruktora, bez adresu i dat.
--
-- Zywe znaczy to samo, co stan `live` w public.invitation_by_token: nieprzyjete, niewycofane, niewygasle,
-- instruktor aktywny i bez konta - czyli takie, ktore link nadal by przyjal. Zaproszenie nadal przyjmuje sie
-- wylacznie linkiem (rejestracja nie potwierdza adresu e-mail); ten odczyt niczego nie zmienia.
-- Tabela instructor_invitations pozostaje zamknieta dla anon i authenticated.
--
-- Dowod: supabase/tests/instructor_invitations_own_read.sql.

create function public.my_instructor_invitations()
returns table (stable_name text)
language sql
stable
-- SECURITY DEFINER celowo: tabela zaproszen jest zamknieta dla authenticated, a auth.users nie czyta nikt
-- z aplikacji. Jedynym kluczem jest konto z sesji; bez niego (auth.uid() IS NULL) wynik jest pusty.
security definer
set search_path = ''
as $$
  -- Wiersz na zapraszajacy osrodek, nie na nazwe: dwa osrodki moga nazywac sie tak samo (nazwa nie jest
  -- unikalna), a kilka zaproszen jednego osrodka na ten adres to nadal jeden wiersz.
  select s.name
  from auth.users u
  join public.instructor_invitations inv on inv.email = lower(btrim(u.email))
  join public.instructors i on i.id = inv.instructor_id
  join public.stables s on s.id = inv.stable_id
  where u.id = (select auth.uid())
    and inv.accepted_at is null
    and inv.revoked_at is null
    and inv.expires_at > now()
    and i.active
    and i.account_id is null
  group by s.id, s.name
  order by s.name, s.id;
$$;

comment on function public.my_instructor_invitations() is
  'Nazwy osrodkow z zywym zaproszeniem instruktora na adres konta z sesji (#207) - dla banera w panelu jezdzca. Bez argumentow: adres pochodzi z auth.users. Zaproszenie przyjmuje sie wylacznie linkiem.';

revoke execute on function public.my_instructor_invitations() from public, anon;
grant execute on function public.my_instructor_invitations() to authenticated;
