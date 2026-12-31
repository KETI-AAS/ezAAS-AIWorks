// 서버 전용. 학습 한 번의 분석 파일(엔진 GET /train-runs/{번호}/artifacts/analysis, JSON)을 읽어 화면 꼴(TrainAnalysis)로 바꾼다.
// 받는 크기에 상한(MAX_ANALYSIS_BYTES)을 두고, 디스크에 아무것도 쓰지 않는다. 파일이 없는 옛 학습(404) · 엔진 실패 · 깨진 JSON · 상한 초과 · 판이 다름은 모두 null — 값을 짐작하지 않는다.
import { deployEngineUrl } from "@/lib/config"
import { setServerActor } from "@/lib/registry/actor-header"

import { analysisOf, MAX_ANALYSIS_BYTES, type TrainAnalysis } from "./analysis"
import { collect } from "./bundle-meta"

const TIMEOUT_MS = 20_000

/** 학습 한 번의 분석. 어떤 실패도 null. */
export async function readAnalysis(jobId: number): Promise<TrainAnalysis | null> {
  try {
    const headers = new Headers()
    // 풀린 크기로 상한을 재도록 평문으로 받는다.
    headers.set("accept-encoding", "identity")
    setServerActor(headers, "engine")
    const res = await fetch(`${deployEngineUrl()}/train-runs/${jobId}/artifacts/analysis`, { method: "GET", headers, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) {
      await res.body?.cancel()
      return null
    }
    const bytes = await collect(res, MAX_ANALYSIS_BYTES)
    return bytes === null ? null : analysisOf(JSON.parse(new TextDecoder("utf-8").decode(bytes)))
  } catch {
    return null
  }
}
