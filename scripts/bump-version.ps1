param(
    [Parameter(Mandatory = $true)]
    [ValidateRange(1, 99999)]
    [int]$Version
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$wwwroot = Join-Path $repoRoot 'src\PanaderiaPOS.Api\wwwroot'
$swPath = Join-Path $wwwroot 'sw.js'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

Write-Host "Actualizando Incontro POS a v$Version (UTF-8 sin BOM)..." -ForegroundColor Cyan

# 1. Asegurar que todos los módulos bajo wwwroot/js/ui/pos/*.js estén en APP_SHELL_ASSETS de sw.js
if (Test-Path $swPath) {
    $swText = [System.IO.File]::ReadAllText($swPath, $utf8NoBom)
    $posDir = Join-Path $wwwroot 'js\ui\pos'
    if (Test-Path $posDir) {
        $posModules = Get-ChildItem -Path $posDir -Filter *.js | Sort-Object Name
        foreach ($mod in $posModules) {
            $relAsset = "/js/ui/pos/$($mod.Name)"
            if ($swText -notmatch [regex]::Escape($relAsset)) {
                $replacement = '${1}' + "`n  '$relAsset?v=$Version',"
                $swText = [regex]::Replace($swText, "('/js/ui/posView\.js\?v=\d+',)", $replacement)
            }
        }
    }
    [System.IO.File]::WriteAllText($swPath, $swText, $utf8NoBom)
}

# 2. Actualizar ?v=N, panaderia-pos-shell-vN y etiquetas de versión en wwwroot/**/*.html y wwwroot/**/*.js
$files = Get-ChildItem -Path $wwwroot -Recurse -Include *.html, *.js |
    Where-Object { $_.FullName -notmatch '\\assets\\' }

$updatedCount = 0
foreach ($f in $files) {
    $txt = [System.IO.File]::ReadAllText($f.FullName, $utf8NoBom)
    $newTxt = $txt `
        -replace '\?v=\d+', "?v=$Version" `
        -replace 'panaderia-pos-shell-v\d+', "panaderia-pos-shell-v$Version" `
        -replace '1\.0\.\d+ \(v\d+\)', "1.0.$Version (v$Version)" `
        -replace '>v\d+<', ">v$Version<"

    if ($newTxt -ne $txt) {
        [System.IO.File]::WriteAllText($f.FullName, $newTxt, $utf8NoBom)
        $updatedCount++
    }
}

Write-Host "Archivos actualizados: $updatedCount" -ForegroundColor Green

# 3. Validar sintaxis JS con node --check en todos los .js de wwwroot
$jsFiles = Get-ChildItem -Path $wwwroot -Recurse -Filter *.js |
    Where-Object { $_.FullName -notmatch '\\assets\\' }

Write-Host "Ejecutando node --check en $($jsFiles.Count) archivos .js..." -ForegroundColor Cyan
foreach ($js in $jsFiles) {
    & node --check $js.FullName
    if ($LASTEXITCODE -ne 0) {
        throw "Error de sintaxis en $($js.FullName)"
    }
}

Write-Host "OK: Todos los archivos .js pasaron node --check (v$Version)." -ForegroundColor Green
