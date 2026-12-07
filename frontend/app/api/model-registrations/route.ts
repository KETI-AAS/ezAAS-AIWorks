import { SLOT_FORWARD_HEADERS } from "@/lib/register/request-slots"
import { relayGetToRegistry, relayToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 뼈대 머리글(파일 · 출처 · 모델 이름 · 작업 종류 · 파이썬 판 · 추론 칸 · 데이터셋 지문)은 여기, 2 단계 칸이 싣는 머리글은 request-slots.ts 표에서 나온다(0225).
const FORWARD_REQUEST_HEADERS = [
  "content-type",
  "x-file-name",
  "x-hub-instance-key",
  "x-aasx-sha256",
  "x-model-name",
  "x-task-type",
  "x-python-version",
  "x-inference-fields",
  "x-dataset-sha256", // 먼저 올린 학습 데이터셋 파일의 지문(0221). 파일 이름은 올리기 요청에만 싣는다
  ...SLOT_FORWARD_HEADERS,
]

// 본문(모델 묶음 zip)은 읽지 않고 그대로 서비스로 흘린다(메모리에 모으지 않는다).
export function POST(request: Request): Promise<Response> {
  return relayToRegistry(request, "/model-registrations", FORWARD_REQUEST_HEADERS)
}

// 등록 목록 읽기(서비스의 기존 GET). 종 · 관리 작업 큐가 어느 판에 등록 행이 있는지 묶어서 알려고 읽는다. 쪽 크기 값만 넘긴다.
export function GET(request: Request): Promise<Response> {
  return relayGetToRegistry(request, "/model-registrations", ["limit"])
}
