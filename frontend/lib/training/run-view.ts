// 학습 잡(JobBody) → 화면 낱말. 순수 모듈.
import type { JobBody } from "@/lib/de/client"
import { jobFailureMessage } from "@/lib/de/messages"

const TERMINAL = new Set(["succeeded", "failed", "canceled"])

export const isTerminal = (status: string) => TERMINAL.has(status)

export function statusText(job: JobBody): string {
  switch (job.status) {
    case "queued":
      return job.queue_position != null ? `대기 — 대략 ${job.queue_position}번째` : "대기"
    case "starting":
      return "시작 중 — 학습 컨테이너를 띄운다"
    case "running":
      return `실행 중 — 에폭 ${job.processed ?? 0} / ${job.total ?? "?"}`
    case "succeeded":
      return "성공"
    case "failed":
      return "실패"
    case "canceled":
      return "취소됨"
    default:
      return job.status
  }
}

export type FailureView = { message: string; code: string | null; deMessage: string | null }

export function failureView(job: JobBody): FailureView | null {
  if (job.status !== "failed") return null
  const code = job.error?.code ?? null
  return { message: jobFailureMessage(code), code, deMessage: job.error?.message ?? null }
}

// 성공한 잡의 출처. real 이면 그대로, 아니면 대역 표시, 없으면 모름.
export function provenanceView(job: JobBody): { text: string; real: boolean } | null {
  if (job.status !== "succeeded") return null
  const p = job.provenance
  if (!p) return { text: "출처 모름", real: false }
  if (p === "real") return { text: "real", real: true }
  return { text: "시뮬레이션 · 대역", real: false }
}
