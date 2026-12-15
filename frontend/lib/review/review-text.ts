// 확인 필요(prep.needs_review) 판의 사람 검토 글 · 목록 · 오류 글. React 없음. 화면마다 같은 말을 쓰도록 글은 이 파일 한 곳에서 만든다.
// 엔진 계약 3장 「확인 필요 판의 승인 · 거절」: 잡은 결정 뒤에도 failed · prep.needs_review 로 남는다 — 그래서 모델 판 GET 의 review 를 먼저 본다.
import type { DeployEngineFail, JobListItem, ModelVersionStatus, ReviewInfo } from "@/lib/deploy-engine/client"
import { readinessView } from "@/lib/register/readiness-view"

const NEEDS_REVIEW = "prep.needs_review"
const SUSPECT_MARK = "— 의심:"
// 의심 항목 이름을 못 읽을 때(옛 엔진 · 글이 잘림 · 항목 없음)의 말
export const SUSPECT_FALLBACK = "검사에서 의심으로 남은 항목"
// 까닭 글이 없는 거절(엔진은 필수라 받지 못하지만 칸이 비어 올 때를 위해)
const NO_REASON = "까닭을 받지 못했습니다"

// 이름을 못 읽는 옛 까닭 글에서 실행 파일 이름을 찾는 마지막 길: 0150 이 짚는 아홉 확장자.
const EXECUTABLE_NAME = /([\w.\-/]+\.(?:exe|dll|com|bat|cmd|ps1|sh|so|dylib))(?![\w])/i

// ── 의심 항목 읽기 ─────────────────────────────────────────────────────────────────

export type Suspect = { kind: string | null; file: string }
export type Suspects = {
  items: Suspect[]
  /** 엔진이 「외 n」 으로 줄인 개수(글에 안 실린 항목 수) */
  more: number
  /** 「— 의심:」 뒤 엔진 글 그대로(없으면 null) */
  raw: string | null
}

const KIND = /^[a-z][a-z0-9_]*$/

/** 엔진 까닭 글의 「— 의심: <kind> <file>, <kind> <file> 외 n」 을 읽는다. 표지가 없으면 항목 없음. */
export function suspectsOf(message: string | null | undefined): Suspects {
  const at = message ? message.indexOf(SUSPECT_MARK) : -1
  if (!message || at < 0) return { items: [], more: 0, raw: null }
  let tail = message.slice(at + SUSPECT_MARK.length).trim()
  const raw = tail || null
  let more = 0
  const cut = /\s외\s+(\d+)\s*$/.exec(tail)
  if (cut) {
    more = Number(cut[1])
    tail = tail.slice(0, cut.index)
  }
  const items: Suspect[] = []
  for (const part of tail.split(",")) {
    const text = part.trim()
    if (!text) continue
    const space = text.search(/\s/)
    if (space > 0 && KIND.test(text.slice(0, space))) items.push({ kind: text.slice(0, space), file: text.slice(space).trim() })
    else items.push({ kind: null, file: text })
  }
  return { items, more, raw }
}

/** 사람에게 보일 이름 한 줄: 「reference/run.sh」 · 여럿이면 「reference/run.sh 외 2」 · 이름이 없으면 「검사에서 의심으로 남은 항목」. */
export function suspectLabel(message: string | null | undefined): string {
  const { items, more } = suspectsOf(message)
  if (items.length > 0) {
    const total = items.length + more
    return total > 1 ? `${items[0].file} 외 ${total - 1}` : items[0].file
  }
  const old = message ? EXECUTABLE_NAME.exec(message)?.[1] : null
  return old ?? SUSPECT_FALLBACK
}

/** 관리자 목록에 보일 의심 항목: 엔진 글 그대로(「executable_name reference/run.sh」). 없으면 이름 한 줄. */
export function suspectText(message: string | null | undefined): string {
  return suspectsOf(message).raw ?? suspectLabel(message)
}

// ── 등록한 사람에게 보이는 글(한 함수) ──────────────────────────────────────────────

export type ReviewPhase = "pending" | "approved" | "approved_not_ready" | "rejected"
export type NoticeTone = "warn" | "ok" | "err"
export type ReviewNotice = { phase: ReviewPhase; text: string; tone: NoticeTone }

