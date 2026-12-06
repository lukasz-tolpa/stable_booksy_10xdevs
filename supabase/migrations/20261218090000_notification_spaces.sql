-- Powiadomienia konta po obu stronach (#166, spec #162, ADR-0007, GLOSSARY „Powiadomienie”, „Instruktor”).
-- Odkad jedno konto moze i jezdzic, i uczyc, dostaje dwa rodzaje powiadomien: o zapisach na swoje sloty
-- (booking_pending, booking_cancelled_by_rider - przestrzen „Uczę”, u wlasciciela „Ośrodek”) i o wlasnych
-- zapisach (booking_accepted, booking_rejected, booking_cancelled_by_stable - przestrzen „Jeżdżę”). Przestrzen
-- wynika z rodzaju powiadomienia i wyprowadza ja aplikacja (src/lib/notifications/); baza pilnuje dwoch rzeczy.
--
--   1. Nikt nie dostaje powiadomienia o wlasnym dzialaniu. Powiadomienia osrodka powstaja po dzialaniu jezdzca
--      (zlozenie zapisu, odwolanie), wiec jezdziec zapisu nie jest ich odbiorca - takze gdy jest kontem instruktora
--      slotu (zapis zlozony przed powiazaniem, #165) albo wlascicielem osrodka. Tak jak przy decyzjach
--      (private.decides_on_booking): przy wlasnym zapisie konto jest jezdzcem, nie osrodkiem.
--      private.booking_stable_recipients dostaje jezdzca zapisu i go pomija.
--   2. Utrata przestrzeni „Uczę” kasuje jej powiadomienia w tej samej transakcji: dezaktywacja instruktora i utrata
--      jego powiazania z kontem (odlaczenie, przejscie instruktora na inne konto) usuwaja powiadomienia tego konta
--      o zapisach na sloty - niosa nazwiska jezdzcow osrodka, a public.get_my_notifications() oddaje je wolajacemu
--      bez pytania o powiazanie. Wyzwalacz instructors_lost_standing_deletes_notifications. Zostaja powiadomienia
--      konta o wlasnych zapisach i powiadomienia wlasciciela (dostaje je jako wlasciciel osrodka, nie przez
--      powiazanie). Ponowna aktywacja skasowanych nie przywraca.
--
-- Kody odmowy: brak (SB088 niewykorzystany). Dowod: supabase/tests/notification_spaces.sql.

-- ---------------------------------------------------------------------------
-- 1. Jezdziec zapisu nie jest odbiorca powiadomien osrodka o tym zapisie
-- ---------------------------------------------------------------------------

create function private.booking_stable_recipients(p_schedule_day_id bigint, p_instructor_id bigint, p_rider_id uuid)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  -- union usuwa powtorke: wlasciciel, ktory sam prowadzi slot, dostaje jedno powiadomienie.
  select r.account_id
  from (
    select s.owner_id as account_id
    from public.schedule_days sd
    join public.stables s on s.id = sd.stable_id
    where sd.id = p_schedule_day_id
    union
    select i.account_id
    from public.instructors i
    where i.id = p_instructor_id and i.active and i.account_id is not null
  ) r
  -- Jezdziec anonimizowany (NULL) nikogo nie wyklucza.
  where r.account_id is distinct from p_rider_id;
$$;

comment on function private.booking_stable_recipients(bigint, bigint, uuid) is
  'Odbiorcy powiadomien osrodka o zapisie (#129, #166): wlasciciel osrodka dnia grafiku i konto aktywnego instruktora slotu, jesli je ma - bez jezdzca tego zapisu (nikt nie dostaje powiadomienia o wlasnym dzialaniu).';

revoke execute on function private.booking_stable_recipients(bigint, bigint, uuid) from public, anon, authenticated;

create or replace function public.notify_booking_change()
returns trigger
language plpgsql
-- SECURITY DEFINER celowo: powiadomienia pisze tylko ten wyzwalacz (rola authenticated nie ma INSERT), takze
-- dla zmian robionych przez jezdzca pod RLS; odbiorcow (wlasciciel, konto instruktora) czyta bez RLS.
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      insert into public.notifications (recipient_id, kind, booking_id)
      select r, 'booking_pending', new.id
      from private.booking_stable_recipients(new.schedule_day_id, new.instructor_id, new.rider_id) r;
    end if;
    return null;
  end if;

  if new.status is not distinct from old.status then
    return null;
  end if;

  if old.status = 'active' and new.status = 'cancelled' and new.cancelled_by = 'rider' then
    insert into public.notifications (recipient_id, kind, booking_id)
    select r, 'booking_cancelled_by_rider', new.id
    from private.booking_stable_recipients(new.schedule_day_id, new.instructor_id, new.rider_id) r;
    return null;
  end if;

  v_kind := case
    when old.status = 'pending' and new.status = 'active' then 'booking_accepted'
    when old.status = 'pending' and new.status = 'rejected' then 'booking_rejected'
    when old.status = 'active' and new.status = 'cancelled' and new.cancelled_by = 'stable'
      then 'booking_cancelled_by_stable'
  end;

  if v_kind is not null and new.rider_id is not null then
    insert into public.notifications (recipient_id, kind, booking_id, reason)
    values (new.rider_id, v_kind, new.id, case when v_kind = 'booking_rejected' then new.rejection_reason end);
  end if;

  return null;
end;
$$;

comment on function public.notify_booking_change() is
  'Wyzwalacz bookings_notifications (#129): jedyne miejsce, ktore tworzy powiadomienia - przy powstaniu zapisu oczekujacego i kazdej zmianie stanu zapisu, w tej samej transakcji (opis rodzajow w migracji 20261214090000). Powiadomien osrodka nie dostaje jezdziec zapisu (#166).';

drop function private.booking_stable_recipients(bigint, bigint);

-- ---------------------------------------------------------------------------
-- 2. Utrata przestrzeni „Uczę” kasuje jej powiadomienia
-- ---------------------------------------------------------------------------

create function private.delete_teaching_notifications()
returns trigger
language plpgsql
-- SECURITY DEFINER celowo: dezaktywuje wlasciciel przez RLS, a rola authenticated nie ma DELETE na powiadomieniach.
security definer
set search_path = ''
as $$
begin
  -- Powiadomienia osrodka konta, ktore nie jest wlascicielem osrodka zapisu, to jego przestrzen „Uczę”. Wlasciciel
  -- dostaje je jako wlasciciel (stables.owner_id), nie przez powiazanie z instruktorem - jego zostaja.
  delete from public.notifications n
  using public.bookings b, public.schedule_days sd, public.stables s
  where b.id = n.booking_id
    and sd.id = b.schedule_day_id
    and s.id = sd.stable_id
    and n.recipient_id = old.account_id
    and n.kind in ('booking_pending', 'booking_cancelled_by_rider')
    and s.owner_id is distinct from old.account_id;
  return null;
end;
$$;

comment on function private.delete_teaching_notifications() is
  'Dezaktywacja instruktora albo utrata jego powiazania z kontem kasuje powiadomienia tego konta o zapisach na sloty (przestrzen „Uczę”, #166) - niosa nazwiska jezdzcow osrodka. Powiadomienia konta o wlasnych zapisach i powiadomienia wlasciciela zostaja.';

revoke execute on function private.delete_teaching_notifications() from public, anon, authenticated;

-- AFTER, bez listy kolumn: warunek czyta stare i nowe wartosci, wiec dziala takze wtedy, gdy kolumne zmienil
-- wczesniejszy wyzwalacz. Dwa przejscia: dezaktywacja (powiazanie zostaje) i utrata powiazania (instruktor
-- zostaje aktywny albo nie) - po obu konto nie ma juz przestrzeni „Uczę” tego instruktora.
create trigger instructors_lost_standing_deletes_notifications
after update on public.instructors
for each row
when (
  old.account_id is not null
  and ((old.active and not new.active) or new.account_id is distinct from old.account_id)
)
execute function private.delete_teaching_notifications();

-- Powiadomienia osrodka, ktore zostaly sprzed tej migracji u kont bez prawa do nich: konto nie jest wlascicielem
-- osrodka zapisu ani kontem aktywnego instruktora slotu (zdezaktywowany przed migracja) albo jest jezdzcem zapisu
-- (powiadomienie o wlasnym dzialaniu).
delete from public.notifications n
using public.bookings b, public.schedule_days sd, public.stables s
where b.id = n.booking_id
  and sd.id = b.schedule_day_id
  and s.id = sd.stable_id
  and n.kind in ('booking_pending', 'booking_cancelled_by_rider')
  and (
    n.recipient_id is not distinct from b.rider_id
    or (
      s.owner_id is distinct from n.recipient_id
      and not exists (
        select 1
        from public.instructors i
        where i.id = b.instructor_id and i.active and i.account_id = n.recipient_id
      )
    )
  );
