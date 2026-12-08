// 엔진의 영어 이름 → 화면 이름 · 한 줄 설명. 순수 모듈. 설정 이름은 「한국어 기술 용어 (English)」 이고 영어는 괄호 안에만 낸다(사람 12-07).
// 출처(엔진 D:\AAS-DeployEngine\repository 커밋 48ded4c):
//   매개변수 15칸 — src/aas_engine/training/algorithms.py 36-71
//   지표 일곱 · 나눔 방식 둘 — src/aas_engine/training/validation.py 29-47
// 이름 · 설명 글은 aiworks 설계 「학습 6단계」 의 매개변수 표 · 지표 표 그대로.

export type NameHint = { label: string; hint: string }
export type MetricName = NameHint & { better: "높을수록" | "낮을수록" }

export const UNKNOWN_PARAM: NameHint = { label: "이름표 없는 설정", hint: "엔진에 새로 생긴 설정입니다." }
export const UNKNOWN_METRIC: MetricName = { label: "이름표 없는 지표", better: "높을수록", hint: "엔진에 새로 생긴 지표입니다." }

const DEPTH = "깊을수록 복잡한 규칙을 배움"
const RATE = "작을수록 천천히 · 꼼꼼히 배움"
const TREES = "트리를 몇 개 만들지"
const LEAF_MIN = "클수록 드문 경우에 덜 끌려감"

// 학습 방법 → 엔진 칸 이름 → 화면 이름 · 곁에 둘 한 줄.
export const PARAM_NAME_TABLE: Record<string, Record<string, NameHint>> = {
  catboost: {
    iterations: { label: "반복 횟수 (Iterations)", hint: "트리를 몇 번 쌓을지" },
    depth: { label: "트리 깊이 (depth)", hint: DEPTH },
    learning_rate: { label: "학습률 (learning_rate)", hint: RATE },
    l2_leaf_reg: { label: "L2 정규화 (l2_leaf_reg)", hint: "클수록 과적합을 막음" },
  },
  xgboost: {
    n_estimators: { label: "트리 개수 (Estimators)", hint: TREES },
    max_depth: { label: "트리 깊이 (max_depth)", hint: DEPTH },
    learning_rate: { label: "학습률 (learning_rate)", hint: RATE },
    subsample: { label: "행 샘플링 비율 (subsample)", hint: "트리마다 쓰는 행의 비율" },
  },
  lightgbm: {
    n_estimators: { label: "트리 개수 (Estimators)", hint: TREES },
    num_leaves: { label: "리프 수 (num_leaves)", hint: "트리 하나가 가르는 끝 칸 수" },
    learning_rate: { label: "학습률 (learning_rate)", hint: RATE },
    min_child_samples: { label: "리프 최소 샘플 수 (min_child_samples)", hint: LEAF_MIN },
  },
  random_forest: {
    n_estimators: { label: "트리 개수 (Estimators)", hint: TREES },
    max_depth: { label: "트리 깊이 (max_depth)", hint: DEPTH },
    min_samples_leaf: { label: "리프 최소 샘플 수 (min_samples_leaf)", hint: LEAF_MIN },
  },
}

export function paramName(algorithm: string, name: string): NameHint {
  const hit = Object.hasOwn(PARAM_NAME_TABLE, algorithm) ? PARAM_NAME_TABLE[algorithm][name] : undefined
  return hit ?? UNKNOWN_PARAM
}

// 엔진 지표 이름 → 화면 이름 · 좋은 쪽 · 한 줄. 객체 순서가 곧 표 순서(비교 줄 순서).
export const METRIC_NAME_TABLE: Record<string, MetricName> = {
  accuracy: { label: "정확도 (Accuracy)", better: "높을수록", hint: "맞힌 줄의 몫입니다. 분류가 고르게 섞였을 때 씁니다. 0 ~ 1." },
  f1: { label: "F1 점수 (F1)", better: "높을수록", hint: "찾아낸 것과 맞게 찾은 것을 함께 봅니다. 한쪽이 드물 때 씁니다. 0 ~ 1." },
  roc_auc: { label: "곡선 아래 면적 (ROC-AUC)", better: "높을수록", hint: "두 분류를 얼마나 잘 가르는지입니다. 기준선과 무관하게 비교할 때 씁니다. 0 ~ 1." },
  f1_macro: { label: "매크로 F1 (Macro F1)", better: "높을수록", hint: "분류마다 F1 점수를 재어 평균합니다. 분류 크기가 달라도 고르게 보려 할 때 씁니다. 0 ~ 1." },
  rmse: { label: "평균 제곱근 오차 (RMSE)", better: "낮을수록", hint: "틀린 만큼을 제곱해 평균한 뒤 제곱근을 씁니다. 크게 틀린 줄을 더 무겁게 봅니다. 정답 열과 같은 단위입니다." },
  mae: { label: "평균 절대 오차 (MAE)", better: "낮을수록", hint: "틀린 만큼의 평균입니다. 튀는 값에 덜 끌려가게 볼 때 씁니다. 정답 열과 같은 단위입니다." },
  r2: { label: "결정 계수 (R²)", better: "높을수록", hint: "값이 변하는 정도를 얼마나 설명하는지입니다. 1 이하이고, 음수도 나옵니다." },
}

