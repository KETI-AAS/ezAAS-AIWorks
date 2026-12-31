// 학습 결과 화면의 「학습 결과 분석」 칸이 쓰는 자료(카드 0360). 분석 파일을 읽고, 그 안에 학습 곡선이 없으면 출력 줄에서 읽는다. React 없음.
import { getTrainRunLogs } from "@/lib/deploy-engine/client"

import { curvesOf, requestAnalysis, type TrainAnalysis } from "./analysis"
import { curveOf, type CurvePoint } from "./curve"
import { appendOutput, EMPTY_OUTPUT, isOmitMarker } from "./output-lines"

export type RunAnalysis = { analysis: TrainAnalysis | null; train: CurvePoint[] | null; valid: CurvePoint[] | null }

/** 끝난 학습의 출력 줄에서 읽은 학습 곡선. 줄을 못 읽었거나 지워졌으면 null. */
async function curveFromLogs(jobId: number): Promise<CurvePoint[] | null> {
  let out = EMPTY_OUTPUT
  for (;;) {
    const page = await getTrainRunLogs(jobId, out.lastSeq)
    if (page.kind !== "ok" || page.data.expired) return null
    const before = out.lastSeq
    out = appendOutput(out, page.data)
    if (!page.data.more || out.lastSeq === before) return curveOf(out.lines.filter((l) => !isOmitMarker(l)).map((l) => l.text))
  }
}

export async function loadRunAnalysis(jobId: number): Promise<RunAnalysis> {
  const analysis = await requestAnalysis((input, init) => fetch(input, init), jobId)
  return { analysis, ...curvesOf(analysis, analysis?.curves?.train ? null : await curveFromLogs(jobId)) }
}
