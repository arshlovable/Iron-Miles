# Apply pro_override migration + enable Google Play reviewer Pro access via Supabase CLI.
# Prerequisite: run `npx supabase login` once in an interactive terminal (browser auth).

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $Root

Write-Host "Checking Supabase CLI auth..."
$tokenPath = Join-Path $env:USERPROFILE ".supabase\access-token"
if (-not (Test-Path $tokenPath)) {
  Write-Host ""
  Write-Host "Not logged in. In PowerShell, run:"
  Write-Host "  cd $Root"
  Write-Host "  npx supabase login"
  Write-Host ""
  Write-Host "Complete browser sign-in, then re-run:"
  Write-Host "  .\scripts\apply-pro-override-cli.ps1"
  exit 1
}

Write-Host "Linking project dwooodyaesfnofsyhyyn (Iron Miles) if needed..."
npx supabase link --project-ref dwooodyaesfnofsyhyyn --yes

Write-Host "Pushing migrations..."
npx supabase db push --linked --yes

Write-Host "Enabling reviewer Pro override..."
npx supabase db query --linked --file scripts/sql/enable-reviewer-pro-override.sql

Write-Host "Done."
