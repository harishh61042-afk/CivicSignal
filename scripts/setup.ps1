$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
$template = Join-Path $root '.env.example'

if (-not (Test-Path -LiteralPath $envFile)) {
    function New-Secret {
        $buffer = [byte[]]::new(48)
        $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $generator.GetBytes($buffer) } finally { $generator.Dispose() }
        return [Convert]::ToBase64String($buffer).TrimEnd('=').Replace('+','A').Replace('/','B')
    }
    $db = New-Secret
    $access = New-Secret
    $refresh = New-Secret
    $ai = New-Secret
    $content = Get-Content -Raw -LiteralPath $template
    $content = $content.Replace('POSTGRES_PASSWORD=replace-with-generated-secret', "POSTGRES_PASSWORD=$db")
    $content = $content.Replace('DATABASE_URL=postgresql://civicsignal:replace-with-generated-secret@postgres:5432/civicsignal', "DATABASE_URL=postgresql://civicsignal:$db@postgres:5432/civicsignal")
    $content = $content.Replace('JWT_ACCESS_SECRET=replace-with-generated-secret', "JWT_ACCESS_SECRET=$access")
    $content = $content.Replace('JWT_REFRESH_SECRET=replace-with-generated-secret', "JWT_REFRESH_SECRET=$refresh")
    $content = $content.Replace('AI_SERVICE_TOKEN=replace-with-generated-secret', "AI_SERVICE_TOKEN=$ai")
    [System.IO.File]::WriteAllText($envFile,$content,[System.Text.UTF8Encoding]::new($false))
    Write-Host 'Created .env with cryptographically random development secrets.'
} else {
    Write-Host '.env already exists; leaving it unchanged.'
}

Push-Location $root
try { docker compose config --quiet } finally { Pop-Location }
Write-Host 'Configuration is ready. Start services with: docker compose up --build'
