// 엔진의 올리기 판정 → 화면 낱말. React 없음. 출처 규칙(real 일 때만 판정)은 이 파일 한 곳에서만 쓴다.
import type { ModelVersionStatus } from "@/lib/de/client"
import { type ConflictRow, conflictRows } from "@/lib/de/conflict-text"
import { normalizeProvenance, provenanceWord } from "@/lib/inference/provenance"
import { ANSWERS_NOT_COMPARED, READY_UNCOMPARED_WORD, readinessWord } from "@/lib/register/code-words"

export type ReadinessReason = { what: string; fill: string; fillText: string }
export type ReadinessConflictRow = ConflictRow
export type ReadinessView = {
  // real 출처의 판정일 때만 true. false 이면 state 는 null 이고 ready 배지를 달지 않는다.
  judged: boolean
  state: string | null
  stateLabel: string
  provenanceText: string
  reasons: ReadinessReason[]
  conflicts: ReadinessConflictRow[]
  scanText: string | null
  /** 확인은 지났지만 기준 답이 없어 값은 맞대지 않았다 — 「확인됨」 이라 말하지 않는다. */
  answersNotCompared?: true
}

const FILL_TEXT: Record<string, string> = {
  screen: "화면에서 받음",
  aas: "AAS 를 고쳐 다시 올림",
  file: "파일을 고쳐 다시 올림",
  engine: "AI 엔진이 재야 하는 값 — 사용자가 채울 것 없음",
}
const SCAN_TEXT: Record<string, string> = {
  clean: "알려진 위험 요소가 보이지 않음 — 안전 보증 아님",
  suspicious: "검사가 모르는 것이 있음 — 검토 필요",
  malicious: "알려진 위험한 이름이 보임",
  not_scanned: "검사하지 않음",
}

export function readinessView(v: Pick<ModelVersionStatus, "prepare" | "readiness"> | null): ReadinessView {
  const prov = normalizeProvenance(v?.prepare?.provenance)
  const scan = v?.prepare?.scan_verdict
  const scanText = scan ? (SCAN_TEXT[scan] ?? scan) : null
  const r = v?.readiness ?? null
  const base = { reasons: [], conflicts: [], scanText }
  if (!r) {
    return { ...base, judged: false, state: null, stateLabel: "판정 아님 — 판정이 아직 없음", provenanceText: "출처: 없음" }
  }
  if (prov !== "real") {
    const word = prov === "simulated" ? "예시" : "없음"
    return { ...base, judged: false, state: null, stateLabel: `판정 아님 — 출처: ${word}`, provenanceText: `출처: ${word}` }
  }
  const uncompared = r.state === "ready" && r.answer_check === ANSWERS_NOT_COMPARED
  return {
    judged: true,
    state: r.state,
    stateLabel: uncompared ? READY_UNCOMPARED_WORD : readinessWord(r.state),
    ...(uncompared ? { answersNotCompared: true as const } : {}),
    provenanceText: `출처: ${provenanceWord(prov)}`,
    reasons: (r.missing ?? []).map((m) => ({ what: m.what, fill: m.fill, fillText: FILL_TEXT[m.fill] ?? m.fill })),
    conflicts: conflictRows(r.conflicts),
    scanText,
  }
}
