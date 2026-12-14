# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-09-09

## 1. Strategy

Tests follow three non-negotiable principles for this project:

1. **Cost × signal.** The cheapest test that gives a real signal for the
   risk wins. Do not promote to e2e because e2e "feels safer." Do not put a
   vision model on top of a deterministic visual diff that already catches
   the regression.
2. **User concerns are first-class evidence.** Risks anchored in "the
   team is worried about X, and the failure would surface somewhere in
   <area>" carry the same weight as PRD lines or hot-spot data.
3. **Risks are scenarios, not code locations.** This plan documents _what
   could fail_ and _why we believe it's likely_ — drawn from documents,
   interview, and codebase _signal_ (churn, structure, test base). It does
   NOT claim to know which line owns the failure. That knowledge is
   produced by `/10x-research` during each rollout phase. If the plan and
   research disagree about where the failure lives, research is the
   ground truth.

Hot-spot scope used for likelihood weighting: `src/`, `supabase/`, `.github/`
(excluded: `dist/`, `node_modules/`, generated `database.types.ts`, lockfile).
Window: 30 days to 2026-09-08, 42 commits.

Product context (from PRD): two roles (Ośrodek = stable admin, Jeździec =
rider), email + password auth, no payments. The single success criterion is
the end-to-end booking loop: stable sets the day's schedule, rider sees free
slots (hour × horse) and books without a collision. Oracle for every test in
this plan is the PRD's Business Logic and Guardrails sections, never the
current implementation.

## 2. Risk Map

