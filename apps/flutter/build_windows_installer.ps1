[CmdletBinding()]
param(
  [string]$InnoCompiler = '',
  [switch]$SkipFlutterBuild
)
$ErrorActionPreference = 'Stop'
$flutterProject = $PSScriptRoot
$projectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$versionLine = Get-Content -LiteralPath (Join-Path $flutterProject 'pubspec.yaml') | Where-Object { $_ -match '^version:\s+' } | Select-Object -First 1
if ($versionLine -notmatch '^version:\s+([0-9]+\.[0-9]+\.[0-9]+)\+[0-9]+') { throw 'Expected semantic version + build number in pubspec.yaml.' }
$appVersion = $Matches[1]
$configPath = Join-Path $flutterProject '.env'
if (-not (Test-Path -LiteralPath $configPath -PathType Leaf)) { throw 'apps/flutter/.env must contain the existing public Supabase URL and publishable key.' }
$public = @{}
foreach ($entry in Get-Content -LiteralPath $configPath) {
  $line = $entry.Trim()
  if (-not $line -or $line.StartsWith('#')) { continue }
  $equal = $line.IndexOf('=')
  if ($equal -lt 1) { continue }
  $key = $line.Substring(0, $equal).Trim()
  if ($key -notin @('SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','SUPABASE_ANON_KEY','RETIVOX_WEB_API_URL')) { continue }
  $value = $line.Substring($equal + 1).Trim()
  if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) { $value = $value.Substring(1, $value.Length - 2) }
  $public[$key] = $value.Trim()
}
$supabaseUrl = $public['SUPABASE_URL']
$publishableKey = $public['SUPABASE_PUBLISHABLE_KEY']
if (-not $publishableKey) { $publishableKey = $public['SUPABASE_ANON_KEY'] }
if (-not $supabaseUrl -or -not $publishableKey) { throw 'The required public Supabase URL and publishable key are not configured.' }
$flutter = Get-Command flutter -ErrorAction SilentlyContinue
if (-not $flutter) { throw 'Flutter SDK is not on PATH.' }
$releaseRepository = $env:RETIVOX_PUBLIC_RELEASE_REPOSITORY
if (-not $releaseRepository) { $releaseRepository = 'SallifanNyagaka/Retivox' }
$buildArgs = @('build','windows','--release',"--dart-define=SUPABASE_URL=$supabaseUrl", "--dart-define=SUPABASE_PUBLISHABLE_KEY=$publishableKey", "--dart-define=RETIVOX_APP_VERSION=$appVersion", "--dart-define=RETIVOX_PUBLIC_RELEASE_REPOSITORY=$releaseRepository")
if ($public['RETIVOX_WEB_API_URL']) { $buildArgs += "--dart-define=RETIVOX_WEB_API_URL=$($public['RETIVOX_WEB_API_URL'])" }
if (-not $SkipFlutterBuild) { Push-Location $flutterProject; try { & $flutter.Source @buildArgs; if ($LASTEXITCODE -ne 0) { throw "Flutter Windows build failed ($LASTEXITCODE)." } } finally { Pop-Location } }
$releaseDir = Join-Path $flutterProject 'build\windows\x64\runner\Release'
$exePath = Join-Path $releaseDir 'retivox_client.exe'
if (-not (Test-Path -LiteralPath $exePath -PathType Leaf)) { throw "Flutter release bundle is missing: $exePath" }

$vswherePath = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vsInstallPath = if (Test-Path -LiteralPath $vswherePath) { & $vswherePath -latest -products * -property installationPath } else { '' }
$redistRoot = if ($vsInstallPath) { Join-Path $vsInstallPath 'VC\Redist\MSVC' } else { '' }
if (-not $redistRoot -or -not (Test-Path -LiteralPath $redistRoot)) { throw 'Visual C++ x64 runtime files were not found. Install the Visual Studio 2022 x64 C++ redistributable component before packaging.' }
$crtCandidates = Get-ChildItem -LiteralPath $redistRoot -Directory | Where-Object { $_.Name -match '^\d+(\.\d+)+$' } | Sort-Object { [version]$_.Name } -Descending
$crtSource = $null
foreach ($candidate in $crtCandidates) {
  $candidatePath = Join-Path $candidate.FullName 'x64\Microsoft.VC143.CRT'
  if (Test-Path -LiteralPath (Join-Path $candidatePath 'vcruntime140.dll')) { $crtSource = $candidatePath; break }
}
if (-not $crtSource) { throw 'The Visual C++ x64 runtime files are missing from the installed toolchain.' }
Get-ChildItem -LiteralPath $crtSource -Filter '*.dll' | Copy-Item -Destination $releaseDir -Force
$innoPath = $InnoCompiler
if (-not $innoPath) { $found = Get-Command ISCC.exe -ErrorAction SilentlyContinue; if ($found) { $innoPath = $found.Source } }
if (-not $innoPath) { $candidates = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe"); $innoPath = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1 }
if (-not $innoPath -or -not (Test-Path -LiteralPath $innoPath -PathType Leaf)) { throw 'Inno Setup 6 compiler was not found. Install the free Inno Setup 6 compiler to package this verified bundle.' }
$scriptPath = Join-Path $PSScriptRoot 'windows\installer\Retivox.iss'
$distDir = Join-Path $flutterProject 'dist\windows'
New-Item -ItemType Directory -Path $distDir -Force | Out-Null
Push-Location (Split-Path -Parent $scriptPath)
try { & $innoPath "/DMyAppVersion=$appVersion" "/DSourceDir=$releaseDir" "/DOutputDir=$distDir" (Split-Path -Leaf $scriptPath) }
finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { throw "Inno Setup failed ($LASTEXITCODE)." }
$installer = Join-Path $distDir "retivox-windows-x64-$appVersion-setup.exe"
if (-not (Test-Path -LiteralPath $installer -PathType Leaf)) { throw 'Installer compiler completed without producing the expected artifact.' }
$hash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -LiteralPath "$installer.sha256" -Value "$hash  $(Split-Path -Leaf $installer)" -Encoding ascii
$signature = Get-AuthenticodeSignature -LiteralPath $installer
[pscustomobject]@{ Installer=$installer; Sha256=$hash; SignatureStatus=$signature.Status; Signer=if ($signature.SignerCertificate) { $signature.SignerCertificate.Subject } else { 'Unsigned' } } | Format-List
