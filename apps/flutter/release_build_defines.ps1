param(
  [Parameter(Mandatory)]
  [ValidateSet('windows-stable', 'android-local', 'google-play')]
  [string]$Channel
)

$changes = git -C $PSScriptRoot status --porcelain --untracked-files=no
if ($LASTEXITCODE -ne 0 -or $changes) {
  throw 'Release builds require a Git checkout with no tracked changes.'
}
$commit = git -C $PSScriptRoot rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $commit -notmatch '^[0-9a-f]{40}$') {
  throw 'Could not identify the release source commit.'
}
$versionLine = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'pubspec.yaml') |
  Where-Object { $_ -match '^version:\s+' } | Select-Object -First 1
if ($versionLine -notmatch '^version:\s+(\d+\.\d+\.\d+\+\d+)\s*$') {
  throw 'Could not identify the release version and build number.'
}
$version = $Matches[1]
$date = [DateTime]::UtcNow.ToString('yyyy-MM-dd')
"--dart-define=RETIVOX_BUILD_VERSION=$version"
"--dart-define=RETIVOX_BUILD_COMMIT=$commit"
"--dart-define=RETIVOX_BUILD_DATE=$date"
"--dart-define=RETIVOX_BUILD_CHANNEL=$Channel"
'--dart-define=RETIVOX_ACCOUNT_LIFECYCLE_ENABLED=true'
