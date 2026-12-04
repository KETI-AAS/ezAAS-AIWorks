// 추론 로그 창의 안내 글 고르기. 순수 함수(React · fetch 를 모른다).
// 근거: 엔진은 큰 추론으로 넘어간 요청(잡)에만 기록 줄을 남기고, 그 줄은 이 요청 번호가 붙은 것만 모은다(scope request_tagged).

import type { JobOutputView } from "@/hooks/use-job-output"

export type JobLogNote = {
  // 바로 끝난 추론(잡 번호 없음)일 때만 — 연결하지 않고 이 한 줄만 보인다.
  none: string | null
  // 줄이 어떤 줄인지 알리는 한 줄. scope 를 아직 모르면 null.
  scope: string | null
  // 보일 줄이 하나도 없을 때의 글.
  empty: string
}

const NONE = "바로 끝난 추론이라 기록 줄이 없습니다. 기록 줄은 큰 추론으로 넘어간 요청에만 남습니다."
const REQUEST_TAGGED =
  "이 요청의 줄만 보입니다. 엔진이 남긴 줄과, 모델 프로그램이 이 요청 번호를 붙여 남긴 줄만 모읍니다. 모델 프로그램이 따로 찍은 글은 여기 나오지 않습니다."
const ALL = "프로그램이 찍은 줄 그대로입니다."

export function jobLogNote(scope: string | null, jobId: number | null, phase: JobOutputView["phase"]): JobLogNote {
  if (jobId === null) return { none: NONE, scope: null, empty: NONE }
  const scopeText = scope === "request_tagged" ? REQUEST_TAGGED : scope === "all" ? ALL : null
  const empty =
    phase === "done" ? "이 요청에 남은 줄이 없습니다." : phase === "expired" ? "보존 기간이 지나 줄이 지워졌습니다." : "기록 줄을 읽는 중입니다."
  return { none: null, scope: scopeText, empty }
}
