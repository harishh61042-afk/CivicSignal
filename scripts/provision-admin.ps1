$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
if (-not (Test-Path -LiteralPath $envFile)) { throw 'Run scripts/setup.ps1 and scripts/start.ps1 first.' }

$line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
if (-not $line) { throw 'DATABASE_URL is missing from .env.' }
$databaseUrl = $line.Substring('DATABASE_URL='.Length).Trim()
if ($databaseUrl -notmatch '^postgres(ql)?://') { throw 'DATABASE_URL must use the PostgreSQL URL format.' }
$databaseUrl = $databaseUrl -replace '@postgres:', '@127.0.0.1:'

$hadDatabaseUrl = Test-Path Env:DATABASE_URL
$previousDatabaseUrl = $env:DATABASE_URL
$env:DATABASE_URL = $databaseUrl
Push-Location $root
try { npm run provision:admin --workspace @civicsignal/api }
finally {
    Pop-Location
    if ($hadDatabaseUrl) { $env:DATABASE_URL = $previousDatabaseUrl }
    else { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue }
}
