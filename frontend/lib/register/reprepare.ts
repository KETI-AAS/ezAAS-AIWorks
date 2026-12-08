// 올리기 검사(준비 잡)가 실패로 끝난 판에 「다시 준비」 를 보일지 · 그 글. React 없음.
// 사람이 다시 눌러 볼 만한 실패만 허용한다: 사람이 보는 차례(prep.needs_review — 관리자 승인 · 거절 길이 따로 있다)와
// 검사가 거절한 것(prep.scan_malicious 악성 · prep.scan_unreadable 끝까지 검사할 수 없음 — 같은 파일은 같은 결과다)은 단추를 두지 않는다.
import type { ModelVersionStatus } from "@/lib/de/client"
import type { EngineJobInput } from "@/lib/jobs/engine-jobs"
import { hrefOfEngineJob, titleOfEngineJob } from "@/lib/jobs/engine-jobs"
import { prepFailureWord } from "@/lib/register/code-words"
import { NEEDS_REVIEW_CODE } from "@/lib/register/prep-job-view"

export const REPREPARE_LABEL = "다시 준비"

// 엔진이 잠깐 못 받는 실패: 엔진의 DB 가 아직 안 붙었거나 엔진에 닿지 못함. 같은 요청을 잠시 뒤 다시 보내면 되는 것들이다.
const ENGINE_AWAY: ReadonlySet<string> = new Set(["engine.db_unavailable", "registration.de_unreachable", "relay.de_unreachable"])

/** 다시 준비를 시작하지 못한 까닭. 엔진이 잠깐 못 받는 실패면 다음 할 일(press — 예: 「다시 준비만」 을)을 함께 말하고, 그 밖은 서버 글. 내부 코드는 쓰지 않는다. */
export function prepareStartFailText(error: { code: string; message: string }, press: string): string {
  if (!ENGINE_AWAY.has(error.code)) return error.message
  return `엔진이 지금 요청을 받지 못합니다(다시 띄우는 중일 수 있습니다). 잠시 뒤 ${press} 눌러 주세요.`
}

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

/** 실패한 업로드 검사의 한 줄 까닭(단추 옆). 아는 코드는 쉬운 말, 모르면 엔진 글. 내부 코드는 보이지 않는다. */
export function prepareFailureText(view: Pick<ModelVersionStatus, "prepare"> | null | undefined): string {
  const { code, message } = errorOf(view?.prepare?.error)
  const word = prepFailureWord(code)
  if (word) return `업로드 검사가 실패했습니다 — ${word}`
  const detail = message ?? ""
  return `업로드 검사가 실패했습니다.${detail ? ` ${detail}` : ""}`
}

/** 「다시 준비」 가 받아들여진 순간 활동 띠 · 종에 올릴 줄. 등록 때의 올리기 검사 줄(엔진 잡 목록이 만드는 줄)과 같은 열쇠 · 제목 · 링크라 곧 하나로 합쳐진다. */
export function reprepareActivity(versionId: number, jobId: number): EngineJobInput {
  const item = { kind: "prep", job_id: jobId, ai_model_version_id: versionId, status: "queued", queue_position: null, total: null, processed: null }
  const href = hrefOfEngineJob(item)
  return { id: `prep-${jobId}`, type: "prep", status: "running", title: titleOfEngineJob(item), ...(href ? { href } : {}) }
}
