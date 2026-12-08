// 상세 세 화면(모델 · 짝)이 「실제로 쓰는 값」을 고르는 규칙. 순수 함수 — React · 네트워크 없음.
//   입력 칸 = 엔진 input-contract(명판 목록이 아니다) · 도구 = 사람이 고친 값이 AAS 값보다 앞 · 성능 = 그 과제의 지표만 한글 이름으로.
import type { ContractResult } from "@/lib/inference/contract"
import { parseOverrides, valueText, type SavedOverride } from "@/lib/register/conflict-fix"
import { AI_FRAMEWORK_OPTIONS, MODALITY_OPTIONS } from "@/lib/register/inference-fields"
import { NO_METRIC, type Model, type TaskType } from "@/lib/registry-data"
import { dtypeName, isRatioMetric, metricName } from "@/lib/training/korean-names"

export type InputRow = { name: string; dtype: string; required: boolean }
export type OutputRow = { name: string; meaning: string; size?: number }
export type EngineIo = { kind: "ready"; inputs: InputRow[]; outputs: OutputRow[] } | { kind: "not_ready"; line: string }

export const INPUT_NOT_READY = "아직 실제 입력 칸을 알 수 없습니다 — 모델 준비(업로드 검사)가 끝나면 보입니다."
export const INPUT_UNREACHABLE = "AI 엔진에서 입력 칸을 읽지 못했습니다 — 잠시 뒤 새로고침해 주세요."

const FILE_KIND: Record<string, string> = { image: "이미지 파일", audio: "소리 파일" }

/** 엔진 입력 계약 → 표에 그릴 줄. 계약이 없으면 줄을 만들지 않고 까닭 한 줄만 준다(명판 목록으로 대신하지 않는다). */
export function engineIoOf(contract: ContractResult): EngineIo {
  if (!contract.ok) {
    return { kind: "not_ready", line: contract.problems[0]?.path === "engine" ? INPUT_UNREACHABLE : INPUT_NOT_READY }
  }
  const inputs = contract.contract.inputs.map((f) => {
    const file = FILE_KIND[f.dtype]
    // 이미지 · 소리 모델은 칸 이름이 입력 종류 코드다 — 한글 이름으로 보인다
    if (file) return { name: MODALITY_OPTIONS.find((o) => o.value === f.name)?.label ?? file, dtype: file, required: f.required }
    return { name: f.name, dtype: dtypeName(f.dtype), required: f.required }
  })
  const outputs = contract.contract.outputs.map((o) => ({ name: o.name, meaning: o.description ?? "—", ...(o.size !== undefined ? { size: o.size } : {}) }))
  return { kind: "ready", inputs, outputs }
}

export type SupportedFramework = { text: string; override: SavedOverride | null }

/**
 * 실제로 쓰는 도구. 사람이 고친 값이 있고, 목록의 도구가 아직 그 AAS 값 그대로면 고친 값이 앞이다.
 * 뒤 버전(학습 등)이 자기 도구를 적었으면 그 값이 실제 값이라 고침을 덧씌우지 않는다.
 */
export function supportedFramework(framework: string | null, overrides: unknown): SupportedFramework {
  const fix = parseOverrides(overrides).find((o) => o.field === "ai_framework")
  // 뒷단은 0270 부터 framework 에 고친 값을 앞세워 준다 — 그 값이어도(옛 뒷단처럼 AAS 값이어도) 고친 칸으로 본다
  if (fix && typeof fix.value === "string" && (framework === null || framework === fix.value || framework === valueText(fix.aasValue))) {
    return { text: AI_FRAMEWORK_OPTIONS.find((o) => o.value === fix.value)?.label ?? fix.value, override: fix }
  }
  return { text: framework ?? "—", override: null }
}

export type PerfRow = { name: string; label: string; hint: string; text: string }

const CLASSIFICATION = ["accuracy", "precision", "recall", "f1"] // v1 의 네 칸
const CLASSIFICATION_MORE = ["roc_auc", "f1_macro"] // 값이 있을 때만
const REGRESSION = ["rmse", "mae", "r2"]
const REGRESSION_MORE = ["mape"]
const PERCENT_RATIO = new Set(["precision", "recall"])

/** 지표 값 글. 비율(0 ~ 1)은 %, mape 는 이미 % 단위, 나머지는 있는 그대로. */
function metricValueText(name: string, value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return NO_METRIC
  if (isRatioMetric(name) || PERCENT_RATIO.has(name)) return `${Math.round(value * 1000) / 10}%`
  if (name === "mape") return `${value}%`
  return String(Number(value.toPrecision(6)))
}

/** 그 과제의 지표 줄. 회귀에는 분류 지표를, 분류에는 회귀 지표를 내지 않는다. 다른 과제는 값이 있는 아는 지표만. */
export function performanceRows(task: TaskType, metrics: Record<string, number>): PerfRow[] {
  const present = (names: string[]) => names.filter((n) => Number.isFinite(metrics[n]))
  const names =
    task === "Regression"
      ? [...REGRESSION, ...present(REGRESSION_MORE)]
      : task === "Classification"
        ? [...CLASSIFICATION, ...present(CLASSIFICATION_MORE)]
        : present([...CLASSIFICATION, ...CLASSIFICATION_MORE, ...REGRESSION, ...REGRESSION_MORE])
  return names.map((name) => {
    const { label, hint } = metricName(name)
    return { name, label, hint, text: metricValueText(name, metrics[name]) }
  })
}

/**
 * 카드 한 줄에 쓰는 대표 지표 = 그 과제 표의 첫 줄. 진짜 줄(metricsMeasured 가 있음)의 metrics 는 비율이 % 로 옮겨져 있고(catalog-adapter),
 * 견본 줄은 9월 판처럼 accuracy 칸(%)을 쓴다.
 */
export function headlineOf(model: Model): PerfRow | null {
  if (model.metricsMeasured === undefined) return performanceRows("Classification", { accuracy: model.accuracy / 100 })[0]
  const raw = Object.fromEntries(model.metrics.map((m) => [m.name, isRatioMetric(m.name) || PERCENT_RATIO.has(m.name) ? m.value / 100 : m.value]))
  return performanceRows(model.task, raw)[0] ?? null
}

/** 데이터 유형 글. 앞에서부터 처음으로 아는 값, 다 모르면 「—」. 모르는 줄의 dataType 은 자리 채움이라 보이지 않는다. */
export function dataTypeText(...rows: ({ dataType: string; dataTypeUnknown?: boolean } | undefined)[]): string {
  return rows.find((r) => r && !r.dataTypeUnknown)?.dataType ?? "—"
}

/** 상세 화면의 성능 값이 명판에 적힌 것일 때 붙이는 출처 줄. */
export const AAS_METRICS_LINE = "AAS 에 적힌 학습 성능"
