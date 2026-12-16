/** 학습 설정 칸: 이름 · 처음 값 · 출처 · 검사 · 분할 · 요청 본문. 순수 함수. */
import type { TrainModelInfo, TrainParam, TrainRunBody } from "@/lib/data-source/contract"

export type Split = [train: number, valid: number, test: number]

export type TrainForm = {
  datasetId: number | null
  /** 설정 이름 → 칸의 글자. */
  params: Record<string, string>
  /** 학습 · 검증 · 시험 (%) */
  split: Split
  seed: string
  thresholdOn: boolean
  metric: string
  threshold: string
}

export const DEFAULT_SPLIT: Split = [70, 10, 20]

/** 엔진이 진행 총 횟수로 세는 설정 이름. */
export const countParam = (algorithm: string) => (algorithm === "catboost" ? "iterations" : "n_estimators")
export const countLabel = (algorithm: string) => (algorithm === "catboost" ? "반복 횟수 (Iterations)" : "트리 개수 (Estimators)")

const LABELS: Record<string, string> = {
  depth: "트리 깊이 (Depth)",
  max_depth: "트리 깊이 (Max depth)",
  learning_rate: "학습률 (Learning rate)",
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
  if (splitError(form.split) || seedError(form.seed) || thresholdError(form, info)) return null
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
      method: "random",
      train_ratio: ratio(form.split[0]),
      valid_ratio: ratio(form.split[1]),
      test_ratio: ratio(form.split[2]),
      random_seed: form.seed.trim() === "" ? null : Number(form.seed),
    },
    requested_gpus: 0,
    validation: form.thresholdOn ? { metric: form.metric, threshold: Number(form.threshold) } : null,
  }
}
