/** 학습 설정 칸 옆 ⓘ 에 뜨는 용어 풀이. 글 꼴(Term)은 등록 화면 용어집과 같고, 칸 이름 열쇠만 학습 화면 것이다. 순수 함수. */
import type { Term } from "@/lib/register/glossary"

const EPOCH = "신경망의 epoch(데이터 전체를 한 바퀴 도는 단위)와는 달라요."

export const TRAIN_GLOSSARY = {
  iterations: { term: "반복 횟수 (Iterations)", body: `부스팅 반복 횟수예요. 한 번에 트리를 하나씩 더해요. ${EPOCH}` },
  n_estimators: { term: "트리 개수 (Estimators)", body: `부스팅 반복 횟수예요. 한 번에 트리를 하나씩 더해요. ${EPOCH}` },
  n_estimators_forest: { term: "트리 개수 (Estimators)", body: `만들 트리의 개수예요. 랜덤 포레스트는 트리를 서로 따로 만들어 답을 모아요. ${EPOCH}` },
  depth: { term: "트리 깊이 (Depth)", body: "트리 한 그루가 위에서 아래로 내려갈 수 있는 최대 단계 수예요. 깊을수록 복잡한 규칙을 배우지만 학습 데이터에만 잘 맞기 쉬워요." },
  max_depth: { term: "트리 깊이 (Max depth)", body: "트리 한 그루가 위에서 아래로 내려갈 수 있는 최대 단계 수예요. 깊을수록 복잡한 규칙을 배우지만 학습 데이터에만 잘 맞기 쉬워요." },
  learning_rate: { term: "학습률 (Learning rate)", body: "트리를 하나 더할 때마다 예측을 얼마나 크게 고칠지 정하는 값이에요. 작으면 조금씩 안정적으로 배우지만 트리가 더 많이 필요해요." },
  l2_leaf_reg: { term: "L2 정규화 (L2 leaf regularization)", body: "CatBoost 가 잎(트리의 맨 끝 칸) 값이 너무 커지지 않게 누르는 세기예요. 크면 학습 데이터에만 맞는 것을 막지만, 너무 크면 덜 배워요." },
  num_leaves: { term: "잎 개수 (Num leaves)", body: "LightGBM 이 트리 한 그루에 만들 수 있는 잎(트리의 맨 끝 칸)의 최대 개수예요. 클수록 복잡한 규칙을 배우지만 학습 데이터에만 맞기 쉬워요." },
  min_child_samples: { term: "잎의 최소 행 수 (Min child samples)", body: "LightGBM 에서 잎 하나가 가져야 하는 최소 데이터 행 수예요. 클수록 잘게 쪼개지지 않아 학습 데이터에만 맞는 것을 줄여요." },
  subsample: { term: "행 샘플링 비율 (Subsample)", body: "트리를 만들 때마다 학습 데이터에서 무작위로 골라 쓰는 행의 비율이에요. 1 이면 전부 써요. 줄이면 학습 데이터에만 맞는 것을 줄이지만 트리 하나가 덜 배워요." },
  min_samples_leaf: { term: "잎의 최소 행 수 (Min samples leaf)", body: "랜덤 포레스트에서 잎 하나에 남아야 하는 최소 데이터 행 수예요. 클수록 잘게 쪼개지지 않아 학습 데이터에만 맞는 것을 줄여요." },
  splitMethod: { term: "나누는 방식 (Split method)", body: "데이터를 학습 · 검증 · 평가로 나누는 방법이에요. 무작위는 행을 섞어 나누고, 시간 순서는 시간 열의 순서를 지켜 나눠서 나중 값이 학습에 섞이지 않게 해요." },
  timeColumn: { term: "시간 열 (Time column)", body: "시간 순서로 나눌 때 순서의 기준이 되는 열이에요. 데이터에서 날짜나 시각이 적힌 열의 이름을 써요." },
} as const satisfies Record<string, Term>

export type TrainTermKey = keyof typeof TRAIN_GLOSSARY

const PARAM_TIPS: readonly TrainTermKey[] = ["iterations", "depth", "max_depth", "learning_rate", "l2_leaf_reg", "num_leaves", "min_child_samples", "subsample", "min_samples_leaf"]

/** 알고리즘 · 설정 이름에 맞는 풀이 열쇠. 풀이가 없는 설정이면 null. */
export function paramTipKey(algorithm: string, name: string): TrainTermKey | null {
  if (name === "n_estimators") return algorithm === "random_forest" ? "n_estimators_forest" : "n_estimators"
  return PARAM_TIPS.find((k) => k === name) ?? null
}
