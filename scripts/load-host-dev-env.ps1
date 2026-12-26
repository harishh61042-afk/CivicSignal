$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
if (-not (Test-Path -LiteralPath $envFile)) { throw 'Run scripts/setup.ps1 first to create .env.' }

$settings = ConvertFrom-StringData (Get-Content -Raw -LiteralPath $envFile)
foreach ($name in $settings.Keys) { Set-Item -Path "Env:$name" -Value $settings[$name] }
$databasePort = if ([string]::IsNullOrWhiteSpace($env:POSTGRES_HOST_PORT)) { '5433' } else { $env:POSTGRES_HOST_PORT }
$env:DATABASE_URL = $env:DATABASE_URL -replace '@postgres:\d+/', "@127.0.0.1:$databasePort/"
$env:AI_SERVICE_URL = 'http://localhost:8000'
$env:MAIL_HOST = '127.0.0.1'
$env:AI_MODEL_CACHE = Join-Path $root 'backend\ai-service\model-cache'
$env:UPLOAD_DIR = Join-Path $root 'backend\api\uploads'
