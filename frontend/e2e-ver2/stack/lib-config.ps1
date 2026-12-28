# Settings and the safety guard of the e2e stack. ASCII only (PowerShell 5.1).
# Order: .env.example (defaults) < local.json (this PC, git-ignored) < process environment.

function Get-StackConfig {
    $c = @{}
    foreach ($line in Get-Content -Encoding UTF8 (Join-Path $PSScriptRoot '.env.example')) {
        if ($line -match '^(E2E_[A-Z0-9_]+)=(.*)$') { $c[$Matches[1]] = $Matches[2].Trim() }
    }
    $local = Join-Path $PSScriptRoot 'local.json'
    if (Test-Path $local) {
        (Get-Content -Raw -Encoding UTF8 $local | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $c[$_.Name] = [string]$_.Value }
    }
    foreach ($k in @($c.Keys)) { $v = [Environment]::GetEnvironmentVariable($k); if ($v) { $c[$k] = $v } }
    if (-not $c.E2E_CODE_TREE) { $c.E2E_CODE_TREE = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path }
    if (-not $c.E2E_SCREEN_DIR) { $c.E2E_SCREEN_DIR = Join-Path $c.E2E_CODE_TREE 'frontend' }
    if (-not $c.E2E_ENGINE_VENV -and $c.E2E_ENGINE_TREE) { $c.E2E_ENGINE_VENV = Join-Path $c.E2E_ENGINE_TREE '.venv' }
    return $c
}

# Text-only check. Runs before any connection to docker, a database or a port, so a wrong setting touches nothing.
function Assert-StackConfig($c) {
    $bad = @()
    foreach ($k in 'E2E_PG_NAME', 'E2E_S3_NAME', 'E2E_PG_VOLUME', 'E2E_S3_VOLUME', 'E2E_STORE_NET', 'E2E_BUILD_NET', 'E2E_EGRESS_NET', 'E2E_PROXY_NAME') {
        if ($c[$k] -cnotmatch '^e2e372-[a-z0-9-]+$') { $bad += "$k=$($c[$k]) (must start with e2e372-)" }
    }
    if ($c.E2E_STACK -cne 'e372') { $bad += "E2E_STACK=$($c.E2E_STACK) (must be e372)" }
    if ($c.E2E_BRIDGE -cne 'aasm-e372') { $bad += "E2E_BRIDGE=$($c.E2E_BRIDGE) (must be aasm-e372)" }
    if ($c.E2E_WORK_DIR -match '0359|aiworks-v2|c359|aas-local') { $bad += "E2E_WORK_DIR=$($c.E2E_WORK_DIR) (belongs to another stack)" }
    # other benches, the human stack and the service addresses people use
    $taken = @(3000, 3100, 3604, 3605, 3606, 5432, 8080, 8386, 8387, 8388, 8393, 9000, 55435, 55447, 55460, 55468, 59010) + (18600..18649) + 18698
    $ports = @{}
    foreach ($k in 'E2E_PG_PORT', 'E2E_S3_PORT', 'E2E_SCREEN_PORT', 'E2E_REGISTRY_PORT', 'E2E_DATASET_PORT', 'E2E_AGENT_PORT', 'E2E_LLM_PORT', 'E2E_ENGINE_PORT', 'E2E_GUARD_PORT') {
        $p = [int]$c[$k]
        if ($taken -contains $p) { $bad += "$k=$p (port of another stack)" }
        if ($ports.ContainsKey($p)) { $bad += "$k=$p (same as $($ports[$p]))" }
        $ports[$p] = $k
    }
    $min = [int]$c.E2E_MODEL_PORT_MIN; $max = [int]$c.E2E_MODEL_PORT_MAX
    if ($min -gt $max -or ($min..$max | Where-Object { $taken -contains $_ })) { $bad += "model ports $min..$max (overlap another stack)" }
    foreach ($k in 'E2E_CODE_TREE', 'E2E_ENGINE_TREE', 'E2E_ENGINE_VENV', 'E2E_SCREEN_DIR', 'E2E_PY_REGISTRY', 'E2E_PY_DATASET', 'E2E_PY_AGENT') {
        if (-not $c[$k] -or -not (Test-Path -LiteralPath $c[$k])) { $bad += "$k is not set or does not exist (see .env.example, local.json)" }
    }
    if ($c.E2E_SCREEN_DIR -and -not (Test-Path -LiteralPath (Join-Path $c.E2E_SCREEN_DIR '.next\BUILD_ID'))) { $bad += "E2E_SCREEN_DIR=$($c.E2E_SCREEN_DIR) has no finished build (.next\BUILD_ID)" }
    if ($bad) { throw [System.ArgumentException]("REFUSED, nothing was touched:`n  " + ($bad -join "`n  ")) }
}

# An existing container of our name must be the one we made: card label, published port and volume equal to the settings.
function Assert-OwnContainer($c, [string]$Name, [int]$Port, [string]$Volume) {
    $r = Invoke-Wsl $c "docker inspect $Name" -AllowFail
    if ($r.ExitCode -ne 0) { return $false }
    $i = @($r.Out | ConvertFrom-Json)[0]
    if ($i.Config.Labels.'aiworks.card' -ne '0372') { throw "REFUSED: container $Name has no label aiworks.card=0372. Nothing was done." }
    $bound = @($i.HostConfig.PortBindings.PSObject.Properties | ForEach-Object { $_.Value } | ForEach-Object { "$($_.HostIp):$($_.HostPort)" })
    if ($bound -notcontains "127.0.0.1:$Port") { throw "REFUSED: container $Name publishes $($bound -join ',') but the setting says 127.0.0.1:$Port. Nothing was done." }
    if (@($i.Mounts | ForEach-Object Name) -notcontains $Volume) { throw "REFUSED: container $Name does not use volume $Volume. Nothing was done." }
    return $true
}
