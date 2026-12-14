/**
 * Ładuje zestaw danych demo na UAT (GLOSSARY „UAT”): `supabase/seed.sql`, potem `supabase/demo/history.sql`.
 *
 *   npm run db:uat -- --ref <ref projektu Supabase>
 *
 * Cel to projekt podlinkowany przez `npx supabase link`. `--ref` musi go nazwać: zestaw to konta z hasłem
 * zapisanym w repozytorium, więc nie może trafić do innej bazy przez pomyłkę.
 *
 * Seed zakłada bazę bez ośrodków, więc skrypt ładuje go tylko do takiej. Gdy konta seeda już są (np. po
 * `npx supabase db reset --linked`, który sam ładuje seed), dokłada samą historię — ta jest idempotentna.
 * Każdy inny stan kończy się odmową bez zmian. Całość idzie jednym zapytaniem, czyli jedną transakcją:
 * błąd nie zostawia połowy zestawu.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

const ROOT = path.resolve(import.meta.dirname, "..");
const SUPABASE_BIN = path.join(
  ROOT,
  "node_modules",
  "supabase",
  "bin",
  process.platform === "win32" ? "supabase.exe" : "supabase",
);
const LINKED_REF_FILE = path.join(ROOT, "supabase", ".temp", "project-ref");

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  process.stderr.write(`BŁĄD: ${message}\n`);
  process.exit(1);
}

/** @returns {string} wartość `--ref` z wiersza poleceń */
function requestedRef() {
  const index = process.argv.indexOf("--ref");
  const ref = index === -1 ? undefined : process.argv[index + 1];
  if (!ref) fail("Podaj projekt UAT: npm run db:uat -- --ref <ref projektu Supabase>");
  return ref;
}

/** @returns {string} ref projektu podlinkowanego przez `npx supabase link` */
function linkedRef() {
  if (!existsSync(LINKED_REF_FILE)) fail("Projekt nie jest podlinkowany. Uruchom: npx supabase link");
  return readFileSync(LINKED_REF_FILE, "utf8").trim();
}

/**
 * Wykonuje SQL na podlinkowanej bazie i zwraca wiersze ostatniej instrukcji. Kilka instrukcji w jednym
 * zapytaniu to jedna transakcja.
 * @param {string} sql
 * @returns {Record<string, unknown>[]}
 */
function runLinkedSql(sql) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "db-uat-"));
  const file = path.join(directory, "zapytanie.sql");
  try {
    writeFileSync(file, sql, "utf8");
    const result = spawnSync(SUPABASE_BIN, ["db", "query", "--linked", "--agent=no", "-o", "json", "-f", file], {
      cwd: ROOT,
      encoding: "utf8",
    });
    if (result.error) throw result.error;
    if (result.status !== 0) fail(`Baza odmówiła — nic nie zostało zapisane.\n${result.stderr.trim()}`);
    const start = result.stdout.indexOf("[");
    const end = result.stdout.lastIndexOf("]");
    if (start === -1 || end === -1) return [];
    /** @type {unknown} */
    const parsed = JSON.parse(result.stdout.slice(start, end + 1));
    return Array.isArray(parsed) ? /** @type {Record<string, unknown>[]} */ (parsed) : [];
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (!existsSync(SUPABASE_BIN)) fail("Brak Supabase CLI w node_modules. Uruchom: npm install");

const ref = requestedRef();
const linked = linkedRef();
if (ref !== linked) fail(`Podlinkowany projekt to ${linked}, a --ref wskazuje ${ref}. Nic nie zostało zapisane.`);

const seed = readFileSync(path.join(ROOT, "supabase", "seed.sql"), "utf8");
const history = readFileSync(path.join(ROOT, "supabase", "demo", "history.sql"), "utf8");
const seedEmails = [...new Set(seed.match(/[a-z0-9.]+@example\.com/g) ?? [])];
if (seedEmails.length === 0) fail("W supabase/seed.sql nie ma kont demo.");
const emailList = seedEmails.map((email) => `'${email}'`).join(", ");

const stateRows = runLinkedSql(`
  select (select count(*) from public.stables)::int as stables,
         (select count(*) from auth.users where email in (${emailList}))::int as seed_accounts;
`);
if (stateRows.length === 0) fail("Baza nie zwróciła stanu — nic nie zostało zapisane.");
const stables = Number(stateRows[0].stables);
const seedAccounts = Number(stateRows[0].seed_accounts);

/** @type {string[]} */
let parts;
if (seedAccounts === 0 && stables === 0) {
  parts = [seed, history];
  process.stdout.write("Baza bez ośrodków i bez kont demo — ładuję seed i historię.\n");
} else if (seedAccounts === seedEmails.length) {
  parts = [history];
  process.stdout.write("Konta demo już są — dokładam samą historię (bez zmian, jeśli jest załadowana).\n");
} else {
  fail(
    `Baza ma ${String(stables)} ośrodków i ${String(seedAccounts)} z ${String(seedEmails.length)} kont demo. ` +
      "Seed zakłada bazę bez ośrodków, więc nic nie zostało zapisane.",
  );
}

const summaryRows = runLinkedSql(`
  ${parts.join("\n")}
  select (select count(*) from auth.users where email in (${emailList}))::int as konta_demo,
         (select count(*) from public.stables)::int as osrodki,
         (select count(*) from public.horses)::int as konie,
         (select count(*) from public.schedule_days)::int as dni_grafiku,
         (select count(*) from public.bookings)::int as zapisy;
`);

process.stdout.write(`Zestaw danych demo na UAT (${linked}):\n`);
for (const [name, value] of Object.entries(summaryRows.length > 0 ? summaryRows[0] : {})) {
  process.stdout.write(`  ${name}: ${String(value)}\n`);
}
