$ErrorActionPreference = "Stop"

$psql = "C:\Program Files\PostgreSQL\16\bin\psql.exe"
if (-not (Test-Path $psql)) {
  throw "psql.exe not found at $psql"
}

$pgAdminSecure = Read-Host "Enter PostgreSQL 'postgres' administrator password" -AsSecureString
$pgAdminBstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($pgAdminSecure)
$pgAdminPass = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($pgAdminBstr)
[System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pgAdminBstr)

# Generate a strong random alphanumeric password for the restricted runtime user
$rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
$bytes = New-Object byte[] 24
$rng.GetBytes($bytes)
$appPass = ([Convert]::ToBase64String($bytes) -replace '[^a-zA-Z0-9]', '').Substring(0, 24)

$env:PGPASSWORD = $pgAdminPass
try {
  $sql = @"
DO `$`$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'vertexia_beverage_app') THEN
    CREATE ROLE vertexia_beverage_app WITH LOGIN PASSWORD '$appPass' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION;
  ELSE
    ALTER ROLE vertexia_beverage_app WITH PASSWORD '$appPass';
  END IF;
END
`$`$;
"@
  $sql | & $psql -U postgres -h 127.0.0.1 -p 5432 -v ON_ERROR_STOP=1 | Out-Null

  $dbExists = & $psql -U postgres -h 127.0.0.1 -p 5432 -tAc "SELECT 1 FROM pg_database WHERE datname = 'vertexia_beverage_pos'"
  if ($dbExists -ne "1") {
    & $psql -U postgres -h 127.0.0.1 -p 5432 -v ON_ERROR_STOP=1 -c "CREATE DATABASE vertexia_beverage_pos OWNER vertexia_beverage_app;" | Out-Null
  }

  $testDbExists = & $psql -U postgres -h 127.0.0.1 -p 5432 -tAc "SELECT 1 FROM pg_database WHERE datname = 'vertexia_beverage_pos_test'"
  if ($testDbExists -ne "1") {
    & $psql -U postgres -h 127.0.0.1 -p 5432 -v ON_ERROR_STOP=1 -c "CREATE DATABASE vertexia_beverage_pos_test OWNER vertexia_beverage_app;" | Out-Null
  }
}
finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  $pgAdminPass = $null
}

$envPath = Join-Path $PSScriptRoot "..\.env"
$envContent = @"
PORT=4000
NODE_ENV=development
DATABASE_URL="postgresql://vertexia_beverage_app:$appPass@127.0.0.1:5432/vertexia_beverage_pos?schema=public"
TEST_DATABASE_URL="postgresql://vertexia_beverage_app:$appPass@127.0.0.1:5432/vertexia_beverage_pos_test?schema=public"
CORS_ORIGIN="http://localhost:5173"
SESSION_TTL_HOURS=12
COOKIE_SECURE=false
"@
Set-Content -Path $envPath -Value $envContent -Encoding UTF8
$appPass = $null

Write-Host "Database 'vertexia_beverage_pos', test database 'vertexia_beverage_pos_test', restricted user 'vertexia_beverage_app', and server/.env configured successfully." -ForegroundColor Green
