#!/bin/bash
# AI Works 로컬 전체 띄우기 — 포트는 저장소 루트 .env 한곳에서 정한다.
#
#   8280 front · 8281 RegistryEngine · 8282 DatasetEngine · 8283 DeployEngine(API + 워커) · 8284 전처리 에이전트
#
# 쓰임:  scripts/local-stack.sh start [묶음|이름...]   (아무것도 없으면 전부)
#        scripts/local-stack.sh stop  [묶음|이름...]
#        scripts/local-stack.sh status
#        scripts/local-stack.sh logs [묶음|이름...] [-f] [-n 줄수] [--all] [--errors] [--trace 요청번호]
#          여러 서비스 로그를 시간순으로 합쳐 보인다. 기본은 성공한 GET 조회 줄을 숨긴다(--all 이면 다).
#          -f 실시간 · --errors 경고 · 오류만 · --trace 화면 → DeployEngine 을 오간 요청 하나만
# 묶음:  core   = registry · front                 (화면 + 등록. front 는 RegistryEngine 이 응답한 뒤 뜬다)
#        data   = dataset · preprocessing          (시맨틱 매핑 · 공통/특화 전처리 · AI-Ready)
#        deploy = deploy-api · deploy-worker · deploy-train · deploy-control · deploy-agent (올리기 검사 · 추론 · 학습)
#        all    = 위 셋 전부
# 이름:  registry · dataset · deploy-api · deploy-worker · deploy-train · deploy-control · deploy-agent · preprocessing · front
# 예:    scripts/local-stack.sh start core data      (DeployEngine 없이 화면 + 데이터까지)
#
# 로그 · pid 는 .local/ 아래(git 제외). DeployEngine 은 DEPLOY_ENGINE_DIR(별도 저장소)의 자기 .env 를 읽는다.
# 공통 DB(aiworks-db)와 RustFS 는 이 스크립트가 띄우지 않는다 — 먼저 떠 있어야 한다.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ -f "$ROOT/.env" ] || { echo "저장소 루트에 .env 가 없다 (.env.example 을 복사해 채운다)"; exit 1; }
set -a; . "$ROOT/.env"; set +a
LOGS="$ROOT/.local/logs"; PIDS="$ROOT/.local/pids"; mkdir -p "$LOGS" "$PIDS"

need() { for n in "$@"; do [ -n "${!n:-}" ] || { echo "환경 변수 $n 가 .env 에 없다"; exit 1; }; done; }
need AIWORKS_FRONT_PORT REGISTRY_ENGINE_PORT DATASET_ENGINE_PORT DEPLOY_ENGINE_PORT PREPROCESSING_AGENT_PORT DEPLOY_ENGINE_DIR

ALL=(registry dataset preprocessing deploy-api deploy-worker deploy-train deploy-control deploy-agent front)

# 묶음 이름을 서비스 이름으로 푼다. 순서는 ALL 순서를 따른다(registry 가 front 보다 먼저).
expand() {
  local want=" " a n
  for a in "$@"; do
    case "$a" in
      core)   want="$want registry front " ;;
      data)   want="$want dataset preprocessing " ;;
      deploy) want="$want deploy-api deploy-worker deploy-train deploy-control deploy-agent " ;;
      all)    want="$want ${ALL[*]} " ;;
      *)      cmd_of "$a" >/dev/null || { echo "모르는 묶음 · 이름: $a" >&2; exit 1; }; want="$want $a " ;;
    esac
  done
  for n in "${ALL[@]}"; do case "$want" in *" $n "*) echo "$n" ;; esac; done
}

# 이 서비스가 HTTP 로 응답할 때까지 기다린다(최대 60초). 응답 주소가 없는 서비스는 바로 넘어간다.
wait_ready() {
  local url
  case "$1" in
    registry)      url="http://127.0.0.1:$REGISTRY_ENGINE_PORT/health" ;;
    dataset)       url="http://127.0.0.1:$DATASET_ENGINE_PORT/health" ;;
    preprocessing) url="http://127.0.0.1:$PREPROCESSING_AGENT_PORT/health" ;;
    *) return 0 ;;
  esac
  for _ in $(seq 1 60); do curl -fs -o /dev/null "$url" && { echo "$1: 응답 확인"; return 0; }; sleep 1; done
  echo "$1: 60초 안에 응답이 없다 — scripts/local-stack.sh logs $1"; return 1
}

