import { expect, test } from "vitest"

import { assetPairs, metricText, models, NO_METRIC, primaryMetric } from "./registry-data"

// 성능 수치가 모두 0 이면 잰 값이 없는 모델이다. 표시가 빠지면 카드에 「0% 정확도」가 성능처럼 보인다(11-06 음성 전사 카드)
const unmeasured = models.filter((m) => [m.accuracy, m.precision, m.recall, m.f1].every((v) => v === 0))

test("성능 수치가 모두 0 인 모델은 잰 값이 없다고 표시돼 있다", () => {
  expect(unmeasured.length).toBeGreaterThan(0)
  expect(unmeasured.filter((m) => m.metricsMeasured !== false).map((m) => m.id)).toEqual([])
})

test("잰 값이 없는 모델의 정확도 글자는 0% 가 아니라 「수치 없음」이다", () => {
  for (const m of unmeasured) expect(metricText(m, m.accuracy)).toBe(NO_METRIC)
})

test("페어 지표도 잰 값이 없는 모델에서 0 으로 만든 값(CER 1.000 · Top-1 0.000)을 만들지 않는다", () => {
  for (const m of unmeasured) expect(primaryMetric(m).value).toBe(NO_METRIC)
  // 잰 값이 있는 페어는 그대로 지표를 보인다(표시가 모든 모델을 덮어 통과하지 않게)
  const measured = assetPairs.filter((p) => p.model.metricsMeasured !== false)
  expect(measured.length).toBeGreaterThan(0)
  for (const p of measured) expect(p.metric.value).not.toBe(NO_METRIC)
})
