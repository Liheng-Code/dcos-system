// Write manifest.json for a production backup folder (.github/workflows/prod-backup.yml).
// The weekly restore check compares a restored copy against it.
//
//   node scripts/backup/write-manifest.mjs <backup-dir>
//
// Expects <backup-dir>/db/*.sql (the dump), <backup-dir>/db/row-counts.txt ("schema.table|count" lines)
// and <backup-dir>/files.json (from download-storage.mjs). Writes <backup-dir>/manifest.json.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const dir = process.argv[2];
if (!dir) { console.error("Usage: node write-manifest.mjs <backup-dir>"); process.exit(2); }

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const dbDir = path.join(dir, "db");
const dump = fs.readdirSync(dbDir).filter((f) => f.endsWith(".sql")).sort()
  .map((f) => ({ file: `db/${f}`, size: fs.statSync(path.join(dbDir, f)).size, sha256: sha256(path.join(dbDir, f)) }));

const rowCounts = {};
for (const line of fs.readFileSync(path.join(dbDir, "row-counts.txt"), "utf8").split(/\r?\n/)) {
  const [table, count] = line.split("|");
  if (table && count !== undefined) rowCounts[table] = Number(count);
}
const files = JSON.parse(fs.readFileSync(path.join(dir, "files.json"), "utf8"));

for (const required of ["db/roles.sql", "db/schema.sql", "db/data.sql"]) {
  const f = dump.find((d) => d.file === required);
  if (!f || f.size === 0) { console.error(`Missing or empty ${required}`); process.exit(1); }
}
if (Object.keys(rowCounts).length === 0) { console.error("No row counts"); process.exit(1); }

const manifest = {
  created_at: new Date().toISOString(),
  source: process.env.BACKUP_SOURCE ?? "production",
  git_commit: process.env.GITHUB_SHA ?? null,
  dump,
  tables: Object.keys(rowCounts).length,
  total_rows: Object.values(rowCounts).reduce((s, n) => s + n, 0),
  row_counts: rowCounts,
  storage: {
    files: files.length,
    bytes: files.reduce((s, f) => s + f.size, 0),
    per_bucket: files.reduce((acc, f) => ({ ...acc, [f.bucket]: (acc[f.bucket] ?? 0) + 1 }), {}),
    list: files,
  },
};
fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 1));
console.log(`manifest: ${manifest.tables} tables, ${manifest.total_rows} rows, ${manifest.storage.files} files, dump ${dump.map((d) => `${d.file} ${(d.size / 1048576).toFixed(1)} MB`).join(", ")}`);
