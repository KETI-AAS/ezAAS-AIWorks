/** 학습 설정 칸: 이름 · 처음 값 · 출처 · 검사 · 분할 · 요청 본문. 순수 함수. */
import type { TrainModelInfo, TrainParam, TrainRunBody } from "@/lib/data-source/contract"

export type Split = [train: number, valid: number, test: number]

export type TrainForm = {
  datasetId: number | null
  /** 설정 이름 → 칸의 글자. */
  params: Record<string, string>
  /** 학습 · 검증 · 시험 (%) */
  split: Split
  /** 나누는 방식. 엔진이 알려 준 낱말(random · time_based). */
  splitMethod: string
  /** 시간 순서로 나눌 때 기준이 되는 열의 이름. */
  timeColumn: string
  seed: string
  thresholdOn: boolean
  metric: string
  threshold: string
}

export const DEFAULT_SPLIT: Split = [70, 10, 20]

/** 화면이 그릴 줄 아는 나누는 방식. 엔진 목록에 있어도 여기 없는 방식(그룹 · 직접)은 고르게 하지 않는다. */
export const SPLIT_METHOD_LABELS: Record<string, string> = {
  random: "무작위 (Random)",
  time_based: "시간 순서 (Time-based)",
}

// 엔진의 문제 종류 낱말 → 화면 글. 모르는 낱말은 코드를 내지 않는다.
const PROBLEM_TYPE_LABELS: Record<string, string> = {
  binary_classification: "이진 분류 (Binary classification)",
  multiclass_classification: "다중 분류 (Multiclass classification)",
  regression: "회귀 (Regression)",
}
export const problemTypeWord = (code: string): string => (Object.hasOwn(PROBLEM_TYPE_LABELS, code) ? PROBLEM_TYPE_LABELS[code] : "확인되지 않은 종류")

/** 엔진이 알려 준 방식 중 고를 수 있는 것. 목록을 못 읽었으면 엔진 기본인 무작위만. */
export function splitMethodsOf(info: TrainModelInfo | null): string[] {
  const listed = (info?.splitMethods ?? []).filter((m) => Object.hasOwn(SPLIT_METHOD_LABELS, m))
  return listed.length > 0 ? listed : ["random"]
}

/** 엔진이 진행 총 횟수로 세는 설정 이름. */
export const countParam = (algorithm: string) => (algorithm === "catboost" ? "iterations" : "n_estimators")
export const countLabel = (algorithm: string) => (algorithm === "catboost" ? "반복 횟수 (Iterations)" : "트리 개수 (Estimators)")

const LABELS: Record<string, string> = {
  depth: "트리 깊이 (Depth)",
  max_depth: "트리 깊이 (Max depth)",
  learning_rate: "학습률 (Learning rate)",
  l2_leaf_reg: "L2 정규화 (L2 leaf regularization)",
  num_leaves: "잎 개수 (Num leaves)",
  min_child_samples: "잎의 최소 행 수 (Min child samples)",
  subsample: "행 샘플링 비율 (Subsample)",
  min_samples_leaf: "잎의 최소 행 수 (Min samples leaf)",
}

export const paramLabel = (algorithm: string, name: string) =>
  name === countParam(algorithm) ? countLabel(algorithm) : Object.hasOwn(LABELS, name) ? LABELS[name] : name

const WHY: Record<string, string> = {
  iterations: "많을수록 오래 걸리고, 너무 많으면 학습 데이터에만 잘 맞을 수 있어요.",
  n_estimators: "많을수록 오래 걸리고, 너무 많으면 학습 데이터에만 잘 맞을 수 있어요.",
  depth: "깊을수록 복잡한 규칙을 배우지만, 학습 데이터에만 잘 맞을 수 있어요.",
  max_depth: "깊을수록 복잡한 규칙을 배우지만, 학습 데이터에만 잘 맞을 수 있어요.",
  learning_rate: "작을수록 조금씩 배워서 반복이 더 많이 필요해요.",
}

export const paramWhy = (name: string): string | null => (Object.hasOwn(WHY, name) ? WHY[name] : null)

const firstText = (p: TrainParam, aas: Record<string, string>) => (Object.hasOwn(aas, p.name) ? aas[p.name] : String(p.default))

export function initialForm(info: TrainModelInfo | null): TrainForm {
  return {
    datasetId: null,
    params: info ? Object.fromEntries(info.contract.params.map((p) => [p.name, firstText(p, info.aasParams)])) : {},
    split: [...DEFAULT_SPLIT],
    splitMethod: splitMethodsOf(info).includes("random") ? "random" : splitMethodsOf(info)[0],
    timeColumn: "",
    seed: "42",
    // 처음엔 꺼 둔다 — 켜 두면 빈 문턱 때문에 시작이 막힌다
    thresholdOn: false,
    metric: info?.metrics[0]?.name ?? "",
    threshold: "",
  }
}

