// 보내기 한 번의 선택. 파일 입력이면 이미 올린 저장 객체 번호로 predict-file, 아니면 줄로 predict.
// 503 뒤 다시 보낼 때도 같은 인자(같은 번호, 같은 키)로 부른다. 다시 올리지 않는다.
import type { DeployEngineResult, PredictAccepted, PredictResponse } from "@/lib/deploy-engine/client"

export type SendDeps = {
  predict: (versionId: number, compositionId: number, rows: Record<string, unknown>[], key?: string) => Promise<DeployEngineResult<PredictResponse | PredictAccepted>>
  predictFile: (versionId: number, compositionId: number, storageObjectId: number, key?: string) => Promise<DeployEngineResult<PredictResponse | PredictAccepted>>
}

export type SendArgs = {
  versionId: number
  compositionId: number
  storageObjectId: number | null
  rows: Record<string, unknown>[]
  key: string
}

export function sendOnce(deps: SendDeps, a: SendArgs) {
  return a.storageObjectId !== null
    ? deps.predictFile(a.versionId, a.compositionId, a.storageObjectId, a.key)
    : deps.predict(a.versionId, a.compositionId, a.rows, a.key)
}
