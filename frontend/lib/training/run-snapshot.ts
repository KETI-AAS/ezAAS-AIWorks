// 학습 한 번을 화면 꼴(TrainRunSnapshot)로 묶는 순수 함수. 서버 읽기(lib/data-source/real/training.ts)와 브라우저 포트(real-port.ts)가 같이 쓴다.
// 출처가 없는 칸(학습 행 수 · 시험 행 수 · 만든 사용자 · 안내 글)은 모두 null — 엔진은 행 수를 나눠 주지 않고, 만든 사용자는 메일 글이 아니라 번호만 준다.
import type { JobBody, TrainRunReport, TrainRunSnapshot } from "@/lib/data-source/contract"

import { lineText, type OutputState } from "./output-lines"

/** 받은 출력 줄 → 화면 줄. 받은 적이 없으면 null. */
export const logsOf = (out: OutputState | null): string[] | null => (out ? out.lines.map((l) => lineText(l, out.dropped)) : null)

export function runSnapshot(p: { job: JobBody; out: OutputState | null; report: TrainRunReport | null; datasetName: string | null }): TrainRunSnapshot {
  return { jobId: p.job.job_id, job: p.job, logs: logsOf(p.out), report: p.report, datasetName: p.datasetName, trainRows: null, testRows: null, createdBy: null, note: null }
}

/** 보고의 run.ai_ready_dataset_id. 숫자가 아니면 null. */
export function datasetIdOf(report: TrainRunReport | null): number | null {
  const id = report?.run?.ai_ready_dataset_id
  return typeof id === "number" && Number.isInteger(id) ? id : null
}
