# The stack processes: language-model recorder, engine (six), preprocessing agent, registry, dataset, screen. ASCII only.

function Test-Llm($c) {
    if (-not $c.E2E_LLM_URL) { return $false }
    try { return (Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 "$($c.E2E_LLM_URL)/api/tags").StatusCode -eq 200 } catch { return $false }
}

function Start-Apps($c) {
    $work = $c.E2E_WORK_DIR
    $run = Join-Path $work ('runs\' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
    foreach ($d in 'logs', 'cache', 'files', 'train', 'restore', 'dse', 'agent-runs') { New-Item -ItemType Directory -Force (Join-Path $run $d) | Out-Null }
    Set-Content -Encoding ascii (Join-Path $work 'current-run.txt') $run
    $log = Join-Path $run 'logs'
    $repo = $c.E2E_CODE_TREE
    $tree = $c.E2E_ENGINE_TREE; $bin = Join-Path $c.E2E_ENGINE_VENV 'Scripts'; $wsl = $c.E2E_WSL_DISTRO
    $ApiUrl = "http://127.0.0.1:$($c.E2E_ENGINE_PORT)"
    Assert-PortsFree @($c.E2E_SCREEN_PORT, $c.E2E_REGISTRY_PORT, $c.E2E_DATASET_PORT, $c.E2E_AGENT_PORT, $c.E2E_LLM_PORT, $c.E2E_ENGINE_PORT, $c.E2E_GUARD_PORT)
    $k = Get-S3Keys $c
    $s3 = "http://127.0.0.1:$($c.E2E_S3_PORT)"

    $mode = if (Test-Llm $c) { 'record' } else { 'replay' }
    Set-Content -Encoding ascii (Join-Path $work 'llm-mode.txt') $mode
    $llm = "http://127.0.0.1:$($c.E2E_LLM_PORT)"
    $node = (Get-Command node).Source
    Start-Detached $c 'llm' $log $PSScriptRoot @() "`"$node`" llm-replay.mjs --port $($c.E2E_LLM_PORT) --mode $mode --upstream `"$($c.E2E_LLM_URL)`""
    Wait-Url "$llm/health" 30 $log
    Write-Step 'llm server'

    $wslBuild = '/var/tmp/aiworks-0372-build'
    [void](Invoke-Wsl $c "sh -c `"mkdir -p $wslBuild && test -w $wslBuild`"")
    $buildRoot = "\\wsl.localhost\$wsl\var\tmp\aiworks-0372-build"
    $sec = @("AAS_S3_ACCESS_KEY=$($k[0])", "AAS_S3_SECRET_KEY=$($k[1])")
    $base = @('AAS_APP_ENV=local', "PYTHONPATH=$tree\src", "AAS_DATABASE_URL=postgresql+psycopg://aas@127.0.0.1:$($c.E2E_PG_PORT)/aiworks", "AAS_DEV_DOCKER_COMMAND=wsl -d $wsl docker")
    $files = @("AAS_S3_ENDPOINT_URL=$s3", "AAS_FILE_CACHE_ROOT=$run\cache", "AAS_FILE_STORE_ROOT=$run\files")
    $paths = @("AAS_TRAIN_ROOT=$run\train", "AAS_AGENT_BUILD_ROOT=$buildRoot")
    $drain = @('AAS_SERVING_SLEEP_DRAIN_SECONDS=5')
    Start-Detached $c 'api' $log $tree ($base + $files + $paths + $drain + "AAS_API_PORT=$($c.E2E_ENGINE_PORT)") "`"$bin\aas-api.exe`"" $sec
    Start-Detached $c 'worker-inference' $log $tree ($base + $files + $drain) "`"$bin\aas-worker.exe`" --kinds inference" $sec
    Start-Detached $c 'worker-prep' $log $tree ($base + $files) "`"$bin\aas-worker.exe`" --kinds prep" $sec
    Start-Detached $c 'worker-train' $log $tree ($base + $files + $paths + "AAS_TRAIN_IMAGE=$($c.E2E_TRAIN_IMAGE)") "`"$bin\aas-worker.exe`" --kinds train" $sec
    Start-Detached $c 'control' $log $tree ($base + $files + $drain) "`"$bin\aas-control.exe`"" $sec
    Start-Detached $c 'agent' $log $tree ($base + @(
        "AAS_AGENT_STACK=$($c.E2E_STACK)", 'AAS_AGENT_TICK_SECONDS=1', 'AAS_AGENT_DOCKER_TIMEOUT_SECONDS=180', 'AAS_AGENT_HEALTH_INTERVAL_SECONDS=2'
        "AAS_FILE_CACHE_ROOT=$run\cache", "AAS_AGENT_INPUT_ROOT=$(ConvertTo-WslPath "$run\cache\inputs")", "AAS_AGENT_MODEL_ROOT=$(ConvertTo-WslPath "$run\cache")"
        "AAS_AGENT_GUARD_PORT=$($c.E2E_GUARD_PORT)", "AAS_AGENT_PORT_MIN=$($c.E2E_MODEL_PORT_MIN)", "AAS_AGENT_PORT_MAX=$($c.E2E_MODEL_PORT_MAX)", "AAS_AGENT_DE_URL=$ApiUrl"
        "AAS_AGENT_ALLOWED_IMAGES=aas/bento-*,aas/model-deps:*,aas/train-base:py3.12,$($c.E2E_TRAIN_IMAGE)", "AAS_AGENT_DOCKER_COMMAND=wsl -d $wsl -e docker"
        'AAS_AGENT_MODEL_SANDBOX=true', "AAS_AGENT_TRAIN_ROOT=$(ConvertTo-WslPath "$run\train")", "AAS_AGENT_BUILD_NETWORK=$($c.E2E_BUILD_NET)"
        "AAS_AGENT_BUILD_ROOT=$buildRoot", "AAS_AGENT_BUILD_DOCKER_ROOT=$wslBuild", 'AAS_BUILD_PROXY_URL=http://pkg-proxy:3128')) "`"$bin\aas-agent.exe`"" $sec
    Write-Step 'engine started'
    Wait-Url "$ApiUrl/readyz" 90 $log
    Write-Step 'engine ready'

    $agentDir = Join-Path $repo 'services\dataset-engine\preprocessing-agent'
    Start-Detached $c 'preagent' $log $agentDir @("PREPROCESSING_AGENT_RUNS_DIR=$run\agent-runs", "AIWORKS_CODEGEN_IMAGE=$($c.E2E_CODEGEN_IMAGE)",
        "PREPROCESSING_AGENT_LLM_MODEL=$($c.E2E_LLM_MODEL)", "E2E_LLM_URL=$llm", "E2E_WSL_DISTRO=$wsl", "PYTHONPATH=$PSScriptRoot\agent-shim") "`"$($c.E2E_PY_AGENT)`" -m uvicorn server:app --host 127.0.0.1 --port $($c.E2E_AGENT_PORT)"
    $sec2 = @("AIWORKS_S3_ACCESS_KEY=$($k[0])", "AIWORKS_S3_SECRET_KEY=$($k[1])")
    $db = @("AIWORKS_DATABASE_URL=postgresql://aas@127.0.0.1:$($c.E2E_PG_PORT)/aiworks", 'AIWORKS_DB_SCHEMA=aiworks', "AIWORKS_S3_ENDPOINT=$s3", 'AIWORKS_S3_REGION=us-east-1', 'AIWORKS_S3_URL_STYLE=path', "DEPLOY_ENGINE_URL=$ApiUrl")
    $registry = "http://127.0.0.1:$($c.E2E_REGISTRY_PORT)"; $dataset = "http://127.0.0.1:$($c.E2E_DATASET_PORT)"
    Start-Detached $c 'registry' $log (Join-Path $repo 'services\registry-engine') ($db + @('AIWORKS_MODEL_BUCKET=aas-models', 'REGISTRY_DATASET_BUCKET=aas-datasets', 'REGISTRY_INPUT_BUCKET=aas-inputs',
        "REGISTRY_RESTORE_DIR=$run\restore", 'AAS_HUB_AASX_SOURCE=mirror', 'REGISTRY_LOG_FORMAT=text', "REGISTRY_OLLAMA_URL=$llm", "PREPROCESSING_AGENT_LLM_MODEL=$($c.E2E_LLM_MODEL)")) "`"$($c.E2E_PY_REGISTRY)`" -m uvicorn app.main:app --host 127.0.0.1 --port $($c.E2E_REGISTRY_PORT)" $sec2
    # the made-up user of reference.sql (id 1)
    Start-Detached $c 'dataset' $log (Join-Path $repo 'services\dataset-engine') ($db + @("PORT=$($c.E2E_DATASET_PORT)", 'AIWORKS_S3_SECURE=false', 'S3_BUCKET_LANDING=landing', 'S3_BUCKET_LEGACY=legacy', 'S3_BUCKET_STANDARD=standard', 'S3_BUCKET_AI_READY=ai-ready',
        "SEMANTIC_MAPPING_DATA_DIR=$run\dse", 'EMBEDDING_BACKEND=hashing', 'INTERPRETER_BACKEND=rule_based', 'KG_BACKEND=memory', "REGISTRY_ENGINE_URL=$registry", "PREPROCESSING_AGENT_URL=http://127.0.0.1:$($c.E2E_AGENT_PORT)",
        'AIWORKS_CURRENT_USER_EMAIL=e2e-tester@example.com')) "`"$($c.E2E_PY_DATASET)`" -m uvicorn app.main:app --host 127.0.0.1 --port $($c.E2E_DATASET_PORT)" $sec2
    Write-Step 'services started'
    $uploads = (Invoke-StackPython $c 'seed.py' @('hashes', (Join-Path $PSScriptRoot '..\fixtures')) | Select-Object -Last 1)
    Start-Detached $c 'screen' $log $c.E2E_SCREEN_DIR @('NEXT_TELEMETRY_DISABLED=1', 'AIWORKS_DATA_SOURCE=real', "REGISTRY_ENGINE_URL=$registry", "DEPLOY_ENGINE_URL=$ApiUrl", "DATASET_ENGINE_URL=$dataset",
        'DEPLOY_ENGINE_DEV_ACTOR_USER_ID=1', "AIWORKS_HUB_AASX_UPLOADS=$uploads", 'AIWORKS_DEV_ORIGINS=127.0.0.1,localhost') "`"$node`" node_modules\next\dist\bin\next start -p $($c.E2E_SCREEN_PORT) -H 127.0.0.1"
    Wait-Url "$registry/health" 90 $log; Wait-Url "$dataset/health" 90 $log; Wait-Url "http://127.0.0.1:$($c.E2E_AGENT_PORT)/health" 60 $log
    Wait-Url "http://127.0.0.1:$($c.E2E_SCREEN_PORT)/" 120 $log
    Write-Step 'screen ready'
    # which code this run used, so results of different commits are not mixed
    Write-Host ("code      services {0}  engine {1}  screen build {2}" -f (& git -C $repo rev-parse --short HEAD), (& git -C $tree rev-parse --short HEAD), (Get-Content (Join-Path $c.E2E_SCREEN_DIR '.next\BUILD_ID')))
    Write-Host "apps      screen $($c.E2E_SCREEN_PORT) registry $($c.E2E_REGISTRY_PORT) dataset $($c.E2E_DATASET_PORT) agent $($c.E2E_AGENT_PORT) engine $($c.E2E_ENGINE_PORT) llm=$mode  logs $log"
}

# Hub rows, AASX uploads and the storage sample. Runs after the services answer.
function Add-Samples($c) {
    Invoke-StackPython $c 'seed.py' @('load', (Join-Path $PSScriptRoot '..\fixtures'), "$($c.E2E_PG_PORT)", "http://127.0.0.1:$($c.E2E_REGISTRY_PORT)", $c.E2E_SAMPLE_CSV) | ForEach-Object { Write-Host $_ }
}
