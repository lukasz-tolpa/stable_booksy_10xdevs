#!/usr/bin/env bash
#
# Dowod przyjecia zaproszenia z sesji przy rownoleglych zadaniach (#171, spec #162, ADR-0007).
#
# Weryfikacja w jednej sesji (instructor_invitation_session_acceptance.sql) dowodzi tylko, ze odmowy istnieja;
# ten skrypt dowodzi, ze public.accept_instructor_invitation trzyma je, gdy zadania sie nakladaja:
#
#   1. Jeden link, N jednoczesnych przyjec z sesji konta, na ktorego adres wystawiono zaproszenie (dwa klikniecia,
#      dwie karty): wygrywa DOKLADNIE jedno, pozostale widza zaproszenie wykorzystane (SB019). To blokada wiersza
#      zaproszenia (FOR UPDATE) - bez niej przegrany doszedlby do instruktora i dostal SB022 albo powiazal konto
#      drugi raz.
#   2. Dwa linki do dwoch instruktorow (dwa osrodki), jedno konto, przyjecia jednoczesne: wygrywa jedno, drugie
#      dostaje SB093 (konto powiazane juz z innym instruktorem) i jego zaproszenie zostaje zywe. To blokada
#      wiersza konta - bez niej przegrany wpadlby na unikalnosc instructors.account_id (23505), czyli aplikacja
#      pokazalaby awarie zamiast powodu.
#   3. Aktywacja przez wlasciciela i zmiana osrodka naraz (#180): konto ma instruktora zdezaktywowanego przez
#      wlasciciela B i przyjmuje z potwierdzeniem zaproszenie osrodka A, a wlasciciel B w tej samej chwili aktywuje
#      swojego instruktora. W kazdej kolejnosci konto konczy z DOKLADNIE jednym aktywnym instruktorem: albo
#      aktywacja przechodzi, a przyjecie dezaktywuje go jako dawnego, albo aktywacja dostaje SB102 (konto uczy
#      juz gdzie indziej).
#
# Odmowa z innym kodem (SB020, SB022, 23505, zakleszczenie 40P01) to blad - FAIL.
#
# Jako kto: zaproszenia wystawiaja wlasciciele z seeda ze swoich sesji (issue_instructor_invitation), przyjecia
# ida z sesji kont tymczasowych (auth.users - profil zaklada handle_new_user). Przygotowanie i odczyt kontrolny
# jako postgres.
#
# Sprzatanie (takze po bledzie): usuniecie kont tymczasowych zeruje powiazania (FK on delete set null),
# usuniecie tymczasowych instruktorow kasuje ich zaproszenia (FK on delete cascade).
#
# Wymaga uruchomionego lokalnego stacku (`npx supabase start`) i swiezego seeda.
# Uzycie:  npm run test:db                                         (wszystkie dowody, z runnerem)
#          bash supabase/tests/concurrent_invitation_acceptance.sh (tylko ten skrypt)
# Zmienne: ATTEMPTS (domyslnie 4), BARRIER_SECONDS (domyslnie 0.5; CI: 1), HOLD_SECONDS (domyslnie 0.3),
#          DB_URL (patrz _psql.sh)

set -uo pipefail

ATTEMPTS="${ATTEMPTS:-4}"
# Bariera - ile kazde polaczenie czeka przed przyjeciem, zeby wszystkie procesy psql zdazyly sie zestawic.
BARRIER_SECONDS="${BARRIER_SECONDS:-0.5}"
# Przytrzymanie - ile transakcja czeka PO przyjeciu, a przed zatwierdzeniem: pozostale proby czytaja wtedy
# stan sprzed cudzego zatwierdzenia i jedynym, co je zatrzymuje, sa blokady wierszy.
HOLD_SECONDS="${HOLD_SECONDS:-0.3}"
for value in "$BARRIER_SECONDS" "$HOLD_SECONDS"; do
  case "$value" in
    ''|*[!0-9.]*|*.*.*) echo "BLAD: BARRIER_SECONDS i HOLD_SECONDS musza byc liczbami (np. 0.5 albo 1), jest: '$value'" >&2; exit 1 ;;
  esac
