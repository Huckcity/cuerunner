# The Node a Slipway job on the NUC runs, fetched into the runner's own cache rather than installed:
# the NUC is Adam's machine, so nothing here touches Program Files, the registry or the user's own
# npm cache (decisions 2026-12-06). The windows pool is a shell executor whose jobs live at
# <work>\jobs\<job>\workspace; the cache is <work>\cache\cuerunner, beside the jobs, and lasts.
#
#   pwsh -File scripts/ci/setup-node.ps1 -Major 24
#
# Takes the newest release of that major (what setup-node does with `node-version: 24`), checks the
# zip against nodejs.org's SHASUMS256.txt, and hands the next steps its directory ($SLIPWAY_PATH)
# and the caches npm, node-gyp and Electron's download use ($SLIPWAY_ENV).
param([Parameter(Mandatory)][ValidatePattern('^\d+$')][string]$Major)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

if (-not $env:SLIPWAY_WORKSPACE -or -not $env:SLIPWAY_PATH -or -not $env:SLIPWAY_ENV) { throw 'setup-node runs inside a Slipway job' }
$jobs = Split-Path (Split-Path $env:SLIPWAY_WORKSPACE)
if ((Split-Path $jobs -Leaf) -ne 'jobs') { throw "setup-node: expected the workspace at <work>\jobs\<job>\workspace, got $env:SLIPWAY_WORKSPACE" }
$cache = Join-Path (Split-Path $jobs) 'cache\cuerunner'
$null = New-Item -ItemType Directory -Force (Join-Path $cache 'node'), (Join-Path $cache 'tmp')

function Fetch([string]$Url, [string]$OutFile) {
  for ($attempt = 1; $attempt -le 4; $attempt++) {
    try { Invoke-WebRequest -Uri $Url -OutFile $OutFile -TimeoutSec 600; return }
    catch { if ($attempt -eq 4) { throw "setup-node: could not download $Url ($($_.Exception.Message))" }; Start-Sleep -Seconds (5 * $attempt) }
  }
}

$sums = Join-Path $cache "tmp\SHASUMS256-$Major.txt"
Fetch "https://nodejs.org/dist/latest-v$Major.x/SHASUMS256.txt" $sums
$line = Get-Content $sums | Where-Object { $_ -match "^[0-9a-f]{64}  node-v$Major\.\d+\.\d+-win-x64\.zip$" } | Select-Object -First 1
if (-not $line) { throw "setup-node: no win-x64 zip listed for v$Major.x" }
$want, $file = $line -split '  '
$version = $file -replace '^node-', '' -replace '-win-x64\.zip$', ''
$home_ = Join-Path $cache "node\$version-win-x64"

if (-not (Test-Path (Join-Path $home_ 'node.exe'))) {
  Write-Host "setup-node: fetching $file"
  $partial = Join-Path $cache "tmp\$file.$PID"
  Fetch "https://nodejs.org/dist/$version/$file" $partial
  $got = (Get-FileHash -Algorithm SHA256 $partial).Hash.ToLowerInvariant()
  if ($got -ne $want) { Remove-Item -Force $partial; throw "setup-node: $file is $got, nodejs.org lists $want" }
  $unpack = Join-Path $cache "tmp\unpack.$PID"
  if (Test-Path $unpack) { Remove-Item -Recurse -Force $unpack }
  Expand-Archive -Path $partial -DestinationPath $unpack
  Remove-Item -Force $partial
  if (Test-Path $home_) { Remove-Item -Recurse -Force $home_ }
  # A rename, so a job never sees half a Node.
  Move-Item (Join-Path $unpack "node-$version-win-x64") $home_
  Remove-Item -Recurse -Force $unpack
}

# npm's cache grows with every lockfile it has seen; past 4 GiB it starts again.
$npmCache = Join-Path $cache 'npm'
if (Test-Path $npmCache) {
  $bytes = (Get-ChildItem -Recurse -File $npmCache -ErrorAction SilentlyContinue | Measure-Object -Sum Length).Sum
  if ($bytes -gt 4GB) { Write-Host 'setup-node: npm cache over 4 GiB, clearing it'; Remove-Item -Recurse -Force $npmCache }
}
$null = New-Item -ItemType Directory -Force $npmCache, (Join-Path $cache 'electron'), (Join-Path $cache 'node-gyp')

Add-Content -Encoding utf8 -Path $env:SLIPWAY_PATH -Value $home_
Add-Content -Encoding utf8 -Path $env:SLIPWAY_ENV -Value @(
  "npm_config_cache=$npmCache"
  "npm_config_devdir=$(Join-Path $cache 'node-gyp')"
  "electron_config_cache=$(Join-Path $cache 'electron')"
  'npm_config_update_notifier=false'
)
& (Join-Path $home_ 'node.exe') --version
