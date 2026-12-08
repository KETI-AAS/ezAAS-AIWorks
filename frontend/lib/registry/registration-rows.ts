// 순수 함수. 등록 행 → 화면 줄. 견본 형(Model · AssetPair · Dataset)에 맞추지 않는다 — 견본 칸(성능 · 썸네일)은 지어내지 않는다.
import { datasetNameText } from "./dataset-name"
import { deployHref } from "./model-links"
import type { RegistrationRow } from "./registrations"

export type UploadedModelLine = {
  versionId: number
  name: string
  task: string | null
  aasIdentifier: string | null
  aasVersion: string | null
  datasetName: string
  datasetCurrentVersion: string | null
  datasetUndecided: boolean
  deployHref: string
}
export type PairLine = { pairNo: number; modelName: string; datasetName: string; datasetUndecided: boolean }
export type DatasetLine = {
  datasetId: number
  name: string
  productAasIdentifier: string | null
  currentVersion: string | null
  undecided: boolean
  usedByVersions: number
}

export function toModelLines(rows: RegistrationRow[]): UploadedModelLine[] {
  return rows.map((r) => ({
    versionId: r.ai_model_version_id,
    name: r.name,
    task: r.task_type,
    aasIdentifier: r.aas_identifier,
    aasVersion: r.aas_version_label,
    datasetName: datasetNameText(r.dataset.name),
    datasetCurrentVersion: r.dataset.current_version,
    datasetUndecided: r.dataset.undecided,
    deployHref: deployHref(r.ai_model_version_id),
  }))
}

// 한 판 = 한 짝. 짝 번호는 등록 서비스가 준 실제 짝 번호(aas_composition_id).
export function toPairLines(rows: RegistrationRow[]): PairLine[] {
  return rows.map((r) => ({
    pairNo: r.aas_composition_id,
    modelName: r.name,
    datasetName: datasetNameText(r.dataset.name),
    datasetUndecided: r.dataset.undecided,
  }))
}

export function toDatasetLines(rows: RegistrationRow[]): DatasetLine[] {
  const by = new Map<number, DatasetLine>()
  for (const r of rows) {
    const d = r.dataset
    const hit = by.get(d.ai_dataset_id)
    if (hit) {
      hit.usedByVersions += 1
      continue
    }
    by.set(d.ai_dataset_id, {
      datasetId: d.ai_dataset_id,
      name: datasetNameText(d.name),
      productAasIdentifier: d.product_aas_identifier,
      currentVersion: d.current_version,
      undecided: d.undecided,
      usedByVersions: 1,
    })
  }
  return [...by.values()]
}
