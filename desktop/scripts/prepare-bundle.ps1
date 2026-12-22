$ErrorActionPreference = "Stop"

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$desktopDir = Join-Path $root "desktop"
$stageDir = Join-Path $desktopDir "build-stage"
$pgStage = Join-Path $desktopDir "resources\pgsql"
$pgSrc = "C:\Program Files\PostgreSQL\16"

Write-Host "1. Building frontend & backend..."
Push-Location $root
npm run build
if ($LASTEXITCODE -ne 0) { throw "Frontend build failed" }
Pop-Location

Push-Location (Join-Path $root "server")
npx tsc
if ($LASTEXITCODE -ne 0) { throw "Backend build failed" }
Pop-Location

Write-Host "2. Staging clean production artifacts (no .env, no .pgdata, no uploads)..."
Remove-Item $stageDir -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir "frontend") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir "server") | Out-Null

Copy-Item (Join-Path $root "dist\*") (Join-Path $stageDir "frontend") -Recurse -Force
Copy-Item (Join-Path $root "server\dist") (Join-Path $stageDir "server\dist") -Recurse -Force
Copy-Item (Join-Path $root "server\prisma") (Join-Path $stageDir "server\prisma") -Recurse -Force
Copy-Item (Join-Path $root "server\package.json") (Join-Path $stageDir "server\package.json") -Force
if (Test-Path (Join-Path $root "server\desktop-license.json")) {
  Copy-Item (Join-Path $root "server\desktop-license.json") (Join-Path $stageDir "server\desktop-license.json") -Force
}
Copy-Item (Join-Path $root "server\node_modules") (Join-Path $stageDir "server\node_modules") -Recurse -Force

Write-Host "3. Staging PostgreSQL 16 runtime..."
if (-not (Test-Path $pgStage)) {
  New-Item -ItemType Directory -Force -Path (Join-Path $pgStage "bin") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $pgStage "lib") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $pgStage "share") | Out-Null
  Copy-Item (Join-Path $pgSrc "bin\*.dll") (Join-Path $pgStage "bin") -Force
  foreach ($exe in @("initdb.exe", "postgres.exe", "pg_ctl.exe", "pg_isready.exe", "psql.exe", "pg_dump.exe", "pg_restore.exe")) {
    Copy-Item (Join-Path $pgSrc "bin\$exe") (Join-Path $pgStage "bin") -Force
  }
  Copy-Item (Join-Path $pgSrc "lib\*") (Join-Path $pgStage "lib") -Recurse -Force
  Copy-Item (Join-Path $pgSrc "share\*") (Join-Path $pgStage "share") -Recurse -Force
}

Write-Host "4. Generating multi-size desktop icon.ico from public/favicon.png..."
New-Item -ItemType Directory -Force -Path (Join-Path $desktopDir "assets") | Out-Null
Add-Type -AssemblyName System.Drawing
$srcIcon = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\favicon.png"))
$iconSizes = @(16, 24, 32, 48, 64, 128, 256)
$frames = @()
foreach ($sz in $iconSizes) {
  $resized = New-Object System.Drawing.Bitmap($sz, $sz, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($resized)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.DrawImage($srcIcon, 0, 0, $sz, $sz)
  $g.Dispose()
  $frameStream = New-Object System.IO.MemoryStream
  $resized.Save($frameStream, [System.Drawing.Imaging.ImageFormat]::Png)
  $resized.Dispose()
  $frames += ,@{ Size = $sz; Bytes = $frameStream.ToArray() }
  $frameStream.Dispose()
}
$srcIcon.Dispose()

$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($ms)
$bw.Write([uint16]0) # Reserved
$bw.Write([uint16]1) # Type = ICO
$bw.Write([uint16]$frames.Count)
$offset = 6 + (16 * $frames.Count)
foreach ($f in $frames) {
  $dim = if ($f.Size -eq 256) { [byte]0 } else { [byte]$f.Size }
  $bw.Write($dim)
  $bw.Write($dim)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([uint16]1)
  $bw.Write([uint16]32)
  $bw.Write([uint32]$f.Bytes.Length)
  $bw.Write([uint32]$offset)
  $offset += $f.Bytes.Length
}
foreach ($f in $frames) {
  $bw.Write($f.Bytes)
}
$bw.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $desktopDir "assets\icon.ico"), $ms.ToArray())
$bw.Dispose()
$ms.Dispose()

Write-Host "Bundle staging complete." -ForegroundColor Green
