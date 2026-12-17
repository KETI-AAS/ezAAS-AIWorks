// 학습 한 번을 화면 꼴(TrainRunSnapshot)로 묶는 순수 함수. 서버 읽기(lib/data-source/real/training.ts)와 브라우저 포트(real-port.ts)가 같이 쓴다.
// 출처가 없는 칸(학습 행 수 · 시험 행 수 · 만든 사용자 · 안내 글)은 모두 null — 엔진은 행 수를 나눠 주지 않고, 만든 사용자는 메일 글이 아니라 번호만 준다.
import type { JobBody, TrainRunReport, TrainRunSnapshot } from "@/lib/data-source/contract"

import type { TrainAnalysis } from "./analysis"
import { lineText, type OutputState } from "./output-lines"

/**
 * 학습 한 번 + 프로그램 출력 줄(순번 · 시각 · 출처). 계약(TrainRunSnapshot)은 줄을 글 목록(logs)으로만 주므로, 시각과 출처가 필요한 로그 보기는 이 꼴을 쓴다.
 * logLines: 줄 · 생략 · 지움 표시를 가진 받은 상태. null = 읽지 못함, 없음(undefined) = 이 출처는 줄을 따로 주지 않음(견본).
 * analysis: 엔진의 분석 파일(변수 중요도 · 실제 대 예측 · 곡선 · MAPE). null = 파일이 없거나 읽지 못함, 없음(undefined) = 아직 읽지 않았으니 결과 화면이 화면 서버 길에서 한 번 받는다.
 * 계약 문서(계약-타입.md)에는 넣지 않는 칸이다 — 계약 타입은 이 꼴로 그대로 대입된다.
 */
export type TrainRunView = TrainRunSnapshot & { logLines?: OutputState | null; analysis?: TrainAnalysis | null }

/** 받은 출력 줄 → 화면 줄. 받은 적이 없으면 null. */
export const logsOf = (out: OutputState | null): string[] | null => (out ? out.lines.map((l) => lineText(l, out.dropped)) : null)

export function runSnapshot(p: { job: JobBody; out: OutputState | null; report: TrainRunReport | null; datasetName: string | null }): TrainRunView {
  return { jobId: p.job.job_id, job: p.job, logs: logsOf(p.out), logLines: p.out, report: p.report, datasetName: p.datasetName, trainRows: null, testRows: null, createdBy: null, note: null }
}

/** 보고의 run.ai_ready_dataset_id. 숫자가 아니면 null. */
export function datasetIdOf(report: TrainRunReport | null): number | null {
  const id = report?.run?.ai_ready_dataset_id
  return typeof id === "number" && Number.isInteger(id) ? id : null
}
