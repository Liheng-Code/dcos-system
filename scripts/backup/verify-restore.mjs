// Weekly restore check for the production backup (.github/workflows/restore-verify.yml).
//
//   node scripts/backup/verify-restore.mjs dump   <manifest.json> <backup-dir>
//       Check the sha256 of every dump file in <backup-dir>/db against the manifest.
//   node scripts/backup/verify-restore.mjs sample <manifest.json> <n>
//       Print up to n stored files ("bucket/path", one per line) to download from R2 and check.
//   node scripts/backup/verify-restore.mjs check  <manifest.json> <restored-counts.txt> <files-dir> <report.json>
//       Compare the restored database's row counts with the manifest, and the sha256 of each file found in
//       <files-dir>/<bucket>/<path> with the manifest. Writes <report.json>, prints a summary, exits 1 on failure.
//
// <restored-counts.txt> is the output of scripts/backup/row-counts.sql run against the restored copy.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// Bookkeeping tables of Supabase's own auth and storage services. A fresh restore target fills them with
// its own service versions and the data dump does not include them, so their counts are not compared.
const SERVICE_TABLES = new Set(["auth.schema_migrations", "storage.migrations"]);
// Tables that must not be empty in a usable restore.
const MUST_HAVE_ROWS = ["auth.users", "public.profiles", "public.projects"];

const [cmd, manifestPath, ...rest] = process.argv.slice(2);
if (!cmd || !manifestPath) {
  console.error("Usage: verify-restore.mjs dump|sample|check <manifest.json> ...");
  process.exit(2);
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

if (cmd === "dump") {
  const dir = rest[0];
  let bad = 0;
  for (const d of manifest.dump) {
    const file = path.join(dir, d.file);
    if (!fs.existsSync(file)) { console.error(`missing ${d.file}`); bad++; continue; }
    if (sha256(file) !== d.sha256) { console.error(`sha256 mismatch ${d.file}`); bad++; }
  }
  if (bad) process.exit(1);
  console.log(`dump OK: ${manifest.dump.length} files match the manifest`);
} else if (cmd === "sample") {
  const n = Number(rest[0] ?? 10);
  const list = [...manifest.storage.list];
  for (let i = list.length - 1; i > 0; i--) { // shuffle, then take n
    const j = crypto.randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  for (const f of list.slice(0, n)) console.log(`${f.bucket}/${f.path}`);
} else if (cmd === "check") {
  const [countsPath, filesDir, reportPath] = rest;
  const restored = {};
  for (const line of fs.readFileSync(countsPath, "utf8").split(/\r?\n/)) {
    const [table, count] = line.split("|");
    if (table && count !== undefined) restored[table] = Number(count);
  }

  const missing = [], mismatched = [], empty = [];
  let compared = 0;
  for (const [table, count] of Object.entries(manifest.row_counts)) {
    if (SERVICE_TABLES.has(table)) continue;
    if (!(table in restored)) { missing.push(table); continue; }
    compared++;
    if (restored[table] !== count) mismatched.push({ table, backup: count, restored: restored[table] });
  }
  for (const table of MUST_HAVE_ROWS) if (!(restored[table] > 0)) empty.push(table);
  const extra = Object.keys(restored).filter((t) => !(t in manifest.row_counts));

  const files = [];
  for (const f of manifest.storage.list) {
    const local = path.join(filesDir, f.bucket, f.path);
    if (!fs.existsSync(local)) continue; // only the sampled files were downloaded
    files.push({ file: `${f.bucket}/${f.path}`, ok: sha256(local) === f.sha256 });
  }
  const badFiles = files.filter((f) => !f.ok);
  const sampled = Number(process.env.SAMPLED_FILES ?? files.length);

  const ok = missing.length === 0 && mismatched.length === 0 && empty.length === 0
    && badFiles.length === 0 && files.length === sampled;
  const report = {
    checked_at: new Date().toISOString(),
    backup_created_at: manifest.created_at,
    result: ok ? "PASS" : "FAIL",
    tables: { in_backup: manifest.tables, compared, missing, mismatched, empty, extra },
    rows: { in_backup: manifest.total_rows },
    files: { sampled, checked: files.length, bad: badFiles.map((f) => f.file) },
  };
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 1));

  console.log(`${report.result}: ${compared} tables compared, ${missing.length} missing, ${mismatched.length} with different row counts, ${empty.length} key tables empty; ${files.length}/${sampled} files checked, ${badFiles.length} bad`);
  for (const t of missing) console.log(`  missing table: ${t}`);
  for (const m of mismatched) console.log(`  row count differs: ${m.table} backup ${m.backup}, restored ${m.restored}`);
  for (const t of empty) console.log(`  key table empty: ${t}`);
  for (const f of badFiles) console.log(`  file differs: ${f.file}`);
  if (files.length !== sampled) console.log(`  only ${files.length} of ${sampled} sampled files could be downloaded`);
  if (extra.length) console.log(`  note: ${extra.length} tables exist only in the restore target (newer Supabase services): ${extra.join(", ")}`);
  process.exit(ok ? 0 : 1);
} else {
  console.error(`Unknown command ${cmd}`);
  process.exit(2);
}