done
if [ "$ATTEMPTS" -lt 2 ]; then
  echo "BLAD: wymagane ATTEMPTS >= 2" >&2
  exit 1
fi
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# shellcheck source=_psql.sh
source "$SCRIPT_DIR/_psql.sh" || exit 1

OWNER_A="11111111-1111-1111-1111-111111111111"
OWNER_B="22222222-2222-2222-2222-222222222222"
STABLE_A="$(q "select id from public.stables where owner_id = '$OWNER_A'")"
STABLE_B="$(q "select id from public.stables where owner_id = '$OWNER_B'")"
if [ -z "$STABLE_A" ] || [ -z "$STABLE_B" ]; then
  echo "BLAD: brak danych demo. Uruchom 'npx supabase db reset'." >&2
  exit 1
fi

# Konta tymczasowe: jedno do jednego linku, drugie do dwoch linkow.
ONE_LINK="171c0de0-0000-4000-8000-000000000001"
TWO_LINKS="171c0de0-0000-4000-8000-000000000002"
ONE_LINK_EMAIL="jeden.link@example.com"
TWO_LINKS_EMAIL="dwa.linki@example.com"
REACTIVATED="171c0de0-0000-4000-8000-000000000003"
REACTIVATED_EMAIL="aktywacja.naraz@example.com"
NAME_PREFIX="Rownolegle zaproszenie"

# Polecenie z sesji konta: SET ROLE + claims + wlasciwe SQL w jednym `-c`, czyli w jednej transakcji.
as_account_sql() {
  local account="$1" sql="$2"
  printf "set role authenticated; set request.jwt.claims = '{\"sub\":\"%s\",\"role\":\"authenticated\"}'; %s" "$account" "$sql"
}

accept_sql() {
  local account="$1" token="$2"
  as_account_sql "$account" "select pg_sleep($BARRIER_SECONDS); select public.accept_instructor_invitation('$token'); select pg_sleep($HOLD_SECONDS);"
}

cleanup() {
  # Instruktorzy kont tymczasowych najpierw: ich nazwe moze nadpisac konto, wiec nie zawsze pasuja do prefiksu.
  psql_run -q -c "delete from public.instructors where account_id::text like '171c0de0-0000-4000-8000-%'" >/dev/null
  psql_run -q -c "delete from auth.users where id::text like '171c0de0-0000-4000-8000-%'" >/dev/null
  psql_run -q -c "delete from public.instructors where name like '$NAME_PREFIX %'" >/dev/null
}
cleanup

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"; cleanup' EXIT

psql_run -v ON_ERROR_STOP=1 -q -c "
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    ('00000000-0000-0000-0000-000000000000', '$ONE_LINK', 'authenticated', 'authenticated', '$ONE_LINK_EMAIL',
     '{\"role\":\"rider\",\"full_name\":\"Jeden Link\"}', now(), now()),
    ('00000000-0000-0000-0000-000000000000', '$TWO_LINKS', 'authenticated', 'authenticated', '$TWO_LINKS_EMAIL',
     '{\"role\":\"rider\",\"full_name\":\"Dwa Linki\"}', now(), now()),
    ('00000000-0000-0000-0000-000000000000', '$REACTIVATED', 'authenticated', 'authenticated', '$REACTIVATED_EMAIL',
     '{\"role\":\"rider\",\"full_name\":\"Aktywacja Naraz\"}', now(), now());
  insert into public.instructors (stable_id, name) values
    ($STABLE_A, '$NAME_PREFIX 1'), ($STABLE_A, '$NAME_PREFIX 2'), ($STABLE_B, '$NAME_PREFIX 3'),
    ($STABLE_A, '$NAME_PREFIX 5');
  -- Instruktor konta zdezaktywowany przez wlasciciela B (powiazanie zostaje).
  insert into public.instructors (stable_id, name, account_id, active) values
    ($STABLE_B, '$NAME_PREFIX 4', '$REACTIVATED', false);