export const METRIC_ORDER: readonly string[] = Object.keys(METRIC_NAME_TABLE)

// 엔진 학습 지표 일곱 밖의 이름 — 명판(AAS)이 적은 값을 상세 화면이 보일 때 쓴다. 비교 표(METRIC_ORDER)에는 들어가지 않는다.
export const NAMEPLATE_METRIC_TABLE: Record<string, MetricName> = {
  precision: { label: "정밀도 (Precision)", better: "높을수록", hint: "그 분류라고 답한 것 가운데 실제로 맞은 몫입니다. 0 ~ 1." },
  recall: { label: "재현율 (Recall)", better: "높을수록", hint: "실제 그 분류인 것 가운데 놓치지 않고 찾아낸 몫입니다. 0 ~ 1." },
  mape: { label: "평균 절대 백분율 오차 (MAPE)", better: "낮을수록", hint: "실제 값에 견주어 몇 퍼센트 틀렸는지의 평균입니다." },
}

// 0 ~ 1 눈금 지표인가. 화면이 비교 막대를 쓸지 정할 때 쓴다.
const RATIO_METRICS: ReadonlySet<string> = new Set(["accuracy", "f1", "roc_auc", "f1_macro"])
export const isRatioMetric = (name: string): boolean => RATIO_METRICS.has(name)

export function metricName(name: string): MetricName {
  if (Object.hasOwn(METRIC_NAME_TABLE, name)) return METRIC_NAME_TABLE[name]
  return Object.hasOwn(NAMEPLATE_METRIC_TABLE, name) ? NAMEPLATE_METRIC_TABLE[name] : UNKNOWN_METRIC
}

export const PROBLEM_NAMES: Record<string, string> = {
  binary_classification: "이진 분류",
  multiclass_classification: "다중 분류",
  regression: "회귀",
  clustering: "군집",
}
const SPLIT_METHOD_NAMES: Record<string, string> = { random: "무작위 (Random)", time_based: "시간 순 (Time-based)" }

// 모르는 값은 영어를 내지 않고 이름 없음 글을 낸다.
export const ALGORITHM_NAMES: Record<string, string> = {
  catboost: "CatBoost",
  xgboost: "XGBoost",
  lightgbm: "LightGBM",
  random_forest: "랜덤 포레스트",
}

// 학습 방법 이름. 모르는 값은 영어를 내지 않고 이름 없음 글을 낸다.
export const algorithmName = (name: string): string =>
  Object.hasOwn(ALGORITHM_NAMES, name) ? ALGORITHM_NAMES[name] : "이름표 없는 방법"

// 입력 열 · 정답 열의 자료 형식(엔진이 준 dtype). 모르는 것은 영어를 내지 않고 이름 없음 글을 낸다.
const DTYPE_NAMES: Record<string, string> = {
  float: "실수",
  double: "실수",
  int: "정수",
  integer: "정수",
  string: "글자",
  str: "글자",
  object: "글자",
  category: "분류 값",
  bool: "참 · 거짓",
  boolean: "참 · 거짓",
  datetime: "날짜 · 시각",
}
export const dtypeName = (name: string): string => (Object.hasOwn(DTYPE_NAMES, name) ? DTYPE_NAMES[name] : "이름표 없는 형식")

export const problemName = (name: string): string => (Object.hasOwn(PROBLEM_NAMES, name) ? PROBLEM_NAMES[name] : "이름표 없는 종류")
export const splitMethodName = (name: string): string =>
  Object.hasOwn(SPLIT_METHOD_NAMES, name) ? SPLIT_METHOD_NAMES[name] : "이름표 없는 방식"

// 학습 일곱 단계 이름. 단계 띠(stepper)에는 다른 조각이 잇는다.
export const TRAINING_STEP_NAMES = [
  "모델 고르기",
  "데이터 올리기",
  "열 뜻 잇기",
  "데이터 검사",
  "자동 전처리",
  "학습 실행",
  "결과 확인",
] as const
