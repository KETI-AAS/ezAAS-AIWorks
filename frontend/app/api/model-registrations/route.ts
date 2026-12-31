// 출처: develop 535096b frontend/app/api/model-registrations/route.ts · 바꿈: 넘길 머리글에 다섯(요약 · 키워드 · 공개 범위 · 데이터셋 종류 · 바탕 모델)을 더함 — 팀 코드는 버리고 서비스는 읽는다
import { hubAasxShaFor } from "@/lib/registry/hub-aasx-uploads"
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
  "x-model-summary", // 모델 개요 → ai_model.description
  "x-model-keywords", // 모델 키워드(JSON 배열) → ai_model.tags
  "x-visibility", // 공개 범위(public · private) → ai_model.license
  "x-dataset-detail-type", // 데이터셋 세부 종류(우리 사본 · 12-17)
  "x-base-model", // 기반 모델(우리 사본 · 12-17)
]

// 본문(모델 묶음 zip)은 읽지 않고 그대로 서비스로 흘린다(메모리에 모으지 않는다).
// 쓰기 6: 고른 Hub 항목이 서버 설정(AIWORKS_HUB_AASX_UPLOADS)에 먼저 올려 둔 AASX 로 적혀 있으면, Hub 번호 머리글 대신 그 지문 머리글 하나만 보낸다.
// 서비스는 둘 중 정확히 하나만 받으므로 번호 머리글은 지운다. 설정에 없는 번호는 아무것도 바뀌지 않는다.
export function POST(request: Request): Promise<Response> {
  const sha = hubAasxShaFor(request.headers.get("x-hub-instance-key"))
  const swap = sha
    ? (headers: Headers) => {
        headers.delete("x-hub-instance-key")
        headers.set("x-aasx-sha256", sha)
      }
    : undefined
  return relayToRegistry(request, "/model-registrations", FORWARD_REQUEST_HEADERS, swap)
}

// 등록 목록 읽기(서비스의 기존 GET). 종 · 관리 작업 큐가 어느 판에 등록 행이 있는지 묶어서 알려고 읽는다. 쪽 크기 값만 넘긴다.
export function GET(request: Request): Promise<Response> {
  return relayGetToRegistry(request, "/model-registrations", ["limit"])
}
