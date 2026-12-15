// RegistryEngine 목록과 DatasetEngine 카탈로그를 「모델 AAS」 기준으로 묶는다 — 순수 함수.
// 잇는 열쇠: 학습 조합의 aas_identifier = 데이터셋 AAS 의 model_aas_id (둘 다 모델 AAS 식별자).
import type { CatalogDataset, CatalogModel, CatalogModelVersion, CatalogPairLine } from "@/lib/registry/catalog-types"
import type { TrainLineageRow } from "@/lib/registry/train-lineage"

import type { AasHub, DatasetAasSummary, HubModel } from "./types"

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null)
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null)

/** 묶이지 않은 것들을 모으는 묶음의 열쇠. */
export const UNLINKED_HUB = ""

/** 모델 AAS 식별자에서 사람이 읽는 이름 · 버전을 뽑는다. 예: https://…/aas/EtchOptimizationAAS/1/0 → EtchOptimizationAAS · 1.0 */
export function aasLabel(id: string): {
  label: string
  version: string | null
} {
  if (!id) return { label: "모델 AAS 로 묶이지 않음", version: null }
  const m = id.match(/\/aas\/([^/]+)(?:\/(\d+)\/(\d+))?\/?$/)
  if (m)
    return {
      label: decodeURIComponent(m[1]),
      version: m[2] && m[3] ? `${m[2]}.${m[3]}` : null,
    }
  const parts = id.split(/[/:#]/).filter(Boolean)
  return { label: parts[parts.length - 1] ?? id, version: null }
}

/** 「reg-N」 → N. 꼴이 다르면 null. */
export function platformVersionId(platformModelId: string | null): number | null {
  const m = platformModelId?.match(/^reg-(\d+)$/)
  return m ? Number(m[1]) : null
}

/** DatasetEngine GET /catalog/datasets 의 한 줄을 읽는다. 번호가 없는 줄은 버린다. */
export function parseDatasetAasSummary(v: unknown): DatasetAasSummary | null {
  const r = rec(v)
  const datasetId = str(r?.dataset_id)
  if (!r || !datasetId) return null
  const count = Number(r.record_count)
  return {
    datasetId,
    aasId: str(r.aas_id) ?? `urn:ezaas:dataset:${datasetId}`,
    name: str(r.name) ?? datasetId,
    description: str(r.description),
    modelAasId: str(r.model_aas_id),
    platformModelId: str(r.platform_model_id) ?? str(r.model_slug),
    recordCount: r.record_count === null || r.record_count === undefined || !Number.isFinite(count) ? null : count,
    inputFeatures: (str(r.input_features) ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    targetVariable: str(r.target_variable),
    createdAt: str(r.created_at),
    dataUri: str(r.data_uri),
    sourceUri: str(r.source_uri),
    standardUri: str(r.standard_uri),
    specId: str(r.spec_id),
    specVersion: str(r.spec_version),
    aasUri: str(r.aas_uri),
  }
}

export type GroupInput = {
  models: {
    model: CatalogModel
    versions?: CatalogModelVersion[]
    lineage?: TrainLineageRow[]
  }[]
  pairs: CatalogPairLine[]
  datasets: CatalogDataset[]
  datasetAas: DatasetAasSummary[]
}

export function groupByModelAas(input: GroupInput): AasHub[] {
  const hubs = new Map<string, AasHub>()
  const hub = (aasId: string): AasHub => {
    let h = hubs.get(aasId)
    if (!h) {
      const { label, version } = aasLabel(aasId)
      h = {
        aasId,
        label,
        versionLabel: version,
        models: [],
        pairs: [],
        registeredDatasets: [],
        datasetAas: [],
      }
      hubs.set(aasId, h)
    }
    return h
  }

  const modelById = new Map(input.models.map((m) => [m.model.ai_model_id, m]))
  const datasetById = new Map(input.datasets.map((d) => [d.ai_dataset_id, d]))
  const placedModels = new Set<string>()
  const placedDatasets = new Set<string>()

  const toHubModel = (m: GroupInput["models"][number]): HubModel => {
    const versions =
      m.versions && m.versions.length > 0
        ? m.versions.map((v) => ({
            versionId: v.ai_model_version_id,
            version: v.version,
            createdAt: v.created_at,
          }))
        : m.model.latest_version
          ? [
              {
                versionId: m.model.latest_version.ai_model_version_id,
                version: m.model.latest_version.version,
                createdAt: m.model.latest_version.created_at,
              },
            ]
          : []
    return {
      aiModelId: m.model.ai_model_id,
      name: m.model.name,
      firstVersionId: m.model.first_version_id,
      versions,
      trained: (m.lineage ?? []).map((l) => ({
        versionId: l.versionId,
        trainRunId: l.trainRunId,
        baseVersionId: l.base?.versionId ?? null,
      })),
    }
  }

  for (const p of input.pairs) {
    const h = hub(p.aas_identifier ?? UNLINKED_HUB)
    h.pairs.push({
      compositionId: p.aas_composition_id,
      aiModelId: p.ai_model_id,
      modelName: p.model_name,
      aiDatasetId: p.ai_dataset_id,
      datasetName: p.dataset_name,
    })
    const m = modelById.get(p.ai_model_id)
    const mk = `${h.aasId}|${p.ai_model_id}`
    if (m && !placedModels.has(mk)) {
      h.models.push(toHubModel(m))
      placedModels.add(mk)
    }
    const d = datasetById.get(p.ai_dataset_id)
    const dk = `${h.aasId}|${p.ai_dataset_id}`
    if (!placedDatasets.has(dk)) {
      h.registeredDatasets.push({
        aiDatasetId: p.ai_dataset_id,
        name: d?.name ?? p.dataset_name,
        productAasId: d?.product_aas_identifier ?? null,
      })
      placedDatasets.add(dk)
    }
  }

  // 학습 조합이 없는 모델은 「묶이지 않음」 으로
  const pairedModelIds = new Set(input.pairs.map((p) => p.ai_model_id))
  for (const m of input.models) {
    if (!pairedModelIds.has(m.model.ai_model_id)) hub(UNLINKED_HUB).models.push(toHubModel(m))
  }

  for (const d of input.datasetAas) hub(d.modelAasId ?? UNLINKED_HUB).datasetAas.push(d)

  for (const h of hubs.values()) {
    h.datasetAas.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
  }

  return [...hubs.values()].sort((a, b) => {
    if (a.aasId === UNLINKED_HUB) return 1
    if (b.aasId === UNLINKED_HUB) return -1
    return a.label.localeCompare(b.label)
  })
}
