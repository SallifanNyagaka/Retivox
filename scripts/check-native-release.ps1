$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$flutterRoot = Join-Path $root 'apps/flutter'
$expectedCommit = git -C $root rev-parse HEAD
foreach ($channel in @('windows-stable', 'android-local', 'google-play')) {
  $defines = & (Join-Path $flutterRoot 'release_build_defines.ps1') -Channel $channel
  foreach ($required in @(
    '--dart-define=RETIVOX_ACCOUNT_LIFECYCLE_ENABLED=true',
    "--dart-define=RETIVOX_BUILD_CHANNEL=$channel",
    "--dart-define=RETIVOX_BUILD_COMMIT=$expectedCommit"
  )) {
    if ($required -notin $defines) { throw "$channel is missing required release metadata." }
  }
}
Write-Output 'PASS native release lifecycle configuration and provenance'
