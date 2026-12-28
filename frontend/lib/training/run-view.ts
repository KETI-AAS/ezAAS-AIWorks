// 학습 잡(JobBody) → 화면 낱말. 순수 모듈.
import type { JobBody } from "@/lib/deploy-engine/client"
import { jobFailureMessage } from "@/lib/deploy-engine/messages"

const TERMINAL = new Set(["succeeded", "failed", "canceled"])

export const isTerminal = (status: string) => TERMINAL.has(status)

export function statusText(job: JobBody): string {
  switch (job.status) {
    case "queued":
      return job.queue_position != null ? `대기 중 — 대략 ${job.queue_position}번째` : "대기 중"
    case "starting":
    case "claimed":
      return "시작하는 중"
    case "running":
      return `실행 중 — 학습 ${job.processed ?? 0} / ${job.total ?? "?"} 회`
    case "succeeded":
      return "완료"
    case "failed":
      return "실패"
    case "canceled":
      return "취소됨"
    default:
      return "상태 확인 중"
  }
}

export type FailureView = { message: string; code: string | null; deMessage: string | null }

export function failureView(job: JobBody): FailureView | null {
  if (job.status !== "failed") return null
  const code = job.error?.code ?? null
  return { message: jobFailureMessage(code), code, deMessage: job.error?.message ?? null }
}

// 성공한 잡의 출처. 실제 값이면 배지 없음, 아니면 대역 표시, 없으면 모름.
export function provenanceView(job: JobBody): { text: string } | null {
  if (job.status !== "succeeded") return null
  const p = job.provenance
  if (!p) return { text: "실제 값인지 모름" }
  if (p === "real") return null
  return { text: "예시 결과(실제 모델 값 아님)" }
}
