import { describe, expect, it } from "vitest"

import { bandView, finishedText, primaryMetricText } from "./result-text"
import type { TrainRunReport } from "./report-body"

describe("7단계 짧은 글", () => {
  it("끝난 때는 로컬 YYYY-MM-DD HH:mm, 읽을 수 없으면 null", () => {
    expect(finishedText(new Date(2026, 11, 3, 9, 5).toISOString())).toBe("2026-12-03 09:05")
    expect(finishedText("어제")).toBeNull()
    expect(finishedText(null)).toBeNull()
  })
  it("판정 띠: 합격 · 기준 없음 · 미달(붉은 꼴) · 실패(까닭 글)", () => {
    const v = (kind: "passed" | "not_set" | "below_threshold") => ({ kind, text: "" })
    expect(bandView("succeeded", v("passed"), null)).toMatchObject({ tone: "ok", text: "합격 임계값을 넘었습니다. 새 모델을 등록할 수 있습니다." })
    expect(bandView("succeeded", v("not_set"), null).text).toBe("합격 임계값 없이 학습했습니다. 숫자를 보고 등록을 정하세요.")
    expect(bandView("succeeded", v("below_threshold"), null)).toMatchObject({ tone: "bad", text: "합격 임계값에 못 미쳐 새 모델을 만들지 않았습니다." })
    expect(bandView("failed", null, "데이터가 모자랍니다")).toMatchObject({ tone: "bad", text: "데이터가 모자랍니다" })
  })
  it("대표 지표 줄은 한글 이름과 반올림하지 않은 값", () => {
    const r = { run: {}, recipe: {}, result: { primary_metric_name: "rmse", primary_metric_value: 10.123456789 }, model_file: null, events: [], container: null, log: null } as TrainRunReport
    expect(primaryMetricText(r)).toBe("이번 학습의 평균 제곱근 오차 (RMSE): 10.123456789")
    expect(primaryMetricText({ ...r, result: null })).toBeNull()
  })
})