" >/dev/null || { echo "BLAD: nie udalo sie zalozyc kont i instruktorow tymczasowych" >&2; exit 1; }

instructor_id() { q "select id from public.instructors where name = '$NAME_PREFIX $1'"; }

# Zaproszenie wystawione z sesji wlasciciela; token zwraca baza raz - trzymamy go tylko w tym procesie.
invite() {
  local owner="$1" instructor="$2" email="$3"
  psql_run -v ON_ERROR_STOP=1 -tAq -c \
    "$(as_account_sql "$owner" "select token from public.issue_instructor_invitation($instructor, '$email');")" | tr -d '\r\n'
}

linked_account() { q "select coalesce(account_id::text, '') from public.instructors where id = $1"; }
accepted() { q "select count(*) from public.instructor_invitations where instructor_id = $1 and accepted_at is not null"; }
live() { q "select count(*) from public.instructor_invitations where instructor_id = $1 and accepted_at is null and revoked_at is null and expires_at > now()"; }

I1="$(instructor_id 1)"
I2="$(instructor_id 2)"
I3="$(instructor_id 3)"
T1="$(invite "$OWNER_A" "$I1" "$ONE_LINK_EMAIL")"
T2="$(invite "$OWNER_A" "$I2" "$TWO_LINKS_EMAIL")"
T3="$(invite "$OWNER_B" "$I3" "$TWO_LINKS_EMAIL")"
I4="$(q "select id from public.instructors where account_id = '$REACTIVATED'")"
I5="$(instructor_id 5)"
T5="$(invite "$OWNER_A" "$I5" "$REACTIVATED_EMAIL")"
for token in "$T1" "$T2" "$T3" "$T5"; do
  case "$token" in
    ''|*[!0-9a-f]*) echo "BLAD: nie udalo sie wystawic zaproszen tymczasowym instruktorom" >&2; exit 1 ;;
  esac
done

status=0

# Odmowy przegranych: kazda musi niesc oczekiwany kod.
wrong_refusals() {
  local pattern="$1" expected="$2" wrong=0 f
  for f in $pattern; do
    [ -s "$f" ] || continue
    grep -q "$expected" "$f" || wrong=$((wrong + 1))
  done
  echo "$wrong"
}

# --- 1. Jeden link, N jednoczesnych przyjec z sesji tego samego konta. ---
pids=()
for i in $(seq 1 "$ATTEMPTS"); do
  psql_run -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -q -c "$(accept_sql "$ONE_LINK" "$T1")" \
    >"$TMP/one_out_$i" 2>"$TMP/one_err_$i" &
  pids+=("$!")
done
successes=0
for pid in "${pids[@]}"; do
  wait "$pid" && successes=$((successes + 1))
done
wrong="$(wrong_refusals "$TMP/one_err_*" "SB019")"

echo "Jeden link: prob $ATTEMPTS | przyjecia: $successes | odmowy: $((ATTEMPTS - successes)) | instruktor powiazany z: $(linked_account "$I1") | zaproszenie przyjete: $(accepted "$I1")"

if [ "$successes" -ne 1 ]; then
  echo "FAIL: z $ATTEMPTS rownoleglych przyjec jednego linku oczekiwano dokladnie 1, bylo $successes" >&2
  status=1
fi
if [ "$wrong" -gt 0 ]; then
  echo "FAIL: $wrong odmow z innego powodu niz SB019 (zaproszenie wykorzystane):" >&2
  cat "$TMP"/one_err_* >&2
  status=1
fi
if [ "$(linked_account "$I1")" != "$ONE_LINK" ] || [ "$(accepted "$I1")" != "1" ]; then
  echo "FAIL: po rownoleglych przyjeciach instruktor nie jest powiazany z kontem albo zaproszenie nie jest przyjete" >&2
  status=1
fi

