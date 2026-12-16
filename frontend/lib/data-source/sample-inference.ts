/**
 * 추론 화면의 견본 전용 값. sample.ts 만 import 한다.
 * 부품은 이 값을 prop 으로만 받는다 — 브라우저로 가는 JS 에는 한 글자도 들어가지 않는다.
 */
import type { Dataset, ImageDemoResult, SeriesDemo, TaskType } from "./contract"

export const sampleSeriesDemo: SeriesDemo = {
  ranges: {
    TEMP_01: { min: -20, max: 150 },
    VIB_VEL: { min: 0, max: 50 },
    MOTOR_A: { min: 0, max: 100 },
  },
  presets: [
    { label: "정상 예시", values: { TEMP_01: 62.4, VIB_VEL: 4.3, MOTOR_A: 18.6 } },
    { label: "진동 이상 예시", values: { TEMP_01: 66.1, VIB_VEL: 11.8, MOTOR_A: 19.4 } },
    { label: "과열 예시", values: { TEMP_01: 88.5, VIB_VEL: 5.1, MOTOR_A: 24.9 } },
  ],
  baselines: {
    TEMP_01: { normal: 65, alarm: 85 },
    VIB_VEL: { normal: 6, alarm: 14 },
    MOTOR_A: { normal: 22, alarm: 34 },
  },
  faultWords: {
    Normal: "정상",
    "Bearing Wear": "베어링 마모",
    Misalignment: "축 정렬 불량",
    Overheat: "과열",
  },
  faultRules: {
    byChannel: {
      TEMP_01: { fault: "Overheat" },
      VIB_VEL: { fault: "Misalignment", when: { channel: "MOTOR_A", above: 0.3, fault: "Bearing Wear" } },
    },
    otherwise: "Bearing Wear",
  },
  waves: {
    TEMP_01: { base: 62, amp: 2.5, period: 18, fn: "sin", bump: 6 },
    VIB_VEL: { base: 4.2, amp: 0.6, period: 6, fn: "sin", bump: 9 },
  },
  fallbackWave: { base: 18, amp: 1.2, period: 11, fn: "cos", bump: 3 },
  watchChannel: "VIB_VEL",
  pasteExampleRow: "09:00:00,62.1,4.3,18.2",
}

export function sampleImageResult(task: TaskType, dataset: Pick<Dataset, "distribution">): ImageDemoResult {
  const classes = dataset.distribution.filter((d) => d.value > 0).map((d) => d.label)
  const c = (i: number) => classes[i] ?? `class_${i}`
  switch (task) {
    case "Object Detection":
      return {
        kind: "boxes",
        boxes: [
          { label: c(0), score: 0.94, x: 18, y: 52, w: 22, h: 16 },
          { label: c(1), score: 0.88, x: 62, y: 38, w: 18, h: 20 },
          { label: c(2), score: 0.71, x: 40, y: 18, w: 16, h: 12 },
        ],
      }
    case "Segmentation":
      return {
        kind: "mask",
        regions: [
          { label: c(4), areaPct: 3.2, x: 30, y: 40, w: 18, h: 14 },
          { label: c(1), areaPct: 1.4, x: 66, y: 22, w: 10, h: 26 },
        ],
      }
    case "Classification":
      return {
        kind: "probs",
        probs: [0.86, 0.06, 0.04, 0.03, 0.01].map((p, i) => ({ label: c(i), p })),
      }
    case "OCR":
      return {
        kind: "text",
        lines: [
          { text: "작업지시서 No. 2026-1124", confidence: 0.97 },
          { text: "품번 AX-3012 / 수량 240", confidence: 0.93 },
          { text: "공정: 도장 후 외관 검사", confidence: 0.9 },
          { text: "검사자 서명 (판독 불확실)", confidence: 0.61 },
        ],
      }
    default:
      return { kind: "probs", probs: [] }
  }
}
