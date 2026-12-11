-- Powiadomienie o wpisaniu konia pensjonatowego (#208, spec #206, GLOSSARY „Powiadomienie”, „Koń pensjonatowy”,
-- „Pensjonariusz”). Pierwszy rodzaj powiadomienia nieprzypiety do zapisu.
--
--   1. public.notifications dopuszcza powiadomienie bez zapisu: booking_id moze byc puste, dochodzi horse_id
--      (kon, ktorego powiadomienie dotyczy). Powiadomienie ma zapis albo konia, nigdy oba ani zadnego
--      (notifications_subject_check): rodzaj boarding_horse_added zawsze konia, pozostale zawsze zapis.
--      Imie konia i nazwe osrodka czyta sie przy odczycie z konia - powiadomienie ich nie kopiuje.
--   2. public.add_boarding_horse tworzy powiadomienie boarding_horse_added dla konta pensjonariusza w tej samej
--      transakcji co wpis konia. To jedyne miejsce: kolejny pobyt tego samego konia (public.add_horse_stay) nie
--      powiadamia, a kon wstawiony wprost przez postgres (seed, dane demo) tez nie - tak jak zapis wstawiony od
--      razu jako aktywny.
--   3. public.get_my_notifications() oddaje takze imie konia (horse_name); przy powiadomieniu o koniu kolumny
--      zapisu (booking_id, day, hour, instructor_name, rider_name) sa puste, a stable_name to osrodek konia.
--
-- Przestrzen („Jeżdżę”), tytul i link („Moje konie”) wyprowadza aplikacja (src/lib/notifications/). Usuniecie
-- konta pensjonariusza usuwa jego powiadomienia jak dotad (FK cascade na recipient_id); usuniecie konia - jego
-- powiadomienie. Utrata przestrzeni „Uczę” (private.delete_teaching_notifications) dotyczy tylko powiadomien
-- o zapisach na sloty, wiec tego rodzaju nie rusza. Kody odmowy: brak.
-- Dowod: supabase/tests/boarding_horse_notification.sql.

-- ---------------------------------------------------------------------------
-- 1. Powiadomienie bez zapisu
-- ---------------------------------------------------------------------------

alter table public.notifications
  alter column booking_id drop not null,
  add column horse_id bigint references public.horses (id) on delete cascade,
  drop constraint notifications_kind_check,
  add constraint notifications_kind_check check (kind in (
    'booking_pending', 'booking_cancelled_by_rider',
    'booking_accepted', 'booking_rejected', 'booking_cancelled_by_stable',
    'boarding_horse_added'
  )),
  add constraint notifications_subject_check check (
    num_nonnulls(booking_id, horse_id) = 1
    and (kind = 'boarding_horse_added') = (horse_id is not null)
  );

comment on table public.notifications is
  'Powiadomienia w aplikacji (#129, #208, GLOSSARY „Powiadomienie”): o zapisie - wstawia je wyzwalacz bookings_notifications przy zmianie stanu zapisu - i o wpisaniu konia pensjonatowego - wstawia je public.add_boarding_horse. Kazdy czyta tylko swoje. Wygasniecia nie sa zapisywane - wyprowadza je odczyt.';
comment on column public.notifications.kind is
  'booking_pending i booking_cancelled_by_rider - dla osrodka; booking_accepted, booking_rejected, booking_cancelled_by_stable - dla jezdzca; boarding_horse_added - dla pensjonariusza, bez zapisu (#208).';
comment on column public.notifications.booking_id is
  'Zapis, ktorego powiadomienie dotyczy; puste tylko przy boarding_horse_added.';
comment on column public.notifications.horse_id is
  'Kon pensjonatowy, ktorego wpisanie powiadomienie oglasza - tylko przy boarding_horse_added (#208).';

create index notifications_horse_idx on public.notifications (horse_id) where horse_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Wpisanie konia pensjonatowego powiadamia pensjonariusza
-- ---------------------------------------------------------------------------