# --- 2. Dwa linki do dwoch instruktorow, jedno konto, przyjecia jednoczesne. ---
psql_run -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -q -c "$(accept_sql "$TWO_LINKS" "$T2")" >"$TMP/two_out_2" 2>"$TMP/two_err_2" &
pid_a="$!"
psql_run -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -q -c "$(accept_sql "$TWO_LINKS" "$T3")" >"$TMP/two_out_3" 2>"$TMP/two_err_3" &
pid_b="$!"
successes=0
wait "$pid_a" && successes=$((successes + 1))
wait "$pid_b" && successes=$((successes + 1))
wrong="$(wrong_refusals "$TMP/two_err_*" "SB093")"
links="$(q "select count(*) from public.instructors where account_id = '$TWO_LINKS'")"
accepted_total="$(( $(accepted "$I2") + $(accepted "$I3") ))"
live_total="$(( $(live "$I2") + $(live "$I3") ))"

echo "Dwa linki: przyjecia: $successes | odmowy: $((2 - successes)) | powiazania konta: $links | zaproszenia przyjete: $accepted_total | zywe: $live_total"

if [ "$successes" -ne 1 ]; then
  echo "FAIL: z 2 rownoleglych przyjec dwoch linkow przez jedno konto oczekiwano dokladnie 1, bylo $successes" >&2
  cat "$TMP"/two_err_* >&2
  status=1
fi
if [ "$wrong" -gt 0 ]; then
  echo "FAIL: odmowa z innego powodu niz SB093 (konto powiazane z innym instruktorem):" >&2
  cat "$TMP"/two_err_* >&2
  status=1
fi
if [ "$links" != "1" ] || [ "$accepted_total" != "1" ] || [ "$live_total" != "1" ]; then
  echo "FAIL: oczekiwano 1 powiazania konta, 1 zaproszenia przyjetego i 1 nadal zywego" >&2
  status=1
fi

# --- 3. Aktywacja przez wlasciciela B i potwierdzona zmiana osrodka do A naraz. ---
psql_run -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -q -c "$(as_account_sql "$REACTIVATED"   "select pg_sleep($BARRIER_SECONDS); select public.accept_instructor_invitation('$T5', true); select pg_sleep($HOLD_SECONDS);")"   >"$TMP/race_out_accept" 2>"$TMP/race_err_accept" &
pid_a="$!"
psql_run -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -q -c "$(as_account_sql "$OWNER_B"   "select pg_sleep($BARRIER_SECONDS); update public.instructors set active = true where id = $I4; select pg_sleep($HOLD_SECONDS);")"   >"$TMP/race_out_activate" 2>"$TMP/race_err_activate" &
pid_b="$!"
accept_ok=0
activate_ok=0
wait "$pid_a" && accept_ok=1
wait "$pid_b" && activate_ok=1
active_total="$(q "select count(*) from public.instructors where account_id = '$REACTIVATED' and active")"
active_at_a="$(q "select count(*) from public.instructors where id = $I5 and active and account_id = '$REACTIVATED'")"

echo "Aktywacja i zmiana osrodka naraz: przyjecie: $accept_ok | aktywacja: $activate_ok | aktywni instruktorzy konta: $active_total"

if [ "$accept_ok" -ne 1 ] || [ "$active_total" != "1" ] || [ "$active_at_a" != "1" ]; then
  echo "FAIL: oczekiwano przyjetej zmiany osrodka i dokladnie 1 aktywnego instruktora konta (w osrodku A)" >&2
  cat "$TMP"/race_err_* >&2
  status=1
fi
if [ "$activate_ok" -ne 1 ] && ! grep -q "SB102" "$TMP/race_err_activate"; then
  echo "FAIL: aktywacja odmowiona z innego powodu niz SB102:" >&2
  cat "$TMP/race_err_activate" >&2
  status=1
fi

if [ "$status" -eq 0 ]; then
  echo "PASS: aktywacja przez wlasciciela i zmiana osrodka naraz zostawiaja kontu dokladnie jednego aktywnego instruktora"
  echo "PASS: z $ATTEMPTS rownoleglych przyjec jednego linku przeszlo dokladnie jedno, pozostale widza zaproszenie wykorzystane (SB019); z dwoch linkow przyjetych naraz przez jedno konto przeszedl jeden, drugi dostal SB093 i zostal zywy"
fi
exit "$status"
