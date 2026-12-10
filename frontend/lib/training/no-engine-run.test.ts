// 0305: 학습 6 · 7단계 견본 길(등록 서버 연결 없음)은 진행 · 로그 · 성능 · 새 판 · 완료 시간을 지어내지 않는다. 시험 자료는 지어낸 것.
import { describe, expect, it } from "vitest"

import * as trainingData from "@/lib/training-data"
import { NO_ENGINE_REASON, NOT_YET, noEngineResultView } from "./no-engine-run"

describe("학습 6 · 7단계 견본 길", () => {
  it("시작할 수 없는 까닭은 엔진 연결 없음이다", () => {
    expect(NO_ENGINE_REASON).toBe("AI 엔진이 연결되지 않아 학습을 시작할 수 없습니다")
  })

  it("결과 칸: 새 판 · 완료 시간은 아직 없음 · 기존 판 · 모델 이름 · 올린 파일 이름은 그대로", () => {
    expect(noEngineResultView({ name: "지어낸 모델", version: "v1.5" }, " 지어낸.csv ")).toEqual({
      modelName: "지어낸 모델",
      baseVersion: "v1.5",
      newVersion: NOT_YET,
      datasetFileName: "지어낸.csv",
      completedAt: NOT_YET,
    })
  })

  it("올린 파일이 없으면 학습 데이터는 아직 없음(지어낸 파일 이름을 쓰지 않는다)", () => {
    for (const name of [null, undefined, "", "  "]) {
      expect(noEngineResultView({ name: "m", version: "v1" }, name).datasetFileName).toBe(NOT_YET)
    }
  })

  it("꾸민 로그 줄 · 지어낸 성능 · 판 올리기 상수가 없다", () => {
    const names = Object.keys(trainingData)
    for (const gone of ["TRAINING_LOG_LINES", "PERFORMANCE_METRICS", "nextVersion", "primaryMetric"]) {
      expect(names).not.toContain(gone)
    }
  })
})
