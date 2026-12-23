// 올리기 검사(준비 잡)가 실패로 끝난 판에 「다시 준비」 를 보일지 · 그 글. React 없음.
// 사람이 다시 눌러 볼 만한 실패만 허용한다: 사람이 보는 차례(prep.needs_review — 관리자 승인 · 거절 길이 따로 있다)와
// 검사가 거절한 것(prep.scan_malicious 악성 · prep.scan_unreadable 끝까지 검사할 수 없음 — 같은 파일은 같은 결과다)은 단추를 두지 않는다.
import type { ModelVersionStatus } from "@/lib/deploy-engine/client"
import type { EngineJobInput } from "@/lib/jobs/engine-jobs"
import { hrefOfEngineJob, titleOfEngineJob } from "@/lib/jobs/engine-jobs"
import { prepFailureWord } from "@/lib/register/code-words"
import { NEEDS_REVIEW_CODE } from "@/lib/register/prep-job-view"

export const REPREPARE_LABEL = "다시 준비"

type PrepareLike = Pick<NonNullable<ModelVersionStatus["prepare"]>, "status" | "error" | "scan_verdict">

function errorOf(error: unknown): { code: string | null; message: string | null } {
  if (typeof error !== "object" || error === null) return { code: null, message: null }
  const e = error as { code?: unknown; message?: unknown }
  return { code: typeof e.code === "string" && e.code ? e.code : null, message: typeof e.message === "string" && e.message ? e.message : null }
}

/** 검사가 거절한 실패 코드(prep.scan_ 로 시작: scan_malicious · scan_unreadable). */
export const isScanRejection = (code: string | null | undefined): boolean => !!code && code.startsWith("prep.scan_")

/**
 * 이 판에 「다시 준비」 단추를 보일지. 마지막 올리기 잡이 failed 일 때만이다.
 * 확인 필요(관리자 결정 뒤에도 잡은 prep.needs_review 로 남는다) · 검사 거절 · 악성 판정은 제외. 까닭 코드를 모르는 실패는 사람이 다시 눌러 볼 수 있다.
 */
export function canReprepare(view: Pick<ModelVersionStatus, "prepare" | "review"> | null | undefined): boolean {
  const prepare: PrepareLike | null | undefined = view?.prepare
  if (!prepare || prepare.status !== "failed") return false
  if (view?.review) return false // 관리자가 정한 확인 필요 판
  if (prepare.scan_verdict === "malicious") return false
  const { code } = errorOf(prepare.error)
  return code !== NEEDS_REVIEW_CODE && !isScanRejection(code)
}

/** 실패한 올리기 검사의 한 줄 까닭(단추 옆). 엔진이 준 코드 · 글을 그대로 보인다. */
export function prepareFailureText(view: Pick<ModelVersionStatus, "prepare"> | null | undefined): string {
  const { code, message } = errorOf(view?.prepare?.error)
  const word = prepFailureWord(code)
  if (word) return `추론 준비 검사가 실패했습니다 — ${word}(${code})`
  const detail = [code, message].filter(Boolean).join(": ")
  return `추론 준비 검사가 실패했습니다.${detail ? ` ${detail}` : ""}`
}

/** 「다시 준비」 가 받아들여진 순간 활동 띠 · 종에 올릴 줄. 등록 때의 올리기 검사 줄(엔진 잡 목록이 만드는 줄)과 같은 열쇠 · 제목 · 링크라 곧 하나로 합쳐진다. */
export function reprepareActivity(versionId: number, jobId: number): EngineJobInput {
  const item = { kind: "prep", job_id: jobId, ai_model_version_id: versionId, status: "queued", queue_position: null, total: null, processed: null }
  const href = hrefOfEngineJob(item)
  return { id: `prep-${jobId}`, type: "prep", status: "running", title: titleOfEngineJob(item), ...(href ? { href } : {}) }
}

// ---- 등록 결과 화면의 「다시 준비」: 일시 원인일 때만 ---------------------------------------------------
// 같은 파일은 같은 결과라서 다시 눌러도 소용없는 실패가 대부분이다. 엔진이 다시 시도를 듣는 일시 원인은 셋뿐이다(prep/gates.py):
// 실행기를 잃음(prep.agent_lost) · 작업 폴더를 못 만듦(빌드 관문의 workspace_failed) · 시험 컨테이너 시작 시간 초과(시험 관문의 start_timeout).
// 앞의 하나는 코드만으로 알 수 있고, 뒤의 둘은 엔진이 까닭 낱말(error_detail)을 내보내야 가를 수 있다 — 지금 엔진은 code · message 만 준다.
// 그래서 지금은 실행기를 잃음만 단추가 서고, 까닭 낱말이 오는 날 코드 수정 없이 나머지 둘도 선다. canReprepare(모델 상세 단추)는 바꾸지 않는다.
const TRANSIENT_REASONS = new Set(["workspace_failed", "start_timeout"])

/** 엔진이 잡 오류에 실어 보내는 까닭 낱말(없으면 빈 목록). 칸 이름은 엔진 DB 의 error_detail 과 같다고 보고 reasons · reason · cause 를 모두 읽는다. */
export function detailWords(detail: unknown): string[] {
  if (typeof detail !== "object" || detail === null) return []
  const d = detail as { reasons?: unknown; reason?: unknown; cause?: unknown }
  const words: unknown[] = [...(Array.isArray(d.reasons) ? d.reasons : []), d.reason, d.cause]
  return words.filter((w): w is string => typeof w === "string" && w !== "")
}

/** 이 실패가 일시 원인인가: 실행기를 잃음이거나, 빌드 · 시험 실패에 일시 까닭 낱말이 실렸을 때. */
export function isTransientPrepFailure(code: string | null | undefined, detail?: unknown): boolean {
  if (code === "prep.agent_lost") return true
  if (code !== "prep.build_failed" && code !== "prep.trial_failed") return false
  return detailWords(detail).some((w) => TRANSIENT_REASONS.has(w))
}