export function toNumber(text: string): number | null {
  const t = text.trim()
  if (t === "") return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

const same = (a: string, b: string) => {
  const x = toNumber(a)
  const y = toNumber(b)
  return x !== null && y !== null ? x === y : a.trim() === b.trim()
}

export function sourceText(p: TrainParam, aas: Record<string, string>, current: string): string {
  if (Object.hasOwn(aas, p.name)) return same(current, aas[p.name]) ? "출처: AAS (모델 학습 설정)" : `출처: 직접 입력 · AAS 값은 ${aas[p.name]}`
  return same(current, String(p.default)) ? `출처: 엔진 기본값 ${p.default}` : `출처: 직접 입력 · 엔진 기본값은 ${p.default}`
}

function rangeText(p: TrainParam): string {
  const min = p.minimum ?? null
  const max = p.maximum ?? null
  if (min !== null && max !== null) return `${min} 이상 ${max} 이하`
  if (min !== null) return `${min} 이상`
  if (max !== null) return `${max} 이하`
  return ""
}

export const rangeHint = (p: TrainParam): string | null => (p.type === "choice" ? null : rangeText(p) || null)

/** 칸 하나의 오류 글. 괜찮으면 null. */
export function paramError(p: TrainParam, text: string): string | null {
  if (p.type === "choice") return (p.choices ?? []).includes(text) ? null : "목록에서 골라 주세요."
  const n = toNumber(text)
  if (n === null) return "숫자로 적어 주세요."
  if (p.type === "int" && !Number.isInteger(n)) return "정수로 적어 주세요."
  if ((p.minimum != null && n < p.minimum) || (p.maximum != null && n > p.maximum)) return `${rangeText(p)}로 적어 주세요.`
  return null
}

export function splitError(split: Split): string | null {
  const inRange = split.every((v) => Number.isInteger(v) && v >= 5 && v <= 90)
  return inRange && split[0] + split[1] + split[2] === 100 ? null : "각 항목을 5~90%로 입력하고 합계를 100%로 맞춰 주세요."
}

/** 나누는 방식 칸의 오류 글. 괜찮으면 null. 시간 순서는 시간 열이 꼭 있어야 한다. */
export function splitMethodError(form: Pick<TrainForm, "splitMethod" | "timeColumn">, info: TrainModelInfo | null): string | null {
  if (!splitMethodsOf(info).includes(form.splitMethod)) return "목록에서 골라 주세요."
  if (form.splitMethod === "time_based" && form.timeColumn.trim() === "") return "시간 순서로 나누려면 시간 열의 이름을 적어 주세요."
  return null
}

export function seedError(seed: string): string | null {
  if (seed.trim() === "") return null
  const n = toNumber(seed)
  return n !== null && Number.isInteger(n) ? null : "정수로 적거나 비워 주세요."
}

export function thresholdError(form: TrainForm, info: TrainModelInfo): string | null {
  if (!form.thresholdOn) return null
  if (!info.metrics.some((m) => m.name === form.metric)) return "지표를 골라 주세요."
  return toNumber(form.threshold) === null ? "문턱을 숫자로 적거나 문턱 쓰기를 꺼 주세요." : null
}

/** 반복 횟수 칸에 적힌 수. 정수가 아니면 null. */
export function countValue(form: TrainForm, algorithm: string | null): number | null {
  if (!algorithm) return null
  const n = toNumber(form.params[countParam(algorithm)] ?? "")
  return n !== null && Number.isInteger(n) && n > 0 ? n : null
}

/** 엔진 기본값과 다른 설정만 싣는다. GPU 는 화면에 없어 늘 0. 만들 수 없으면 null. */
export function buildBody(info: TrainModelInfo, form: TrainForm): TrainRunBody | null {
  const c = info.contract
  if (!c.trainable || !c.algorithm || !c.problem_type || !c.target?.name || form.datasetId === null) return null
  if (splitError(form.split) || splitMethodError(form, info) || seedError(form.seed) || thresholdError(form, info)) return null
  const hyperparameters: Record<string, number | string> = {}
  for (const p of c.params) {
    const text = form.params[p.name] ?? ""
    if (paramError(p, text)) return null
    const value = p.type === "choice" ? text : Number(text)
    if (value !== (p.type === "choice" ? String(p.default) : Number(p.default))) hyperparameters[p.name] = value
  }
  const ratio = (v: number) => v / 100
  return {
    aas_composition_id: info.aasCompositionId,
    ai_model_version_id: c.ai_model_version_id,
    ai_ready_dataset_id: form.datasetId,
    algorithm: c.algorithm,
    hyperparameters,
    target_name: c.target.name,
    problem_type: c.problem_type,
    split: {
      method: form.splitMethod,
      ...(form.splitMethod === "time_based" ? { time_column: form.timeColumn.trim() } : {}),
      train_ratio: ratio(form.split[0]),
      valid_ratio: ratio(form.split[1]),
      test_ratio: ratio(form.split[2]),
      random_seed: form.seed.trim() === "" ? null : Number(form.seed),
    },
    requested_gpus: 0,
    validation: form.thresholdOn ? { metric: form.metric, threshold: Number(form.threshold) } : null,
  }
}