cmd_of() {
  case "$1" in
    registry)      echo "cd '$ROOT/services/registry-engine' && exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port $REGISTRY_ENGINE_PORT" ;;
    dataset)       echo "cd '$ROOT/services/dataset-engine' && export PORT=$DATASET_ENGINE_PORT && exec poetry run uvicorn app.main:app --host 127.0.0.1 --port $DATASET_ENGINE_PORT" ;;
    deploy-api)    echo "cd '$DEPLOY_ENGINE_DIR' && set -a && . ./.env && set +a && export AAS_API_PORT=$DEPLOY_ENGINE_PORT && exec uv run aas-api" ;;
    # 등록 검증(prep) · 추론(inference) 워커. 학습은 따로 띄워야 한다(DeployEngine 규칙).
    deploy-worker) echo "cd '$DEPLOY_ENGINE_DIR' && set -a && . ./.env && set +a && exec uv run aas-worker --kinds prep,inference" ;;
    deploy-train)  echo "cd '$DEPLOY_ENGINE_DIR' && set -a && . ./.env && set +a && exec uv run aas-worker --kinds train" ;;
    # 모델 · 학습 · 빌드 컨테이너를 띄우는 쪽(도커 소켓을 쥔다). 로컬은 기본 bridge + 포트로 띄운다.
    deploy-control) echo "cd '$DEPLOY_ENGINE_DIR' && set -a && . ./.env && set +a && exec uv run aas-control" ;;
    deploy-agent)  echo "cd '$DEPLOY_ENGINE_DIR' && set -a && . ./.env && set +a && exec uv run aas-agent" ;;
    preprocessing) echo "cd '$ROOT/services/dataset-engine/preprocessing-agent' && exec .venv/bin/uvicorn server:app --host 127.0.0.1 --port $PREPROCESSING_AGENT_PORT" ;;
    front)         echo "cd '$ROOT/frontend' && exec node scripts/with-root-env.mjs dev -p $AIWORKS_FRONT_PORT" ;;
    *) echo ""; return 1 ;;
  esac
}

alive() { [ -f "$PIDS/$1.pid" ] && kill -0 "$(cat "$PIDS/$1.pid")" 2>/dev/null; }

start_one() {
  local n="$1" c
  c="$(cmd_of "$n")" || { echo "모르는 이름: $n"; return 1; }
  if alive "$n"; then echo "$n: 이미 떠 있다 (pid $(cat "$PIDS/$n.pid"))"; return 0; fi
  set -m
  nohup bash -c "$c" >"$LOGS/$n.log" 2>&1 &
  echo $! >"$PIDS/$n.pid"
  set +m
  echo "$n: 시작 (pid $!, 로그 .local/logs/$n.log)"
}

stop_one() {
  local n="$1"
  if alive "$n"; then
    local pid; pid="$(cat "$PIDS/$n.pid")"
    kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
    kill -9 -- "-$pid" 2>/dev/null || true
    echo "$n: 멈춤"
  fi
  rm -f "$PIDS/$n.pid"
}

port_of() {
  case "$1" in
    registry) echo "$REGISTRY_ENGINE_PORT" ;; dataset) echo "$DATASET_ENGINE_PORT" ;; deploy-api) echo "$DEPLOY_ENGINE_PORT" ;;
    preprocessing) echo "$PREPROCESSING_AGENT_PORT" ;; front) echo "$AIWORKS_FRONT_PORT" ;; *) echo "-" ;;
  esac
}

case "${1:-}" in
  start)
    shift; [ $# -eq 0 ] && set -- all
    names=$(expand "$@")
    for n in $names; do
      # front 는 RegistryEngine 이 응답해야 화면이 채워진다 — 함께 띄울 때는 기다렸다가 띄운다
      if [ "$n" = front ] && alive registry; then wait_ready registry || exit 1; fi
      start_one "$n"
    done ;;
  stop)
    shift; [ $# -eq 0 ] && set -- all
    names=$(expand "$@")
    # 띄운 반대 순서로 멈춘다(front 먼저)
    for n in $(echo "$names" | sed -n '1!G;h;$p'); do stop_one "$n"; done ;;
  status) for n in "${ALL[@]}"; do printf "%-14s %-6s %s\n" "$n" "$(port_of "$n")" "$(alive "$n" && echo "떠 있음 (pid $(cat "$PIDS/$n.pid"))" || echo "꺼짐")"; done ;;
  logs)
    # 묶음 · 이름 · 옵션(-f · -n 줄수 · --all · --errors · --trace 번호)을 나눠 넘긴다
    shift; opts=(); targets=()
    while [ $# -gt 0 ]; do
      case "$1" in
        -n|--trace) opts+=("$1" "$2"); shift 2 ;;
        -*) opts+=("$1"); shift ;;
        *) targets+=("$1"); shift ;;
      esac
    done
    [ ${#targets[@]} -eq 0 ] && targets=(all)
    # shellcheck disable=SC2046
    exec python3 "$ROOT/scripts/stack-logs.py" "$LOGS" ${opts[@]+"${opts[@]}"} $(expand "${targets[@]}") ;;
  *) sed -n '2,21p' "$0"; exit 1 ;;
esac