create or replace function public.add_boarding_horse(p_name text, p_rider_email text, p_arrival date)
returns bigint
language plpgsql
-- SECURITY DEFINER celowo: tabele wlasciciela i pobytow sa zamkniete dla authenticated, a powiadomien nikt nie
-- pisze wprost; osrodek z sesji (private.owned_stable_id), nigdy z argumentu.
security definer
set search_path = ''
as $$
declare
  v_stable bigint := private.owned_stable_id();
  v_rider uuid;
  v_horse bigint;
begin
  if v_stable is null then
    raise exception 'Konia pensjonatowego dodaje wlasciciel osrodka' using errcode = '42501';
  end if;

  v_rider := public.find_rider_by_email(p_rider_email);

  if p_arrival is null then
    raise exception 'Brak dnia przyjazdu' using errcode = '23502';
  end if;

  insert into public.horses (stable_id, name, kind)
  values (v_stable, btrim(p_name), 'boarding')
  returning id into v_horse;

  insert into public.horse_owners (horse_id, stable_id, rider_id)
  values (v_horse, v_stable, v_rider);

  insert into public.horse_stays (horse_id, stable_id, arrival_day)
  values (v_horse, v_stable, p_arrival);

  insert into public.notifications (recipient_id, kind, horse_id)
  values (v_rider, 'boarding_horse_added', v_horse);

  return v_horse;
end;
$$;

comment on function public.add_boarding_horse(text, text, date) is
  'Kon pensjonatowy osrodka wlasciciela razem z wlascicielem (konto osoby po adresie e-mail - takze powiazane z instruktorem; SB040 dla braku konta i konta do prowadzenia osrodka), pierwszym pobytem od p_arrival i powiadomieniem boarding_horse_added dla pensjonariusza (#208) - w jednej transakcji. Pusta nazwa: 23514 (horses_name_not_blank).';

-- ---------------------------------------------------------------------------
-- 3. Lista powiadomien wolajacego - takze bez zapisu
-- ---------------------------------------------------------------------------

-- Zmienia sie typ wyniku (dochodzi horse_name), wiec funkcja powstaje od nowa.
drop function public.get_my_notifications();

create function public.get_my_notifications()
returns table (
  id bigint,
  kind text,
  booking_id bigint,
  reason text,
  created_at timestamptz,
  day date,
  hour smallint,
  instructor_name text,
  stable_name text,
  rider_name text,
  horse_name text
)
language sql
stable
-- SECURITY DEFINER celowo: jezdziec z samym zapisem oczekujacym nie jest „jezdzcem osrodka”, wiec RLS profili
-- nie odda osrodkowi jego imienia, a instruktor nie czyta zapisow oczekujacych. Tylko powiadomienia wolajacego.
security definer
set search_path = ''
as $$
  select n.id, n.kind, n.booking_id, n.reason, n.created_at, sd.day, b.hour, i.name,
         coalesce(s.name, hs.name), p.full_name, h.name
  from public.notifications n
  left join public.bookings b on b.id = n.booking_id
  left join public.schedule_days sd on sd.id = b.schedule_day_id
  left join public.stables s on s.id = sd.stable_id
  left join public.instructors i on i.id = b.instructor_id
  left join public.profiles p on p.id = b.rider_id
  left join public.horses h on h.id = n.horse_id
  left join public.stables hs on hs.id = h.stable_id
  where n.recipient_id = (select auth.uid())
  order by n.created_at desc, n.id desc;
$$;

comment on function public.get_my_notifications() is
  'Powiadomienia wolajacego (#129, #208), najnowsze pierwsze. Powiadomienie o zapisie: slot zapisu (dzien, godzina, instruktor, osrodek) i jezdziec (rider_name NULL - jezdziec anonimizowany), horse_name puste. Powiadomienie o koniu pensjonatowym (boarding_horse_added): horse_name i stable_name osrodka konia, kolumny zapisu puste. Wygasniecia doklada odczyt w TS.';

revoke execute on function public.get_my_notifications() from public, anon;
grant execute on function public.get_my_notifications() to authenticated;
