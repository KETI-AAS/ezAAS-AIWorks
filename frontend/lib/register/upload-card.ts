// 등록 2 단계 파일 칸(모델 zip · 데이터셋 파일)의 올리기 카드 상태. React 없음. 카드는 0214 에서 걷어 냈고, 지금 화면이 쓰는 것은 fileProblem(파일 칸 아래 까닭 글)뿐이다 — uploadView 는 시험만.
// 넷: 빈 칸(empty) · 고름(picked) · 보내는 중(sending) · 오류(error). 가짜 진행률은 없다 — 보내는 중은 등록 요청이 도는 동안(submitting)만이다.
import { formatBytes } from "@/lib/inference/checks"

export type UploadStatus = "empty" | "picked" | "sending" | "error"

export type PickedFile = { name: string; size: number }

export type UploadView = {
  status: UploadStatus
  // 카드 맨 윗줄: 고른 파일 이름, 없으면 안내 글.
  title: string
  // 이름 밑 줄: 크기 · 상태 글. 없으면 null.
  detail: string | null
  // 오류일 때의 까닭 글. 아니면 null.
  message: string | null
}

export const EMPTY_TITLE = "아직 고른 파일이 없습니다"

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".")
  return dot >= 0 ? name.slice(dot).toLowerCase() : ""
}

export type FileRule = {
  // 받는 확장자(「.zip,.tar」 꼴 문자열 그대로 — input 의 accept 와 같은 값). 비면 확장자는 따지지 않는다.
  accept?: string
  // 이 확장자만 받는다(모델 zip 칸의 .zip). 없으면 따지지 않는다.
  onlyExt?: string
  // 크기 상한(바이트). 없으면 따지지 않는다 — 화면이 상한을 지어내지 않는다.
  maxBytes?: number
}

/** 고른 파일이 칸의 규칙을 어기면 그 까닭 글, 아니면 null. 파일을 막지는 않는다(까닭만 카드에 보인다). */
export function fileProblem(file: PickedFile, rule: FileRule): string | null {
  const ext = extensionOf(file.name)
  const allowed = (rule.accept ?? "").split(",").map((a) => a.trim().toLowerCase()).filter(Boolean)
  if (allowed.length > 0 && !allowed.includes(ext)) {
    return `${file.name} 은(는) 이 칸에서 받는 형식이 아닙니다 — 받는 형식: ${allowed.join(", ")}`
  }
  if (rule.onlyExt && ext !== rule.onlyExt.toLowerCase()) {
    return `${file.name} 은(는) 등록할 수 없는 형식입니다 — ${rule.onlyExt} 만 등록할 수 있습니다`
  }
  if (rule.maxBytes !== undefined && file.size > rule.maxBytes) {
    return `${file.name} 은(는) ${formatBytes(file.size)} 로 올릴 수 있는 크기(${formatBytes(rule.maxBytes)})를 넘습니다`
  }
  return null
}

export type UploadInput = {
  file: PickedFile | null
  // fileProblem 의 결과(파일이 있을 때만 뜻이 있다).
  problem: string | null
  // 등록 요청이 이 파일을 싣고 도는 중인가(submitting). 데이터셋 파일은 요청에 실리지 않으므로 늘 false.
  sending: boolean
  // 서비스가 이 요청을 거절했을 때의 오류 글(서비스가 준 말 그대로). 없으면 null.
  serviceError: string | null
}

export function uploadView(i: UploadInput): UploadView {
  if (!i.file) return { status: "empty", title: EMPTY_TITLE, detail: null, message: null }
  const size = formatBytes(i.file.size)
  if (i.sending) return { status: "sending", title: i.file.name, detail: `${size} · 보내는 중`, message: null }
  if (i.serviceError) return { status: "error", title: i.file.name, detail: `${size} · 보내지 못했습니다`, message: i.serviceError }
  if (i.problem) return { status: "error", title: i.file.name, detail: size, message: i.problem }
  return { status: "picked", title: i.file.name, detail: `${size} · 골랐습니다`, message: null }
}
