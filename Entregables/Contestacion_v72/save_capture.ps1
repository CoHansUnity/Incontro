param([Parameter(Mandatory=$true)][string]$FileName)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$dest = Join-Path "C:\Users\Administrator\Documents\Incontro\Entregables\Contestacion_v72\capturas" $FileName

$saved = $false
if ([System.Windows.Forms.Clipboard]::ContainsImage()) {
    $img = [System.Windows.Forms.Clipboard]::GetImage()
    $img.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png)
    $w = $img.Width; $h = $img.Height
    $img.Dispose()
    $saved = $true
    $kb = [math]::Round((Get-Item $dest).Length / 1024, 1)
    Write-Host "OK (Clipboard): $dest | ${w}x${h} px | ${kb} KB"
}

if (-not $saved) {
    $ssDir = "C:\Users\Administrator\Pictures\Screenshots"
    if (Test-Path $ssDir) {
        $latest = Get-ChildItem $ssDir -File -Include *.png,*.jpg,*.jpeg | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($latest -and ((Get-Date) - $latest.LastWriteTime).TotalMinutes -lt 5) {
            Copy-Item $latest.FullName $dest -Force
            $img = [System.Drawing.Image]::FromFile($dest)
            $w = $img.Width; $h = $img.Height
            $img.Dispose()
            $saved = $true
            $kb = [math]::Round((Get-Item $dest).Length / 1024, 1)
            Write-Host "OK (Screenshots): $dest | ${w}x${h} px | ${kb} KB"
        }
    }
}

if (-not $saved) {
    Write-Error "No image found in Clipboard or recent Screenshots."
    exit 1
}