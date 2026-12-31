# The e2e stack of card 0372. ASCII only (PowerShell 5.1).
#   stack.ps1 up       containers, template and database (kept if present), processes (-NoApps: without them, reset follows)
#   stack.ps1 reset    processes off, database from the template, buckets empty, new run folder, model containers removed, on, samples
#   stack.ps1 down     processes, model containers, proxy and stores off (volumes and template stay)
#   stack.ps1 counts   table row counts and object counts
# Exit codes: 0 ok, 1 failed, 2 refused by the safety guard, 3 not enough memory.
param([Parameter(Mandatory = $true)][ValidateSet('up', 'reset', 'down', 'counts')][string]$Action, [switch]$NoApps)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib-config.ps1')
. (Join-Path $PSScriptRoot 'lib-proc.ps1')
. (Join-Path $PSScriptRoot 'lib-infra.ps1')
. (Join-Path $PSScriptRoot 'lib-apps.ps1')
$watch = [Diagnostics.Stopwatch]::StartNew()

try {
    $c = Get-StackConfig
    Assert-StackConfig $c
    New-Item -ItemType Directory -Force $c.E2E_WORK_DIR | Out-Null

    if ($Action -eq 'up') {
        $os = Get-CimInstance Win32_OperatingSystem
        $free = [math]::Min($os.FreePhysicalMemory, $os.FreeVirtualMemory) / 1MB
        if ($free -lt [double]$c.E2E_MIN_FREE_GB) {
            Write-Host ("NOT STARTED: free memory {0:N1} GB is below {1} GB" -f $free, $c.E2E_MIN_FREE_GB); exit 3
        }
        Write-Host ("memory    {0:N1} GB free" -f $free)
        try {
            Stop-Recorded $c
            Start-Stores $c; Write-Step 'containers'
            Initialize-Database $c; Write-Step 'database'
            [void](Initialize-Buckets $c); Write-Step 'buckets'
            Start-Proxy $c; Write-Step 'package proxy'
            if (-not $NoApps) { Start-Apps $c }
        } catch {
            # never leave half a stack behind
            Write-Host "up failed, stopping: $($_.Exception.Message)"
            & $PSCommandPath down
            throw
        }
    }
    elseif ($Action -eq 'reset') {
        # ownership first, then the mark (db-reset.sh): nothing is dropped unless both hold
        if (-not (Assert-OwnContainer $c $c.E2E_PG_NAME ([int]$c.E2E_PG_PORT) $c.E2E_PG_VOLUME)) { throw 'REFUSED: no database container of this stack (run up first)' }
        if (-not (Assert-OwnContainer $c $c.E2E_S3_NAME ([int]$c.E2E_S3_PORT) $c.E2E_S3_VOLUME)) { throw 'REFUSED: no object store of this stack (run up first)' }
        Write-Host (Invoke-WslScript $c 'db-reset.sh' @($c.E2E_PG_NAME, 'check') 40)
        Stop-Recorded $c @('wsl-hold'); Write-Step 'processes off'
        Remove-ModelContainers $c
        Initialize-Database $c -Fresh; Write-Step 'database'
        Write-Host (Invoke-StackPython $c 's3tool.py' @('empty')); Write-Step 'buckets empty'
        Start-Apps $c
        Add-Samples $c; Write-Step 'samples'
    }
    elseif ($Action -eq 'counts') {
        Write-Host (Invoke-WslScript $c 'db-counts.sh' @($c.E2E_PG_NAME) 60)
        Write-Host ((Invoke-StackPython $c 's3tool.py' @('count')) -join "`n")
    }
    else {
        Stop-Recorded $c @('wsl-hold')
        foreach ($n in $c.E2E_PG_NAME, $c.E2E_S3_NAME, $c.E2E_PROXY_NAME) {
            if ((Get-CardLabel $c $n) -eq '0372') { [void](Invoke-Wsl $c "docker stop -t $(if ($n -eq $c.E2E_PROXY_NAME) { 1 } else { 10 }) $n" 60) }
        }
        Remove-ModelContainers $c
        Stop-Recorded $c
    }
    Write-Host ("{0}-done  {1:N1} s" -f $Action, $watch.Elapsed.TotalSeconds)
    exit 0
} catch {
    Write-Host $_.Exception.Message
    if ($_.Exception.Message -match 'REFUSED') { exit 2 }
    exit 1
}
