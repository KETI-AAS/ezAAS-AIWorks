// 등록 때 올린 데이터셋 파일이 「학습 데이터셋」 으로 이어졌는지(등록 응답 · 등록 행의 training_dataset) 한 줄 글. 순수 모듈.
// 등록 결과 화면과 학습 화면(데이터셋이 비었을 때의 까닭)이 같은 글을 쓴다 — 두 곳이 따로 문장을 만들지 않는다.
// 서비스가 주는 까닭 낱말(summary_missing 등)은 화면에 그대로 내지 않고 아래 표를 거친다. 모르는 꼴 · 모르는 낱말은 일반 문장으로 둔다.

export type TrainingDatasetInfo =
  | { state: "linked"; ai_ready_dataset_id?: number }
  | { state: "column_mismatch"; missing: string[]; extra: string[] }
  | { state: "not_linked"; reason: string }
  | { state: "link_failed" }

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && s !== "") : [])

/** 응답의 training_dataset 값을 읽는다. null · 없음 · 모르는 꼴 · 깨진 값은 null(= 줄 없음). 행 전체를 거절하지 않는다. */
export function parseTrainingDataset(v: unknown): TrainingDatasetInfo | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null
  const r = v as Record<string, unknown>
  switch (r.state) {
    case "linked":
      return isNum(r.ai_ready_dataset_id) ? { state: "linked", ai_ready_dataset_id: r.ai_ready_dataset_id } : { state: "linked" }
    case "column_mismatch":
      return { state: "column_mismatch", missing: strings(r.missing), extra: strings(r.extra) }
    case "not_linked":
      return { state: "not_linked", reason: typeof r.reason === "string" ? r.reason : "" }
    case "link_failed":
      return { state: "link_failed" }
    default:
      return null
  }
}

const NOT_LINKED = "학습 데이터셋으로 잇지 않았습니다."

// 서비스의 까닭 낱말 → 「~해」 로 끝나는 우리말 조각(뒤에 NOT_LINKED 가 이어진다). 모르는 낱말(not_wired · decide_failed 포함)은 조각 없이 일반 문장.
export const NOT_LINKED_REASON_TEXT: Record<string, string> = {
  summary_missing: "데이터셋 파일의 열을 읽지 못해",
  not_csv: "CSV 파일이 아니라",
  columns_unread: "열이 너무 많거나 이름이 길어 다 읽지 못해",
  features_unknown: "모델 기준 입력에서 입력 열을 읽지 못해",
  target_unknown: "타깃 열이 정해지지 않아",
  target_is_feature: "타깃 열이 입력 열과 겹쳐",
  duplicate_column: "데이터셋 파일 머리줄에 같은 열 이름이 두 번 있어",
}

const MAX_NAMES = 8

function mismatchNames(missing: string[], extra: string[]): string {
  const all = [...missing.map((n) => `${n}(데이터셋에 없음)`), ...extra.map((n) => `${n}(모델에 없음)`)]
  const shown = all.slice(0, MAX_NAMES).join(" · ")
  return all.length > MAX_NAMES ? `${shown} 외 ${all.length - MAX_NAMES}개` : shown
}

/** 한 줄 글. 줄이 없어야 하면(null · linked 아님이 아니라 값 자체가 없음) null. versionId 는 「관리자에게 알릴 번호」 에 쓴다. */
export function trainingDatasetLine(info: TrainingDatasetInfo | null, versionId: number): string | null {
  if (info === null) return null
  switch (info.state) {
    case "linked":
      return "학습 데이터셋으로 이어짐 — 학습 화면의 데이터셋 칸에서 이 데이터셋을 고를 수 있습니다."
    case "column_mismatch": {
      const names = mismatchNames(info.missing, info.extra)
      return `데이터셋 열이 모델 입력 · 타깃과 다릅니다${names ? ` — 다른 칸: ${names}` : ""}. ${NOT_LINKED}`
    }
    case "not_linked": {
      const part = Object.hasOwn(NOT_LINKED_REASON_TEXT, info.reason) ? NOT_LINKED_REASON_TEXT[info.reason] : null
      return part ? `${part} ${NOT_LINKED}` : NOT_LINKED
    }
    case "link_failed":
      return `학습 데이터셋으로 잇지 못했습니다 — 등록은 끝났습니다. 관리자에게 이 모델 버전 번호(${versionId})를 알려 주세요.`
  }
}

/** 모델 상세의 까닭 줄 — 이어지지 않은 등록만, 등록한 버전을 보고 있을 때만(학습이 만든 뒤 버전의 일이 아니다). 열 이름은 읽기 길이 싣지 않는다. */
export function detailTrainingLine(info: TrainingDatasetInfo | null | undefined, registeredVersionId: number, selectedVersionId: number | undefined): string | null {
  if (!info || info.state === "linked" || (selectedVersionId ?? registeredVersionId) !== registeredVersionId) return null
  return trainingDatasetLine(info, registeredVersionId)
}
