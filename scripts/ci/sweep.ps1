# The last step of every Slipway job on the NUC: nothing a job started may outlive it, because the
# machine is Adam's and the next job is someone else's (decisions 2026-12-06). A process is this
# job's when its executable or command line names this job's workspace (the app, its helpers and the
# engine all run from inside it), so nothing of Adam's own can match: each job's workspace path is
# unique. Matched by PID, never by a name pattern. Each one found is named and then stopped.
#
#   pwsh -File scripts/ci/sweep.ps1
$ErrorActionPreference = 'Continue'
if (-not $env:SLIPWAY_WORKSPACE) { throw 'sweep runs inside a Slipway job' }
$ws = $env:SLIPWAY_WORKSPACE

function Left {
  Get-CimInstance Win32_Process | Where-Object {
    $_.ProcessId -ne $PID -and (
      ($_.ExecutablePath -and $_.ExecutablePath.StartsWith($ws, [StringComparison]::OrdinalIgnoreCase)) -or
      ($_.CommandLine -and $_.CommandLine.IndexOf($ws, [StringComparison]::OrdinalIgnoreCase) -ge 0))
  }
}

$found = @(Left)
if ($found.Count -eq 0) { Write-Host 'sweep: nothing from this job is still running'; exit 0 }
Write-Host "::warning::sweep: this job left $($found.Count) process(es) running; stopping them"
foreach ($p in $found) {
  $cmd = if ($p.CommandLine) { $p.CommandLine } else { $p.ExecutablePath }
  Write-Host ("{0}`t{1}" -f $p.ProcessId, $cmd.Substring(0, [Math]::Min(300, $cmd.Length)))
  Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 2
foreach ($p in @(Left)) { & taskkill.exe /F /T /PID $p.ProcessId 2>&1 | Out-Null }
exit 0
