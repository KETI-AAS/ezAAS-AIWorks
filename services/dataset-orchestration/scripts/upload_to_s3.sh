#!/usr/bin/env bash
# 로컬 폴더의 CSV 를 PoC 객체 저장소(RustFS)의 landing 버킷으로 올린다. aws-cli 를 도커로 실행 — 별도 설치 불필요.
#   사용: scripts/upload_to_s3.sh <로컬폴더> <버킷 내 경로>
#   예:   scripts/upload_to_s3.sh ~/data/pcb_etching pcb_etching
#   (docker compose -f docker-compose.poc.yml up 이 먼저 실행 중이어야 함)
set -euo pipefail
SRC="${1:?로컬 폴더}"; DEST="${2:?버킷 내 경로 (예: pcb_etching)}"
if [ ! -d "$SRC" ]; then
  echo "폴더가 없습니다: $SRC" >&2
  echo "Finder 에서 폴더를 터미널 창으로 끌어다 놓아 정확한 경로를 확인하세요." >&2
  exit 1
fi
SRC_ABS="$(cd "$SRC" && pwd)"
NETWORK="${POC_NETWORK:-do-poc_default}"

# 맥에서 보이는 파일 수 vs 컨테이너(Colima VM)에서 보이는 파일 수 비교
HOST_N=$(find "$SRC_ABS" -type f -name '*.*' ! -name '.*' | wc -l | tr -d ' ')
VM_N=$(docker run --rm -v "$SRC_ABS":/src:ro --entrypoint /bin/sh amazon/aws-cli:latest \
  -c "find /src -type f -name '*.*' ! -name '.*' 2>/dev/null | wc -l" | tr -d ' ')
echo "맥에서 보이는 파일: $HOST_N 개 / 컨테이너에서 보이는 파일: $VM_N 개"
if [ "$HOST_N" = "0" ]; then
  echo "폴더 안에 파일이 없습니다 (iCloud '다운로드 유지' 여부도 확인하세요)." >&2; exit 1
fi
if [ "$VM_N" != "$HOST_N" ]; then
  echo "컨테이너가 이 폴더를 제대로 읽지 못합니다 — macOS 가 Documents/Desktop 접근을 막았거나 iCloud 파일이 내려받아지지 않은 상태입니다." >&2
  echo "해결: 데이터를 보호되지 않는 폴더로 복사한 뒤 다시 실행하세요. 예)" >&2
  echo "  mkdir -p ~/poc/daeduck_cv && cp -R \"$SRC_ABS\"/. ~/poc/daeduck_cv/ && $0 ~/poc/daeduck_cv $DEST" >&2
  exit 1
fi
docker run --rm --network "$NETWORK" -v "$SRC_ABS":/src:ro \
  -e AWS_ACCESS_KEY_ID="${AIWORKS_S3_ACCESS_KEY:-ezaasadmin}" -e AWS_SECRET_ACCESS_KEY="${AIWORKS_S3_SECRET_KEY:-ezaas-poc-secret}" \
  -e AWS_DEFAULT_REGION=us-east-1 \
  amazon/aws-cli:latest --endpoint-url "${S3_URL:-http://rustfs:9000}" s3 sync /src "s3://landing/$DEST"
docker run --rm --network "$NETWORK" \
  -e AWS_ACCESS_KEY_ID="${AIWORKS_S3_ACCESS_KEY:-ezaasadmin}" -e AWS_SECRET_ACCESS_KEY="${AIWORKS_S3_SECRET_KEY:-ezaas-poc-secret}" \
  -e AWS_DEFAULT_REGION=us-east-1 \
  amazon/aws-cli:latest --endpoint-url "${S3_URL:-http://rustfs:9000}" s3 ls --summarize --human-readable "s3://landing/$DEST/" | tail -3
