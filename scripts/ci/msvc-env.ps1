# The developer environment for a Slipway job on the NUC: the native engine and `midi` build with
# MSVC, which is installed (VS 2022 Build Tools) but not on PATH outside a developer prompt. This is
# what ci.yml's "Set up MSVC" and "Locate the ASIO SDK" steps do, for a runner that has no `cmd`
# shell and writes $SLIPWAY_ENV / $SLIPWAY_PATH instead of $GITHUB_ENV / $GITHUB_PATH.
#
#   pwsh -File scripts/ci/msvc-env.ps1 [-NoAsio]
#
# -NoAsio builds without the SDK even where the machine has one: an installer that links it is
# withheld until native/audio/third_party/ASIO-AGREEMENT.md records Steinberg's agreement, so a
# packaging job makes the installer that can ship.
param([switch]$NoAsio)
$ErrorActionPreference = 'Stop'
if (-not $env:SLIPWAY_ENV -or -not $env:SLIPWAY_PATH) { throw 'msvc-env runs inside a Slipway job' }

$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$install = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $install) { throw 'no Visual Studio with the C++ tools was found' }
# vcvars64: the x64-targeting variant, which is what the installer builds for.
$vcvars = Join-Path $install 'VC\Auxiliary\Build\vcvars64.bat'
$dump = & cmd.exe /d /c "`"$vcvars`" >nul && set"
if ($LASTEXITCODE -ne 0) { throw "vcvars64.bat failed ($LASTEXITCODE)" }
$vars = @{}
foreach ($line in $dump) { $i = $line.IndexOf('='); if ($i -gt 0) { $vars[$line.Substring(0, $i)] = $line.Substring($i + 1) } }

foreach ($name in 'INCLUDE', 'LIB', 'LIBPATH', 'VCToolsInstallDir', 'WindowsSdkDir', 'WindowsSDKVersion', 'UCRTVersion', 'UniversalCRTSdkDir', 'VSINSTALLDIR', 'VCINSTALLDIR') {
  if ($vars.ContainsKey($name)) { Add-Content -Encoding utf8 -Path $env:SLIPWAY_ENV -Value "$name=$($vars[$name])" }
}
# $SLIPWAY_PATH puts its lines ahead of PATH in file order, so the compiler's own bin goes first:
# Git for Windows also has a `link`, and it is not the linker.
$have = $env:PATH -split ';'
$add = @(Join-Path $vars['VCToolsInstallDir'] 'bin\Hostx64\x64') + @(($vars['Path'] -split ';') | Where-Object { $_ -and ($have -notcontains $_) })
Add-Content -Encoding utf8 -Path $env:SLIPWAY_PATH -Value ($add | Select-Object -Unique)
Write-Host "MSVC from $install"

# ASIO is opt-in on the machine, never in the repository (Steinberg's licence forbids shipping the
# SDK): a runner with an SDK builds with ASIO, one without builds without it and says so.
$asio = $env:CUERUNNER_ASIO_SDK
if (-not $asio -and (Test-Path 'C:\asio-sdk\ASIOSDK\common\asio.h')) { $asio = 'C:\asio-sdk\ASIOSDK' }
if ($NoAsio) {
  # scripts/asio-sdk.mjs reads this variable and nothing else, so an empty one is an SDK-less build
  # even on a machine whose own environment names one.
  Add-Content -Encoding utf8 -Path $env:SLIPWAY_ENV -Value 'CUERUNNER_ASIO_SDK='
  Write-Host 'Building without the ASIO SDK (-NoAsio), whatever this machine has'
} elseif ($asio) {
  Add-Content -Encoding utf8 -Path $env:SLIPWAY_ENV -Value "CUERUNNER_ASIO_SDK=$asio"
  Write-Host "Using the ASIO SDK at $asio"
} else {
  Write-Host '::warning::No ASIO SDK found - set CUERUNNER_ASIO_SDK or unpack the SDK at C:\asio-sdk\ASIOSDK; the build will report ASIO as off.'
}
