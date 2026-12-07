#!/usr/bin/env bash
#
# Dowod limitow wysylki e-maili z zaproszeniami przy rownoleglych rezerwacjach (#187, spec #184).
#
# Weryfikacja w jednej sesji (instructor_invitation_email_limits.sql) dowodzi tylko, ze limity istnieja; ten skrypt
# dowodzi, ze public.reserve_invitation_email trzyma je, gdy zadania sie nakladaja:
#
#   1. Limit adresu: N osrodkow ma otwarte zaproszenie na ten sam adres i rezerwuje naraz - prawo do wysylki dostaje
#      DOKLADNIE jeden. To blokada adresu: bez niej kazdy czyta rejestr sprzed cudzego zatwierdzenia.
#   2. Limit osrodka: osrodek ma 19 prob z ostatniej doby i N zaproszen na rozne adresy rezerwowanych naraz -
#      DOKLADNIE jedno dostaje dwudzieste miejsce. To blokada osrodka.
#   3. Jedno zaproszenie rezerwowane N razy naraz - prawo dostaje DOKLADNIE jedno zadanie.
#
# Przegrani dostaja `false`; kazdy blad (np. zakleszczenie 40P01) to FAIL.
#
# Jako kto: zaproszenia i rezerwacje ida z sesji wlascicieli tymczasowych osrodkow (konta 187c0de0-…, osrodek zaklada
# create_stable). Przygotowanie i odczyt kontrolny jako postgres.
#
# Sprzatanie (takze po bledzie): wpisy rejestru osrodkow tymczasowych (rejestr nie ma kluczy obcych), potem konta -
# z nimi znikaja osrodki i zaproszenia.
#
# Wymaga uruchomionego lokalnego stacku (`npx supabase start`).
# Uzycie:  npm run test:db                                           (wszystkie dowody, z runnerem)
#          bash supabase/tests/concurrent_invitation_email_limits.sh (tylko ten skrypt)
# Zmienne: ATTEMPTS (domyslnie 4, najwyzej 9), BARRIER_SECONDS (domyslnie 0.5; CI: 1), HOLD_SECONDS (domyslnie 0.3),
#          DB_URL (patrz _psql.sh)

set -uo pipefail

ATTEMPTS="${ATTEMPTS:-4}"
# Bariera - ile kazde polaczenie czeka przed rezerwacja, zeby wszystkie procesy psql zdazyly sie zestawic.
BARRIER_SECONDS="${BARRIER_SECONDS:-0.5}"
# Przytrzymanie - ile transakcja czeka PO rezerwacji, a przed zatwierdzeniem: pozostale proby nie widza jej wpisu
# i zatrzymuja je tylko blokady.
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
# Kont tymczasowych jest tyle, ile prob; ostatnia cyfra id to numer konta.
[ "$ATTEMPTS" -le 9 ] || ATTEMPTS=9
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# shellcheck source=_psql.sh
source "$SCRIPT_DIR/_psql.sh" || exit 1

owner() { echo "187c0de0-0000-4000-8000-00000000000$1"; }
TEMP_STABLES="select id from public.stables where owner_id::text like '187c0de0-%'"

# Polecenie z sesji konta: SET ROLE + claims + wlasciwe SQL w jednym `-c`, czyli w jednej transakcji.
as_account() {
  local account="$1" sql="$2"
  psql_run -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -tAq -c \
    "set role authenticated; set request.jwt.claims = '{\"sub\":\"$account\",\"role\":\"authenticated\"}'; $sql"
}

cleanup() {
  psql_run -q -c "delete from public.invitation_email_attempts where stable_id in ($TEMP_STABLES)" >/dev/null
  psql_run -q -c "delete from auth.users where id::text like '187c0de0-%'" >/dev/null
}
cleanup

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"; cleanup' EXIT

for i in $(seq 1 "$ATTEMPTS"); do
  psql_run -v ON_ERROR_STOP=1 -q -c "
    insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', '$(owner "$i")', 'authenticated', 'authenticated',
            'limit.naraz.wlasciciel.$i@example.com',
            '{\"role\":\"instructor\",\"full_name\":\"Limit Naraz $i\"}', now(), now());" >/dev/null \
    && as_account "$(owner "$i")" "select public.create_stable('Limit Naraz $i', 'Tarnow');" >/dev/null \
    || { echo "BLAD: nie udalo sie zalozyc osrodkow tymczasowych" >&2; exit 1; }
