// Download every file in every Supabase Storage bucket to a local folder, for the production backup
// (.github/workflows/prod-backup.yml). Read-only on Supabase. No dependencies (Node 18+ fetch).
//
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=... node scripts/backup/download-storage.mjs <out-dir>
//
// Writes <out-dir>/<bucket>/<path> for each object, then <out-dir>/../files.json listing
// { bucket, path, size, sha256 } for the manifest. Exits non-zero if any file fails.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const base = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const outDir = process.argv[2];
if (!base || !key || !outDir) {
  console.error("Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node download-storage.mjs <out-dir>");
  process.exit(2);
}
const headers = { apikey: key, Authorization: `Bearer ${key}` };

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${url.replace(base, "")} -> ${res.status} ${await res.text()}`);
  return res;
}

// Folders come back as entries with id === null; recurse into them.
async function listAll(bucket, prefix = "") {
  const files = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await api("POST", `${base}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" },
    });
    const page = await res.json();
    for (const item of page) {
      const full = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) files.push(...(await listAll(bucket, full)));
      else files.push(full);
    }
    if (page.length < 1000) break;
  }
  return files;
}

const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");

const buckets = await (await api("GET", `${base}/storage/v1/bucket`)).json();
const listing = [];
let failed = 0;
for (const b of buckets) {
  const names = await listAll(b.id);
  for (const name of names) {
    try {
      const res = await api("GET", `${base}/storage/v1/object/authenticated/${encodeURIComponent(b.id)}/${encodePath(name)}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const dest = path.join(outDir, b.id, ...name.split("/"));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      listing.push({ bucket: b.id, path: name, size: buf.length, sha256: crypto.createHash("sha256").update(buf).digest("hex") });
    } catch (e) {
      failed++;
      console.error(`FAILED ${b.id}/${name}: ${e.message}`);
    }
  }
  console.log(`${b.id}: ${names.length} file(s)`);
}
fs.writeFileSync(path.join(outDir, "..", "files.json"), JSON.stringify(listing, null, 1));
console.log(`Downloaded ${listing.length} file(s), ${(listing.reduce((s, f) => s + f.size, 0) / 1048576).toFixed(1)} MB; ${failed} failed.`);
if (failed > 0) process.exit(1);
