// 학습 결과 화면의 세 덩어리 — 학습 설정 표 · 걸린 시간 · 점수 옆 노란 상자. 순수 함수(React · fetch · 환경값을 모른다).
// 값은 모두 엔진이 준 것(보고 · 모델 묶음 meta.json · 출력 줄)에서만 읽는다. 없는 칸은 「아직 없음」, 비율로 행 수를 셈하지 않는다.
// 노란 상자는 숫자와 정의만 말한다 — 원인(과적합 · 데이터가 적어서 등)은 말하지 않는다.
import type { TrainRunReport } from "@/lib/data-source/contract"
import { fixed4, NOT_YET } from "@/lib/works/train/run-view"
import { paramLabel, SPLIT_METHOD_LABELS } from "@/lib/works/train/settings"

import { drawable, type CurvePoint } from "./curve"

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null)

export type SettingsRow = { label: string; value: string }

// ---- 이미지 기본값 -------------------------------------------------------------
// 출처: 학습 이미지 aas_train/trainers.py 의 DEFAULTS (DeployEngine a1187ad). 보고의 설정에 없는 값만 이 값으로 보이고 「(기본값)」 을 붙인다.
export const IMAGE_DEFAULTS: Record<string, Record<string, number>> = {
  catboost: { iterations: 500, depth: 6, learning_rate: 0.05, l2_leaf_reg: 3.0 },
  xgboost: { n_estimators: 500, max_depth: 6, learning_rate: 0.05, subsample: 1.0 },
  lightgbm: { n_estimators: 500, num_leaves: 31, learning_rate: 0.05, min_child_samples: 20 },
  random_forest: { n_estimators: 100, max_depth: 16, min_samples_leaf: 1 },
}

const ALGORITHM_NAMES: Record<string, string> = {
  catboost: "CatBoost",
  xgboost: "XGBoost",
  lightgbm: "LightGBM",
  random_forest: "랜덤 포레스트 (Random forest)",
}

export const DEFAULT_MARK = "(기본값)"

export type RowCounts = { train: number; valid: number; test: number }
/** loading = 아직 읽는 중, null = 읽지 못함. */
export type RowCountsState = RowCounts | null | "loading"

const LOADING = "불러오는 중"

const num = (n: number) => n.toLocaleString("ko-KR")
const percent = (r: number) => `${Math.round(r * 1000) / 10}%`

// ---- 걸린 시간 ------------------------------------------------------------------