done

# Zaproszenie z sesji wlasciciela nr $1 na adres $2; wypisuje id.
invite() {
  as_account "$(owner "$1")" "select invitation_id from public.invite_instructor('$2');" | tr -d '\r\n'
}

status=0

# Rezerwacje naraz: race <nazwa> <wlasciciel:zaproszenie>... - dokladnie jedna ma dostac prawo, zadna nie moze zawiesc.
race() {
  local name="$1" pair pid i=0 granted=0 refused=0 errors=0 pids=()
  shift
  for pair in "$@"; do
    case "$pair" in
      *:|*:*[!0-9]*) echo "BLAD: nie udalo sie wystawic zaproszen ($name)" >&2; exit 1 ;;
    esac
    i=$((i + 1))
    as_account "$(owner "${pair%%:*}")" "select pg_sleep($BARRIER_SECONDS);
      select 'wynik=' || public.reserve_invitation_email(${pair##*:}); select pg_sleep($HOLD_SECONDS);" \
      >"$TMP/$name.out.$i" 2>"$TMP/$name.err.$i" &
    pids+=("$!")
  done
  for pid in "${pids[@]}"; do
    wait "$pid" || errors=$((errors + 1))
  done
  granted="$(cat "$TMP/$name".out.* | grep -c 'wynik=true')"
  refused="$(cat "$TMP/$name".out.* | grep -c 'wynik=false')"
  echo "$name: prob $# | prawo do wysylki: $granted | odmowy: $refused | bledy: $errors"
  if [ "$granted" -ne 1 ] || [ "$refused" -ne $(($# - 1)) ] || [ "$errors" -ne 0 ]; then
    echo "FAIL: $name - z $# rownoleglych rezerwacji oczekiwano dokladnie 1 prawa do wysylki i $(($# - 1)) odmow" >&2
    cat "$TMP/$name".err.* >&2
    status=1
  fi
}

# --- 1. Jeden adres, N osrodkow. ---
pairs=()
for i in $(seq 1 "$ATTEMPTS"); do
  pairs+=("$i:$(invite "$i" "limit.naraz.adres@example.com")")
done
race "limit-adresu" "${pairs[@]}"

# --- 2. Osrodek z 19 probami, N roznych adresow. ---
psql_run -v ON_ERROR_STOP=1 -q -c "
  delete from public.invitation_email_attempts where stable_id in ($TEMP_STABLES);
  insert into public.invitation_email_attempts (stable_id, email_hash, attempted_at)
  select s.id, sha256(convert_to('limit.naraz.' || n, 'UTF8')), now() - interval '1 hour'
  from public.stables s, generate_series(1, 19) n where s.owner_id = '$(owner 1)';" >/dev/null \
  || { echo "BLAD: nie udalo sie przygotowac rejestru prob" >&2; exit 1; }
pairs=()
for i in $(seq 1 "$ATTEMPTS"); do
  pairs+=("1:$(invite 1 "limit.naraz.$i@example.com")")
done
race "limit-osrodka" "${pairs[@]}"
total="$(q "select count(*) from public.invitation_email_attempts a join public.stables s on s.id = a.stable_id where s.owner_id = '$(owner 1)'")"
if [ "$total" != "20" ]; then
  echo "FAIL: rejestr osrodka ma $total prob zamiast 20" >&2
  status=1
fi

# --- 3. Jedno zaproszenie, N zadan. ---
id="$(invite 2 "limit.naraz.jedno@example.com")"
pairs=()
for i in $(seq 1 "$ATTEMPTS"); do
  pairs+=("2:$id")
done
race "jedno-zaproszenie" "${pairs[@]}"

if [ "$status" -eq 0 ]; then
  echo "PASS: rownolegle rezerwacje nie przekraczaja limitu adresu, limitu osrodka ani jednego e-maila na zaproszenie"
fi
exit "$status"
