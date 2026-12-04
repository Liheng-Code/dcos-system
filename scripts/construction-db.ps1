<#
.SYNOPSIS
  Runs the Construction-DCOS local database: a second Supabase stack, separate from the
  dcos-system development DB (which holds the production clone). Decision D1, 2026-12-04:
  Construction-DCOS is its own deployment with its own database.

  Stack: project "dcos-construction", workdir deployments/construction-dcos
    API     http://127.0.0.1:56321      Studio  http://127.0.0.1:56323
    Postgres 127.0.0.1:56322            Mailpit http://127.0.0.1:56324
    Container supabase_db_dcos-construction

  Migrations are the same files as the main app. -Start and -Sync copy supabase/migrations
  (and supabase/functions) into the workdir, which git ignores, so there is one source.
  Seeds: only deployments/construction-dcos/supabase/seed.sql (no staff list, no demo data).

.EXAMPLE
  .\scripts\construction-db.ps1 -Start     # sync, start, apply new migrations
  .\scripts\construction-db.ps1 -Web       # web app on http://localhost:3300 against this DB
  .\scripts\construction-db.ps1 -Status
  .\scripts\construction-db.ps1 -Backup    # full dump to .backups\auto\construction_local_*.dump
  .\scripts\construction-db.ps1 -Stop      # stop, keep data
#>
param(
  [switch]$Start, [switch]$Stop, [switch]$Status, [switch]$Sync, [switch]$Web, [switch]$Backup,
  # Also start the edge-functions runtime. Off by default: v1.0 needs no edge functions, and the
  # runtime mounts supabase/functions, which Docker Desktop refuses for folders it does not share.
  [switch]$WithFunctions,
  [int]$Port = 3300
)

$ErrorActionPreference = "Continue"
$repo = (git rev-parse --show-toplevel).Trim()
$workdir = Join-Path $repo "deployments\construction-dcos"
$sb = Join-Path $repo "node_modules\.bin\supabase.cmd"
if (-not (Test-Path $sb)) { $sb = "supabase" }

function Sync-Files {
  $src = Join-Path $repo "supabase\migrations"
  $dst = Join-Path $workdir "supabase\migrations"
  New-Item -ItemType Directory -Force $dst | Out-Null
  # Mirror: copy new and changed files. A migration removed from the main folder is reported, not deleted.
  robocopy $src $dst *.sql /XO /NJH /NJS /NP | Out-Null
  $extra = Compare-Object (Get-ChildItem $src -Filter *.sql).Name (Get-ChildItem $dst -Filter *.sql).Name |
    Where-Object SideIndicator -eq "=>"
  if ($extra) { Write-Warning ("In the workdir but not in supabase/migrations: " + ($extra.InputObject -join ", ")) }
  $fsrc = Join-Path $repo "supabase\functions"
  if (Test-Path $fsrc) { robocopy $fsrc (Join-Path $workdir "supabase\functions") /E /XO /NJH /NJS /NP | Out-Null }
  Write-Output ("Synced {0} migrations into {1}" -f (Get-ChildItem $dst -Filter *.sql).Count, $dst)
}

if ($Sync -or $Start) { Sync-Files }

if ($Start) {
  # Starts the stack. On first start every migration is applied to an empty DB; later starts
  # keep the data. New migrations after a sync: apply with `migration up --local`.
  if ($WithFunctions) { & $sb start --workdir $workdir } else { & $sb start --workdir $workdir -x edge-runtime }
  $startCode = $LASTEXITCODE
  # The CLI can fail after applying migrations and still look fine, so also check the DB container.
  $up = docker ps --filter "name=^supabase_db_dcos-construction$" --format '{{.Names}}'
  if ($startCode -ne 0 -or $up -ne "supabase_db_dcos-construction") {
    Write-Error ("supabase start failed: the DB container is not running. If Docker says a path 'is not shared from the host', " +
      "add the drive in Docker Desktop > Settings > Resources > File Sharing.")
    exit 1
  }
  & $sb migration up --local --workdir $workdir
  if ($LASTEXITCODE -ne 0) { Write-Error "migration up failed (exit $LASTEXITCODE)"; exit 1 }
}

if ($Status) { & $sb status --workdir $workdir }

if ($Backup) {
  & (Join-Path $repo "scripts\db-backup.ps1") -Container "supabase_db_dcos-construction" -Prefix "construction_local"
}

if ($Web) {
  # Process environment wins over apps/web/.env.local, so the main app's settings stay untouched.
  $envLines = & $sb status --workdir $workdir -o env
  $vars = @{}
  foreach ($l in $envLines) { if ($l -match '^([A-Z_]+)="?(.*?)"?$') { $vars[$Matches[1]] = $Matches[2] } }
  if (-not $vars["API_URL"]) { throw "Stack not running. Run -Start first." }
  $env:NEXT_PUBLIC_SUPABASE_URL = $vars["API_URL"]
  $env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $vars["ANON_KEY"]
  $env:SUPABASE_SERVICE_ROLE_KEY = $vars["SERVICE_ROLE_KEY"]
  Write-Output "Web app for Construction-DCOS on http://localhost:$Port (DB $($vars['API_URL']))"
  pnpm --dir (Join-Path $repo "apps\web") exec next dev -p $Port
}

if ($Stop) { & $sb stop --workdir $workdir }

if (-not ($Start -or $Stop -or $Status -or $Sync -or $Web -or $Backup)) {
  Get-Help $MyInvocation.MyCommand.Path -Detailed
}
