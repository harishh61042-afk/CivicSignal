$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
if (-not (Test-Path -LiteralPath $envFile)) { throw 'Run scripts/setup.ps1 first to create a local .env file.' }

$securePassword = Read-Host 'Enter one strong password for the local demonstration citizen and worker accounts' -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $env:DEMO_SEED_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $env:DEMO_SEED_ENABLED = 'true'
    Push-Location $root
    try { npm run seed:demo --workspace @civicsignal/api }
    finally { Pop-Location }
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    Remove-Item Env:DEMO_SEED_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:DEMO_SEED_ENABLED -ErrorAction SilentlyContinue
}
