#Requires -Version 5.1
<#
  Daily maintenance for this checkout of dsh-sync-kit.

  Order matters:
    1. git fetch + pull --ff-only   (take whatever the other machine pushed)
    2. node dsh-sync-machine.mjs update --commit --push
                                    (write this machine's installed plugin back
                                     into plugin/, commit, push)

  ASCII only on purpose: Windows PowerShell 5.1 reads .ps1 as ANSI unless the
  file has a BOM, so non-ASCII text would turn into mojibake in the task log.

  Exit codes: 0 = done (including "nothing to commit"), non-zero = something failed.
#>
[CmdletBinding()]
param(
  [string]$Kit,
  [string]$LogDir
)

$ErrorActionPreference = 'Continue'

# node.exe writes UTF-8 to pipes; PowerShell 5.1 decodes native output with the
# console code page (GBK/936 here) and would turn every Chinese line into
# mojibake before it reached the log. Pin both directions to UTF-8.
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $Kit) { $Kit = $here }
if (-not $LogDir) { $LogDir = Join-Path $here 'logs' }
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$logPath = Join-Path $LogDir 'dsh-sync-daily.log'

function Write-Log([string]$Message) {
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Write-Host $line
  Add-Content -Path $logPath -Value $line -Encoding utf8
}

$exitCode = 0
Push-Location $Kit
try {
  Write-Log '=== start ==='
  Write-Log ('kit: ' + $Kit)

  $git = (Get-Command git.exe -ErrorAction SilentlyContinue).Source
  if (-not $git) { throw 'git.exe not found on PATH' }
  $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
  if (-not $node) { throw 'node.exe not found on PATH' }

  $before = (& $git rev-parse HEAD 2>$null)
  if ($LASTEXITCODE -ne 0) { throw 'not a git checkout' }

  & $git fetch --quiet origin 2>&1 | ForEach-Object { Write-Log ('git fetch: ' + $_) }
  & $git pull --ff-only --quiet 2>&1 | ForEach-Object { Write-Log ('git pull: ' + $_) }
  $pullExit = $LASTEXITCODE
  $after = (& $git rev-parse HEAD 2>$null)

  if ($pullExit -eq 0) {
    if ($before -eq $after) {
      Write-Log ('pull: already at ' + $before.Substring(0, 7))
    } else {
      Write-Log ('pull: ' + $before.Substring(0, 7) + ' -> ' + $after.Substring(0, 7))
    }
  } else {
    Write-Log 'pull: ff-only failed (local commits or diverged); continuing with local install'
  }

  & $node (Join-Path $Kit 'dsh-sync-machine.mjs') update --commit --push 2>&1 |
    ForEach-Object { Write-Log ('update: ' + $_) }
  $updateExit = $LASTEXITCODE
  if ($updateExit -ne 0) {
    Write-Log ('update: failed with exit ' + $updateExit)
    $exitCode = $updateExit
  }

  $head = (& $git rev-parse --short HEAD 2>$null)
  Write-Log ('head: ' + $head)
} catch {
  Write-Log ('fatal: ' + $_.Exception.Message)
  $exitCode = 1
} finally {
  Write-Log ('=== end exit=' + $exitCode + ' ===')
  Pop-Location
}
exit $exitCode
