param(
    [string]$Base = "http://localhost:3000/api",
    [string]$Address = "0xUSER",
    [string]$Symbol = "APT"
)

$ErrorActionPreference = "Stop"

function Invoke-Json {
    param([string]$Method, [string]$Url, [object]$Body)
    if ($Method -eq 'GET') {
        return Invoke-RestMethod -Method Get -Uri $Url -Headers @{ 'Content-Type' = 'application/json' }
    }
    else {
        $json = $null
        if ($Body) { $json = ($Body | ConvertTo-Json -Depth 6) }
        return Invoke-RestMethod -Method $Method -Uri $Url -Headers @{ 'Content-Type' = 'application/json' } -Body $json
    }
}

$fail = 0

function Test-Step {
    param([string]$Name, [scriptblock]$Block)
    try {
        & $Block
        Write-Host "✔ $Name"
    }
    catch {
        Write-Host "✖ $Name - $($_.Exception.Message)" -ForegroundColor Red
        $global:fail += 1
    }
}

# Market tests (skip if token missing)
if ($env:FREECRYPTOAPI_TOKEN) {
    Test-Step "GET /market/apt" { Invoke-Json GET "$Base/market/apt" $null | Out-Null }
    Test-Step "GET /market/spot/$Symbol" { Invoke-Json GET "$Base/market/spot/$Symbol" $null | Out-Null }
    Test-Step "GET /market/history/$Symbol" { Invoke-Json GET "$Base/market/history/$Symbol" $null | Out-Null }
}
else {
    Write-Host "↷ Skipping market endpoints (FREECRYPTOAPI_TOKEN not set)"
}

Test-Step "GET /fetch-tier-status" {
    $res = Invoke-Json GET "$Base/fetch-tier-status?address=$([uri]::EscapeDataString($Address))" $null
    if ($null -eq $res.points) { throw "missing points" }
}

Test-Step "GET /accounts" {
    $res = Invoke-Json GET "$Base/accounts?address=$([uri]::EscapeDataString($Address))" $null
    if (-not $res.accounts) { throw "missing accounts" }
}

Test-Step "POST /start-challenge" {
    $res = Invoke-Json POST "$Base/start-challenge" @{ address = $Address; tier = 1 }
    if (-not $res.ok) { throw "ok=false" }
}

Test-Step "POST /trade BUY" {
    $res = Invoke-Json POST "$Base/trade" @{ address = $Address; symbol = $Symbol; side = 'BUY'; quantity = 0.5 }
    if ($null -eq $res.balance) { throw "missing balance" }
}

Test-Step "GET /trade/state" {
    $res = Invoke-Json GET "$Base/trade/state?address=$([uri]::EscapeDataString($Address))" $null
    if (-not $res.positions) { throw "missing positions" }
}

Test-Step "POST /trade SELL" {
    $res = Invoke-Json POST "$Base/trade" @{ address = $Address; symbol = $Symbol; side = 'SELL'; quantity = 0.5 }
    if ($null -eq $res.balance) { throw "missing balance" }
}

Test-Step "POST /claim-reward" {
    $res = Invoke-Json POST "$Base/claim-reward" @{ address = $Address; points = 10 }
    if (-not $res.ok) { throw "ok=false" }
}

Test-Step "POST /record-trade" {
    $res = Invoke-Json POST "$Base/record-trade" @{ address = $Address; accountId = 1; profit = 10; loss = 0 }
    if (-not $res.ok) { throw "ok=false" }
}

Test-Step "POST /close-account" {
    $res = Invoke-Json POST "$Base/close-account" @{ address = $Address; accountId = 1 }
    if (-not $res.ok) { throw "ok=false" }
}

if ($fail -gt 0) {
    Write-Host "`n$fail checks failed." -ForegroundColor Red
    exit 1
}
else {
    Write-Host "`nAll checks passed." -ForegroundColor Green
    exit 0
}
