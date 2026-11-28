# Carga los secretos del sitio en Fly.io sin mostrarlos en pantalla. Córrelo tú desde la raíz del proyecto:
#   powershell -ExecutionPolicy Bypass -File deploy\fly-secrets.ps1
# - GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y SEED_ADMIN_EMAIL se leen de tu .env.
# - DATA_ENCRYPTION_KEY y BACKUP_PASSPHRASE se generan nuevas para producción y se guardan también en
#   .env.production (no se versiona: .gitignore tiene .env.*), porque Fly no deja volver a leer un secreto
#   y las necesitas para restaurar un respaldo.
$ErrorActionPreference = "Stop"
$app = "busqueda-empleo"
$fly = Join-Path $env:USERPROFILE ".fly\bin\fly.exe"

function Read-EnvFile([string]$path) {
  $values = @{}
  foreach ($line in Get-Content -LiteralPath $path -Encoding UTF8) {
    if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$') { $values[$Matches[1]] = $Matches[2].Trim('"') }
  }
  return $values
}

function New-Secret([int]$bytes) {
  $buffer = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
  return [Convert]::ToBase64String($buffer)
}

$local = Read-EnvFile ".env"
foreach ($name in "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "SEED_ADMIN_EMAIL") {
  if (-not $local[$name]) { throw "Falta $name en .env" }
}

$prodFile = ".env.production"
$prod = if (Test-Path -LiteralPath $prodFile) { Read-EnvFile $prodFile } else { @{} }
if (-not $prod["DATA_ENCRYPTION_KEY"]) { $prod["DATA_ENCRYPTION_KEY"] = New-Secret 32 }
if (-not $prod["BACKUP_PASSPHRASE"]) { $prod["BACKUP_PASSPHRASE"] = New-Secret 24 }
@(
  "# Secretos de producción en Fly.io. No los compartas ni los subas a git.",
  "DATA_ENCRYPTION_KEY=$($prod['DATA_ENCRYPTION_KEY'])",
  "BACKUP_PASSPHRASE=$($prod['BACKUP_PASSPHRASE'])"
) | Set-Content -LiteralPath $prodFile -Encoding UTF8

$secrets = @(
  "GOOGLE_CLIENT_ID=$($local['GOOGLE_CLIENT_ID'])",
  "GOOGLE_CLIENT_SECRET=$($local['GOOGLE_CLIENT_SECRET'])",
  "SEED_ADMIN_EMAIL=$($local['SEED_ADMIN_EMAIL'])",
  "DATA_ENCRYPTION_KEY=$($prod['DATA_ENCRYPTION_KEY'])",
  "BACKUP_PASSPHRASE=$($prod['BACKUP_PASSPHRASE'])"
) -join "`n"

# Los valores viajan por la entrada estándar: no quedan en el historial ni en la pantalla.
$secrets | & $fly secrets import --app $app --stage | Out-Null
if ($LASTEXITCODE -ne 0) { throw "fly secrets import falló" }
Write-Host "Listo: secretos cargados en $app (sin mostrarlos). Nombres:"
& $fly secrets list --app $app
