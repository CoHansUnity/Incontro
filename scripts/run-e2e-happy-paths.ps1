param(
    [ValidateSet("all", "pos", "admin")]
    [string]$Suite = "all",
    [string]$BaseUrl = "http://100.127.7.44:5150",
    [string]$AdminUser = $(if ($env:E2E_ADMIN_USER) { $env:E2E_ADMIN_USER } else { "cohans" }),
    [string]$AdminPass = $(if ($env:E2E_ADMIN_PASS) { $env:E2E_ADMIN_PASS } else { 'r0$c0G0rd0' }),
    [string]$CashierPin = $(if ($env:E2E_PIN) { $env:E2E_PIN } else { "147258" })
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$e2eDir = Join-Path $repoRoot 'tests\e2e'

Write-Host "=== 1. Verificando salud de Incontro ($BaseUrl/api/health) ===" -ForegroundColor Cyan
$health = Invoke-RestMethod -Uri "$BaseUrl/api/health" -Method GET -TimeoutSec 10
if ($health.status -ne 'ok') {
    throw "Health check no devolvió status=ok: $($health | ConvertTo-Json -Compress)"
}
Write-Host "OK: $($health.node) | DB: $($health.database) | Folios: $($health.totalFolios)" -ForegroundColor Green

Write-Host "=== 2. Autenticando sesión administrativa para preparar estado inicial ===" -ForegroundColor Cyan
$loginBody = @{
    username = $AdminUser
    password = $AdminPass
    recordarDispositivo = $true
    nombreDispositivo = "E2E-Playwright-Runner"
} | ConvertTo-Json

$session = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login-remoto" -Method POST -ContentType "application/json" -Body $loginBody -TimeoutSec 10
if (-not $session.token) {
    throw "No se obtuvo token JWT al autenticar usuario administrativo."
}
$headers = @{ Authorization = "Bearer $($session.token)" }
if ($session.terminalToken) {
    $headers["X-Terminal-Token"] = $session.terminalToken
}

Write-Host "=== 3. Verificando si existe turno abierto previo en PanaderiaPOS_DB ===" -ForegroundColor Cyan
$turnoActual = Invoke-RestMethod -Uri "$BaseUrl/api/caja/turno-actual" -Method GET -Headers $headers -TimeoutSec 10
if ($turnoActual.tieneTurnoAbierto) {
    Write-Host "Turno abierto detectado (Id=$($turnoActual.turno.id)). Ejecutando Corte Z de cierre previo..." -ForegroundColor Yellow
    $preview = Invoke-RestMethod -Uri "$BaseUrl/api/cortes/preview-x" -Method GET -Headers $headers -TimeoutSec 15
    $corteObj = @{
        tipoCorte = "Z"
        notas = "Cierre automatico previo a suite E2E Happy Paths"
        fondoSalidaContado = [double]($preview.efectivoEsperado)
        mantenerFondoSiguienteTurno = $false
        turnoEtiqueta = "Cierre Pre-E2E"
    }
    $corteJson = $corteObj | ConvertTo-Json -Compress
    $corteRes = Invoke-RestMethod -Uri "$BaseUrl/api/cortes/ejecutar" -Method POST -Headers $headers -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes($corteJson)) -TimeoutSec 20
    Write-Host "Corte Z previo ejecutado (#$($corteRes.corte.id)). Caja cerrada para prueba desde arqueo inicial." -ForegroundColor Green
} else {
    Write-Host "Caja ya se encuentra cerrada (sin turno abierto)." -ForegroundColor Green
}

# Limpiar folios pendientes residuales de corridas E2E abortadas anteriormente
$pendientes = Invoke-RestMethod -Uri "$BaseUrl/api/folios/pendientes-cobro" -Method GET -Headers $headers -TimeoutSec 10
foreach ($pf in ($pendientes.folios | Where-Object { $_.clienteNombre -like 'Cliente E2E*' -or $_.clienteNombre -like 'Evento E2E*' })) {
    $cancelBody = @{ motivo = "Limpieza previa a suite E2E" } | ConvertTo-Json -Compress
    Invoke-RestMethod -Uri "$BaseUrl/api/folios/$($pf.id)/cancelar" -Method PATCH -Headers $headers -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes($cancelBody)) -TimeoutSec 10 | Out-Null
}
$pendVal = Invoke-RestMethod -Uri "$BaseUrl/api/folios/pendientes-validacion" -Method GET -Headers $headers -TimeoutSec 10
foreach ($vf in ($pendVal | Where-Object { $_.nombreClienteOrden -eq 'Cliente Prueba E2E' })) {
    $cancelBody = @{ motivo = "Limpieza previa a suite E2E" } | ConvertTo-Json -Compress
    Invoke-RestMethod -Uri "$BaseUrl/api/folios/$($vf.id)/cancelar" -Method PATCH -Headers $headers -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes($cancelBody)) -TimeoutSec 10 | Out-Null
}

Write-Host "=== 4. Ejecutando suite Playwright E2E (Suite: $Suite) ===" -ForegroundColor Cyan
$env:E2E_BASE_URL = $BaseUrl
$env:E2E_ADMIN_USER = $AdminUser
$env:E2E_ADMIN_PASS = $AdminPass
$env:E2E_PIN = $CashierPin
$env:E2E_TERMINAL_TOKEN = $session.terminalToken

$specArgs = switch ($Suite) {
    "pos"   { "happy-paths.spec.mjs" }
    "admin" { "admin-happy-paths.spec.mjs" }
    default { "" }
}

Push-Location $e2eDir
try {
    if ($specArgs) {
        & npx playwright test $specArgs
    } else {
        & npx playwright test
    }
    $exitCode = $LASTEXITCODE
} finally {
    Pop-Location
    try {
        $allTerms = Invoke-RestMethod -Uri "$BaseUrl/api/terminales" -Method GET -Headers $headers -TimeoutSec 10
        foreach ($t in ($allTerms | Where-Object { $_.nombreTerminal -eq 'E2E-Playwright-Runner' })) {
            if ($t.activa) {
                Invoke-RestMethod -Uri "$BaseUrl/api/terminales/$($t.id)/revocar" -Method PATCH -Headers $headers -TimeoutSec 10 | Out-Null
            }
            Invoke-RestMethod -Uri "$BaseUrl/api/terminales/$($t.id)" -Method DELETE -Headers $headers -TimeoutSec 10 | Out-Null
        }
        Write-Host "Limpieza E2E: terminal temporal E2E-Playwright-Runner eliminada." -ForegroundColor DarkGray
    } catch {
        Write-Host "Aviso: no se pudo limpiar la terminal temporal E2E ($($_.Exception.Message))." -ForegroundColor Yellow
    }

    if ($Suite -in @("admin", "all")) {
        try {
            sqlcmd -S "np:\\.\pipe\MSSQL`$SQLEXPRESS\sql\query" -E -d PanaderiaPOS_DB -Q "DELETE FROM [admin].[TicketsSoporte] WHERE [Titulo] LIKE N'Ticket E2E Admin%';" | Out-Null
            Write-Host "Limpieza E2E: tickets de soporte temporales eliminados." -ForegroundColor DarkGray
        } catch {
            Write-Host "Aviso: no se pudo limpiar tickets E2E de soporte ($($_.Exception.Message))." -ForegroundColor Yellow
        }
    }
}

if ($exitCode -ne 0) {
    Write-Host "Suite E2E finalizó con errores (exit code $exitCode). Revisa tests/e2e/results.json." -ForegroundColor Red
    exit $exitCode
}

Write-Host "OK: Todos los flujos E2E Happy Paths pasaron correctamente." -ForegroundColor Green
