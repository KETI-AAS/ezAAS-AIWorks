# Containers, networks, package proxy, database and buckets of the e2e stack. ASCII only.
$PgImage = 'postgres:17'
$S3Image = 'versity/versitygw:v1.10.0'
# same pinned squid image and hardening as the platform compose.relay.yml
$ProxyImage = 'ubuntu/squid:6.6-24.04_edge@sha256:d9c34c5ab74c6dd41cf1070d9b4221aac072e67e983527ca2d41512958f77506'
$ProxyRunArgs = '--read-only --tmpfs /var/run/squid:uid=13,gid=13,mode=0755,size=4m --tmpfs /var/spool/squid:uid=13,gid=13,mode=0750,size=16m --tmpfs /var/log/squid:uid=13,gid=13,mode=0750,size=16m --tmpfs /tmp:mode=1777,size=16m --user 13:13 --cap-drop ALL --security-opt no-new-privileges --pids-limit 128 --memory 256m'

function Initialize-Network($c, [string]$Name, [string]$Options = '') {
    if ((Invoke-Wsl $c "docker network inspect $Name" -AllowFail).ExitCode -eq 0) { return }
    [void](Invoke-Wsl $c "docker network create --label aiworks.card=0372 $Options $Name")
}

# '' when there is no such container, otherwise its card label ('none' without one)
function Get-CardLabel($c, [string]$Name) {
    $r = Invoke-Wsl $c "docker inspect -f `"{{json .Config.Labels}}`" $Name" -AllowFail
    if ($r.ExitCode -ne 0) { return '' }
    $l = $r.Out | ConvertFrom-Json
    if ($l.'aiworks.card') { return [string]$l.'aiworks.card' }
    return 'none'
}

function Start-Stores($c) {
    # keeps WSL (and so docker) alive while the stack is up; stopped by 'down'
    $h = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = "wsl.exe -d $($c.E2E_WSL_DISTRO) -- bash -c `"exec -a e2e372-hold sleep 86400`""; ProcessStartupInformation = (New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }) }
    Add-Pid $c 'wsl-hold' $h.ProcessId
    $pg = Assert-OwnContainer $c $c.E2E_PG_NAME ([int]$c.E2E_PG_PORT) $c.E2E_PG_VOLUME
    $s3 = Assert-OwnContainer $c $c.E2E_S3_NAME ([int]$c.E2E_S3_PORT) $c.E2E_S3_VOLUME
    Initialize-Network $c $c.E2E_STORE_NET
    if ($pg) { [void](Invoke-Wsl $c "docker start $($c.E2E_PG_NAME)") }
    else {
        Assert-PortsFree ([int]$c.E2E_PG_PORT)
        [void](Invoke-Wsl $c "docker run -d --name $($c.E2E_PG_NAME) --label aiworks.card=0372 --network $($c.E2E_STORE_NET) -e POSTGRES_USER=aas -e POSTGRES_DB=postgres -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_INITDB_ARGS=--locale=C.UTF-8 -e TZ=UTC -e PGTZ=UTC -p 127.0.0.1:$($c.E2E_PG_PORT):5432 -v $($c.E2E_PG_VOLUME):/var/lib/postgresql/data $PgImage" 90)
    }
    if ($s3) { [void](Invoke-Wsl $c "docker start $($c.E2E_S3_NAME)") }
    else {
        Assert-PortsFree ([int]$c.E2E_S3_PORT)
        # keys are made here and live only in the container environment
        $env:ROOT_ACCESS_KEY = [guid]::NewGuid().ToString('N'); $env:ROOT_SECRET_KEY = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N'); $env:WSLENV = 'ROOT_ACCESS_KEY:ROOT_SECRET_KEY'
        try { [void](Invoke-Wsl $c "docker run -d --name $($c.E2E_S3_NAME) --label aiworks.card=0372 --network $($c.E2E_STORE_NET) -e ROOT_ACCESS_KEY -e ROOT_SECRET_KEY -p 127.0.0.1:$($c.E2E_S3_PORT):7070 -v $($c.E2E_S3_VOLUME):/data $S3Image --port :7070 posix /data" 90) }
        finally { Remove-Item Env:ROOT_ACCESS_KEY, Env:ROOT_SECRET_KEY, Env:WSLENV -ErrorAction SilentlyContinue }
    }
}

