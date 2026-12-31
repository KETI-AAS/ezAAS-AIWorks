// 고른 모델을 학습할 수 없는 까닭. 1단계와 6단계가 같은 글을 쓴다. 순수 모듈.
import type { ModelVersionStatus, TrainContractView } from "@/lib/deploy-engine/client"
import { conflictRows } from "@/lib/deploy-engine/conflict-text"

import { REASON_TEXT } from "./contract-reasons"
import { lockedFromContract } from "./train-contract"

export type TrainBlock = { text: string; rows: { label: string; text: string }[] }

const BUSY = new Set(["queued", "starting", "running"])
const FIELD_LABEL: Record<string, string> = {
  file_extension: "파일 형식",
  ai_framework: "AI 프레임워크",
  python_version: "Python 버전",
  output_target: "정답 열 이름",
  output_names: "출력 이름",
  output_labels: "분류 값",
}
const labelOf = (field: string) =>
  Object.hasOwn(FIELD_LABEL, field) ? FIELD_LABEL[field] : field.endsWith("_version") ? `${field.slice(0, -"_version".length)} 버전` : "그 밖의 항목"

/** 학습할 수 있으면 null. detail 은 까닭이 not_prepared 일 때만 읽어 넘긴다(못 읽으면 null). */
export function trainBlock(view: TrainContractView, detail: ModelVersionStatus | null): TrainBlock | null {
  if (lockedFromContract(view) !== null) return null
  const plain = (text: string): TrainBlock => ({ text, rows: [] })
  if (view.reason === "not_prepared") {
    const prepare = detail?.prepare
    // 다시 검사하는 중에는 앞 판정의 엇갈림이 남아 있을 수 있어 먼저 본다.
    if (prepare && BUSY.has(prepare.status)) return plain("등록 검사가 진행 중이라 아직 학습할 수 없습니다.")
    const rows = detail?.readiness && detail.readiness.state !== "ready" ? conflictRows(detail.readiness.conflicts) : []
    if (rows.length > 0) {
      return {
        text: "등록 내용과 모델이 엇갈려 학습할 수 없습니다.",
        // 모르는 꼴은 엔진 원값이라 보이지 않는다.
        rows: rows.map((r) => ({ label: labelOf(r.field), text: r.text.startsWith("모르는 꼴") ? "내용이 서로 다릅니다." : r.text })),
      }
    }
    // 「확인 필요」는 실패가 아니라 관리자 결정을 기다리는 판이다.
    const code = (prepare?.error as { code?: unknown } | null | undefined)?.code
    if (prepare?.status === "failed" && code !== "prep.needs_review") return plain("등록 검사에 실패해 학습할 수 없습니다.")
  }
  return plain(view.reason !== null && Object.hasOwn(REASON_TEXT, view.reason) ? REASON_TEXT[view.reason] : "이 모델은 학습할 수 없습니다.")
}
