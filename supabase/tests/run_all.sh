#!/usr/bin/env bash
#
# Runner dowodow gwarancji bazodanowych (context/foundation/test-plan.md, §3 faza 1).
# Uruchamia po kolei wszystkie skrypty z tego katalogu i konczy kodem 1, jesli
# ktorykolwiek padl. Wykonuje wszystkie, nie przerywa na pierwszym - log z CI ma
# pokazac pelny obraz.
#
# Uzycie:  npm run test:db
#   lokalnie: dzialajacy stack (`npx supabase start`) i seed z DZISIAJ (`npx supabase db reset`)
#   w CI:     po `npx supabase db start` (sam Postgres z migracjami i seedem)
# Zmienne:  DB_URL (patrz _psql.sh), ATTEMPTS i BARRIER_SECONDS (skrypt wspolbieznosci)
#
# Seed liczy `current_date + 1` w chwili ladowania; po dobie dni z seeda to "dzis"
# i filtry `current_date + 1` w skryptach nic nie znajduja. Dlatego runner sprawdza
# swiezosc seeda i odmawia z komunikatem zamiast dawac falszywe wyniki.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_psql.sh
source "$SCRIPT_DIR/_psql.sh" || exit 1

echo "Klient psql: $PSQL_MODE${PSQL_CONTAINER:+ ($PSQL_CONTAINER)}"

# 1. Gotowosc bazy - na zimnym runnerze pierwsze polaczenie po starcie bywa odrzucane,
#    a tuz po inicjalizacji serwer moze jeszcze robic restart. Wymagamy trzech kolejnych
#    udanych polaczen w odstepie sekundy, zeby nie wystartowac w srodku restartu.
ready=0
streak=0
for _ in $(seq 1 60); do
  if psql_run -tAq -c "select case when pg_is_in_recovery() then 'recovery' else 'ok' end" 2>/dev/null | grep -q '^ok'; then
    streak=$((streak + 1))
    if [ "$streak" -ge 3 ]; then
      ready=1
      break
    fi
  else
    streak=0
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "BLAD: baza nie odpowiada stabilnie ($PSQL_TARGET). Uruchom 'npx supabase start' albo 'npx supabase db start'." >&2
  exit 1
fi
echo "Baza gotowa: $(q "select 'PostgreSQL ' || current_setting('server_version') || ', start ' || to_char(pg_postmaster_start_time(), 'HH24:MI:SS')")"

# 2. Swiezosc seeda.
fresh="$(q "select exists (select 1 from public.schedule_days where day = current_date + 1)")"
if [ "$fresh" != "t" ]; then
  echo "BLAD: Seed jest nieaktualny (dni z seeda nie sa na jutro). Uruchom 'npx supabase db reset'." >&2
  exit 1
fi

# 3. Skrypty - kolejnosc ma znaczenie: skrypty .sql cofaja zmiany (ROLLBACK),
#    skrypt wspolbieznosci pisze do bazy i sprzata po sobie, wiec idzie ostatni.
run_sql() { psql_run -v ON_ERROR_STOP=1 -q < "$SCRIPT_DIR/$1"; }

results=()
failures=0
run_one() {
  local name="$1"
  shift
  echo
  echo "### $name"
  if "$@"; then
    results+=("PASS  $name")
  else
    results+=("FAIL  $name")
    failures=$((failures + 1))
  fi
}

run_one "rls_isolation.sql" run_sql rls_isolation.sql
run_one "schedule_change_guardrails.sql" run_sql schedule_change_guardrails.sql
run_one "rider_deletion_anonymisation.sql" run_sql rider_deletion_anonymisation.sql
run_one "instructors_name_and_access.sql" run_sql instructors_name_and_access.sql
run_one "schedule_day_save.sql" run_sql schedule_day_save.sql
run_one "booking_seats.sql" run_sql booking_seats.sql
run_one "stable_booking_actions.sql" run_sql stable_booking_actions.sql
run_one "stable_owner_account.sql" run_sql stable_owner_account.sql
run_one "instructor_account_access.sql" run_sql instructor_account_access.sql
run_one "instructor_invitation_acceptance.sql" run_sql instructor_invitation_acceptance.sql
run_one "instructor_horse_assignment.sql" run_sql instructor_horse_assignment.sql
run_one "schedule_permission.sql" run_sql schedule_permission.sql
run_one "schedule_arranging.sql" run_sql schedule_arranging.sql
run_one "instructor_month_summary.sql" run_sql instructor_month_summary.sql
run_one "settlement_rates.sql" run_sql settlement_rates.sql
run_one "settlement_extra_costs.sql" run_sql settlement_extra_costs.sql
run_one "places.sql" run_sql places.sql
run_one "boarding_horses.sql" run_sql boarding_horses.sql
run_one "training_slots.sql" run_sql training_slots.sql
run_one "boarder_account_deletion.sql" run_sql boarder_account_deletion.sql
run_one "boarding_fees.sql" run_sql boarding_fees.sql
run_one "place_occupancy.sql" run_sql place_occupancy.sql
run_one "instructor_boarder.sql" run_sql instructor_boarder.sql
run_one "booking_states.sql" run_sql booking_states.sql
run_one "booking_acceptance.sql" run_sql booking_acceptance.sql
run_one "booking_rejection.sql" run_sql booking_rejection.sql
run_one "booking_notifications.sql" run_sql booking_notifications.sql
run_one "instructor_booking_decisions.sql" run_sql instructor_booking_decisions.sql
run_one "schedule_change_rejection.sql" run_sql schedule_change_rejection.sql
run_one "waiting_counts.sql" run_sql waiting_counts.sql
run_one "person_account_instructor_link.sql" run_sql person_account_instructor_link.sql
run_one "booking_both_sides.sql" run_sql booking_both_sides.sql
run_one "instructor_account_conversion.sh" bash "$SCRIPT_DIR/instructor_account_conversion.sh"
run_one "notification_spaces.sql" run_sql notification_spaces.sql
run_one "instructor_invitation_session_acceptance.sql" run_sql instructor_invitation_session_acceptance.sql
run_one "instructor_change_of_stable.sql" run_sql instructor_change_of_stable.sql
run_one "instructor_detach.sql" run_sql instructor_detach.sql
run_one "instructor_name_from_account.sql" run_sql instructor_name_from_account.sql
run_one "instructor_invitation_by_email.sql" run_sql instructor_invitation_by_email.sql
run_one "instructor_invitation_email_limits.sql" run_sql instructor_invitation_email_limits.sql
run_one "instructor_requires_account.sql" run_sql instructor_requires_account.sql
run_one "instructor_invitations_own_read.sql" run_sql instructor_invitations_own_read.sql
run_one "boarding_horse_notification.sql" run_sql boarding_horse_notification.sql
run_one "stable_horse_names.sql" run_sql stable_horse_names.sql
run_one "stable_search.sql" run_sql stable_search.sql
run_one "concurrent_seat_booking.sh" bash "$SCRIPT_DIR/concurrent_seat_booking.sh"
run_one "concurrent_invitation_acceptance.sh" bash "$SCRIPT_DIR/concurrent_invitation_acceptance.sh"
run_one "concurrent_invitation_email_limits.sh" bash "$SCRIPT_DIR/concurrent_invitation_email_limits.sh"

echo
echo "=== Podsumowanie ==="
printf '%s\n' "${results[@]}"

if [ "$failures" -gt 0 ]; then
  echo "FAIL: $failures z ${#results[@]} skryptow nie przeszlo" >&2
  exit 1
fi
echo "PASS: wszystkie dowody gwarancji bazodanowych przeszly"
exit 0
