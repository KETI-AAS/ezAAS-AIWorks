// 폼 글자 → POST /train-runs 본문. 화면이 막는 것은 꼴뿐이고, 범위 규칙(bad_threshold)과
// 검증 조각 규칙(valid_split_required)은 엔진 거절 문구를 그대로 보인다. 순수 모듈.
import type { TrainMetric, TrainRunBody } from "@/lib/de/client"

import { hyperparametersSource, type ParamOrigin } from "./param-origin"
import { paramFields, parseParam, toNumber } from "./params"
import type { LockedContract } from "./train-contract"

export type TrainForm = {
  composition: string
  dataset: string
  params: Record<string, string>
  splitMethod: string
  timeColumn: string
  ratioTrain: string
  ratioValid: string
  ratioTest: string
  seed: string
  validationOn: boolean
  metric: string
  threshold: string
  // 설정 칸마다 처음 값의 출처(formFromContract 가 채움). 없는 칸은 엔진 기본값에서 시작한 것이다.
  paramOrigins?: Record<string, ParamOrigin>
  // 설정 칸 위 한 줄(AAS 를 못 읽은 까닭 · 엔진 칸이 아닌 AAS 이름).
  paramNotes?: string[]
}

export type FieldError = { field: string; message: string }
export type BuildResult = { ok: true; body: TrainRunBody } | { ok: false; errors: FieldError[] }

function intOf(text: string): number | null {
  const n = toNumber(text)
  return n !== null && Number.isInteger(n) ? n : null
}

function checkIds(form: TrainForm, errors: FieldError[]) {
  const comp = intOf(form.composition)
  if (comp === null || comp < 1) errors.push({ field: "composition", message: "모델을 고르세요." })
  const ds = intOf(form.dataset)
  if (ds === null || ds < 1) errors.push({ field: "dataset", message: "데이터셋을 고르세요." })
}

function checkRatios(form: TrainForm, errors: FieldError[]): [number, number, number] {
  const tr = toNumber(form.ratioTrain)
  const va = toNumber(form.ratioValid)
  const te = toNumber(form.ratioTest)
  if (tr === null || tr <= 0 || tr >= 1) errors.push({ field: "ratio_train", message: "학습 비율은 0 보다 크고 1 보다 작은 숫자로 적으세요." })
  if (va === null || va < 0 || va >= 1) errors.push({ field: "ratio_valid", message: "검증 비율은 0 이상 1 미만의 숫자로 적으세요." })
  if (te === null || te <= 0 || te >= 1) errors.push({ field: "ratio_test", message: "테스트 비율은 0 보다 크고 1 보다 작은 숫자로 적으세요." })
  if (tr !== null && va !== null && te !== null && Math.round((tr + va + te) * 1000) / 1000 !== 1) {
    errors.push({ field: "ratio_sum", message: "학습 · 검증 · 테스트 비율의 합은 1 이어야 합니다." })
  }
  return [tr ?? 0, va ?? 0, te ?? 0]
}

// metrics 는 엔진이 준 이 문제 종류의 지표 목록. 엔진이 안 줬으면 null.
// 문턱 글자가 비면 판정하지 않고 숫자만 낸다(validation null). 글자가 있으면 꼴 · 지표를 검사한다.
function checkValidation(form: TrainForm, metrics: TrainMetric[] | null, errors: FieldError[]): TrainRunBody["validation"] {
  if (!form.validationOn || form.threshold.trim() === "") return null
  if (metrics === null) {
    errors.push({ field: "metric", message: "평가 지표 목록을 불러오지 못해 합격 임계값을 적을 수 없습니다." })
  } else if (!metrics.some((m) => m.name === form.metric)) {
    errors.push({ field: "metric", message: "이 문제 유형의 평가 지표를 고르세요." })
  }
  const th = toNumber(form.threshold)
  if (th === null) errors.push({ field: "threshold", message: "합격 임계값을 숫자로 적으세요." })
  return { metric: form.metric, threshold: th ?? 0 }
}

// 설정 칸 검사. 엔진 기본값과 값이 다른 칸과 모델 AAS 에서 온 칸을 싣는다 — 둘 다 없으면 {} 이고 엔진이 기본값을 채운다.
function checkParams(form: TrainForm, locked: LockedContract, errors: FieldError[]): Record<string, number | string> {
  const out: Record<string, number | string> = {}
  const origins = form.paramOrigins ?? {}
  for (const f of paramFields(locked.params)) {
    const r = parseParam(f, form.params[f.name] ?? "", locked.algorithm)
    if (!r.ok) {
      errors.push({ field: `param:${f.name}`, message: r.message })
      continue
    }
    const same = f.kind === "choice" ? r.value === f.defaultText : r.value === Number(f.defaultText)
    if (!same || origins[f.name]?.source === "aas") out[f.name] = r.value
  }
  return out
}

function checkSplitExtras(form: TrainForm, errors: FieldError[]): number | null {
  if (form.splitMethod === "time_based" && form.timeColumn.trim() === "") {
    errors.push({ field: "time_column", message: "시간 순 분할에는 시간 열이 필요합니다." })
  }
  const seedText = form.seed.trim()
  const seed = seedText === "" ? null : intOf(seedText)
  if (seedText !== "" && seed === null) errors.push({ field: "seed", message: "난수 시드 (Random seed)는 정수로 적거나 비우세요." })
  return seed
}

const NO_CONTRACT = "고른 모델 버전의 학습 스키마를 불러오지 못했거나 학습할 수 없는 버전입니다."

// locked 는 고른 모델 판의 학습 계약에서 온 잠금 값. 없으면 본문을 만들지 않는다.
// 알고리즘 · 문제 종류 · 정답 열 · 판 번호는 폼 글자가 아니라 locked 에서만 온다.
export function buildTrainRunBody(form: TrainForm, locked: LockedContract | null, metrics: TrainMetric[] | null): BuildResult {
  if (locked === null) return { ok: false, errors: [{ field: "contract", message: NO_CONTRACT }] }
  const errors: FieldError[] = []
  checkIds(form, errors)
  const hyperparameters = checkParams(form, locked, errors)
  const hpSource = hyperparametersSource(paramFields(locked.params), form.params, form.paramOrigins ?? {}, hyperparameters)
  const [tr, va, te] = checkRatios(form, errors)
  const seed = checkSplitExtras(form, errors)
  const validation = checkValidation(form, metrics, errors)
  if (errors.length > 0) return { ok: false, errors }
  return {
    ok: true,
    body: {
      aas_composition_id: intOf(form.composition) as number,
      ai_model_version_id: locked.versionId,
      ai_ready_dataset_id: intOf(form.dataset) as number,
      algorithm: locked.algorithm,
      hyperparameters,
      ...(hpSource === null ? {} : { hyperparameters_source: hpSource }),
      target_name: locked.target,
      problem_type: locked.problemType,
      split: {
        method: form.splitMethod,
        ...(form.splitMethod === "time_based" ? { time_column: form.timeColumn.trim() } : {}),
        train_ratio: tr,
        valid_ratio: va,
        test_ratio: te,
        random_seed: seed,
      },
      validation,
    },
  }
}
