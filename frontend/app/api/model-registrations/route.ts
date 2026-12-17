// 출처: develop 535096b frontend/app/api/model-registrations/route.ts · 바꿈: 넘길 머리글에 다섯(요약 · 키워드 · 공개 범위 · 데이터셋 종류 · 바탕 모델)을 더함 — 팀 코드는 버리고 서비스는 읽는다
import { relayGetToRegistry, relayToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const FORWARD_REQUEST_HEADERS = [
  "content-type",
  "x-file-name",
  "x-hub-instance-key",
  "x-aasx-sha256",
  "x-model-name",
  "x-task-type",
  "x-python-version",
  "x-inference-fields",
  "x-dataset-title", // 2단계 데이터셋 제목(선택 · 0172 ①)
  "x-dataset-sha256", // 먼저 올린 학습 데이터셋 파일의 지문(registry 0267)
  // 아래 다섯은 우리 사본에서만 넘긴다(결정 12-17). 팀 코드는 버리고 서비스(model_card.py · main.py)는 읽는다.
  "x-model-summary",
  "x-model-keywords",
  "x-visibility",
  "x-dataset-detail-type",
  "x-base-model",
]

// 본문(모델 묶음 zip)은 읽지 않고 그대로 서비스로 흘린다(메모리에 모으지 않는다).
export function POST(request: Request): Promise<Response> {
  return relayToRegistry(request, "/model-registrations", FORWARD_REQUEST_HEADERS)
}

// 등록 목록 읽기(서비스의 기존 GET). 종 · 관리 작업 큐가 어느 판에 등록 행이 있는지 묶어서 알려고 읽는다. 쪽 크기 값만 넘긴다.
export function GET(request: Request): Promise<Response> {
  return relayGetToRegistry(request, "/model-registrations", ["limit"])
}
