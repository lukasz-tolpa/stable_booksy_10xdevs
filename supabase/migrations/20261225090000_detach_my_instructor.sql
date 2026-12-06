-- „Przestań uczyć w tym ośrodku” (#173, spec #162, ADR-0007, GLOSSARY „Instruktor”, „Konto”).
-- Osoba sama konczy uczenie w osrodku, bez udzialu wlasciciela: odlacza swoje konto od instruktora. Instruktor
-- zostaje w osrodku, aktywny (albo nieaktywny, jesli byl), bez konta - o jego aktywnosci, zapisach na jego sloty
-- i ponownym zaproszeniu decyduje dalej wlasciciel. Do uczenia wraca sie tylko z nowego zaproszenia.
--
-- Z sesji kolumny instructors.account_id nadal nie da sie zapisac (granty bez zmian); jedyna droga jest funkcja
-- public.detach_my_instructor(), ktora nie przyjmuje argumentu i dziala tylko na powiazaniu konta z sesji - takze
-- z instruktorem nieaktywnym (po dezaktywacji powiazanie zostaje). Odmawia wlascicielowi osrodka: osrodek ma
-- zawsze wlasciciela z kontem (#71), wiec konta nie da sie od niego odlaczyc.
--
-- Skutki w tej samej transakcji robia istniejace wyzwalacze na zmianie account_id:
--   * instructors_lost_standing_drops_schedule_permission - zdejmuje uprawnienie do ukladania grafiku (#120),
--   * instructors_lost_standing_deletes_notifications - kasuje powiadomienia konta z przestrzeni „Uczę” (#166).
-- Zapisy jezdzcow na sloty instruktora sie nie zmieniaja; decyduje o nich osrodek (private.decides_on_booking).
--
-- Rdzen odlaczenia jest w private.detach_account_from_instructor(uuid) - do uzycia przez zmiane osrodka (#172),
-- ktora odlacza konto wewnatrz wlasnej funkcji przed nowym powiazaniem.
--
-- Kody odmowy: SB095 konto bez powiazania z instruktorem, SB096 wlasciciel osrodka; bez sesji 42501.
-- Dowod: supabase/tests/instructor_detach.sql.

create function private.detach_account_from_instructor(p_account uuid)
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
  for update;

  if v_instructor.id is null then
    raise exception 'Konto nie jest powiazane z instruktorem' using errcode = 'SB095';
  end if;

  select s.* into v_stable from public.stables s where s.id = v_instructor.stable_id;

  if v_stable.owner_id = p_account then
    raise exception 'Konta nie da sie odlaczyc od wlasciciela osrodka' using errcode = 'SB096';
  end if;

  -- Wyzwalacze zdejmuja uprawnienie do ukladania grafiku i kasuja powiadomienia „Uczę” w tej samej transakcji.
  update public.instructors set account_id = null where id = v_instructor.id;

  return query select v_instructor.name, v_stable.name;
end;
$$;

comment on function private.detach_account_from_instructor(uuid) is
  'Odlacza konto od jego instruktora (#173): instruktor zostaje w osrodku bez konta, wyzwalacze zdejmuja uprawnienie do ukladania grafiku i kasuja powiadomienia „Uczę”. SB095 konto bez powiazania, SB096 wlasciciel osrodka. Uzywa jej public.detach_my_instructor(); zmiana osrodka (#172) moze odlaczyc nia konto przed nowym powiazaniem.';

revoke execute on function private.detach_account_from_instructor(uuid) from public, anon, authenticated;

create function public.detach_my_instructor()
returns table (instructor_name text, stable_name text)
language plpgsql
-- SECURITY DEFINER celowo: kolumna account_id jest zamknieta dla authenticated; funkcja pisze tylko powiazanie
-- konta z sesji.
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Brak sesji' using errcode = '42501';
  end if;

  return query select d.instructor_name, d.stable_name
  from private.detach_account_from_instructor((select auth.uid())) d;
end;
$$;

comment on function public.detach_my_instructor() is
  '„Przestań uczyć w tym ośrodku” (#173): odlacza konto z sesji od jego instruktora, takze nieaktywnego; oddaje nazwe instruktora i osrodka. SB095 konto bez powiazania, SB096 wlasciciel osrodka, 42501 bez sesji.';

revoke execute on function public.detach_my_instructor() from public, anon;
grant execute on function public.detach_my_instructor() to authenticated;
