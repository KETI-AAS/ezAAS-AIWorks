/**
 * 추론 화면의 견본 전용 값. sample.ts 만 import 한다.
 * 부품은 이 값을 prop 으로만 받는다 — 브라우저로 가는 JS 에는 한 글자도 들어가지 않는다.
 */
import type { Dataset, ImageDemoResult, InferencePageData, InferenceTable, Model, ScreenFeature, SeriesDemo, TaskType } from "./contract"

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

// ---- 표 모델 견본 둘. 이름 · 값 · 답 모두 지어낸 것이고 추론 경로에만 있다.

type SampleRow = { sample_temp: number; sample_speed: number; sample_load: number; sample_grade: string }

const round3 = (v: number) => Math.round(v * 1000) / 1000
const wearOf = (r: SampleRow) => round3(r.sample_temp * 0.004 + r.sample_speed * 0.0001 + r.sample_load * 0.03)

const baselineRow: SampleRow = { sample_temp: 42.5, sample_speed: 1500, sample_load: 3, sample_grade: "B" }
const csvRows: SampleRow[] = Array.from({ length: 120 }, (_, i) => ({
  sample_temp: 20.5 + ((i * 7) % 60),
  sample_speed: 500 + ((i * 37) % 2000),
  sample_load: 1 + (i % 8),
  sample_grade: "ABC"[i % 3],
}))
const fullCsv = [
  "sample_temp,sample_speed,sample_load,sample_grade,sample_wear",
  ...csvRows.map((r) => [r.sample_temp, r.sample_speed, r.sample_load, r.sample_grade, wearOf(r)].join(",")),
].join("\n")

const bareRows = [
  { sample_x: 1.5, sample_y: 4 },
  { sample_x: 2.25, sample_y: 7 },
  { sample_x: 0.75, sample_y: 2 },
]

const off = { state: "off", desired_state: "off", changed_at: "2026-01-05T09:00:00+09:00" }
const wake = [
  { state: "waking", desired_state: "on", changed_at: "2026-01-05T09:00:02+09:00" },
  { state: "on", desired_state: "on", changed_at: "2026-01-05T09:00:44+09:00" },
]
const noAnswer = "견본에는 이 입력의 답이 없어요. 「기준 입력」 이나 「견본 CSV로 채우기」 로 해 보세요."
const note = "예시 결과 — 실제 모델을 돌린 값이 아니에요."

const specOf = (versionId: number, features: ScreenFeature[], output: string) => ({
  ai_model_version_id: versionId,
  prepared: true,
  modality: "tabular",
  problem_type: "regression",
  features,
  output_contract: { element: "number", outputs: [{ name: output }] },
  provenance: null,
  limits: { online_max_table_bytes: 2000, job_max_input_bytes: 5_000_000 },
})

const tables: { id: string; name: string; output: string; table: InferenceTable }[] = [
  {
    id: "table-sample-full",
    name: "표 예측 견본 (값 다 있음)",
    output: "sample_wear",
    table: {
      spec: specOf(
        1,
        [
          { name: "sample_temp", dtype: "float", unit: "°C", train_min: 10, train_max: 90, description: "지어낸 온도" },
          { name: "sample_speed", dtype: "float", unit: "rpm", train_min: 100, train_max: 3000, description: "지어낸 회전 속도" },
          { name: "sample_load", dtype: "int", train_min: 1, train_max: 8, description: "지어낸 부하 단계" },
          { name: "sample_grade", dtype: "category", allowed_values: ["A", "B", "C"], description: "지어낸 재료 등급" },
        ],
        "sample_wear",
      ),
      extra: {
        baseline: { rows: [baselineRow], answers: [wearOf(baselineRow)] },
        answerCheck: true,
        expectedReadySeconds: 40,
        stages: ["자리 잡기", "모델 파일 받기", "모델 불러오기", "첫 답 확인"],
        sampleCsv: { name: "sample-120.csv", text: fullCsv },
        note,
      },
      replay: {
        off,
        wake,
        noAnswer,
        answers: [
          { rows: [baselineRow], predictions: [wearOf(baselineRow)], executionMs: 38, asJob: false },
          { rows: csvRows, predictions: csvRows.map((r, i) => round3(wearOf(r) + ((i % 5) - 2) * 0.004)), executionMs: 1840, asJob: true },
        ],
      },
    },
  },
  {
    id: "table-sample-bare",
    name: "표 예측 견본 (값 없음)",
    output: "sample_z",
    table: {
      spec: specOf(
        2,
        [
          { name: "sample_x", dtype: "float" },
          { name: "sample_y", dtype: "int" },
        ],
        "sample_z",
      ),
      extra: {
        baseline: null,
        answerCheck: false,
        expectedReadySeconds: null,
        stages: null,
        sampleCsv: { name: "sample-3.csv", text: ["sample_x,sample_y", ...bareRows.map((r) => `${r.sample_x},${r.sample_y}`)].join("\n") },
        note,
      },
      replay: {
        off,
        wake,
        noAnswer: "견본에는 이 입력의 답이 없어요. 「견본 CSV로 채우기」 로 해 보세요.",
        answers: [{ rows: bareRows, predictions: [5.5, 9.25, 2.75], executionMs: null, asJob: false }],
      },
    },
  },
]

export const sampleTableIds = tables.map((t) => t.id)

/** base 는 Model 꼴의 나머지 칸을 채울 견본 모델 하나. */
export function sampleTableModels(base: Model): Model[] {
  return tables.map(({ id, name, output, table }) => ({
    ...base,
    id,
    name,
    task: "Regression",
    dataType: "정형 데이터",
    description: "",
    input: `입력 ${table.spec.features?.length ?? 0}칸`,
    output: "맞히는 값 1칸",
    outputFormat: "숫자",
    inputs: [{ name: "rows", type: "table", shape: `[줄, ${table.spec.features?.length ?? 0}]`, description: "" }],
    outputs: [{ name: output, type: "number", shape: "[줄]", description: "" }],
    supportedEnv: [],
  }))
}

export function sampleTablePage(id: string, choices: Model[]): InferencePageData | null {
  const found = tables.find((t) => t.id === id)
  const model = choices.find((m) => m.id === id)
  if (!found || !model) return null
  return { model, dataset: null, models: choices, entry: { state: "ready" }, detailHref: null, demo: null, table: found.table }
}
