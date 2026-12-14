-- Nazwa instruktora z konta (#179, spec #177, ADR-0008, GLOSSARY "Instruktor").
--
-- Nazwa instruktora z kontem to imie i nazwisko z tego konta (`profiles.full_name`). Zostaje kolumna
-- `instructors.name` - czyta ja wiele zapytan, widokow i funkcji, a jezdziec nie ma dostepu do cudzego
-- profilu (RLS) - ale jest kopia utrzymywana wylacznie przez baze:
--   * instruktor, ktory dostaje konto albo powstaje z kontem (przyjecie zaproszenia, zalozenie osrodka),
--     bierze nazwe z profilu; nazwy instruktora z kontem nie da sie wpisac obok konta (takze jako postgres)
--     - wyzwalacz instructors_name_from_account,
--   * zmiana imienia i nazwiska w profilu przepisuje nazwe wszystkich instruktorow tego konta
--     - wyzwalacz profiles_full_name_to_instructors; profil bez imienia i nazwiska nazwy nie rusza,
--   * instruktor bez konta zachowuje zapisana nazwe (do usuniecia takich instruktorow, #182).
-- Funkcji przyjecia zaproszenia nie trzeba zmieniac: ustawia account_id, a wyzwalacz robi reszte.
--
-- Unikalnosc nazwy w osrodku znika (dwie "Anny Kowalskie" moga uczyc w jednym osrodku): indeks
-- instructors_stable_name_key usuniety.
--
-- Zakladanie osrodka: public.create_stable(name, city) - bez nazwy instruktora; instruktor wlasciciela
-- nazywa sie tak jak jego konto.
--
-- Nowy kod odmowy:
--   SB101  instruktor z kontem bez imienia i nazwiska (konto bez full_name) - m.in. create_stable
-- Dowody: supabase/tests/instructor_name_from_account.sql, stable_owner_account.sql,
-- instructors_name_and_access.sql.

-- ---------------------------------------------------------------------------
-- 1. Unikalnosc nazwy znika
-- ---------------------------------------------------------------------------

drop index public.instructors_stable_name_key;

-- ---------------------------------------------------------------------------
-- 2. Nazwa instruktora z kontem pochodzi z konta
-- ---------------------------------------------------------------------------

create or replace function private.instructor_name_from_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text;
begin
  if new.account_id is null then
    return new;
  end if;

  select nullif(btrim(p.full_name), '') into v_full_name
  from public.profiles p
  where p.id = new.account_id;

  if v_full_name is null then
    raise exception 'Konto instruktora nie ma imienia i nazwiska' using errcode = 'SB101';
  end if;

  new.name := v_full_name;
  return new;
end;
$$;

comment on function private.instructor_name_from_account() is
  'Nazwa instruktora z kontem = imie i nazwisko z profilu konta (#179, ADR-0008). SB101: konto bez imienia i nazwiska.';

revoke execute on function private.instructor_name_from_account() from public, anon, authenticated;

create trigger instructors_name_from_account
before insert or update of name, account_id on public.instructors
for each row execute function private.instructor_name_from_account();

create or replace function private.profile_full_name_to_instructors()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(new.full_name), '') is not null then
    -- Nazwe ustawia wyzwalacz instructors_name_from_account (z profilu).
    update public.instructors i
       set name = btrim(new.full_name)
     where i.account_id = new.id
       and i.name is distinct from btrim(new.full_name);
  end if;
  return null;
end;
$$;

comment on function private.profile_full_name_to_instructors() is
  'Zmiana imienia i nazwiska w profilu przepisuje nazwe wszystkich instruktorow konta (#179, ADR-0008). Pusty profil nazwy nie rusza.';

revoke execute on function private.profile_full_name_to_instructors() from public, anon, authenticated;

create trigger profiles_full_name_to_instructors
after update of full_name on public.profiles
for each row
when (new.full_name is distinct from old.full_name)
execute function private.profile_full_name_to_instructors();

-- ---------------------------------------------------------------------------
-- 3. Zakladanie osrodka bez nazwy instruktora
-- ---------------------------------------------------------------------------

drop function public.create_stable(text, text, text);

create function public.create_stable(p_name text, p_city text)
returns bigint
language plpgsql
-- SECURITY DEFINER celowo: rola authenticated nie ma INSERT na stables ani na instructors.account_id.
-- Wlasciciela bierze z sesji, nigdy z argumentu; nazwe instruktora wlasciciela - z jego konta.
security definer
set search_path = ''
as $$
declare
  v_account uuid := auth.uid();
  v_stable bigint;
begin
  if v_account is null or private.current_role() is distinct from 'instructor' then
    raise exception 'Osrodek zaklada wylacznie konto instruktora' using errcode = '42501';
  end if;

  -- Konto instruktora nalezy do jednego osrodka; drugi rownolegly zapis odbije sie od
  -- stables_owner_id_key albo instructors_account_id_key (tez 23505).
  if exists (select 1 from public.instructors i where i.account_id = v_account) then
    raise exception 'Konto jest juz instruktorem osrodka' using errcode = '23505';
  end if;

  insert into public.stables (owner_id, name, city)
  values (v_account, p_name, p_city)
  returning id into v_stable;

  -- Nazwe (imie i nazwisko z konta) wpisuje wyzwalacz instructors_name_from_account; SB101, gdy jej brak.
  insert into public.instructors (stable_id, name, account_id)
  values (v_stable, '', v_account);

  return v_stable;
end;
$$;

comment on function public.create_stable(text, text) is
  'Zakladanie osrodka (#71, #179): osrodek i instruktor wlasciciel powiazany z kontem, z nazwa z konta, w jednej transakcji. Kody: 42501 konto nie-instructor, 23505 konto juz powiazane z instruktorem, 23514 pusta nazwa osrodka/miejscowosc, SB101 konto bez imienia i nazwiska.';

revoke execute on function public.create_stable(text, text) from public, anon;
grant execute on function public.create_stable(text, text) to authenticated;
