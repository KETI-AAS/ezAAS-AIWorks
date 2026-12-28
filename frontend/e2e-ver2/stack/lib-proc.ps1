# WSL calls with a time limit, detached processes recorded by pid and start time, and waiting. ASCII only.

# seconds since the action started, so a slow step shows itself
function Write-Step([string]$Name) { Write-Host ("  t={0,6:N1} s  {1}" -f $script:watch.Elapsed.TotalSeconds, $Name) }

function Invoke-Wsl($c, [string]$Line, [int]$Seconds = 40, [switch]$AllowFail) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'wsl.exe'; $psi.Arguments = "-d $($c.E2E_WSL_DISTRO) -- $Line"; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8; $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
    $p = [System.Diagnostics.Process]::Start($psi); $p.StandardInput.Close()
    $out = $p.StandardOutput.ReadToEndAsync(); $err = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit($Seconds * 1000)) { & cmd.exe /c "taskkill /PID $($p.Id) /T /F >nul 2>&1"; throw "WSL did not answer in $Seconds s: $(($Line -split ' ')[0..2] -join ' ')" }
    [void]$out.Wait(5000); [void]$err.Wait(5000)
    $r = [pscustomobject]@{ ExitCode = $p.ExitCode; Out = $out.Result; Err = $err.Result }
    # the command line is not echoed: some carry environment names
    if (-not $AllowFail -and $r.ExitCode -ne 0) { throw "WSL command failed ($($r.ExitCode)): $(($Line -split ' ')[0..2] -join ' ') $($r.Err.Trim()) $($r.Out.Trim())" }
    return $r
}
function ConvertTo-WslPath([string]$p) { '/mnt/' + $p.Substring(0, 1).ToLower() + ($p.Substring(2) -replace '\\', '/') }

# .sh files may be checked out with CRLF (core.autocrlf), so a LF copy in the work folder is what bash runs.
function Invoke-WslScript($c, [string]$Name, [string[]]$Arguments, [int]$Seconds = 120) {
    $copy = Join-Path $c.E2E_WORK_DIR "sh\$Name"
    New-Item -ItemType Directory -Force (Split-Path $copy) | Out-Null
    [IO.File]::WriteAllText($copy, ([IO.File]::ReadAllText((Join-Path $PSScriptRoot $Name)) -replace "`r`n", "`n"))
    $r = Invoke-Wsl $c "bash $(ConvertTo-WslPath $copy) $($Arguments -join ' ')" $Seconds
    return $r.Out.Trim()
}

function Assert-PortsFree([int[]]$Ports) {
    $used = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $Ports -contains $_.LocalPort } | ForEach-Object LocalPort | Sort-Object -Unique)
    if ($used) { throw "port in use: $($used -join ', '). Nothing was started on it." }
}

function Start-Detached($c, [string]$What, [string]$LogDir, [string]$Dir, [string[]]$Vars, [string]$Command, [string[]]$Secrets = @()) {
    $wrapper = Join-Path $LogDir "$What.cmd"
    (@('@echo off', 'chcp 65001 >nul', 'set PYTHONUTF8=1', 'set PYTHONIOENCODING=utf-8', 'set PYTHONDONTWRITEBYTECODE=1') +
        ($Vars | ForEach-Object { "set `"$_`"" }) + @("cd /d `"$Dir`"", "$Command >> `"$LogDir\$What.log`" 2>&1")) | Set-Content -Encoding Default $wrapper
    # nothing of another stack may leak in from the calling shell
    $inherited = Get-ChildItem Env: | Where-Object { $_.Name -notmatch '^(AAS|AIWORKS|REGISTRY|DEPLOY|DATASET|PREPROCESSING|E2E|ROOT|C359)_|^(PYTHONPATH|WSLENV)$' } | ForEach-Object { "$($_.Name)=$($_.Value)" }
    $si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0; CreateFlags = [uint32]0x200; EnvironmentVariables = [string[]](@($inherited) + $Secrets) }
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = "cmd.exe /c `"$wrapper`""; CurrentDirectory = $Dir; ProcessStartupInformation = $si }
    if ($r.ReturnValue -ne 0) { throw "create failed ($($r.ReturnValue)): $What" }
    Add-Pid $c $What $r.ProcessId
}
function Add-Pid($c, [string]$What, [int]$Id) {
    $born = (Get-Process -Id $Id).StartTime.ToString('o')
    Add-Content -Encoding ascii (Join-Path $c.E2E_WORK_DIR 'pids.txt') "$What $Id $born"
}

# Stops only recorded processes: pid AND start time must match, children must be younger than their parent.
function Stop-Recorded($c, [string[]]$Keep = @()) {
    $file = Join-Path $c.E2E_WORK_DIR 'pids.txt'
    $left = @(); $n = 0
    # one snapshot for all entries: a query per entry is slow on this PC
    $all = @(Get-CimInstance Win32_Process)
    foreach ($line in @(Get-Content $file -ErrorAction SilentlyContinue)) {
        $what, $id, $born = $line -split ' ', 3
        if ($Keep -contains $what) { $left += $line; continue }
        $p = Get-Process -Id $id -ErrorAction SilentlyContinue
        if (-not $p -or $p.StartTime.ToString('o') -ne $born) { continue }
        $tree = @($all | Where-Object ProcessId -eq $id)
        for ($i = 0; $i -lt $tree.Count; $i++) {
            $tree += @($all | Where-Object { $_.ParentProcessId -eq $tree[$i].ProcessId -and $_.CreationDate -ge $tree[$i].CreationDate -and $_.Name -notin 'wslhost.exe', 'wslrelay.exe' -and $_.ProcessId -notin $tree.ProcessId })
        }
        if ($tree.Count -gt 60) { throw "$what $id has $($tree.Count) processes, stopping nothing" }
        [array]::Reverse($tree); foreach ($t in $tree) { Stop-Process -Id $t.ProcessId -Force -ErrorAction SilentlyContinue }
        $n++
    }
    Set-Content -Encoding ascii $file $left
    Write-Host "stopped   $n recorded processes"
}

function Wait-Url([string]$Url, [int]$Seconds, [string]$LogDir) {
    $end = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $end) {
        try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 $Url).StatusCode -eq 200) { return } } catch { Start-Sleep -Milliseconds 500 }
    }
    throw "no 200 from $Url in $Seconds s (logs in $LogDir)"
}
