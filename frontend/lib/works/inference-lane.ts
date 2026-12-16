/**
 * 추론 화면의 갈래. 입력 계약의 입력 종류(modality)가 있으면 그것이 정하고, 없으면 모델의 데이터 종류가 정한다.
 * 모르는 종류는 사진으로 보내지 않는다.
 */
export type InferenceLane = "timeseries" | "image" | "table" | "unsupported"

const BY_MODALITY: Record<string, InferenceLane> = { tabular: "table", image: "image" }
const BY_DATA_TYPE: Record<string, InferenceLane> = { 시계열: "timeseries", "정형 데이터": "table", 이미지: "image" }

export function laneOf(dataType: string, modality: string | null | undefined): InferenceLane {
  if (modality) return Object.hasOwn(BY_MODALITY, modality) ? BY_MODALITY[modality] : "unsupported"
  return Object.hasOwn(BY_DATA_TYPE, dataType) ? BY_DATA_TYPE[dataType] : "unsupported"
}
