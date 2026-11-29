$ErrorActionPreference = 'Continue'
$checks = @(
    @{ Name = 'Web'; Url = 'http://localhost:5173' },
    @{ Name = 'API'; Url = 'http://localhost:3000/api/v1/health' },
    @{ Name = 'AI'; Url = 'http://localhost:3000/api/v1/health/ai' },
    @{ Name = 'Mailpit'; Url = 'http://localhost:8025' }
)
foreach ($check in $checks) {
    try {
        $response = Invoke-WebRequest -Uri $check.Url -TimeoutSec 5 -UseBasicParsing
        Write-Host "$($check.Name): $($response.StatusCode)"
    } catch {
        Write-Host "$($check.Name): unavailable ($($_.Exception.Message))"
    }
}