function Get-S3Keys($c) {
    $text = (Invoke-Wsl $c "docker inspect -f `"{{range .Config.Env}}{{println .}}{{end}}`" $($c.E2E_S3_NAME)").Out
    $a = [regex]::Match($text, '(?m)^ROOT_ACCESS_KEY=(\S+)').Groups[1].Value; $s = [regex]::Match($text, '(?m)^ROOT_SECRET_KEY=(\S+)').Groups[1].Value
    if (-not $a -or -not $s) { throw "could not read the keys of $($c.E2E_S3_NAME)" }
    return @($a, $s)
}

# Runs a python tool with the S3 keys in the process environment only.
function Invoke-StackPython($c, [string]$Script, [string[]]$Arguments) {
    $k = Get-S3Keys $c
    $env:AAS_S3_ENDPOINT_URL = "http://127.0.0.1:$($c.E2E_S3_PORT)"; $env:AAS_S3_ACCESS_KEY = $k[0]; $env:AAS_S3_SECRET_KEY = $k[1]; $env:PYTHONUTF8 = '1'; $env:PYTHONDONTWRITEBYTECODE = '1'
    try {
        $out = & (Join-Path $c.E2E_ENGINE_TREE '.venv\Scripts\python.exe') (Join-Path $PSScriptRoot $Script) @Arguments
        if ($LASTEXITCODE -ne 0) { throw "$Script $($Arguments[0]) failed ($LASTEXITCODE): $out" }
        return $out
    } finally { Remove-Item Env:AAS_S3_ENDPOINT_URL, Env:AAS_S3_ACCESS_KEY, Env:AAS_S3_SECRET_KEY, Env:PYTHONUTF8, Env:PYTHONDONTWRITEBYTECODE -ErrorAction SilentlyContinue }
}

function Initialize-Buckets($c) {
    foreach ($i in 1..20) {
        try { return Invoke-StackPython $c 's3tool.py' @('buckets') } catch { if ($i -eq 20) { throw }; Start-Sleep 1 }
    }
}

# Template database from schema.sql + this repository's migrations + reference.sql; aiworks is a copy of it.
function Initialize-Database($c, [switch]$Fresh) {
    $repo = $c.E2E_CODE_TREE
    $arguments = @($c.E2E_PG_NAME, (ConvertTo-WslPath (Join-Path $c.E2E_ENGINE_TREE 'migrations\schema.sql')), (ConvertTo-WslPath (Join-Path $repo 'database\migrations')), (ConvertTo-WslPath (Join-Path $PSScriptRoot 'reference.sql')))
    Write-Host (Invoke-WslScript $c 'db-template.sh' $arguments 300)
    Write-Host (Invoke-WslScript $c 'db-reset.sh' @($c.E2E_PG_NAME, $(if ($Fresh) { 'fresh' } else { 'keep' })) 120)
}

function Start-Proxy($c) {
    $conf = Join-Path $c.E2E_WORK_DIR 'squid.conf'
    [IO.File]::WriteAllText($conf, ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'squid.conf')) -replace "`r`n", "`n"))
    if ((Invoke-Wsl $c "docker image inspect $ProxyImage" -AllowFail).ExitCode -ne 0) { throw "proxy image is not on this PC: $ProxyImage (docker pull it first)" }
    Initialize-Network $c $c.E2E_BUILD_NET "--internal --opt com.docker.network.bridge.name=$($c.E2E_BRIDGE)"
    Initialize-Network $c $c.E2E_EGRESS_NET
    $n = $c.E2E_PROXY_NAME
    if ((Get-CardLabel $c $n) -notin '', '0372') { throw "REFUSED: $n is not ours" }
    [void](Invoke-Wsl $c "docker rm -f $n" -AllowFail)
    [void](Invoke-Wsl $c "docker create --name $n --label aiworks.card=0372 --network $($c.E2E_EGRESS_NET) $ProxyRunArgs -v $(ConvertTo-WslPath $conf):/etc/squid/squid.conf:ro --entrypoint squid $ProxyImage -f /etc/squid/squid.conf -N -C")
    [void](Invoke-Wsl $c "docker network connect --alias pkg-proxy $($c.E2E_BUILD_NET) $n")
    [void](Invoke-Wsl $c "docker start $n")
    foreach ($i in 1..8) {
        $r = Invoke-Wsl $c "docker run --rm --network $($c.E2E_BUILD_NET) -e HTTPS_PROXY=http://pkg-proxy:3128 aas/build-tools:py3.12 python -c `"import urllib.request as u;assert u.urlopen('https://pypi.org/simple/',timeout=10).status==200`"" 60 -AllowFail
        if ($r.ExitCode -eq 0) { return }; Start-Sleep 1
    }
    throw 'proxy probe failed: pypi did not answer 200 through it'
}

function Remove-ModelContainers($c) { Write-Host (Invoke-WslScript $c 'containers.sh' @($c.E2E_STACK) 90) }
