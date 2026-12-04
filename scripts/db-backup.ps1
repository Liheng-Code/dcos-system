# Full backup of the local Supabase DB (all schemas: public, auth, storage, ...) in pg_dump custom format.
# Restore everything:   docker cp <file> supabase_db_dcos-system:/tmp/r.dump
#                       docker exec supabase_db_dcos-system pg_restore -U postgres -d postgres --clean --if-exists --no-owner /tmp/r.dump
# Run by the "DCOS local DB backup" scheduled task; safe to run by hand any time.
# Other local stacks: -Container supabase_db_dcos-construction -Prefix construction_local
# (scripts/construction-db.ps1 -Backup does this for the Construction-DCOS stack).
param([int]$KeepDays = 7, [int]$KeepMin = 10,
  [string]$Container = 'supabase_db_dcos-system', [string]$Prefix = 'dcos_local')

$ErrorActionPreference = 'Stop'
$container = $Container
$dir = Join-Path $PSScriptRoot '..\.backups\auto'
New-Item -ItemType Directory -Force $dir | Out-Null

$running = docker ps --filter "name=^$container$" --format '{{.Names}}'
if ($running -ne $container) { Write-Output "Skip: $container is not running."; exit 0 }

$ts = Get-Date -Format 'yyyyMMdd_HHmmss'
$file = Join-Path $dir "${Prefix}_$ts.dump"
docker exec $container pg_dump -U postgres -d postgres -Fc -f /tmp/auto_backup.dump
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed ($LASTEXITCODE)" }
docker cp "${container}:/tmp/auto_backup.dump" $file | Out-Null
docker exec $container rm -f /tmp/auto_backup.dump | Out-Null

$projects = docker exec $container psql -U postgres -d postgres -At -c "select count(*) from public.projects"
Write-Output ("Backup {0} ({1:N1} MB, projects={2})" -f $file, ((Get-Item $file).Length / 1MB), $projects)

# Retention: drop files older than $KeepDays, but always keep the newest $KeepMin.
Get-ChildItem $dir -Filter "${Prefix}_*.dump" | Sort-Object LastWriteTime -Descending |
  Select-Object -Skip $KeepMin | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } |
  Remove-Item -Force
