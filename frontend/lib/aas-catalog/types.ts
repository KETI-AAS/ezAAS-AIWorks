// AAS 카탈로그 화면의 재료 — 순수 타입. 서버 · 브라우저 어디서나 불러온다.
//
// 기준은 「모델 AAS」 하나다. 모델 AAS 아래에
//   · RegistryEngine 이 가진 학습 조합(그 AAS 로 묶인 모델 · 데이터셋)과 모델 버전
//   · DatasetEngine 이 ai-ready 버킷에 올린 데이터셋 AAS(그 모델 AAS 를 가리키는 aas.json)
// 가 달린다. 두 서비스는 같은 모델 AAS 식별자(학습 조합의 aas_identifier = 데이터셋 AAS 의 model_aas_id)로 이어진다.

/** DatasetEngine GET /catalog/datasets 한 줄(ai-ready 버킷의 aas.json 요약). */
export type DatasetAasSummary = {
  datasetId: string
  aasId: string
  name: string
  description: string | null
  modelAasId: string | null
  /** 플랫폼 모델 번호(reg-N). N 은 RegistryEngine 모델 버전 번호다. */
  platformModelId: string | null
  recordCount: number | null
  inputFeatures: string[]
  targetVariable: string | null
  createdAt: string | null
  dataUri: string | null
  sourceUri: string | null
  standardUri: string | null
  specId: string | null
  specVersion: string | null
  aasUri: string | null
}

export type HubModelVersion = {
  versionId: number
  version: string
  createdAt: string | null
}

/** 학습으로 생긴 버전 한 줄: 어느 학습 실행이 어느 바탕 버전에서 만들었나. */
export type HubTrainedVersion = {
  versionId: number
  trainRunId: number
  baseVersionId: number | null
}

export type HubModel = {
  aiModelId: number
  name: string
  firstVersionId: number
  versions: HubModelVersion[]
  trained: HubTrainedVersion[]
}

export type HubPair = {
  compositionId: number
  aiModelId: number
  modelName: string
  aiDatasetId: number
  datasetName: string
}

export type HubDataset = {
  aiDatasetId: number
  name: string
  productAasId: string | null
}

/** 모델 AAS 하나와 그 아래 달린 것들. aasId 가 빈 글이면 「모델 AAS 로 묶이지 않은 것」 묶음이다. */
export type AasHub = {
  aasId: string
  /** 사람이 읽는 이름(식별자에서 뽑은 것). 예: EtchOptimizationAAS */
  label: string
  /** 식별자에서 뽑은 버전. 예: 1.0 */
  versionLabel: string | null
  models: HubModel[]
  pairs: HubPair[]
  registeredDatasets: HubDataset[]
  datasetAas: DatasetAasSummary[]
}

/** 열 하나의 뜻(데이터셋 AAS 의 DataSchema). 관계 보기의 「열 의미」 점에 쓴다. */
export type DatasetColumnConcept = {
  column: string
  concept: string
  role: string | null
  semanticId: string | null
}

/** 읽은 곳마다의 상태. off = 그 서비스 주소가 설정되지 않음. */
export type SourceState = { kind: "ok" } | { kind: "off" } | { kind: "error"; message: string }

export type AasCatalog = {
  hubs: AasHub[]
  sources: { registry: SourceState; dataset: SourceState }
  /** 데이터셋 AAS 번호 → 열 의미. 관계 보기에서만 채운다. */
  conceptsByDataset?: Record<string, DatasetColumnConcept[]>
}
