-- Odczyt wlasnych zaproszen konta po zaproszeniu samym adresem (#207 po #181 i #182, ADR-0008,
-- GLOSSARY „Zaproszenie”, „Konto”).
--
-- public.my_instructor_invitations() (#207, 20261228090000) powstal, gdy zaproszenie wskazywalo instruktora bez
-- konta: zywe znaczylo „nieprzyjete, niewycofane, niewygasle, instruktor aktywny i bez konta”, a odczyt laczyl
-- zaproszenie z instruktorem. Od #181 zaproszenie nalezy do osrodka i adresu, a od #182 instruktora przed
-- przyjeciem nie ma w ogole (instructor_id jest puste do przyjecia, CHECK
-- instructor_invitations_instructor_when_accepted_check) - zlaczenie z instruktorem nie oddaloby juz zadnego
-- wiersza i baner na Starcie jezdzca nigdy by sie nie pokazal.
--
-- Zywe znaczy teraz to samo, co stan `live` w public.invitation_by_token po #182: nieprzyjete, niewycofane,
-- niewygasle - czyli takie, ktore link nadal by przyjal. Reszta kontraktu bez zmian: funkcja nie ma argumentow
-- (konto z auth.uid(), adres z auth.users, wiec nikt nie sprawdzi cudzego adresu), zwraca sama nazwe osrodka,
-- wiersz na zapraszajacy osrodek. Zaproszenie nadal przyjmuje sie wylacznie linkiem; ten odczyt niczego nie
-- zmienia. Uprawnienia zostaja (CREATE OR REPLACE ich nie rusza): tylko authenticated.
--
-- Dowod: supabase/tests/instructor_invitations_own_read.sql.

create or replace function public.my_instructor_invitations()
returns table (stable_name text)
language sql
stable
-- SECURITY DEFINER celowo: tabela zaproszen jest zamknieta dla authenticated, a auth.users nie czyta nikt
-- z aplikacji. Jedynym kluczem jest konto z sesji; bez niego (auth.uid() IS NULL) wynik jest pusty.
security definer
set search_path = ''
as $$
  -- Wiersz na zapraszajacy osrodek, nie na nazwe: dwa osrodki moga nazywac sie tak samo (nazwa nie jest
  -- unikalna). Osrodek ma najwyzej jedno otwarte zaproszenie na adres (instructor_invitations_open_email_key).
  select s.name
  from auth.users u
  join public.instructor_invitations inv on inv.email = lower(btrim(u.email))
  join public.stables s on s.id = inv.stable_id
  where u.id = (select auth.uid())
    and inv.accepted_at is null
    and inv.revoked_at is null
    and inv.expires_at > now()
  group by s.id, s.name
  order by s.name, s.id;
$$;

comment on function public.my_instructor_invitations() is
  'Nazwy osrodkow z zywym (nieprzyjetym, niewycofanym, niewygaslym) zaproszeniem instruktora na adres konta z sesji (#207, po #181/#182 bez instruktora w zaproszeniu) - dla banera w panelu jezdzca. Bez argumentow: adres pochodzi z auth.users. Zaproszenie przyjmuje sie wylacznie linkiem.';
