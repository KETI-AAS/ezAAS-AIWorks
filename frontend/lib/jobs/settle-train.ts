// 학습 화면이 작업의 끝을 목록 읽기보다 먼저 알았을 때 머리띠 칩 · 알림 종의 같은 줄을 맞춘다. 순수 모듈.
import type { BackgroundJob, JobStatus } from "@/lib/background-jobs"
import { statusOfEngine } from "@/lib/jobs/engine-jobs"
import { trainRunActivityId } from "@/lib/jobs/request-activity"

// 진행 중일 때만 뜻이 있는 제목 꼬리(처리한 줄 · 대기 순번).
const PROGRESS_TAIL = / · (\d+ \/ \d+|대기 약 \d+번째)$/

export type SettledTrainRow = Pick<BackgroundJob, "id" | "type" | "status" | "title" | "href">

// 진행 중으로 알던 줄만 고친다 — 오래전에 끝난 작업의 화면을 열었다고 알림이 새로 생기지 않는다.
export function settledTrainRow(jobs: readonly BackgroundJob[], job: { job_id: number; status: string }): SettledTrainRow | null {
  const status = statusOfEngine(job.status)
  if (status === null || status === "running") return null
  const row = jobs.find((j) => j.id === trainRunActivityId(job.job_id))
  if (!row || row.status !== "running") return null
  return { id: row.id, type: row.type, status, title: row.title.replace(PROGRESS_TAIL, ""), ...(row.href ? { href: row.href } : {}) }
}

// 끝난 학습 줄은 진행 중으로 돌아가지 않는다. 끝나기 전에 시작한 목록 읽기가 늦게 올 수 있고,
// 되돌리면 다음 읽기에서 끝 알림이 한 번 더 뜬다.
export function keepsFinishedTrain(existing: { type: BackgroundJob["type"]; status: JobStatus }, incoming: { status: JobStatus }): boolean {
  return existing.type === "training" && existing.status !== "running" && incoming.status === "running"
}