export type ReviewNoticeInput = {
  /** 올리기 잡 오류의 message(엔진 까닭 글) */
  message?: string | null
  /** 모델 판 GET 의 review. 모르면 null · 없음 */
  review?: ReviewInfo | null
  /** 판정 낱말(readinessView 가 real 일 때만 주는 state). ready 가 아니면 승인돼도 추론 못 한다. */
  readinessState?: string | null
}

/**
 * 확인 필요 판이 지금 어디까지 왔나와 그 글. 등록 결과 · 모델 상세 · 토스트 · 종이 모두 이 함수 하나를 거친다.
 *  - 결정 전: 확인 필요 — 관리자 승인이 필요한 파일이 있습니다 (이름)
 *  - 승인 + 판정 ready: 관리자가 승인했습니다 — 추론 가능
 *  - 승인 + 판정 risk(엇갈림): 승인됨 — 엇갈린 정보가 있어 아직 추론 못 함(관제 11-26 17:0x)
 *  - 승인 + 그 밖 ready 아님(degraded · 판정 모름 등): 승인됨 — 빠진 정보가 있어 아직 추론 못 함
 *  - 거절: 관리자가 거절했습니다 — 까닭
 */
export function reviewNotice(i: ReviewNoticeInput): ReviewNotice {
  const r = i.review
  if (r?.decision === "rejected") {
    const reason = r.reason?.trim()
    return { phase: "rejected", tone: "err", text: `관리자가 거절했습니다 — ${reason || NO_REASON}` }
  }
  if (r?.decision === "approved") {
    return i.readinessState === "ready"
      ? { phase: "approved", tone: "ok", text: "관리자가 승인했습니다 — 추론 가능" }
      : {
          phase: "approved_not_ready",
          tone: "warn",
          text: i.readinessState === "risk" ? "승인됨 — 엇갈린 정보가 있어 아직 추론 못 함" : "승인됨 — 빠진 정보가 있어 아직 추론 못 함",
        }
  }
  return { phase: "pending", tone: "warn", text: `확인 필요 — 관리자 승인이 필요한 파일이 있습니다 (${suspectLabel(i.message)})` }
}

type Err = { code?: string; message?: string } | null | undefined
const errOf = (e: unknown): Err => (e && typeof e === "object" ? (e as Err) : null)

/** 모델 판 GET 한 장에서 확인 필요 글을 만든다. 마지막 올리기 잡이 확인 필요가 아니면 null(이 글의 일이 아니다). */
export function reviewNoticeOfVersion(v: Pick<ModelVersionStatus, "prepare" | "readiness" | "review"> | null | undefined): ReviewNotice | null {
  const p = v?.prepare
  const err = errOf(p?.error)
  if (!v || !p || p.status !== "failed" || err?.code !== NEEDS_REVIEW) return null
  return reviewNotice({ message: err.message, review: v.review ?? null, readinessState: readinessView(v).state })
}

// ── 관리자 목록 ────────────────────────────────────────────────────────────────────

export type PendingReview = {
  key: string
  jobId: number
  versionId: number
  userId: number | null
  /** 확인 필요로 끝난 때(없으면 만든 때) */
  at: string | null
  /** 의심 항목 — 엔진 까닭 글 그대로 */
  suspect: string
}

const isVersionId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0

/**
 * 관리자가 정할 차례인 판: 올리기 잡이 확인 필요로 끝났고, 그 판의 마지막 올리기 잡이 바로 그 잡이며, 아직 아무도 정하지 않은 것.
 * versions 에 그 판의 모델 판 GET 이 없으면(아직 못 읽음) 넣지 않는다 — 정할 수 있는지 모르는 채로 단추를 보이지 않는다.
 */