The top failure scenarios this project must protect against, ordered by
risk = impact × likelihood. Risks are failure scenarios in user / business
terms, not test names. The Source column cites the _evidence that surfaced
this risk_ — never a specific file as "where the failure lives" (that is
research's job, see §1 principle #3).

| #   | Risk (failure scenario)                                                                                                                                                                                     | Impact | Likelihood | Source (evidence — not anchor)                                                                                                                                                             |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Two riders book the same horse at the same hour at the same moment and both bookings stay active — the stable has a double-booked horse                                                                     | High   | High       | PRD §Non-Functional Requirements (concurrency), PRD §Guardrails (no double booking); interview Q1, Q3; hot-spot dir `src/lib/bookings/` (19 changes/30d)                                   |
| 2   | Stable shortens the day's hours or removes a horse from the day and existing rider bookings vanish or silently become invalid, with no trace and no message                                                 | High   | Medium     | PRD §Open Questions #2 (schedule edits never delete bookings), archive `2026-08-11-daily-schedule-management/plan.md`; interview Q1, Q3; hot-spot dir `src/lib/schedule/` (10 changes/30d) |
| 3   | Rider clicks "Zapisz" and gets a success page without a booking in the database, or an unreadable error (e.g. `{}`), and does not know whether they have a ride                                             | High   | Medium     | interview Q1, Q2 (production error `{}` incident, 2026-09-07); hot-spot dir `src/pages/api/` (9 changes/30d)                                                                               |
| 4   | Abuse: a logged-in user reaches someone else's data by swapping an identifier — a rider cancels another rider's booking or calls a stable-only endpoint, a stable edits another stable's schedule or horses | High   | Medium     | PRD §Access Control + §Guardrails (stable modifies only own data), archive `2026-08-10-booking-data-schema/plan.md` (RLS isolation as foundation); interview Q4 (API endpoints untested)   |
| 5   | Rider sees a slot that should not be offered (outside working hours, horse not assigned that day, already taken) or does not see a genuinely free one, so they book wrongly or not at all                   | Medium | High       | PRD §Business Logic (slot rule), archive `2026-08-19-slot-booking-flow/plan.md`; hot-spot dir `src/lib/bookings/`                                                                          |
| 6   | The whole rider loop (catalogue → slots → booking → my bookings → cancel) stops working in the browser after a change and nobody notices until a user reports it                                            | High   | Medium     | PRD §Success Criteria (primary), roadmap north star S-04; interview Q2 (defects found only in review), Q4 (no browser-level test exists)                                                   |

Not on the map, by design: Supabase/Cloudflare outage (High impact, Low
likelihood — observability and the free-tier pause reminder, not a test);
"local vs UAT drift" (no concrete failure scenario — observability).

### Risk Response Guidance

| Risk | What would prove protection                                                                                                                                                                                                   | Must challenge                                                                                                 | Context `/10x-research` must ground                                                                                                                                                                   | Likely cheapest layer                                                                | Anti-pattern to avoid                                                                                                                               |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| #1   | With N parallel booking attempts on one horse-hour from separate connections, exactly one succeeds, the others get a readable refusal, and the slot has exactly one active booking afterwards                                 | "A uniqueness check in one session proves concurrency safety" — it does not; only separate connections do      | Where the guarantee lives (database constraint vs application code), how a rejected write surfaces to the endpoint, what "active" means for a cancelled booking, seed data available for the scenario | integration (real local Postgres, parallel writers)                                  | single-session assertion; mocking the database; asserting the current error string instead of "refusal + one active booking"                        |
| #2   | A schedule edit that collides with an existing booking (hour range no longer covers it, or its horse removed) is refused with a message and the booking is untouched; a non-colliding edit succeeds                           | "The application form prevents this so the database need not" — the guard must hold regardless of the client   | Where the guard lives, which codes/messages it produces, whether cancelled bookings count as collisions, seed data with a booking on the edited day                                                   | integration (database) + unit for the message mapping                                | implementation mirror (asserting whatever code the trigger currently returns); happy-path-only edit                                                 |
| #3   | After a successful booking the ride appears in "Moje zapisy" and in the stable's day list; after a refused booking the rider sees a Polish, specific message; no path returns success without a persisted row                 | "HTTP 302 after POST means the booking exists" — redirect is not persistence                                   | Entry point of the booking endpoint, how database errors are translated to user messages, what the success redirect carries, what happens on unexpected errors (including provider unreachable)       | e2e for the two user-visible outcomes + unit for error translation                   | asserting the raw provider message; testing only the happy path; treating `{}` or English provider text as acceptable                               |
| #4   | A request that names another user's resource (booking, stable, horse, schedule day) is refused and the data is unchanged, even though the caller is authenticated; a rider calling a stable-only endpoint gets a role refusal | "Logged in implies owner" and "the page never shows the button, so the endpoint is safe"                       | Which layer enforces ownership (RLS policies vs endpoint checks vs middleware), which identifiers each mutating endpoint accepts from the client, how role is resolved per request                    | integration (RLS with impersonated sessions) + endpoint-level call with a foreign id | testing only via the UI (which hides the button); over-mocking the auth layer; asserting "no rows visible" without also asserting "no rows changed" |
| #5   | For a known schedule (hours, horses, existing bookings) the offered slot set equals the PRD rule: hour in `[open, close)`, horse assigned that day, no active booking — and nothing else                                      | "The list is right because it matches the function output" — the oracle is the PRD rule, not the code          | Where slot availability is computed, whether it is computed once server-side, how "taken" is sourced (RLS hides other riders' bookings), boundary at `close` hour                                     | unit (pure logic, table-driven from PRD examples)                                    | oracle copied from implementation; missing boundary cases (close hour, cancelled booking, horse deactivated)                                        |
| #6   | A browser walks the rider loop end to end against seeded data and every step renders the expected state; a deliberate break in any step turns the test red                                                                    | "Unit tests on `src/lib` cover the loop" — they do not exercise SSR pages, forms, redirects or session cookies | Seeded accounts and data available to a browser, how sessions are established for tests, stable selectors (roles/labels) the pages expose, data isolation between runs                                | e2e (Playwright, 1–2 scenarios)                                                      | sleepy waits; brittle CSS selectors; shared mutable data across runs; asserting only that the page loaded                                           |

## 3. Phased Rollout

Each row is a discrete rollout phase that will open its own change folder
via `/10x-new`. Status moves left-to-right through the values below; the
orchestrator updates Status as artifacts appear on disk.

| #   | Phase name                   | Goal (one line)                                                                                                                          | Risks covered | Test types              | Status   | Change folder                                                    |
| --- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ----------------------- | -------- | ---------------------------------------------------------------- |
| 1   | Database guarantees in CI    | Prove no double booking, no silent booking loss on schedule edits and no cross-tenant access — automatically, on every push, not by hand | #1, #2, #4    | integration (database)  | complete | context/archive/2026-09-08-testing-database-guarantees-in-ci/    |
| 2   | Rider loop in the browser    | Prove the end-to-end booking loop and its refusal paths work as a user sees them, with the slot rule checked against the PRD oracle      | #6, #3, #5    | e2e (Playwright) + unit | complete | context/archive/2026-09-09-testing-rider-loop-in-the-browser/    |
| 3   | Quality gates and agent loop | Lock the floor: lint + typecheck at edit time for the agent, and every test layer above wired as a required CI gate                      | cross-cutting | post-edit hook, gates   | complete | context/archive/2026-09-09-testing-quality-gates-and-agent-loop/ |

## 4. Stack

The classic test base for this project. AI-native tools (if any) carry a
`checked:` date so future readers can see which lines need re-verification.

Test-base profile (at rollout start, 2026-09-08): **sparse** — Vitest
configured, 11 test files, all under `src/lib/`, 114 tests green; no server,
component or browser tests; database guarantees verified by hand-run scripts.
After §3 Phases 1–2 (2026-09-09): **meaningful** — Vitest 12 files / 157
tests (`src/lib/**`), database guarantees run in CI (`db-tests`), and two
Playwright scenarios cover the rider loop in CI (`e2e`). Still no component
tests by design (§7).

| Layer                  | Tool                                                                                                    | Version                                                                                                                        | Notes                                                                                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| unit                   | Vitest                                                                                                  | 4.x                                                                                                                            | `src/**/*.test.ts`, node environment, pure logic only                                                                                                                                                                                                  |
| integration (database) | local Supabase (Postgres) via Supabase CLI + psql scripts (`supabase/tests/`, runner `npm run test:db`) | CLI 2.98, Postgres image 17.6.1.155 (pinned by the committed `supabase/postgres-version`, copied into `supabase/.temp/` in CI) | automated since §3 Phase 1: CI job `db-tests` (`supabase db start` + `npm run test:db`); required for merging to `main` (ruleset, §6.6)                                                                                                                |
| e2e                    | Playwright (`e2e/`, runner `npm run test:e2e`)                                                          | 1.63.0 (pinned exact), Chromium                                                                                                | since §3 Phase 2: against local Supabase with the auth stack (`npx supabase start`) + `astro preview`; CI job `e2e`, required for merging to `main` (ruleset, §6.6)                                                                                    |
| lint + typecheck       | ESLint (type-aware via `projectService`); `astro check` as `npm run check`                              | current                                                                                                                        | since §3 Phase 3: CI job `ci` runs `npm run check` + `npm run lint`; Husky (activated by `prepare`) pre-commit runs lint-staged (`eslint --fix` on staged files), pre-push runs `npm test` + `npm run check`; the agent hook formats every edit (§6.6) |
| (optional) AI-native   | none                                                                                                    | n/a                                                                                                                            | no AI-native layer planned; deterministic tests cover every mapped risk cheaply                                                                                                                                                                        |

**Stack grounding tools (current session):**

- Docs: none (Context7 not available in current session) — Playwright/Astro setup will be verified against official docs via WebFetch during Phase 2 research; checked: 2026-09-08
- Search: Claude Code WebSearch — not used for this plan (no library choice pending); checked: 2026-09-08
- Runtime/browser: Playwright via local Node (no Playwright MCP) — possible verification layer for Phase 2; checked: 2026-09-08
- Provider/platform: GitHub CLI (CI runs, issues), Supabase CLI (local stack, `db reset`), Cloudflare via wrangler (deploy) — relevant to Phase 1 and Phase 3 gates; Supabase MCP exposes auth only; checked: 2026-09-08

## 5. Quality Gates

The full set of gates that must pass before a change reaches UAT (the only
deployed environment — GLOSSARY „UAT”; the project has no production yet).
"Required for §3 Phase <N>" means the gate is enforced once that rollout
phase lands; before that, the gate is `planned`. Since §3 Phase 3 "required"
means a required status check in the `main` ruleset
(`.github/rulesets/main-gates.json`, applied via API — see §6.6): direct pushes to
`main` are rejected and a pull request merges only when `ci`, `db-tests` and `e2e`
are green. UAT is deployed by Cloudflare Workers Builds from `main`, so the
ruleset is the deployment gate.

| Gate                                    | Where                                                                                                                                   | Required?                                                                                                            | Catches                                                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| lint + typecheck                        | local (Husky pre-commit: lint-staged on staged files; pre-push: `npm run check`) + CI job `ci` (`npm run check`, `npm run lint`)        | required — `ci` is a required check in the `main` ruleset (since §3 Phase 3)                                         | syntactic / type drift, `.astro` template types                                                                |
| unit (Vitest)                           | local (agent hook: related tests per edit; pre-push: `npm test`) + CI job `ci`                                                          | required — via `ci` in the `main` ruleset                                                                            | pure-logic regressions (slot rule, validation, messages)                                                       |
| integration (database guarantees)       | CI job `db-tests` (Postgres from Supabase CLI on the runner) + local `npm run test:db`                                                  | required (since §3 Phase 1) — `db-tests` is a required check in the `main` ruleset                                   | double booking, silent booking loss, cross-tenant access                                                       |
| e2e on the rider loop                   | CI job `e2e` on PR and push (Supabase auth stack + `astro preview` on the runner) + local `npm run test:e2e`                            | required (since §3 Phase 2) — `e2e` is a required check in the `main` ruleset                                        | broken critical user path, unreadable refusal                                                                  |
| post-edit hook (format + related tests) | local (agent loop): committed `.claude/settings.json` → `.claude/hooks/post-edit.mjs`                                                   | recommended local (final since §3 Phase 3 — a hook cannot be enforced outside the agent; runs after workspace trust) | format drift and failing related unit tests seconds after an edit; type errors surface at commit (lint-staged) |
| auto-deploy on merge                    | Cloudflare Workers Builds from `main` (Git integration in the Cloudflare dashboard); the Actions `deploy` job was removed in §3 Phase 3 | required (exists) — gated by the ruleset: only a PR merge with green `ci`/`db-tests`/`e2e` reaches `main`            | build breakage before UAT                                                                                      |

## 6. Cookbook Patterns

How to add new tests in this project. Each sub-section is filled in once
the relevant rollout phase ships; before that, the sub-section reads
"TBD — see §3 Phase <N>."

### 6.1 Adding a unit test

- **Location**: next to the unit under test in `src/lib/<area>/`.
- **Naming**: `<module>.test.ts`.
- **Reference test**: `src/lib/bookings/slots.test.ts`.
- **Run locally**: `npm test`.
- **Oracle rule**: expected values come from the PRD (Business Logic,
  Guardrails) or the interview, never from the function's current output.

### 6.2 Adding a database integration test

- **Location**: `supabase/tests/`. One `.sql` file per guarantee area
  (single-connection assertions). A `.sh` only when the proof needs several
  connections (concurrency) or a second file (`instructor_account_conversion.sh` replays a
  statement cut out of a migration — a `.sql` proof goes to psql through stdin and cannot
  include one). Shared psql detection lives in `_psql.sh`; the
  runner is `run_all.sh` (with `run_all.mjs` as the cross-platform shim behind
  `npm run test:db`).
- **Naming**: `<area>_<scenario>.sql` (e.g. `rls_isolation.sql`,
  `schedule_change_guardrails.sql`); `<scenario>.sh` for multi-connection
  proofs (`concurrent_seat_booking.sh`).
- **Reference tests**: `rls_isolation.sql` — persona + `row_count` pattern;
  `schedule_change_guardrails.sql` — setup as `postgres` → mutations as the
  owner through RLS → re-read after every refusal → foreign owner touches 0
  rows; `concurrent_seat_booking.sh` — N parallel `psql` processes as N
  temporary riders on one slot with `SEATS` seats (default 2, held open by
  `pg_sleep(HOLD_SECONDS)` after the insert): exactly `SEATS` succeed, the rest
  get `SB009` from `bookings_seat_limit`, release path after cancellation,
  occupancy via `get_slot_occupancy`; it deletes its riders and restores the
  seat limit. `booking_seats.sql` — seat limit, one booking per rider per hour,
  cancellation rules, horse only on an active booking. `stable_booking_actions.sql`
  — the stable assigns, changes and clears a horse through RLS (horse off the
  day `23503`, horse taken in the hour `23505`, no time threshold), a rider
  cannot touch the assignment (`42501`), the stable cancels with
  `cancelled_by = 'stable'` (horse and seat freed, the rider rebooks the slot),
  foreign stable and foreign rider touch 0 rows, `SB004` on unassigning.
- **Run locally**: `npm run test:db` with a running stack (`npx supabase
start`) and a seed loaded **today** (`npx supabase db reset`) — the runner
  refuses when the seeded days are no longer "tomorrow", because `seed.sql`
  computes `current_date + 1` at load time. Without a host `psql` the runner
  falls back to `docker exec` into the local container. One file only:
  `docker exec -i supabase_db_10x-astro-starter psql -U postgres -d postgres -q < supabase/tests/<file>.sql`.
- **Run in CI**: job `db-tests` in `.github/workflows/ci.yml` — `npx supabase
db start` (Postgres only, migrations + seed; image pinned through
  `supabase/.temp/postgres-version` to the same tag as locally) → `npm run
test:db`; on failure the job prints `docker logs` of the database. `db-tests`
  is a required check for merging to `main` (ruleset, §6.6).
- **Pattern** (one transaction, rolled back): `begin;` → setup as `postgres`,
  passing ids to later blocks with `set_config('app.<name>', …, true)` → `set
local role authenticated; set local request.jwt.claims =
'{"sub":"<uuid>","role":"authenticated"}'` → the mutation → assert the
  SQLSTATE (`exception when sqlstate 'SB002'`, `foreign_key_violation`,
  `insufficient_privilege`) **and** `get diagnostics v = row_count` (`0` for a
  foreign row; `1` for the owner — otherwise you do not know RLS let the owner
  in) **and** re-read the affected row → `rollback;`. `\set ON_ERROR_STOP on`
  plus `raise exception 'FAIL: …'` makes psql exit non-zero, which is what the
  runner and CI read.
- **Oracle rule**: assert codes and post-state, never Polish messages (those
  are unit-tested in `src/lib/*/errors.test.ts`). Expected behaviour comes from
  PRD Guardrails / Open Question #2, not from what the trigger returns today.
- **Sabotage check**: before trusting a new assertion, break its guard locally
  (drop the index or trigger, `alter table … disable row level security`), watch
  the script go red, then `npx supabase db reset`. A test that cannot fail
  proves nothing.
- **Seed personas**: `1111…` owner of stable A (Stadnina Pod Dębem, instructor
  Marek Dębowski), `2222…` owner of stable B (Stajnia Nad Rzeką, instructor Ewa
  Rzecka) — both `instructor` accounts linked to their owner instructor (ADR-0004),
  `9999…` Joanna Wrona — a person account (`rider`) linked to the instructor at stable A that is not the owner
  (#72, #168): it teaches and it rides, so it has two spaces,
  `7373…` Wiktor Sowa — a person account linked to an instructor at stable B, boarder (horse Wicher), reserved
  for `stop-teaching.spec.ts` (#173; detaching proof `instructor_detach.sql` builds its own account instead),
  `3333…` rider Anna, `4444…` rider Piotr, `1212…` boarder Katarzyna Zając (no bookings; boarding horse Hrabia at stable A, open stay since 90 days before the seed day — `boarding_horses.sql`, #114); password
  `sekret123`. Identity ids of stables, horses, days and bookings are not fixed
  — resolve them by name or owner uuid, never hardcode. Owner rules (create_stable,
  SB012, context from the instructor link): `stable_owner_account.sql`; what a
  non-owner instructor's person account reads (the catalogue like a rider, booking data only for its own slots),
  cannot change and books (another instructor of its stable and another stable; its own slot `SB087`), how the
  owner's deactivation cuts off what was the instructor's and leaves the catalogue, and how reactivation restores
  it (#73, #168), and that nobody reads `instructors.account_id`
  directly (rider, other stable, anon: `42501`; `my_instructor` / `list_instructor_accounts`
  instead): `instructor_account_access.sql` — as `authenticated`, read the link through
  those functions, never `select account_id`. Instructor
  invitations (issue / revoke / list, hash-only token, 7-day expiry, one open per address, e-mail state #186):
  `instructor_invitation_by_email.sql`. Limits on invitation e-mails (#187): `instructor_invitation_email_limits.sql`
  (both limits, their expiry by ageing the register as `postgres`, revocation, deletion, clean-up, closed register)
  and `concurrent_invitation_email_limits.sh` (N stables reserve one address, N invitations race for a stable's 20th
  e-mail, one invitation reserved N times — exactly one wins; temp accounts `187c0de0-…`). No instructor without an account, also as `postgres` (`SB108`), and what
  deleting an account leaves behind: `instructor_requires_account.sql`. Accepting an invitation at sign-up
  (anonymous read by token, `SB016`–`SB020`, no account left after a refusal):
  `instructor_invitation_acceptance.sql` — it signs up as GoTrue does, by inserting
  into `auth.users` with `invitation_token` in the metadata (temp accounts `aaaa…`–`eeee…`); the account it
  creates is a person account whatever kind the metadata names (#168). Accepting an invitation from the session
  of an account that already exists (#171): `instructor_invitation_session_acceptance.sql` — the link and
  `accepted_at`, the address taken from `auth.users` and compared without case, every refusal on its own
  (`SB016`–`SB020`),
  `SB092` for a founder-kind account, for an owner and for an owner whose kind was flipped to `rider`, `SB093`
  for an account linked to another instructor (active or deactivated, without `p_confirmed`), `42501`
  for `anon`, and `email_registered` of the anonymous read; temp accounts `1710…`, helpers `pg_temp.invite` /
  `pg_temp.accept_as` (`accept_as` returns the SQLSTATE and clears `request.jwt.claims` afterwards — a leftover
  `sub` makes `profiles_role_immutable` take the next setup statement for a session). Parallel acceptances:
  `concurrent_invitation_acceptance.sh` — one link accepted by N sessions of its account (exactly one wins, the
  rest get `SB019`) and two links accepted at once by one account (one wins, the other gets `SB093` and stays
  live); temp accounts `171c0de0-…`, temp instructors „Rownolegle zaproszenie 1–3” in both seed stables, deleted
  in its cleanup. An account's own invitations (#207): `instructor_invitations_own_read.sql` —
  `my_instructor_invitations()` returns the stables with a live invitation on the session account's address (both
  seed stables invite temp account `2070…`), nothing to another account, nothing for a revoked, expired or accepted
  invitation, nothing without an account in the session, `42501` for `anon`; the function has no argument and the
  table stays closed to the invitee. The boarding-horse notification (#208): `boarding_horse_notification.sql` — `add_boarding_horse` gives the boarder (Anna, horse „Zefir”) exactly one notification without a booking, read by nobody else (owner, other riders, the instructor, the other owner, `anon`), a refused add and a second stay add none, the schema keeps a booking or a horse and never both, and deleting the account deletes it; the script requires a database with no notifications at all, so it needs the fresh reset like the rest. The stable horse name (#210): `stable_horse_names.sql` — a second „Iskra” (also „iskra” and with surrounding spaces) is `SB097`, a boarding horse may carry a stable horse’s or another boarding horse’s name, a withdrawn horse’s name is free and returning it to service on a taken name is `SB097`, another stable is unaffected, a rename to a taken name is `SB097`, and two horses duplicated before the rule (inserted with triggers off) still take notes and withdrawal. The catalogue search (#211): `stable_search.sql` — `search_stables` called from Anna's session finds „Stadnina Pod Dębem” for „pod debem”, „POD DEBEM” and „Pod Dębem” alike, two temp stables (accounts `2110…`; one in „Łódź”, one named „Zażółć Gęślą Jaźń” in „Lodz”) for „lodz”, „Łódź” and „ŁÓDŹ” — every Polish letter, both directions — nothing for a phrase no stable matches or for an escaped LIKE wildcard, and `42501` for `anon`; the function must not be SECURITY DEFINER. Changing the stable with `p_confirmed` (#172): `instructor_change_of_stable.sql` — Joanna Wrona
  with the schedule permission and a pending booking on her slot is invited by Stajnia Nad Rzeką: `SB093` without
  consent changes nothing; with consent she is linked to the new instructor, the old one is inactive and detached,
  without the permission, its slots and bookings unchanged, and the account reads none of the old stable's
  bookings, „Uczę” RPCs or notifications while the owner re-invites and decides; a failure injected after the
  unlink (a throwaway trigger on `instructors`) undoes the unlink; a deactivated instructor's account (temp
  `1720…`) changes stable the same way. e2e `instructor-change-of-stable.spec.ts` builds two fresh stables and a
  fresh person account, so it reserves nothing in the seed. Converting the old instructor accounts,
  account kind immutable from a session and a founder-kind account still not booking:
  `instructor_account_conversion.sh` — a shell proof because it cuts the conversion statement out of migration
  `20261220090000` (markers `>>> przeniesienie-kont` / `<<< przeniesienie-kont`) and runs it inside a rolled-back
  transaction on temporary accounts (`a1a1…`–`a3a3…`); keep the markers when touching that migration. Fixtures
  that give a non-owner instructor an account create a person account (`"role":"rider"`), never an `instructor` one.
  An instructor who is a boarder (#169): `instructor_boarder.sql`. Joanna has NO boarding horse in the seed —
  `place_occupancy.sql` step 6 and `settlement_rates.sql` step 19 prove what an instructor without a horse is
  refused — so the script has the owner add her horse (arrival 10 days back) inside its rolled-back transaction
  and asserts each rule before and after the horse: the e-mail lookup finds a person account linked to an
  instructor and answers `SB040` for three existing founder-kind accounts (another stable's owner, the calling
  owner — himself an instructor of his stable — and an account without a stable; the setup checks they exist, so
  the refusal is not the "nobody there" one), „Zajętość placów” inside the stay, a pending booking with her
  horse on another instructor's training slot (`SB050` before the horse, `SB087` on her own training slot,
  `SB049` on a recreational slot of her stable), the individual rate (`42501` before the horse), and the month
  summary on a day it inserts at `current_date - 3`: `get_my_month_bookings` from her session returns the rides on
  her slots without her own ride, and from the instructor she rides with returns her as a boarder. It uses the
  seed slots of `current_date + 4` and `+ 5` and needs a fresh seed (no rates, no demo history).

### 6.3 Adding an e2e test

- **Location**: `e2e/`. Config `playwright.config.ts` (root); shared
  locators and steps in `e2e/helpers.ts`; sessions in `e2e/auth.setup.ts`
  (project `setup`, runs before `chromium`).
- **Naming**: `<scenario>.spec.ts`, one `test` per user-visible outcome, split
  into `test.step`s named after what the user sees.
- **Reference tests**: `rider-loop.spec.ts` — the full loop (stable adds an
  instructor seat in the schedule form → catalogue → slot list vs. schedule →
  book without a horse → "Twój zapis" → stable's day list with "bez konia" →
  "Moje zapisy" with "Koń zostanie przydzielony" → stable assigns Bella
  (select "Koń", "Zapisz konia"), rider sees it → stable cancels ("Odwołaj
  zapis" → "Potwierdź odwołanie"), row moves to the "Odwołane" region, rider
  sees "przez ośrodek" → rider rebooks the freed seat and cancels it → seat
  freed → instructor removed again). It also holds both rider cancellations
  (#214): the pending booking goes with one click, the active one only after
  the confirmation step, and backing out leaves it. The stable's day list has two regions,
  "Aktywne" and "Odwołane" (`dayBookingRow(page, section, hour, instructor)`),
  because the same slot can sit in both; `booking-refusal.spec.ts` — two browser contexts
  racing on a one-seat slot, `SB009` text, no row, flag-guarded cleanup.
- **Run locally**: `npx supabase start` → `npx supabase db reset` (seed days
  are `current_date + 1`; a stale seed fails fast with the hint "Seed
  nieaktualny…") → `npm run test:e2e`. Root `.dev.vars` must point at
  `http://127.0.0.1:54321` + the local anon key **before** the run: the
  `webServer` command is `npm run build && npm run preview`, and the built
  worker reads secrets only from the `.dev.vars` snapshot taken at build
  (`dist/server/.dev.vars`) — never from `process.env` or `webServer.env`.
  `MAILPIT_URL` in the same file is where the app sends its e-mails and where
  `e2e/mailbox.ts` reads them (`emailsTo(address, count)`, `invitationLinkIn`);
  the invitation specs fail without it. An address gets one e-mail in 5 minutes
  (#187): before inviting it again call `ageEmailAttempts(address)` from
  `e2e/helpers.ts`; the app has no switch for the limit.
  `npm run test:e2e:ui` opens the UI mode; failures write `test-results/`
  (trace on first retry in CI; `--trace on` locally, view with
  `npx playwright show-trace <zip>`).
- **Run in CI**: job `e2e` in `.github/workflows/ci.yml` — `npx supabase start
-x realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor`
  (keeps kong + gotrue + postgrest + mailpit; `db start` has no GoTrue, so no login) →
  writes `.dev.vars` from `supabase status -o env` → `playwright install
--with-deps chromium` → `npx playwright test`; on failure uploads
  `playwright-report` and prints the auth/db container logs. `e2e` is a
  required check for merging to `main` (ruleset, §6.6). Measured: 3m40s on a
  cold runner.
- **Pattern**: sessions are established through the real UI once per run —
  two **fresh riders** signed up as `e2e-rider-<a|b>-<timestamp>@example.com`
  (confirmations are off locally) and the seeded stable signed in read-only;
  saved as storage states under `playwright/.auth/` (gitignored). Selectors
  are role / label / text only, scoped to the hour `listitem` and then the
  instructor's slot `listitem` (`bookButton(page, 13, 'Karol Jasny')` =
  `slotItem(...).getByRole('button', { name: 'Zapisz się', exact: true })`)
  because every booking button has the same name and "1:00" is a substring
  of "11:00". Waits are `waitForURL(/sukces=1/)` / `(/error=/)` —
  every mutation is a plain form POST + 302. Before filling a React island
  form call `waitForIslands(page)` (waits for `astro-island[ssr]` to vanish;
  a pre-hydration `fill` is wiped by the island's controlled state). The
  oracle of persistence is the badge, "Moje zapisy" and the stable's day
  list — never the success banner (query-param driven) nor the redirect.
  Every scenario cancels what it booked; a run that dies mid-way leaves an
  active booking and the next run goes red on "slot free" — repair with
  `npx supabase db reset`.
- **Seed slots reserved**: Karol Jasny@13 (rider loop — Karol does not work in
  the seed; the scenario adds him with 1 seat at 13:00 and removes him after),
  Joanna Wrona@14 (refusal, 1 seat), Joanna Wrona@13 (`booking-rejection.spec.ts`, rider B; its rejected
  booking stays — final, takes no seat), Joanna Wrona@10 (`instructor-booking-acceptance.spec.ts`, rider B; Joanna
  accepts it on her own „Zapisy do przyjęcia”, B cancels it after; shared with `instructor-slots-pending.spec.ts`, #212 — rider B books, Joanna reads „zajęte 0 z 1” and „1 czeka na przyjęcie” on „Moje sloty”, the sum of the waiting numbers at her slots equals the accessible description of the tab „Zapisy do przyjęcia”, B withdraws and the slot reads „Nikt jeszcze się nie zapisał.” again), Joanna Wrona@12 (`day-bookings-pending.spec.ts`, rider B —
  accepted from the owner's day list, then cancelled; also the `test:db` concurrency
  script, which raises the limit temporarily — the two never share a database without a reset) — all at Stadnina Pod Dębem,
  tomorrow. Anna holds Joanna@11 (`instructor-horse-assignment.spec.ts` gives it Kasztan through
  Joanna and takes it off again in a flag-guarded `finally`), Piotr holds Tomasz Lis@10 at Stajnia Nad Rzeką;
  seed bookings have no horse. Every seed instructor has an account (#178): Karol Jasny `karol.jasny@example.com`, Tomasz Lis
  `tomasz.lis@example.com`; seed data finds instructors by account, not by name. `instructor-invitation-signup.spec.ts`
  and `instructor-invitation-by-email.spec.ts` use a fresh owner and a fresh address per run, so they need no
  cleanup. Piotr Nowak (`piotr.nowak@example.com`, signed in through the form)
  is reserved for `instructor-invitation-existing-account.spec.ts` (#171): a fresh owner and stable per run
  (`signUpOwnerWithStable`) invite Piotr's address; rider B opens the link read-only
  („Zaproszenie na inny adres”), an anonymous context gets the sign-in form under the invitation link, signs in
  as Piotr, returns to the invitation („Dołącz do ośrodka” → „Przyjmij zaproszenie”), lands on „Moje sloty” and
  still reads Tomasz Lis@10 in „Moje zapisy”; then it posts crafted sign-ins with outside `powrot` values, and
  the last step detaches Piotr through the app („Przestań uczyć”, `/konto/przestan-uczyc`, #173). Its `beforeAll`
  detaches Piotr as superuser (`active = false`, `detached_at`; the account is never taken away, `SB108`) in case an earlier run broke off, and `afterAll` does
  the same only when the scenario did not reach the detach — outside that spec Piotr is a plain rider, as in the seed. The invitation banner on Start (#207) is
  `instructor-invitation-banner.spec.ts`: a fresh invitee (`e2e-banner-…@example.com`) and two fresh stables per
  run, nothing from the seed; the banner's whole text is „Ośrodek {name} zaprosił Cię jako instruktora. Poproś o
  ponowne przesłanie linku zaproszenia.”, one per stable; the owners invite with the address alone (`inviteInstructorByEmail`, #181) and withdraw with „Wycofaj” on the pending invitation, and the spec's only superuser writes are the expiry and ageing the e-mail attempts of the invitee's address (`ageEmailAttempts`, #187). The boarding-horse notification (#208) is `boarding-horse-notification.spec.ts`: a fresh boarder (`e2e-kon-…@example.com`) and a fresh stable per run, nothing from the seed and no cleanup, so the bell counts are exact; adding a boarding horse through the form now notifies the account it is added for — a spec that adds one to a seed account (`boarding-horses.spec.ts`, `instructor-boarder.spec.ts`) leaves that notification until it deletes the horse (cascade). The waiting hint in the empty state of Start (#209) is `rider-waiting-hint.spec.ts`: a fresh account (`e2e-hint-…@example.com`) reads it under „Wybierz ośrodek”; the seed boarder and Joanna Wrona only read their Start and must not see it; that it yields to the invitation banner is asserted in `instructor-invitation-banner.spec.ts`. The rule and the sentence are `waitingForStableHint` in `src/lib/auth/account.ts` (Vitest). Copy set through `tidy` carries non-breaking spaces after one-letter words and a non-breaking hyphen in „e‑mail”, and a regex in `getByText` does not match across them — locate such a sentence by a fragment without either. The stable horse name (#210) is `stable-horse-name.spec.ts`: a fresh owner per run adds „Iskra”, reads the refusal with the suffix hint in the „Dodaj konia” form for „iskra”, adds „Iskra II”, gives the name of the withdrawn „Iskra” to a new horse and reads the refusal on „Przywróć”; a horse in service is a level-2 heading and a withdrawn one level-3, both matched `exact` because heading names match case-insensitively by default. The catalogue search (#211) is `stable-search.spec.ts`: rider A only reads the seed catalogue — „pod debem”, „Pod Dębem” and „POD DEBEM” leave „Stadnina Pod Dębem” alone on the list, „krakow” and „Kraków” find it by town, „rzeka” finds „Stajnia Nad Rzeką”, and a phrase no stable matches shows the empty state, located by the fragment „Żaden ośrodek”; the seed has no stable in Łódź, so „lodz” is proved in the database test only. On the invitation
  screens of a signed-in account the top bar repeats the account's address: scope address and reason assertions to
  `getByRole("main")`; the labels „Dołącz do ośrodka” and „Zaproszenie do ośrodka” are `getByText(…, { exact: true })`
  because the lead under them starts with the same words.
  The owner's boarding-horse add form (#215): `boarding-horse-form-refusal.spec.ts` reads the three fields back after the
  „Pod tym adresem e-mail nie ma konta” refusal (the values travel in a one-shot cookie scoped to
  `/osrodek/pensjonariusze`, never in the address), finds them gone on the next plain visit and after a successful
  add, and deletes its `E2E Formularz …` horses; „Dzień przyjazdu” is also the label of every collapsed „Nowy
  pobyt” form, so the add form's field is scoped to `getByRole("form", { name: "Dodaj konia pensjonatowego" })`.
  The confirmation after „Dodaj instruktora” from the same task went away with the form itself (#182): the owner
  invites with the address alone and reads the result in the „Link zaproszenia” card
  (`instructor-invitation-by-email.spec.ts`).
  `instructor-deactivation.spec.ts` (#170) first gives Joanna
  Wrona „Układa grafik” and lets her use „Uczę” last, then deactivates her instructor (owner session): her
  person account lands on Start in „Jeżdżę” with no switcher and with the one sentence about the deactivation,
  the „Uczę”, stable and former `/instruktor/konto-nieaktywne` addresses lead to Start, and she books Karol
  Jasny@8 on `bothSpacesDay()`; reactivation brings back the switcher and „Moje sloty” without the schedule
  permission. Its flag-guarded cleanup reactivates her, switches the permission off and cancels her booking. A run
  that dies before that leaves her inactive and `instructor-slots.spec.ts` red — repair with
  `npx supabase db reset`. Joanna's account has two spaces and a fresh context lands in „Jeżdżę”: a spec that
  needs her instructor pages signs in with `signInToTeaching(page, INSTRUCTOR_EMAIL)` (form, then the switcher —
  or straight to „Moje sloty” when the context remembers „Uczę”), moves between spaces with
  `switchSpace(page, "Jeżdżę" | "Uczę")` and signs out with `signOutFromFrame(page)` (account menu „Konto”). `schedule-permission.spec.ts` toggles Joanna's „Układa grafik” switch
  (`getByRole("switch", { name: "Układa grafik — Joanna Wrona" })`, state in `aria-checked`) and
  deactivates her once; its `finally` reactivates her and switches the permission off. Its second
  scenario (#79) grants the permission, signs Joanna in (empty storage state) and has her raise her
  own limit at 15:00 on the seed day 1 → 2 in the „Grafik” tab (`/instruktor/grafik`, tabs in
  `spaceTabs(page, "Uczę")` — the `navigation` „Sekcje: Uczę” of the shared account frame), then the owner revokes it while
  her form is open — her save lands on `/instruktor?error=` — and the owner's form sets 15:00 back
  to 1; a flag-guarded `finally` repeats both. Joanna Wrona@15 is reserved for it, and shared with
  `booking-acceptance.spec.ts` and `booking-notifications.spec.ts` (rider B; both cancel what they booked). The
  notifications scenario opens „Powiadomienia” for both sides first, so its bell counts are exact.
  The schedule-permission scenario (#80) also has her lower
  Joanna@11 to 0 under Anna's booking and asserts the SB010 refusal text with the owner hint — a refusal writes nothing, so it
  needs no cleanup. A second seed day belongs to the person on both sides (#168): Stadnina Pod Dębem on
  `current_date + 4` (`bothSpacesDay()`), open 8–10 with Bella and Kasztan — Karol Jasny@8 and Joanna Wrona@9, one
  seat each, zero elsewhere, no seed bookings. `instructor-both-spaces.spec.ts` reserves both: Joanna books Karol@8
  from „Jeżdżę” (cancelled in its cleanup) and reads her own slot Joanna@9 on „Moje sloty” and as „To Twój slot”
  on the stable page. `instructor-deactivation.spec.ts` books the same Karol@8 as the deactivated Joanna and
  cancels it in its cleanup. `notification-spaces.spec.ts` (#166, #168) plays the account on both sides with the same
  account and slots, with no superuser write: Joanna signs in through the form, rider B books Joanna@9 (pending,
  cancelled in the cleanup) and Joanna books Karol@8, which the owner accepts and cancels (the cancelled row stays
  in that day's „Odwołane” region and in Joanna's „Historia” — find it by the anchor `#zapis-<id>`, not by its text).
  Its counts are relative to what Joanna had before the scenario, read from the list itself (items with the badge
  „Jeżdżę” / „Uczę”); rider B is its one-space account. She loses „Uczę” the way the app allows: the owner
  deactivates her (`setInstructorActive`), which deletes her „Uczę” notifications for good, and a flag-guarded
  cleanup reactivates her — a run that dies in between leaves her inactive, as with `instructor-deactivation.spec.ts`.
  A third seed day belongs to the instructor who is a boarder (#169): Stadnina Pod Dębem on `current_date + 5`
  (`boarderInstructorDay()`), open 16–18, training slots only, on „Duży plac”, no working horses — Karol Jasny@16
  and Joanna Wrona@17, one seat each, zero elsewhere, no seed bookings. `instructor-boarder.spec.ts` reserves
  both: Joanna books Karol@16 on her boarding horse (the owner accepts it) and reads her own slot Joanna@17 as
  „To Twój slot” and on „Moje sloty”. Its second test also takes the owner's training slot at 11:00 on the latest
  demo-history day with training slots (0 seats in the history): the superuser raises it to 1, inserts Joanna's
  past ride there and sets it back. Joanna is not a boarder in the seed, so the scenario creates her horse
  `E2E Iskierka` — through the owner's form in the first test, as superuser with a past arrival day in the second —
  and a superuser cleanup before each test and after all removes the bookings on that horse and Joanna's bookings
  of that day, the stable's rates, fees and costs, then the horse (fees first: a fee in force blocks the cascade,
  `SB061`). While the horse exists she is a boarder of stable A: she cannot book its recreational slots (`SB049`
  — `instructor-both-spaces.spec.ts`, `notification-spaces.spec.ts`) and the settlements have a second boarder
  card (`settlements-sections.spec.ts` counts one), so after a run killed mid-way rerun this spec or
  `npx supabase db reset`.
  `current_date + 2` (training slots) and `current_date + 3` (`supabase/demo/history.sql`)
  stay as they are. Wiktor Sowa (`73737373…`, `wiktor.sowa@example.com`, #173) belongs to
  `stop-teaching.spec.ts` alone: a person account linked to the instructor Wiktor Sowa at Stajnia Nad Rzeką, boarder
  with the horse Wicher and an accepted booking on Ewa Rzecka's training slot @10 on `current_date + 5` (the only
  slot of that day). The spec detaches the account („Przestań uczyć w tym ośrodku”) and once more after the owner
  deactivates the instructor; nothing in the app links it again, so each test's cleanup restores the link and
  `active = true` as superuser (`runSql`). No other spec may use Wiktor, his instructor, Wicher or that day. Do not run `npm run test:db` and `npm run test:e2e` against the
  same database at the same time.
- **Past data**: the seed schedules only tomorrow and the past cannot be
  clicked together in a browser, so the `setup` project loads
  `supabase/demo/history.sql` (idempotent; also `npm run db:demo`).
  `stable-stats.spec.ts` asserts consistency on it — the riders table's rides
  equal the period summary; the horse table sums to fewer rides (the history
  has rides without a horse) and the riders' cancellations to fewer than the
  period's (the history has stable cancellations, which count only in the
  period) — never fixed numbers, because the history is relative to the load
  day. Removing those rows from the history turns the strict inequalities red. After the history is loaded, `npm run test:db` needs a
  fresh `npx supabase db reset`.
- **Locator traps**: locators are role, label and exact text, so visual work
  can break tests without touching logic. Keep these exactly as they are:
  the hour element's entire text is `"{h}:00"`; each instructor slot is a
  nested `<li>` holding the instructor name, `"{free} z {seats} wolne"` and
  either the button `Zapisz się` (no `aria-label`), the pill `Twój zapis`,
  `Brak miejsc` or `Masz już zapis o tej godzinie`; rider views say „jazda” and „wolne miejsce”, never „slot” outside the kind names (#213, `rider-vocabulary.spec.ts`): the day's `h2` is `Wolne miejsca`, the day header's entire text is `"{n} jazd(a|y) z wolnym miejscem"` (`ridesWithFreeSeat(page)` — it counts slots with a free seat regardless of the viewer's own bookings, so a pending booking never changes it), a slot with the viewer's pending booking also holds `OWN_PENDING_NOTE` next to the free seats, exactly one day of the strip (`navigation` „Wybór dnia”) carries `aria-current="date"` (`stable-day-strip.spec.ts`), and after booking the address ends with the slot anchor `#jazda-<instructorId>-<hour>` (wait with `/sukces=1/`, never an end-anchored pattern); in the schedule form the
  horse and instructor checkboxes are labelled by the name alone (the slot grid has no seat inputs —
  its contract is stated once, under „The schedule day calendar (spec #192)” below); the cancelled chip's entire text is `odwołany`; the search
  field's label is `Szukaj ośrodka`; each upcoming-booking `<li>` holds the
  cancel control, the stable name, the instructor name and the horse label
  together — „Odwołaj” is a `button` on a pending booking and the `summary` of a
  no-JavaScript confirmation step on an active one (#214: open, it reads „Nie odwołuj”
  and shows the button „Potwierdź odwołanie”), so `upcomingRow` finds it by text and
  cleanup that cannot know the state cancels with `clickCancel(row)`; a submitted
  cancel button is disabled and reads „Odwołuję…”, and a locator waits while the
  navigation is pending, so that state is checked with the request fulfilled by
  an empty 204 (`rider-loop.spec.ts`); „Moje zapisy” opens on „Nadchodzące” and keeps the history (the `h2`
  „Minione i odwołane”, cancelled rows) under the no-JavaScript switch „Historia (n)” —
  `display: none` until chosen, so role locators find nothing there before
  `openBookingHistory(page)`, which clicks the label (the radio itself is invisible and
  cannot be clicked; both radios sit in the `radiogroup` „Pokaż zapisy”); the notifications list is the `list` „Powiadomienia” for every account —
  in the shared account frame („Jeżdżę” and „Uczę”, #167) the page has one per group (`region` „Nowe” above „Wcześniej”) and marks a new
  notification by the group, the owner's page by the tag `nowe` in the item; an account with more than one space (#166)
  also has the filter — the `navigation` „Pokaż powiadomienia” with links named `"{Wszystkie|Jeżdżę|Uczę|Ośrodek} ({n})"`,
  `aria-current="page"` on the chosen one, address `?filtr=jezdze|ucze|osrodek` — and in every item a space badge whose
  entire text is the space name; an account with one space has neither (`toHaveCount(0)`); a rider's notification links to
  `/jezdziec/zapisy?zapis=<id>#zapis-<id>`, and „Moje zapisy” then opens on the list that booking stands on („Historia”
  checked for a cancelled or past one), every booking `<li>` carrying `id="zapis-<id>"`;
  the shared account frame (`AccountLayout`, #167 — every page of „Jeżdżę” and „Uczę” and the shared „Powiadomienia”)
  names the tabs of the current space `navigation` „Sekcje: Jeżdżę” / „Sekcje: Uczę” (helper `spaceTabs(page, space)`,
  exact name — the owner's pages have „Sekcje ośrodka”); a tab link is named by the full section name („Moje zapisy”,
  „Zapisy do przyjęcia”): on a phone the visible short label („Zapisy”, „Przyjęcia”) is `aria-hidden` and the count
  beside a tab is the link's description, never part of its name; the tabs live inside the `banner`, so
  `getByRole("banner").getByRole("link", …)` sees them too; the space switcher is the `navigation` „Przestrzeń”
  (helper `spaceSwitcher(page)`) and exists only for an account with two spaces — for any other account assert
  `toHaveCount(0)`; the account menu is a `summary` labelled „Konto” (`getByLabel("Konto", { exact: true })`) with
  the `Wyloguj się` button inside; the frame has no account-kind pill — the text „Instruktor” in the `banner` exists
  only on the `Topbar` screen of a founder-kind account (setting up a stable), and the owner's
  frame („Ośrodek” pill, „Menu konta”, „Sekcje ośrodka”) is unchanged;
  the stable's day-list row holds the hour, instructor, rider and
  horse or `bez konia`; on „Moje sloty” (`/instruktor`, `instructor-slots.spec.ts`)
  each slot `<li>` holds the hour `"{h}:00"`, `"zajęte {taken} z {seats}"` and nested
  rider `<li>`s with the name, the horse or `bez konia` and the horse form — a select labelled
  `Koń — {rider}` (first option `bez konia`, a horse taken this hour reads `{horse} — zajęty`
  and is disabled) and the button `Zapisz konia`; `bez konia` thus appears twice in the rider
  `<li>`, take `.first()` (or the sentence `Nikt jeszcze
się nie zapisał.`); at the account's own booking made before the link the rider `<li>` has the sentence
  `To Twój zapis — konia przydziela właściciel ośrodka.` in place of the horse form (#168); the sentence on Start for an
  account linked to an inactive instructor (#170 —
  `Ośrodek {stable} dezaktywował instruktora, z którym było powiązane Twoje konto ({instructor}). Konto działa dalej — do jazd.`,
  with ` i pensjonatu` before the full stop for a boarder) is a plain paragraph with no `status`/`alert` role —
  find it with `getByText(sentence, { exact: true })` (text matching ignores the non-breaking spaces `tidy()`
  puts in) and assert `toHaveCount(0)` where it must be absent; the screen „Konto nieaktywne” is gone and its
  address redirects to Start; the sign-up page with `?zaproszenie=` has the stable name as its only `h1`, no
  door switch and a read-only „Adres e-mail”; the plain sign-up page (#174) has no account-kind radios: the
  `navigation` „Wejście” holds the links „Załóż konto” / „Załóż ośrodek” (the open one has `aria-current="page"`
  and names the `h1`; the submit button is „Załóż konto” on both), so take the door by role `link` inside that
  navigation; the sign-in page's doors are links whose names contain who and text, take them by `hasText` or by
  `href` (`/auth/signup`, `?wejscie=osrodek`, `?wejscie=ucze`); a refused link is a NoticeCard with the `h1`
  `Link zaproszenia nie działa`; the statistics summary is the
  region "Podsumowanie okresu" with four `<dd>` tiles in the order rides,
  ride hours, occupancy, cancellations; the month summary (`/osrodek/podsumowanie`,
  `month-summary-owner.spec.ts`) has the month switcher `navigation` „Wybór miesiąca” (links
  `Poprzedni` / `Następny`, the latter a plain span in the current month), the riders `list`
  „Jeźdźcy” (one `listitem` per rider: name and `"{n} jazd…"`, „Usunięci jeźdźcy” last) and,
  inside an expanded rider, the `list` „Jazdy — {rider}” with one `listitem` per ride — find the row of a
  rider who is also an instructor by the start of the row's text (`^\s*{name}\s+\d+ jazd`), not by
  `has: getByText(name)`: her name also stands, as the instructor, in the collapsed rides of other riders'
  rows (`instructor-boarder.spec.ts`, #169); the instructor's
  (`/instruktor/podsumowanie`, `month-summary-instructor.spec.ts`) is the same without instructor names and
  with dates as plain text, behind the tab „Podsumowanie miesiąca” in the `navigation` „Sekcje: Uczę”
  (shown to every instructor with an account; „Grafik” only with the schedule permission). The settlements page (`/osrodek/rozliczenia`,
  `settlements-owner.spec.ts`) has the region „Stawka ośrodka” (field „Nowa stawka (zł)”, radios `Od tego miesiąca (…)` /
  `Od następnego miesiąca (…)` — take them by role `radio`, a `^`-anchored `getByLabel` misses the wrapped label —, buttons
  `Zapisz stawkę` and `Usuń zaplanowaną zmianę`), the same month switcher and, per section (#118: `region` „Rekreacja” /
  „Pensjonariusze”, omitted when nobody is in it; its sum is one visually hidden element `{section} razem: …`, absent without the
  section's rate), the `list` „Rozliczenia jeźdźców — {section}” (#105: one card per
  rider, the whole card one link — name first, then „Do zapłaty” as the card's first amount, then `"{n} jazd…" × rate`, the
  rate-source tag `stawka ośrodka` / `stawka indywidualna`, rides amount, `koszty …` only when > 0 — amounts and tag only once the
  stable has a stable rate); the side column's sum is one element `Razem: …` („Razem:” visually hidden, absent without a rate). The document
  order is the reading order — month and sum, cards, „Pozostali jeźdźcy ośrodka”, rate — and below 1000 px also the visual order
  (one column); the owner spec's phone test checks it as document order (`expectDocumentOrder` — `compareDocumentPosition`, not bounding boxes) at
  390 px, together with the single no-horizontal-scroll check (`expectNoHorizontalScroll`); amounts carry non-breaking spaces, match them with `\s`. The spec deletes the stable's rates as
  superuser before and after (`session_replication_role = replica`, since `SB027` binds `postgres` too) — the database is left
  without rates. The settlements specs share their steps from `e2e/helpers.ts` (`clearStableRates`, `clearStableRatesAndCosts`,
  `setStableRate`, `runSql`, `grosze`, `settlementRiders` / `settlementRows` / `pricedSettlementRows`, `settlementCard`,
  `settlementSection` / `settlementSectionTotal`, `goToMonthWithRecreationRides` (the boarder's card makes no month empty, so
  „no rides yet” means no recreation cards), `setTrainingRate` / `setBoarderFee`, `RIDER_SETTLEMENT_URL`, `showAllRides`, `riderCostsRegion`, `riderCalendar`, `riderBreakdown`,
  `calendarRideDays`, `expectDocumentOrder`, `expectNoHorizontalScroll`, `openSettlementsWithOtherRiders`). The rider settlement (#109, #110) reads top-down in
  document order: h1, month switcher, the region „Rozliczenie za {month}” („Do zapłaty” paragraph — its amount the only amount-only
  element of the card —, `Jazdy: N × …` line with the rate-source tag, `Koszty dodatkowe: …` only when there are costs, „Pobierz PDF”),
  the region „Kalendarz” (#110: one `link` per day with rides, named „3 listopada: 4 jazdy”, to that day's Zapisy — `calendarRideDays`
  returns label, count and href; the owner spec sums them to `Jazdy: N` and opens the earliest day, where the rider's active bookings
  equal the day's count) and the region „Z kim i na czym” (`list` „Instruktorzy”, `list` „Konie”) — both absent in a month without rides —,
  the collapsed `<summary>` „Pokaż wszystkie jazdy (N)” (`showAllRides(page, rider)` checks it is collapsed, clicks it and returns
  the `list` „Jazdy — {rider}”; absent in a month without rides), the region „Koszty dodatkowe” (`riderCostsRegion`), the region
  „Stawka jeźdźca”; the owner spec checks that order and no horizontal scroll at 390 px in its own test (it sets the stable rate itself and
  clears rates and costs after); crafted-form checks post with `page.request.post` and an `Origin` header
  (Astro's origin check) and `maxRedirects: 0`, reading `error=` from the `Location`. `settlements-costs.spec.ts` (#96) adds, corrects and deletes extra costs on the rider settlement (`list`
  „Koszty dodatkowe — {rider}”, `form` „Dopisz koszt” / „Popraw koszt {name}”, „Popraw” is a `<summary>` — click it by text); a rider
  without rides gets a cost through the list page's collapsed „Pozostali jeźdźcy ośrodka” (#106; `openSettlementsWithOtherRiders` steps back
  from the current month to the first one that has the section, so the test passes alone right after `db reset` + `db:demo`; a `<summary>` — click it by text,
  `otherRidersToggle`; then the `list` „Pozostali jeźdźcy ośrodka”, `otherRiders`, links named `{rider} Dopisz koszt →`); „Do zapłaty” is read from its `paragraph`, because cost amounts are
  amount-only elements too; it deletes the stable's rates and extra costs as superuser before and after. `settlements-pdf.spec.ts` (spec #100) opens Anna's settlement for the month of the database's `current_date - 7` (demo rides there even early in a month), checks there is no link „Pobierz PDF” without a stable rate (nor on the list page), then clicks it with `page.waitForEvent("download")` and checks `suggestedFilename()` and the leading `%PDF-` bytes — the PDF text is not read (Vitest `document.test.ts` covers the content). Two describes: without a stable rate (beforeAll clears) and with one (beforeAll clears and sets it), one `test` per outcome. Its edges (#102): the PDF address without a stable rate lands on the rider page (no alert), the PDF address of the next month (database's `private.warsaw_month_start() + 1 month`, with a rate) lands on the rider page of that month instead of downloading (a download would fail `page.goto` with „Download is starting”), an unknown or malformed rider key lands on the rider page's „Nie ma takiego jeźdźca.”, and access is checked with `request.get(…, { maxRedirects: 0 })` (rider account → 302 outside the stable area, no session → 302 to sign-in). Multi-page output and „strona X z Y” are Vitest (`pdf/render.test.ts` counts `/Type /Page` objects and spies on `pageLabel`). Boarding horses (`boarding-horses.spec.ts`, #114): the owner's „Pensjonariusze” (`/osrodek/pensjonariusze`) has the `list` „Pensjonariusze” (one `listitem` per boarder: `h2` name, e-mail) and the `form` „Dodaj konia pensjonatowego” (fields „Imię konia”, „Adres e-mail pensjonariusza”, „Dzień przyjazdu”; its `h2` has the button's text — take the button by role); each horse is an `article` named by the horse with the pill `w ośrodku` / `wyjechał`, the `list` „Pobyty — {horse}” (period text, then „dzień wyjazdu wpisany przez …” in its own span — match with `toContainText`), the `form` „Zakończ pobyt — {horse}” / „Popraw dzień wyjazdu — {horse}” (date field „Dzień wyjazdu”) and, for a horse that left, the `<details>` „Nowy pobyt” with the `form` „Nowy pobyt — {horse}”. The boarder's „Moje konie” (`/jezdziec/konie`, link „Moje konie” on `/jezdziec` only with a boarding horse) uses the same `article`. The spec signs in the seed boarder `katarzyna.zajac@example.com`, names its horse `E2E Pensjonat …` and deletes such horses as superuser before and after. Boarder settlement (`settlements-boarder.spec.ts`, #117): the owner saves the training rate in the `region` „Stawka treningowa” on „Rozliczenia” (field „Nowa stawka treningowa (zł)”, button „Zapisz stawkę treningową”, hidden `rodzaj=treningowa`; the region „Stawka ośrodka” is the recreational rate, unchanged) and the boarding fee in the horse's `form` „Opłata za pensjonat — {horse}” on „Pensjonariusze” (field „Nowa opłata (zł)”, radios, button „Zapisz opłatę”, back to `?sukces=oplata#horse-{id}`); the boarder's settlement card has one element per fee „Opłata za pensjonat — {horse}: {amount | brak kwoty}” and, without an amount, the link „Ustaw opłatę za pensjonat — {horse}” and no „Do zapłaty”; the rides tag is „stawka treningowa ośrodka”. The spec uses the current month (Hrabia's open stay always covers it, rides or not). `clearStableRates*` also delete the stable's `boarding_fees`, and `settlementRiders`/`settlementRows`/`pricedSettlementRows` read the section „Rekreacja” by default (pass „Pensjonariusze” for the boarder's card, #118) because her amount is not rides × stable rate; `settlements-sections.spec.ts` (#118) checks both sections (boarder only in „Pensjonariusze”, also with 0 rides two months back; section sum = its cards, „Razem” = sections; phone document order) and the owner's month summary sections (`list` „Jeźdźcy — Rekreacja” / „Jeźdźcy — Pensjonariusze”; the month total „N jazd · M jeźdźców” stays the only text of that shape, sections say „M jeźdźców · N jazd”). Demo history has no rates and no boarding fees (#112): every scenario sets what it needs as superuser and deletes it after. Because Hrabia's open stay gives the boarder a card every current month and a section or month total exists only when every card has „Do zapłaty” (#112, never a partial sum), scenarios that check „Razem” against recreational cards also call `priceBoarderAtZero()` (training rate and Hrabia's fee 0,00 zł); a scenario without the fee sees „—” and no „Razem:”. The owner's „Pensjonariusze” also has the `region` „Konie bez właściciela” (#112) — horses whose boarder deleted the account, an `article` each, the pill `bez pobytu` for a horse without any stay; the spec creates such a horse as superuser (`E2E Pensjonat bez właściciela …`). On a training slot the horse `select` „Koń” has no „bez konia” (#112, `SB063`); selects are checked with `toHaveValue` (the option value is the id, read as superuser), never `option:checked`. The schedule day calendar (spec #192) is driven only through the helpers in `e2e/helpers.ts` (`setSlot`, `expectSlot`, `expectSlotDraft`, `openSlot` / `closeSlot`, `slotCell`, `wholeDayButton`, `slotDialog`): a grid field is a `button` named `"{instructor}, {h}:00: {limit}[, {place}], {kind}"` or `"…: dodaj slot"`, the column header button is `"Ustaw cały dzień: {instructor}"`, and the slot window is the only `dialog`, named by its hour range and instructor (`expectSlotDraft`'s `title` reads that name). The form is the `form` „Grafik dnia” and the sentence above „Zapisz grafik” the `group` „Podsumowanie dnia”, whose warning is one element with the exact text `Za mało koni: 9:00, 11:00`. In the window, the checked place or kind is `getByRole("radio", { checked: true })` and the chosen place of the list `getByRole("option", { selected: true })` — never `:checked`. The grid's scroll container has no role: `scheduleGrid(page)` (the table's parent, `xpath=..`) exists only to measure horizontal scroll. `schedule-keyboard-phone.spec.ts` (#198) has a fresh owner per test for the 360 px scenario and the keyboard-only scenario (its `tabTo` presses Tab until the target has focus — never count tab stops; hours are typed into the focused `select`), and a third test that opens the seeded stable's form at 360 px, checks all three instructors and saves nothing. The landing page (`landing.spec.ts`,
  guest, no storage state) repeats link names: "Załóż konto" and
  "Załóż ośrodek" (and "Mój panel" when signed in) stand twice, once in
  a half and once in the closing of the "Jeden dzień" section, and the top bar
  has its own "Zaloguj się" and an alternate entry. A bare
  `getByRole("link", { name: "Załóż ośrodek" })` is therefore a
  strict-mode violation: scope it to the region named by its heading —
  `getByRole("region", { name: "Jeżdżę konno." })`, `"Prowadzę ośrodek."`,
  `"Jeden dzień z getona.horse"`, `"Jutro może tak wyglądać Twój dzień."`
  (each `<section>` is `aria-labelledby` its heading; renaming a heading
  renames the region) — and the sign-in link under the halves to `main`. The
  name "getona.horse" also stands twice on that page: the top-bar logo is a
  link (`getByRole("banner").getByRole("link", { name: "getona.horse" })`,
  present on every screen) and the footer logo is an image
  (`getByRole("contentinfo").getByRole("img", { name: "getona.horse" })`,
  landing page only). A bare `getByRole("img", { name: "getona.horse" })`
  matches both logos on the landing page — scope to the landmark. The logo is
  live text, and `getByText` reads DOM text regardless of `role="img"`:
  both logos split the name into "get on a" and ".horse", so
  `getByText("getona.horse")` never matches a logo — only, as a substring,
  the heading "Jeden dzień z getona.horse"; `getByText("get on a")` matches
  every logo on the page. So `getByText` is the wrong tool for the name — use the role locators above. The
  section's screenshots are `loading="lazy"`: scroll each into view before
  asserting `naturalWidth`; the same step compares the natural size with the
  `width`/`height` declared on the `<source>` or `<img>` the browser picked
  (they come from the `npm run shots:day` manifest). The page's interface illustrations
  are `aria-hidden` and hold no `button`, so "Zapisz się" there never matches a
  role locator. Before adding prose to a screen,
  check it does not repeat a validation message verbatim — a lead paragraph
  containing "Wybierz rodzaj konta" once made that text match two elements.
- **Scrollbar width**: Playwright starts Chromium with `--hide-scrollbars`, so
  the scrollbar takes no width and a sideways layout shift caused by it (scroll
  lock, `scrollbar-gutter`) cannot show. A scenario that measures such a shift
  launches its own browser with `ignoreDefaultArgs: ["--hide-scrollbars"]` and
  skips where scrollbars are overlaid (last test of
  `schedule-keyboard-phone.spec.ts`).
- **Sabotage check**: before trusting a new assertion break its guard (drop
  the insert, rename `?sukces=`, relabel the button, remap a code to the
  fallback) and watch the scenario go red at that step; revert.

### 6.4 Adding a test for a new API endpoint

- **Redirect is not persistence.** Every endpoint answers 302 with
  `?error=<Polish text>` or `?sukces=1`; the page renders both from the query
  string, so neither proves a row exists. A mutating query reads back the row
  (`.select('id').single()` / `.maybeSingle()`, as in `createBooking`,
  `cancelBooking`, `toggle-active`) and the endpoint redirects to success only
  when a row came back. A read-back after INSERT depends on the caller's
  own-row SELECT policy: Postgres applies it to the `RETURNING` rows, so a
  narrowed policy makes the whole INSERT fail (42501, no orphan row) and the
  feature stops working — re-run `npm run test:e2e` after any RLS change on
  that table.
- **Assert post-state, not the 302**: through a page the user can reach
  (e2e, §6.3) or a DB read (SQL, §6.2). Test the refusal path in a browser
  only when a browser can reach it (stale page, second context); refusals no
  UI can produce (role refusal, forged ids) belong to unit + §6.2.
- **Error translation**: read the thrown value with `@/lib/db-errors`
  (`errorCode` / `errorMessage`, tested once in `src/lib/db-errors.test.ts` —
  `{}`, `TypeError`, numeric codes never leak), map it through the area's
  table (`src/lib/<area>/errors.ts`) and pin that table as a **closed Polish
  set** in `src/lib/<area>/errors.test.ts` (`it.each` over odd inputs; no
  provider text such as `fetch`, `duplicate key`, `violates`).
- **Validation before the first mutation**: numeric form fields go through
  the digit-only helper `formInt` from `src/lib/form-data.ts` so a missing or
  blank field is a per-field validation message, never `0` refused by the
  database with a misleading text. Cover blanks with `it.each` per field.
- **Ownership** follows the Phase 1 RLS pattern (§6.2): explicit
  `rider_id` / `stable_id` filters in the query plus the SQL proof.
- **Auth errors** (`src/pages/api/auth/*`): map GoTrue `error.code` through
  `src/lib/auth/errors.ts` (`authErrorMessage`, a closed Polish set pinned in
  `errors.test.ts`; `isTransportError` tells a provider outage from a server
  answer). Never forward the provider's message text — it is English and on a
  transport failure reads `fetch failed` or `{}`. `authFailureMessage(scope,
error, action)` in `src/lib/auth/session.ts` returns the sentence and logs the
  error unless it is an expected user error (wrong password, existing account,
  weak password, rate limit).
- **Dependency results**: every `auth.*` result on the auth path is classified by a
  helper in `src/lib/auth/session.ts` that returns a discriminated result
  (`signOutUser` → `ok`, `resolveRole` → `role | no-role | outage`, `currentUser`
  → `user | anonymous | expired | outage`, `signUpOutcome` → `session | confirm |
error`); endpoints and the middleware only map results to redirects. Partial
  failures real infra cannot trigger (refused sign-out, profile query error, GoTrue
  unreachable, sign-up without a session) are proven in `session.test.ts` with a
  structural stub client and a stub `RoleLoader` — no module mocking. Log every
  dropped error with `logError(scope, error)` from `src/lib/log.ts` (derived fields
  only: `name`, `code`, `status`, `message`; never the raw object). SSR pages keep
  their `loadFailed` state and add `logError("page:<route>", error)` in the `catch`.

### 6.5 Per-rollout-phase notes

(After each phase lands, `/10x-implement` appends a 2–3 line note here
capturing anything surprising the rollout phase taught.)

- **Phase 1 (2026-09-08, Database guarantees in CI).** `supabase db start` is
  enough for SQL-level proofs (no GoTrue; impersonate with `set local role
authenticated` + `request.jwt.claims`). The CLI's default Postgres image on
  the runner (17.6.1.106) crashed into recovery mode on `set local role anon`;
  pinning `supabase/.temp/postgres-version` to the local 17.6.1.147 fixed it —
  CI must run the image developers run. Locally the seed's `current_date + 1`
  drifts after a day, so the runner guards seed freshness. Cancelled bookings
  pin the horse-day assignment (FK RESTRICT) — recorded as a decision in PRD
  Open Question #2, not fixed as a bug; the app pre-check now agrees with the
  FK. On Windows `npm run` sees WSL's `bash`, hence the `run_all.mjs` shim that
  finds Git Bash.
- **Phase 2 (2026-09-09, Rider loop in the browser).** The Cloudflare worker
  under `astro preview` reads secrets only from the `.dev.vars` snapshot made
  at `astro build` — `process.env`, `webServer.env` and `$GITHUB_ENV` never
  reach it, so CI writes `.dev.vars` before building. React islands with
  controlled inputs wipe a pre-hydration `fill`; wait for `astro-island[ssr]`
  to disappear (`waitForIslands`). A scenario that dies after booking leaves
  an active booking and turns the next run red on "slot free" — the repair is
  `npx supabase db reset`, same as for `test:db`. The `e2e` job takes 3m40s on
  a cold runner (ci 1m36s, db-tests 2m31s), well under the 8-minute fallback
  threshold; a forced failure published the `playwright-report` artifact.
  Cloudflare's own "Workers Builds" check also appears on PRs — it is not part
  of the workflow and not a gate (Phase 3 found it _was_ the production deploy).
- **Phase 3 (2026-09-09, Quality gates and agent loop).** Husky had never been
  active (no `prepare` script, no `core.hooksPath`): every earlier commit skipped
  lint-staged. Type-aware ESLint costs 7–9 s per file, so the agent hook formats
  and runs related tests and leaves lint to commit and CI. On `PostToolUse` Claude
  reads **stderr** on exit 2 — exit-0 stdout is invisible. `vitest related` sees
  nothing for `src/pages/api/**`, both `queries.ts` and `schedule/schema.ts`
  (type-only imports), hence the whole-suite fallback plus a note naming the real
  gate. Rulesets need a public repo on GitHub Free, and `required_status_checks`
  alone does **not** block a direct push: the first sabotage landed on `main`,
  GitHub auto-marked PR #11 as merged, `main` was force-restored to `84d2cbc`
  (which re-ran the old workflow with its `deploy` job once) and PR #12 replaced
  #11; the `pull_request` rule with 0 approvals is what rejects pushes. Workers
  Builds had been deploying `main` ~1 min after every push, before CI finished,
  while Actions deployed the same version again 3 min later — the Actions job
  was removed and the ruleset became the production gate. `astro check` passed on
  adoption (0 errors) and regenerates `.astro/` itself.
- **swallowed-auth-errors (2026-09-10, M3L5 test-driven bug-fix).** auth-js returns
  a sign-out error _before_ removing the session on any status other than
  401/403/404, so an ignored `signOut()` result leaves the cookie alive; the
  endpoint now stays logged in and shows `/?error=`. A `profiles` query error is an
  outage, not a missing role — the session is kept and the outage sentence shown.
  auth-js reports a missing cookie as `AuthSessionMissingError` (400, no code): it
  must be classified as anonymous, or every guest logs and sees "Sesja wygasła"
  (the first e2e run caught this). Narrow structural typing of the PostgREST
  builder hits ts2589 — hence `RoleLoader` instead of a `from()` interface.
- **ui-redesign (2026-09-10, visual-only replacement of the dark starter).** A
  redesign that touches no logic still breaks tests through **text**: the
  prototype's sign-up lead "Wybierz rodzaj konta — …" repeats the role validation
  message verbatim, so any text locator resolved to two elements; the sentence was
  reworded. Everything the suite finds by role, label or exact text is now listed
  in §6.3 ("Locator traps") as a locator contract (hour = `"{h}:00"` alone, booking
  button = horse name with no `aria-label`, `— Twój zapis` with U+2014, chip =
  `odwołany`). Slots taken by other riders stay **unrendered**, unlike the
  prototype's third legend entry — see `context/changes/ui-redesign/follow-ups/taken-slot.md`.
  Two mechanical traps: prototypes use container queries against a fake `.app`
  wrapper the app does not have (rewrite them as media queries), and Astro scoped
  styles never reach a child component's root element, so a `<Card>` is styled with
  Tailwind utilities or an extra wrapper inside the slot. Colour contrast was
  computed, not eyeballed — white on `--accent` is 4.84:1, above the AA threshold.

### 6.6 Running the gates and the agent hook

- **Layers and measured cost** (2026-09-09, Windows 11): per edit ≈ 1.5 s
  (Prettier) + 1–2 s (`vitest related`), ≤ 5 s on a risk-area file; commit:
  lint-staged runs type-aware `eslint --fix` on staged files (≈ 7 s for the first
  file); push: `npm test` (2 s) + `npm run check` (19 s); CI: `ci` 1m36s,
  `db-tests` 2m31s, `e2e` 3m20s. Nothing per edit builds a TypeScript program —
  that is why ESLint is not in the hook (7–9 s per file with `projectService`);
  the same rules run at commit and in CI.
- **Agent hook** (Claude Code): `.claude/settings.json` registers a `PostToolUse`
  hook (matcher `^(Write|Edit)$`, timeout 60 s) that runs
  `node "$CLAUDE_PROJECT_DIR/.claude/hooks/post-edit.mjs"`. The handler reads the
  hook JSON from stdin, runs `prettier --write --ignore-unknown` on the file and,
  when the path starts with an entry of `RISK_AREAS` (`src/lib/bookings/`,
  `src/lib/schedule/`, `src/pages/api/`) and ends with `.ts`, `vitest related
<file> --run`; when Vitest reports "No test files found" it runs the whole unit
  suite instead and returns a JSON `additionalContext` note naming the gate that
  really covers the file (`npm run test:e2e` for `src/pages/api/**`, `test:db` +
  `test:e2e` for `queries.ts`/`schema.ts`). Any failure goes to **stderr with exit
  2** (that is the channel Claude sees); a crash of the hook itself exits 1
  (visible, non-blocking). It skips `src/db/database.types.ts`, deleted files and
  paths outside the project. Project hooks run after the workspace-trust dialog;
  `/hooks` lists them. To add a risk area, extend `RISK_AREAS`. Run it by hand:
  `printf '{"cwd":"<repo>","tool_input":{"file_path":"<repo>/src/lib/bookings/slots.ts"}}' | node .claude/hooks/post-edit.mjs`
  (on Windows escape backslashes in the JSON, or use forward slashes).
- **Git hooks**: `npm install` runs `prepare` → `husky`, which sets
  `core.hooksPath=.husky/_` (check with `git config --get core.hooksPath`).
  `.husky/pre-commit` = `npx lint-staged`; `.husky/pre-push` = `npm test` +
  `npm run check`. `HUSKY=0` or `--no-verify` skip them locally only — CI and the
  ruleset still block.
- **Ruleset**: `.github/rulesets/main-gates.json` is the committed record of
  ruleset `22684713` on `main` (deletion, non_fast_forward, pull_request with 0
  approvals and merge-commit only, required checks `ci`/`db-tests`/`e2e`, no
  bypass actors). It is not applied automatically. Read the live ruleset with
  `gh api repos/lukasz-tolpa/stable_booksy_10xdevs/rulesets/22684713`, apply the
  file with `gh api -X PUT repos/lukasz-tolpa/stable_booksy_10xdevs/rulesets/22684713 --input .github/rulesets/main-gates.json`,
  list effective rules with `gh api repos/lukasz-tolpa/stable_booksy_10xdevs/rules/branches/main`,
  and inspect why a push was rejected under `…/rulesets/rule-suites?ref=main`.
  Gotchas: `required_status_checks` alone lets a direct push through — the
  `pull_request` rule is what forces PRs; GitHub adds default parameters to
  `pull_request` (keep the file complete so live == file); with no bypass actors
  a CI outage freezes `main` until the owner edits the ruleset — do that, not
  `--no-verify`. The required checks carry no `integration_id` and
  `strict_required_status_checks_policy` is `false` — fine for one author; pin
  `integration_id: 15368` (GitHub Actions) and consider `strict: true` once
  collaborators or apps with `checks: write` appear.
- **UAT**: Cloudflare Workers Builds deploys `main` from the Git
  integration (dashboard → Worker → Settings → Build); other branches get preview
  URLs. The check-run "Workers Builds: stable-booksy" is informational. Verify a
  deployment with `npx wrangler deployments list` (after `npx wrangler login`);
  the Version ID matches the check-run summary on the `main` commit.
- **Sabotage checks** (repeat after touching any layer): a staged ESLint error
  must be rejected at commit; a failing assertion must be rejected at push; a
  failing assertion edited through the agent must show the Vitest output in the
  agent's next turn; an edit to a file under `src/pages/api/` must return the
  `additionalContext` note naming `npm run test:e2e` (the whole-suite fallback
  keys on Vitest's "No test files found" text — a Vitest upgrade can silently
  disable it); an empty commit pushed straight to `main` must be rejected with
  "Changes must be made through a pull request".

## 7. What We Deliberately Don't Test

Exclusions agreed during the rollout (Phase 2 interview, Q5). Future
contributors should respect these unless the underlying assumption changes.

- **Supabase Auth configuration** (email + password sign-in, session
  cookies, confirmation settings) — provider code, not ours. Re-evaluate if
  a second auth method or custom claims are introduced. (Source: Phase 2
  interview Q5.)
- **Visual appearance and snapshots** (landing, shadcn components, layout)
  — no data effect, easily reverted; a planned redesign would make
  snapshots churn. Re-evaluate if a visual regression reaches users.
  **Confirmed 2026-09-10:** the redesign this predicted (`ui-redesign`)
  rewrote all twelve screens, and pixel snapshots would have gone red on
  every one of them while catching nothing — the two defects it did produce
  were a duplicated text locator and an unconditional call to action, both
  caught by the DOM suite and by a human looking at the screen. Comparison
  against the prototypes stays a manual step, tooled by `scripts/shots.mjs`.

## 8. Freshness Ledger

- Strategy (§1–§5) last reviewed: 2026-09-09
- Stack versions last verified: 2026-09-09
- AI-native tool references last verified: 2026-09-08

Refresh (`/10x-test-plan --refresh`) when:

- a new top-3 risk surfaces from the roadmap or archive,
- a recommended tool's `checked:` date is older than three months,
- the project's tech stack changes (new framework, new test runner),
- §7 negative-space no longer matches what the team believes.
