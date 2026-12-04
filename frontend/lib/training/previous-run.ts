// 7단계가 앞 학습을 찾아 맞대는 순서. 부르는 함수는 받아 쓴다(시험은 가짜를 넣는다). 순수 모듈.
import type { DeResult, JobList, JobListQuery, TrainRunReport } from "@/lib/de/client"

import { compareView, pickPrevious, type CompareView } from "./compare"

export type PreviousDeps = {
  listJobs: (q: JobListQuery) => Promise<DeResult<JobList>>
  getReport: (jobId: number) => Promise<DeResult<TrainRunReport>>
}

export const READ_FAILED = "앞 학습 기록을 읽지 못했습니다"
export const NO_VERSION = "출발 모델 판을 알 수 없습니다"

// 성공한 학습 최근 200 개 한쪽만 본다 — 그보다 오래된 앞 학습은 못 찾고 「앞 학습 없음」 으로 보인다.
export async function loadCompareView(
  jobId: number,
  versionId: number | null,
  current: TrainRunReport,
  deps: PreviousDeps,
): Promise<CompareView> {
  if (versionId === null) return { kind: "none", reason: NO_VERSION }
  try {
    const list = await deps.listJobs({ kinds: ["train"], statuses: ["succeeded"], limit: 200 })
    if (list.kind !== "ok") return { kind: "none", reason: READ_FAILED }
    const prev = pickPrevious({ jobId, versionId }, list.data.items)
    if (prev === null) return compareView(null, null, current)
    const rep = await deps.getReport(prev.job_id)
    if (rep.kind !== "ok") return { kind: "none", reason: READ_FAILED }
    return compareView(prev, rep.data, current)
  } catch {
    return { kind: "none", reason: READ_FAILED }
  }
}