export function pendingReviews(
  rows: readonly Pick<JobListItem, "job_id" | "kind" | "status" | "error" | "ai_model_version_id" | "user_id" | "created_at" | "finished_at">[],
  versions: Readonly<Record<number, Pick<ModelVersionStatus, "prepare" | "review"> | undefined>>,
): PendingReview[] {
  const out: PendingReview[] = []
  const seen = new Set<number>()
  for (const row of rows) {
    const versionId = row.ai_model_version_id
    if (row.kind !== "prep" || row.status !== "failed" || row.error?.code !== NEEDS_REVIEW || !isVersionId(versionId)) continue
    const v = versions[versionId]
    if (!v || v.review || v.prepare?.job_id !== row.job_id || seen.has(versionId)) continue
    seen.add(versionId)
    out.push({
      key: `prep-${row.job_id}`,
      jobId: row.job_id,
      versionId,
      userId: row.user_id,
      at: row.finished_at ?? row.created_at,
      suspect: suspectText(row.error?.message),
    })
  }
  return out
}

/** 작업 표의 상태 말에 쓸 결정 말(결정이 없으면 null). */
export const decisionWord = (review: ReviewInfo | null | undefined): string | null =>
  review?.decision === "approved" ? "승인됨" : review?.decision === "rejected" ? "거절됨" : null

// ── 승인 · 거절 ────────────────────────────────────────────────────────────────────

export const REJECT_REASON_MAX = 500
export const REJECT_WARNING = "거절은 되돌릴 수 없습니다."

/** 거절 까닭 검사. 엔진은 앞뒤 공백을 뗀 뒤 1~500자만 받는다. 문제가 없으면 null. */
export function rejectReasonProblem(text: string): string | null {
  const t = text.trim()
  if (!t) return "거절 까닭을 한 줄 적어 주세요."
  if (t.length > REJECT_REASON_MAX) return `까닭은 ${REJECT_REASON_MAX}자 안으로 적어 주세요.`
  return null
}

// 계약 오류 표 prep.review_refused 끝 괄호의 reason 낱말 넷(계약 시험이 문서의 낱말과 맞댄다).
export const REFUSED_REASON_TEXT: Record<string, string> = {
  not_needs_review: "이 판은 지금 확인 필요 상태가 아닙니다. 화면을 새로 고쳐 주세요",
  already_decided: "이미 관리자가 승인하거나 거절한 판입니다",
  no_held_contract: "승인할 계약을 엔진이 붙들어 두지 못해 승인할 수 없습니다(거절은 할 수 있습니다)",
  bundle_changed: "등록 뒤 모델 파일이 바뀌어 승인할 수 없습니다(거절은 할 수 있습니다)",
}

// 승인이 계약을 쓰다 막혔을 때 오는 409(올리기와 같은 코드).
const WRITE_REFUSED_TEXT: Record<string, string> = {
  "prep.spec_frozen": "이 버전의 서빙 명세가 얼려 있어 승인할 수 없습니다",
  "prep.spec_in_use": "이 버전이 켜져 있거나 큰 추론이 쓰는 중이라 승인할 수 없습니다",
  "prep.spec_conflict": "같은 버전을 다른 곳에서 동시에 고치고 있어 승인하지 못했습니다. 다시 시도해 주세요",
  "prep.env_conflict": "실행 환경이 겹쳐 승인하지 못했습니다. 다시 시도해 주세요",
}

export const REVIEW_REFUSED_CODE = "prep.review_refused"

/** 엔진 409 글 끝 괄호의 reason=<낱말>. 없으면 null. */
export const refusedReasonOf = (deMessage: string | null | undefined): string | null => /reason=([a-z_]+)/.exec(deMessage ?? "")?.[1] ?? null

/** 승인 · 거절 요청이 실패했을 때 사람에게 보일 글: 쉬운 말 + 코드 괄호. */
export function reviewFailText(f: Pick<DeployEngineFail, "status" | "code" | "message" | "deMessage">): string {
  if (f.code === REVIEW_REFUSED_CODE) {
    const reason = refusedReasonOf(f.deMessage)
    const text = (reason && REFUSED_REASON_TEXT[reason]) || "지금은 승인 · 거절할 수 없습니다"
    return `${text} (${REVIEW_REFUSED_CODE}${reason ? ` · ${reason}` : ""})`
  }
  const write = WRITE_REFUSED_TEXT[f.code]
  if (write) return `${write} (${f.code})`
  return `${f.message} (${f.code})`
}
