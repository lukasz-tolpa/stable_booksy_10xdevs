-- Reguly zapisu dla osoby po obu stronach (#165, spec #162, ADR-0007, GLOSSARY „Jeździec”, „Odwołanie”).
-- Odkad jedno konto moze i jezdzic, i uczyc, baza nie moze polegac na tym, ze nikt nie jest po obu stronach
-- jednego zapisu.
--
--   1. Zakaz wlasnego slotu: nikt nie zapisuje sie na slot instruktora, z ktorym powiazane jest jego konto -
--      wyzwalacz bookings_own_slot, SB087. Dotyczy kazdego powiazania, takze z instruktorem nieaktywnym, i nie
--      rusza zapisow zlozonych wczesniej (dziala tylko przy wstawieniu; jezdziec i instruktor zapisu sa niezmienne).
--   2. O wlasnym zapisie konto nie decyduje. Zapis zlozony przed powiazaniem zostaje, wiec konto moze miec zapis
--      na slocie swojego instruktora - instruktor nie przyjmuje go, nie odrzuca i nie przydziela sobie konia
--      (historyjka 48); decyduje wlasciciel. private.decides_on_booking zastepuje private.decides_on_slot
--      (przyjecie, odrzucenie, Zapisy do przyjecia - lista i licznik); wyzwalacz bookings_horse_assignment nie
--      przepuszcza instruktora przy wlasnym zapisie (takze przez public.assign_my_slot_horse).
--   3. Kto dziala na zapisie, wynika z relacji do zapisu, nie z rodzaju konta (profiles.role): odwolanie wlasnego
--      zapisu jest odwolaniem przez jezdzca, cudzego - przez osrodek (bookings_cancellation), a zapis oczekujacy
--      wycofuje tylko jego jezdziec (bookings_state_machine). Dla dzisiejszych kont wynik jest ten sam; rodzaj
--      konta przestaje byc zalozeniem, zanim konta instruktorow (#168) i wlascicieli stana sie kontami osob.
--
-- Kody: SB087 zapis na slot instruktora powiazanego z kontem zapisujacego. Komunikat: src/lib/bookings/errors.ts.
-- Wlasny zapis na swoim slocie: przyjecie i odrzucenie SB066, przydzial konia 42501 - jak dla kazdego, kto o zapisie
-- nie decyduje. Dowod: supabase/tests/booking_both_sides.sql.

-- ---------------------------------------------------------------------------
-- 1. Zakaz wlasnego slotu
-- ---------------------------------------------------------------------------

create function public.enforce_booking_not_on_own_slot()
returns trigger
language plpgsql
-- SECURITY DEFINER celowo: powiazania instruktora z kontem (instructors.account_id) nie czyta z sesji nikt.
security definer
set search_path = ''
as $$
begin
  -- Bez warunku na i.active: zakaz dotyczy kazdego powiazania, takze z instruktorem zdezaktywowanym
  -- (private.current_instructor_id() widzi tylko aktywnego - dlatego odczyt wprost).
  if exists (
    select 1
    from public.instructors i
    where i.id = new.instructor_id
      and i.account_id = new.rider_id
  ) then
    raise exception 'Konto nie zapisuje sie na slot instruktora, z ktorym jest powiazane' using errcode = 'SB087';
  end if;

  return new;
end;
$$;

comment on function public.enforce_booking_not_on_own_slot() is
  'Zakaz wlasnego slotu (#165, ADR-0007): nowy zapis, ktorego jezdziec jest kontem powiazanym z instruktorem slotu - takze nieaktywnym - to SB087, rowniez jako postgres. Tylko INSERT: zapis zlozony przed powiazaniem zostaje.';

revoke execute on function public.enforce_booking_not_on_own_slot() from public, anon, authenticated;

-- Nazwa wyzwalacza ustawia go przed bookings_seat_limit, bookings_slot_rules i bookings_state_machine (kolejnosc
-- alfabetyczna): zakaz odpowiada pierwszy, wiec konto czyta prawdziwy powod takze przy slocie bez miejsc, slocie
-- innego rodzaju i slocie, ktory sie zaczal. Wyzwalacze BEFORE INSERT odpalaja przed sprawdzeniem polityki RLS,
-- wiec ten sam kod dostaje konto, ktoremu polityka i tak odmowilaby zapisu (rodzaj konta inny niz rider).
create trigger bookings_own_slot
before insert on public.bookings
for each row execute function public.enforce_booking_not_on_own_slot();

-- ---------------------------------------------------------------------------
-- 2. O wlasnym zapisie konto nie decyduje
-- ---------------------------------------------------------------------------

create function private.decides_on_booking(p_stable_id bigint, p_instructor_id bigint, p_rider_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(p_stable_id = private.owned_stable_id(), false)
      or (coalesce(p_instructor_id = private.current_instructor_id(), false)
          -- Instruktor decyduje o cudzych zapisach na swoim slocie; o jego wlasnym zapisie - wlasciciel.
          and p_rider_id is distinct from (select auth.uid()));
$$;

comment on function private.decides_on_booking(bigint, bigint, uuid) is
  'Czy zalogowane konto decyduje o zapisie jezdzca p_rider_id na slot instruktora p_instructor_id w osrodku p_stable_id (#126, #165): wlasciciel osrodka - kazdy zapis, aktywny instruktor z kontem - cudzy zapis na swoim slocie (wlasnego, zlozonego przed powiazaniem konta, nie). Przyjecie, odrzucenie i Zapisy do przyjecia.';

-- Wolana tylko z funkcji security definer (accept_booking, reject_booking, bookings_awaiting_decision).
revoke execute on function private.decides_on_booking(bigint, bigint, uuid) from public, anon, authenticated;

-- Ciala przyjecia i odrzucenia bez zmian wzgledem 20261215090000 poza sprawdzeniem wolajacego.
create or replace function public.accept_booking(p_booking_id bigint)
returns text
language plpgsql
-- SECURITY DEFINER celowo: zmiana stanu zapisu jest odebrana roli authenticated (bookings_state_machine);
-- wolajacego bierzemy z sesji, nigdy z argumentu.
security definer
set search_path = ''
as $$
declare
  v_day_id bigint;
  v_instructor bigint;
  v_hour smallint;
  v_day date;
  v_status text;
begin
  -- Dzien, instruktor, godzina i jezdziec zapisu sa niezmienne (bez grantu UPDATE) - mozna je czytac bez blokady.
  select b.schedule_day_id, b.instructor_id, b.hour into v_day_id, v_instructor, v_hour
  from public.bookings b
  join public.schedule_days sd on sd.id = b.schedule_day_id
  where b.id = p_booking_id
    and private.decides_on_booking(sd.stable_id, b.instructor_id, b.rider_id);

  if not found then
    raise exception 'Wolajacy nie decyduje o zapisie %', p_booking_id using errcode = 'SB066';
  end if;

  -- Kolejnosc blokad jak w bookings_seat_limit i save_schedule_day: dzien, slot, dopiero zapis. Rownolegle
  -- przyjecia na ten slot czekaja na slot - nie na zapis, ktory zwyciezca odrzuca („Brak miejsc”) - wiec
  -- przegrany widzi juz zapis odrzucony (SB065), bez zakleszczenia.
  select sd.day into v_day from public.schedule_days sd where sd.id = v_day_id for share;

  perform 1 from public.schedule_slots s
  where s.schedule_day_id = v_day_id and s.instructor_id = v_instructor and s.hour = v_hour
  for update;

  select b.status into v_status
  from public.bookings b
  where b.id = p_booking_id
  for update;

  if v_status <> 'pending' then
    raise exception 'Zapis % nie jest oczekujacy (%)', p_booking_id, v_status using errcode = 'SB065';
  end if;

  if private.booking_slot_started(v_day, v_hour) then
    raise exception 'Slot zapisu % juz sie zaczal', p_booking_id using errcode = 'SB064';
  end if;

  -- Limit miejsc (SB009) i istnienie slotu (23503) - bookings_seat_limit; znacznik przyjecia -
  -- bookings_acceptance.
  update public.bookings set status = 'active' where id = p_booking_id;

  perform private.reject_pending_of_full_slot(v_day_id, v_instructor, v_hour);

  -- Odczyt zwrotny: stan zapisu po zmianie - endpoint oglasza sukces dopiero, gdy to 'active'.
  select b.status into v_status from public.bookings b where b.id = p_booking_id;
  return v_status;
end;
$$;

comment on function public.accept_booking(bigint) is
  'Przyjecie zapisu (#124, #125, #126, #165, GLOSSARY „Przyjęcie zapisu”): zapis oczekujacy staje sie aktywny i zajmuje miejsce; gdy slot ma przez to komplet, pozostale zapisy oczekujace na ten slot sa odrzucane z powodem „Brak miejsc” w tej samej transakcji. Wolajacy: wlasciciel osrodka zapisu albo instruktor z kontem, gdy to cudzy zapis na jego slot (private.decides_on_booking). Odmowy: SB066 wolajacy nie decyduje o tym zapisie (cudzy slot, wlasny zapis instruktora na swoim slocie albo brak zapisu), SB065 zapis nie jest oczekujacy (takze odrzucony przez rownolegle przyjecie), SB064 slot sie zaczal, SB009 brak miejsc, 23503 slotu nie ma w grafiku. Zwraca stan zapisu po zmianie (active) - odczyt zwrotny dla wolajacego.';

create or replace function public.reject_booking(p_booking_id bigint, p_reason text)
returns text
language plpgsql
-- SECURITY DEFINER celowo: zmiana stanu zapisu i kolumny odrzucenia sa odebrane roli authenticated;
-- wolajacego bierzemy z sesji, nigdy z argumentu.
security definer
set search_path = ''
as $$
declare
  v_reason text := coalesce(private.trim_reason(p_reason), '');
  v_day_id bigint;
  v_day date;
  v_hour smallint;
  v_status text;
begin
  select b.schedule_day_id into v_day_id
  from public.bookings b
  join public.schedule_days sd on sd.id = b.schedule_day_id
  where b.id = p_booking_id
    and private.decides_on_booking(sd.stable_id, b.instructor_id, b.rider_id);

  if not found then
    raise exception 'Wolajacy nie decyduje o zapisie %', p_booking_id using errcode = 'SB066';
  end if;

  if v_reason = '' then
    raise exception 'Odrzucenie zapisu wymaga powodu' using errcode = 'SB070';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'Powod odrzucenia ma % znakow (najwyzej 300)', char_length(v_reason) using errcode = 'SB071';
  end if;

  -- Blokada dnia jak przy przyjeciu (czekamy na trwajacy zapis grafiku), potem zapis. Slotu nie blokujemy -
  -- odrzucenie miejsca nie zwalnia ani nie zajmuje.
  select sd.day into v_day from public.schedule_days sd where sd.id = v_day_id for share;

  select b.status, b.hour into v_status, v_hour
  from public.bookings b
  where b.id = p_booking_id
  for update;

  if v_status <> 'pending' then
    raise exception 'Zapis % nie jest oczekujacy (%)', p_booking_id, v_status using errcode = 'SB065';
  end if;

  if private.booking_slot_started(v_day, v_hour) then
    raise exception 'Slot zapisu % juz sie zaczal', p_booking_id using errcode = 'SB064';
  end if;

  perform private.reject_bookings(array[p_booking_id], 'stable', v_reason);

  -- Odczyt zwrotny: stan zapisu po zmianie - endpoint oglasza sukces dopiero, gdy to 'rejected'.
  select b.status into v_status from public.bookings b where b.id = p_booking_id;
  return v_status;
end;
$$;

comment on function public.reject_booking(bigint, text) is
  'Odrzucenie zapisu (#125, #126, #165, GLOSSARY „Odrzucenie zapisu”): zapis oczekujacy staje sie odrzucony z powodem (przycietym), ktory jezdziec widzi; zrodlo stable (private.reject_bookings). Wolajacy: wlasciciel osrodka zapisu albo instruktor z kontem, gdy to cudzy zapis na jego slot (private.decides_on_booking). Odmowy: SB066 wolajacy nie decyduje o tym zapisie (cudzy slot, wlasny zapis instruktora na swoim slocie albo brak zapisu), SB070 brak powodu, SB071 powod dluzszy niz 300 znakow, SB065 zapis nie jest oczekujacy, SB064 slot sie zaczal. Zwraca stan zapisu po zmianie (rejected) - odczyt zwrotny dla wolajacego.';

create or replace function private.bookings_awaiting_decision()
returns table (booking_id bigint)
language sql
stable
set search_path = ''
as $$
  select b.id
  from public.bookings b
  join public.schedule_days sd on sd.id = b.schedule_day_id
  where b.status = 'pending'
    and not private.booking_slot_started(sd.day, b.hour)
    -- Ta sama regula „kto decyduje o zapisie” co przyjecie i odrzucenie (#126, #165).
    and private.decides_on_booking(sd.stable_id, b.instructor_id, b.rider_id);
$$;

comment on function private.bookings_awaiting_decision() is
  'Zapisy oczekujace, ktorych slot sie nie zaczal, o ktorych decyduje wolajacy (private.decides_on_booking) - jedyny filtr licznika (count_pending_bookings) i listy (get_pending_bookings) zapisow do przyjecia. Wolany z funkcji security definer.';

drop function private.decides_on_slot(bigint, bigint);

-- Przydzial konia: instruktor przydziela go przy cudzych zapisach na swoj slot; wlasnemu zapisowi nie - ani przez
-- assign_my_slot_horse, ani bezposrednim UPDATE, ktory RLS przepuszcza jako zapis wlasny. Reszta jak w 20261209090000.
create or replace function public.enforce_booking_horse_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- auth.uid() NULL dla postgres (migracje, dane demo, testy) - wtedy przydzial jest dozwolony.
  -- Odwolanie czysci konia samo (bookings_cancellation odpala wczesniej - kolejnosc alfabetyczna),
  -- wiec jezdziec odwolujacy zapis z jawnym horse_id = null nie jest tu odrzucany.
  -- Wlasciciela do jego stadniny zawezaja polityki RLS; instruktor przychodzi przez
  -- assign_my_slot_horse (security definer, poza RLS), wiec tu decyduje instruktor zapisu - o ile to nie jego
  -- wlasny zapis (zlozony przed powiazaniem konta): nikt nie przydziela sobie konia.
  if new.horse_id is distinct from old.horse_id
     and new.status in ('pending', 'active')
     and (select auth.uid()) is not null
     and not private.is_stable_owner()
     and (old.instructor_id is distinct from private.current_instructor_id()
          or old.rider_id is not distinct from (select auth.uid())) then
    raise exception 'Konia do zapisu przydziela wlasciciel osrodka albo instruktor slotu' using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function public.enforce_booking_horse_assignment() is
  'Przydzial konia (#42, #71, #81, #124, #165): horse_id zapisu aktywnego (i oczekujacego) zmienia wlasciciel osrodka albo aktywny instruktor, do ktorego slotu nalezy zapis - o ile to nie jego wlasny zapis (42501 dla jezdzca, cudzego instruktora i instruktora przy wlasnym zapisie). Ktory kon wolno przydzielic i ze tylko zapisowi aktywnemu, pilnuje bookings_slot_rules (#115, #124), jeden zapis konia w godzinie - indeks bookings_horse_hour_key.';

-- ---------------------------------------------------------------------------
-- 3. Kto dziala na zapisie - z relacji do zapisu
-- ---------------------------------------------------------------------------

-- Odwolanie: cialo jak w 20261209090000 poza tym, kim jest odwolujacy. Dotad wyznaczal go rodzaj konta
-- (rider -> rider, instructor -> stable); teraz relacja do zapisu.
create or replace function public.enforce_booking_cancellation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := (select auth.uid());
  -- Strona zapisu, po ktorej jest wolajacy: jezdziec, gdy to jego zapis, inaczej osrodek (kto poza jezdzcem
  -- zmienia zapis, rozstrzyga RLS - wlasciciel osrodka). NULL dla postgres (migracje, dane demo, testy) -
  -- wtedy pole ustawia piszacy.
  v_actor text := case
    when v_account is null then null
    when old.rider_id = v_account then 'rider'
    else 'stable'
  end;
begin
  if old.status in ('cancelled', 'rejected') then
    if new.status is distinct from old.status or new.cancelled_by is distinct from old.cancelled_by then
      raise exception 'Odwolanego ani odrzuconego zapisu nie mozna przywrocic ani zmienic'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.status = 'cancelled' then
    -- Brak pola zostawiamy CHECK-owi spojnosci (23514) - tu tylko wpis innej strony.
    if v_actor is not null and new.cancelled_by is not null and new.cancelled_by <> v_actor then
      raise exception 'Jako odwolujacego mozna wpisac wylacznie siebie (%)', v_actor
        using errcode = '42501';
    end if;
    -- Odwolanie zwalnia konia w tej godzinie.
    new.horse_id := null;
  end if;

  return new;
end;
$$;

comment on function public.enforce_booking_cancellation() is
  'Odwolanie zapisu (#41, #124, #165): odwolujacy = strona zapisu, po ktorej jest wolajacy - rider, gdy to jego zapis, inaczej stable - z relacji do zapisu, nie z rodzaju konta; wpis innej strony 42501. Przydzial konia czyszczony; odwolanego ani odrzuconego zapisu nie da sie przywrocic ani zmienic (42501). Spojnosc pola ze statusem pilnuje CHECK bookings_cancelled_by_consistency_check.';

-- Maszyna stanow: cialo jak w 20261209090000 poza tym, kto wycofuje zapis oczekujacy - jezdziec tego zapisu,
-- a nie kazde konto rodzaju rider.
create or replace function public.enforce_booking_state_machine()
returns trigger
language plpgsql
-- SECURITY INVOKER celowo: regula dotyczy wylacznie zapisow z aplikacji (rola authenticated). Funkcje
-- bazy (przyjecie, zapis grafiku) dzialaja jako wlasciciel i zmieniaja stan wedlug wlasnych regul; postgres
-- (seed, dane demo, testy) pisze bez ograniczen.
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Stan 'pending' wymusza polityka INSERT; tu prog czasu, dotad pilnowany tylko w endpoincie.
    if private.schedule_slot_started(new.schedule_day_id, new.hour) then
      raise exception 'Slot o godzinie % juz sie zaczal', new.hour using errcode = 'SB064';
    end if;
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  -- Jedyna zmiana stanu z aplikacji to odwolanie: jezdziec zapisu - oczekujacego albo aktywnego,
  -- osrodek - tylko aktywnego (zapis oczekujacy osrodek odrzuca). Przyjecie i odrzucenie to funkcje bazy.
  if new.status = 'cancelled'
     and (old.status = 'active' or (old.status = 'pending' and old.rider_id = (select auth.uid()))) then
    return new;
  end if;

  raise exception 'Niedozwolona zmiana stanu zapisu: % -> %', old.status, new.status
    using errcode = '42501';
end;
$$;

comment on function public.enforce_booking_state_machine() is
  'Maszyna stanow zapisu dla roli authenticated (#124, #165): zapis z aplikacji na slot, ktory sie zaczal - SB064; zmiana stanu tylko przez odwolanie (jezdziec zapisu: oczekujacy albo aktywny, osrodek: aktywny), inne - 42501. Kto jest jezdzcem, wynika z zapisu (rider_id), nie z rodzaju konta. Przyjecie: public.accept_booking.';
