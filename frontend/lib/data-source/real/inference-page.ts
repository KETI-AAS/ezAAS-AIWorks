// 서버 전용. 실제 어댑터의 추론 화면(inference) — 모델 상세(RegistryEngine) + 입력 명세 · 판 상태(DeployEngine).
// 표 모델만 실행 재료(table)를 싣는다. 보여 줄 견본 값(demo) · 저장해 둔 답(replay) · 기준 입력 · 단계 이름은 출처가 없어 null 이다.
// 꼴이 아닌 번호와 서비스에 없는 번호(404)는 data 가 null 인 ok, 서비스를 읽지 못하면 아직 없음.
// 이 파일은 브라우저로 가는 코드(lib/deploy-engine/client.ts)를 부르지 않는다 — 서버 읽기는 engineGet 한 곳이다.
import type { Dataset, EngineRuntime, InferenceEntry, InferencePageData, InferenceTable, InputContractView, Loaded, Model } from "@/lib/data-source/contract"
import { datasetFromPairLine, modelAtVersion, toDataset, toModel } from "@/lib/registry/catalog-adapter"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import { runtimeOfReply } from "@/lib/registry/engine-runtime"
import { getCatalogDataset, getCatalogModel, listCatalogModels } from "@/lib/registry/catalog"

import { engineGet } from "./engine-get"
import { inferenceEntryOf, NOT_READY_REASON } from "./inference"
import { ok, unavailable } from "./shared"

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

/** 출처가 모르는 칸은 모두 null · false — 지어내지 않는다. */
const NO_EXTRA: InferenceTable["extra"] = {
  baseline: null,
  answerCheck: false,
  expectedReadySeconds: null,
  stages: null,
  sampleCsv: null,
  note: null,
}

/** GET /model-versions/{v}/input-contract 의 본문. 번호와 준비 여부가 맞는 꼴이 아니면 null. 칸은 응답 그대로. */
async function readSpec(versionId: number): Promise<InputContractView | null> {
  const r = await engineGet("engine", `/model-versions/${versionId}/input-contract`)
  const body = rec(r?.body)
  if (r?.status !== 200 || !body || typeof body.ai_model_version_id !== "number" || typeof body.prepared !== "boolean") return null
  return { ...(body as InputContractView), provenance: typeof body.provenance === "string" ? body.provenance : null }
}

/** GET /model-versions/{v} 한 번에서 판정 상태(readiness.state)와 실행 환경(runtime, 0343)을 꺼낸다. 못 읽거나 칸이 없으면 각각 null. */
async function readVersion(versionId: number): Promise<{ readiness: string | null; runtime: EngineRuntime | null }> {
  const r = await engineGet("engine", `/model-versions/${versionId}`)
  const state = rec(rec(r?.body)?.readiness)?.state
  return { readiness: r?.status === 200 && typeof state === "string" ? state : null, runtime: runtimeOfReply(r) }
}

/**
 * 추론 가능 판정. 입력 명세가 준비됐어도 판 상태(readiness)가 ready 가 아니면 엔진이 추론을 받지 않는다 — 그 까닭을 그대로 알린다.
 * 명세를 못 읽었거나 준비 전이면 inferenceEntryOf 의 판정(까닭 포함)을 따른다.
 */
async function entryFor(versionId: number, prepared: boolean, readiness: string | null): Promise<InferenceEntry> {
  const entry = await inferenceEntryOf(versionId)
  if (entry.state !== "ready" || !prepared) return entry
  if (readiness !== null && readiness !== "ready") return { state: "no_contract", missing: 1, source: "engine", detail: NOT_READY_REASON }
  return entry
}

export async function realInference(id: string): Promise<Loaded<InferencePageData | null>> {
  const versionId = catalogModelVersion(id)
  if (versionId === null) return ok(null)
  const r = await getCatalogModel(versionId)
  if (r.kind === "not_found") return ok(null)
  if (r.kind !== "ok") return unavailable()
  const d = r.data
  const { model } = modelAtVersion(d, versionId)

  let dataset: Dataset | null = null
  if (d.dataset) {
    const ds = await getCatalogDataset(d.dataset.ai_dataset_id)
    if (ds.kind === "ok") dataset = toDataset(ds.data)
    else {
      const line = d.pairs.find((p) => p.ai_dataset_id === d.dataset?.ai_dataset_id)
      if (line) dataset = toDataset(datasetFromPairLine(line))
    }
  }

  const [spec, list, version] = await Promise.all([readSpec(versionId), listCatalogModels(), readVersion(versionId)])
  const entry = await entryFor(versionId, spec?.prepared === true, version.readiness)
  const table: InferenceTable | null =
    spec && spec.prepared && spec.modality === "tabular"
      ? { spec, extra: NO_EXTRA, replay: null, compositionId: d.pair?.aas_composition_id ?? null }
      : null

  // 「다른 AI로 바꾸기」 목록. 지금 보는 모델은 반드시 들어 있어야 한다(고른 칸이 비지 않게).
  const listed: Model[] = list.kind === "ok" ? list.data.map(toModel) : []
  const models = listed.some((m) => m.id === model.id) ? listed : [model, ...listed]
  return ok({ model, dataset, models, entry, detailHref: `/models/${model.id}`, demo: null, table, runtime: version.runtime })
}
