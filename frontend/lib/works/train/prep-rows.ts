// 출처: develop 535096b frontend/lib/training-dataset-engine.ts · 바꿈: 짝 줄 만들기(reviewToRows) · 열 바꾸기(selectColumn) · 결정 만들기(decisionsFor) · 오류 글(issuesOf)만 옮김 · 이름과 상태 낱말을 이 화면 말로 바꿈(auto→matched · review→suggested · missing→unmatched) · 명세 재사용 · 모델 AAS 읽기 · 모델 입력 정의 우회는 뺌
/** 학습 3단계: 엔진의 짝 검토(review) → 화면 줄, 사람이 고른 줄 → 엔진 결정, 엔진 오류 → 글. 순수 함수. */
import { genericLine, humanLines, koreanOr, UNTRANSLATED_LINE } from "@/lib/text/plain-issue"
import { DatasetEngineError, type CandidateEvaluation, type Review, type ReviewItem, type UserDecision } from "@/lib/api/dataset-engine"

/** 영어 코드 머리를 떼는 말은 한 곳(lib/text/plain-issue)에 있다. 학습 화면이 예전 자리에서 부르던 이름을 그대로 둔다. */
export { plainIssue } from "@/lib/text/plain-issue"

/** matched = 엔진이 하나로 정함 · suggested = 후보만 있어 사람이 확인 · unmatched = 후보 없음 · excluded = 사람이 쓰지 않기로 함 */
export type PrepStatus = "matched" | "suggested" | "unmatched" | "excluded"

export type PrepCandidate = {
  column: string
  score: number
  tier: CandidateEvaluation["tier"]
  summary: string
  unknowns: string[]
  mismatches: string[]
  conversion: string | null
}

export type PrepRow = {
  inputId: string
  inputName: string
  /** 의미(개념 · 단위). 없으면 「-」 */
  meaning: string
  isTarget: boolean
  required: boolean
  primary: string | null
  candidates: PrepCandidate[]
  column: string | null
  status: PrepStatus
}

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v))

function toCandidate(c: CandidateEvaluation): PrepCandidate {
  const conv = c.unit_conversion
  return {
    column: c.column_name,
    score: c.score,
    tier: c.tier,
    summary: c.summary,
    unknowns: c.unknowns,
    mismatches: c.mismatches,
    conversion: conv && !(conv.scale === 1 && conv.offset === 0) ? `${conv.source_unit} → ${conv.target_unit} (×${conv.scale}${conv.offset ? ` + ${conv.offset}` : ""})` : null,
  }
}

export function reviewToRows(review: Review): PrepRow[] {
  return review.items.map((it: ReviewItem) => {
    const req = it.requirement
    const concept = str(req.concept?.label) ?? str(req.concept?.value)
    const unit = str(req.unit?.label) ?? str(req.unit?.value)
    const candidates = it.candidates.candidates.map(toCandidate)
    const primary = it.candidates.primary
    const top = candidates.find((c) => c.tier !== "excluded")
    const column = primary ?? top?.column ?? null
    return {
      inputId: it.input_id,
      inputName: it.input_name,
      meaning: [concept?.replace(/_/g, " "), unit ? `(${unit})` : null].filter(Boolean).join(" ") || "-",
      isTarget: it.input_id.startsWith("tg_"),
      required: it.is_required_input,
      primary,
      candidates,
      column,
      status: primary ? "matched" : column ? "suggested" : "unmatched",
    }
  })
}

export const candidateOf = (row: PrepRow): PrepCandidate | undefined => row.candidates.find((c) => c.column === row.column)

/** 사람이 열을 바꿨을 때의 새 줄. null 은 「쓰지 않기」. */
export function chooseColumn(row: PrepRow, column: string | null): PrepRow {
  if (!column) return { ...row, column: null, status: row.candidates.length ? "excluded" : "unmatched" }
  return { ...row, column, status: column === row.primary ? "matched" : "suggested" }
}

/** 줄 → 엔진 결정. 필수인데 짝이 없는 줄은 결정을 보내지 않는다 — 엔진이 막는 까닭을 그대로 돌려준다. */
export function decisionsFor(rows: PrepRow[]): UserDecision[] {
  const out: UserDecision[] = []
  for (const r of rows) {
    const use = r.column && r.status !== "excluded"
    if (use && r.status === "matched" && r.column === r.primary) {
      out.push({ input_id: r.inputId, decision: "accept_recommendation" })
    } else if (use && r.column) {
      const c = candidateOf(r)
      out.push({
        input_id: r.inputId,
        decision: c ? "select_candidate" : "select_column",
        column_name: r.column,
        assume_target_unit: Boolean(c?.unknowns.includes("단위")),
        acknowledge_mismatch: c?.tier === "suspected_mismatch",
        comment: "학습 3단계에서 사용자 확인",
      })
    } else if (!r.required) {
      out.push({ input_id: r.inputId, decision: "leave_unmapped" })
    }
  }
  return out
}

/** 엔진이 막은 까닭. 코드와 글은 엔진이 준 그대로. */
export type PrepProblem = { code: string; message: string; issues: string[] }

/** 오류 하나 → 화면에 보일 문제. 엔진이 준 막힘 줄(blocking_issues)과 검증 줄(코드: 글)은 고치지 않고 싣는다. */
export function problemOf(e: unknown): PrepProblem {
  if (e instanceof DatasetEngineError) {
    const validation = (e.detail as { validation?: { issues?: { code?: string; message: string }[] } } | null)?.validation
    const issues = humanLines(e.blockingIssues.length ? e.blockingIssues : (validation?.issues ?? []).map((i) => i.message))
    // 코드는 화면 글이 아니다(data-problem-code). 글이 영어뿐이면 일반 문장으로 바꾼다.
    const retry = e.status === 0 || e.status === 429 || e.status >= 500
    return { code: e.code ?? `http.${e.status}`, message: koreanOr(e.message, genericLine(retry)), issues }
  }
  return { code: "prep.unexpected", message: koreanOr(e instanceof Error ? e.message : null, genericLine(true)), issues: [] }
}

/** 생성 응답의 검증 줄. 통과하지 못했으면(passed=false) 오류 줄(없으면 모든 줄)이 막힘이고 나머지는 알림이다. 글은 엔진 그대로. */
export function validationLines(v: { passed: boolean; issues: { code: string; severity: string; message: string }[] } | undefined): { failed: boolean; blocking: string[]; notes: string[] } {
  const lines = (v?.issues ?? []).map((i) => ({ error: i.severity === "error", text: koreanOr(i.message, UNTRANSLATED_LINE) }))
  if (v?.passed !== false) return { failed: false, blocking: [], notes: lines.map((l) => l.text) }
  const errors = lines.filter((l) => l.error)
  const blocking = errors.length ? errors : lines
  return { failed: true, blocking: blocking.map((l) => l.text), notes: lines.filter((l) => !blocking.includes(l)).map((l) => l.text) }
}