/** 초 → 「26초」 「1분 12초」 「1시간 2분」. 1초보다 짧으면 「1초 미만」. */
export function durationText(seconds: number): string {
  if (seconds < 1) return "1초 미만"
  const s = Math.round(seconds)
  if (s < 60) return `${s}초`
  if (s < 3600) return s % 60 === 0 ? `${Math.floor(s / 60)}분` : `${Math.floor(s / 60)}분 ${s % 60}초`
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`
}

const secondsBetween = (from: unknown, to: unknown): number | null => {
  const a = typeof from === "string" ? Date.parse(from) : Number.NaN
  const b = typeof to === "string" ? Date.parse(to) : Number.NaN
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? (b - a) / 1000 : null
}

/** 전체(접수 → 끝) · 학습(시작 → 끝). 보고 run 의 시각 칸만 쓴다. 한쪽이라도 비면 그 값은 null. */
export function elapsedOf(report: TrainRunReport | null): { total: number | null; training: number | null } {
  const run = rec(report?.run)
  return { total: secondsBetween(run?.created_at, run?.finished_at), training: secondsBetween(run?.started_at, run?.finished_at) }
}

export function elapsedText(report: TrainRunReport | null): string {
  const { total, training } = elapsedOf(report)
  return `전체 ${total === null ? NOT_YET : durationText(total)} · 학습 ${training === null ? NOT_YET : durationText(training)}`
}

// ---- 학습 설정 표 ----------------------------------------------------------------

/** 보고의 설정 + 모델 묶음의 행 수 + 시각 → 표의 줄. 설정에 알고리즘이 없으면 null(표를 그리지 않는다). */
export function settingsRows(report: TrainRunReport | null, counts: RowCountsState): SettingsRow[] | null {
  const recipe = rec(report?.recipe)
  const algorithm = str(recipe?.algorithm)
  if (!recipe || !algorithm) return null
  const given = rec(recipe.hyperparameters) ?? {}
  const defaults = Object.hasOwn(IMAGE_DEFAULTS, algorithm) ? IMAGE_DEFAULTS[algorithm] : {}
  const params: SettingsRow[] = []
  for (const name of Object.keys(defaults)) {
    const v = given[name]
    params.push({ label: paramLabel(algorithm, name), value: finite(v) ? String(v) : `${defaults[name]} ${DEFAULT_MARK}` })
  }
  // 표에 없는 설정 이름은 엔진이 준 그대로 덧붙인다.
  for (const [name, v] of Object.entries(given)) if (!Object.hasOwn(defaults, name) && finite(v)) params.push({ label: paramLabel(algorithm, name), value: String(v) })

  const method = str(recipe.split_method)
  const timeColumn = str(recipe.time_column)
  const methodWord = method !== null && Object.hasOwn(SPLIT_METHOD_LABELS, method) ? SPLIT_METHOD_LABELS[method] : NOT_YET
  const ratios = [recipe.train_ratio, recipe.valid_ratio, recipe.test_ratio]
  const seed = recipe.random_seed
  const rowCount = counts === "loading" ? LOADING : counts === null ? NOT_YET : `${num(counts.train)} · ${num(counts.valid)} · ${num(counts.test)}`
  return [
    { label: "알고리즘 (Algorithm)", value: Object.hasOwn(ALGORITHM_NAMES, algorithm) ? ALGORITHM_NAMES[algorithm] : algorithm },
    ...params,
    { label: "나누는 방식 (Split method)", value: method === "time_based" && timeColumn ? `${methodWord} · 시간 열 ${timeColumn}` : methodWord },
    { label: "나누는 비율 (Split ratio) 학습 · 검증 · 평가", value: ratios.every(finite) ? ratios.map((r) => percent(r as number)).join(" · ") : NOT_YET },
    { label: "시드 (Random seed)", value: finite(seed) ? String(seed) : NOT_YET },
    { label: "행 수 (Rows) 학습 · 검증 · 평가", value: rowCount },
    { label: "걸린 시간 (Elapsed) 전체 · 학습", value: elapsedText(report) },
  ]
}

// ---- 모델 묶음 meta.json 의 행 수 --------------------------------------------------

/** meta.json 의 row_counts. 세 칸이 모두 0 이상의 정수가 아니면 null. */
export function rowCountsOf(meta: unknown): RowCounts | null {
  const c = rec(rec(meta)?.row_counts)
  if (!c) return null
  const { train, valid, test } = c
  const ok = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0
  return ok(train) && ok(valid) && ok(test) ? { train, valid, test } : null
}

/** 화면 서버 길(행 수 읽기)의 주소. 브라우저는 엔진이 아니라 이 주소만 부른다. */
export const rowCountsUrl = (id: number) => `/api/training/runs/${id}/row-counts`

/** 화면 서버 길에서 행 수를 받는다. 못 받으면 null — 값을 짐작하지 않는다. */
export async function requestRowCounts(ask: typeof fetch, id: number): Promise<RowCounts | null> {
  try {
    const res = await ask(rowCountsUrl(id), { cache: "no-store" })
    if (!res.ok) return null
    return rowCountsOf({ row_counts: ((await res.json()) as { rowCounts?: unknown } | null)?.rowCounts })
  } catch {
    return null
  }
}

// ---- 점수 옆 노란 상자 ------------------------------------------------------------

export const NEGATIVE_R2_NOTE = "R² 가 0 보다 작아요 — 평가 데이터에서 평균값만 답하는 것보다 못했어요."
/** 기존 모델 점수는 등록할 때 적어 둔 값이다 — 이번 학습의 평가 데이터로 잰 값이 아니다. */
export const REGISTERED_BASE_NOTE = "기존 모델 점수는 모델을 등록할 때 적어 둔 값이라, 이번 학습의 평가 데이터와 다를 수 있어요."
export const NO_VALID_CURVE_NOTE = "검증 곡선은 없어요 — 엔진이 학습 중에 검증 오차를 재지 않아요."

/** 이 배수 이상 벌어지면 숫자를 나란히 보인다. */
export const GAP_FACTOR = 3

const LOWER_BETTER = ["rmse", "mae"] as const
const SHORT_NAME: Record<string, string> = { rmse: "RMSE", mae: "MAE" }

const metricsOf = (v: unknown): Record<string, unknown> => rec(v) ?? {}

/**
 * 점수 옆에 두는 사실 줄. 같은 말은 한 번만 낸다.
 * - 기존 모델 점수가 있으면 등록할 때 적은 값이라는 안내(hasBase)
 * - 평가 R² 가 0 보다 작으면 그 뜻
 * - 검증 오차(RMSE · MAE)가 평가 오차의 세 배 이상이면 두 숫자를 나란히
 * - 학습 오차 곡선의 마지막 값이 평가 RMSE 의 세 분의 일 이하(회귀)이면 두 숫자를 나란히
 * 숫자만 놓고 원인은 말하지 않는다.
 */
export function metricNotes(p: { report: TrainRunReport | null; curve: CurvePoint[] | null; hasBase: boolean }): string[] {
  const notes: string[] = []
  const result = rec(p.report?.result)
  const test = metricsOf(result?.metrics)
  const valid = metricsOf(result?.valid_metrics)
  if (p.hasBase) notes.push(REGISTERED_BASE_NOTE)
  if (finite(test.r2) && test.r2 < 0) notes.push(NEGATIVE_R2_NOTE)
  for (const name of LOWER_BETTER) {
    const v = valid[name]
    const t = test[name]
    if (finite(v) && finite(t) && t > 0 && v >= t * GAP_FACTOR) notes.push(`검증 ${SHORT_NAME[name]} ${fixed4(v)} · 평가 ${SHORT_NAME[name]} ${fixed4(t)}`)
  }
  const last = drawable(p.curve) ? p.curve[p.curve.length - 1].value : null
  const rmse = test.rmse
  if (last !== null && str(rec(p.report?.recipe)?.problem_type) === "regression" && finite(rmse) && rmse > 0 && last * GAP_FACTOR <= rmse) {
    notes.push(`학습 오차 마지막 값 ${fixed4(last)} · 평가 RMSE ${fixed4(rmse)}`)
  }
  return notes
}
