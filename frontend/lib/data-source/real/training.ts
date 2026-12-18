// 서버 전용. 실제 어댑터의 학습 화면 읽기(training)와 학습 기록(trainRun). RegistryEngine 카탈로그 + DeployEngine(학습 계약 · 쓸 데이터셋 · 지표 · 학습 잡 · 출력 줄 · 보고).
// 이 파일은 브라우저로 가는 코드(lib/deploy-engine/client.ts)를 부르지 않는다 — 서버 읽기는 engineGet 한 곳이다.
// 출처가 없는 칸은 모두 비운다: replay · nextVersions 는 빈 사전, exampleRunId 는 null, 학습 행 수 · 시험 행 수 · 만든 사용자 · 안내 글은 null.
// defaultModelId 는 뒷단 값이 아니라 이 파일이 고른 규칙이다(학습할 수 있는 첫 모델, 없으면 첫 모델).
import type { ReadyDatasetItem, TrainMetric, TrainModelInfo, TrainRunPageData, TrainRunReport, TrainingData, TrainContractView, JobBody, Loaded, Model } from "@/lib/data-source/contract"
import { toDataset, toModel } from "@/lib/registry/catalog-adapter"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import { listCatalogDatasets, listCatalogModels } from "@/lib/registry/catalog"
import type { CatalogModel } from "@/lib/registry/catalog-types"
import { appendOutput, EMPTY_OUTPUT, type OutputBatch, type OutputState } from "@/lib/training/output-lines"
import { datasetIdOf, runSnapshot } from "@/lib/training/run-snapshot"

import { engineGet } from "./engine-get"
import { ok, unavailable } from "./shared"

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const text = (v: unknown): string | null => (typeof v === "string" ? v : null)
const count = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)

/** 한 번에 DeployEngine 을 부르는 수. 모델이 많아도 한꺼번에 몰리지 않게. */
const PARALLEL = 6
/** 한 번 읽을 때 출력 줄을 이어 받는 쪽 수 상한. */
const LOG_PAGES = 5

async function inChunks<T, R>(items: T[], one: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < items.length; i += PARALLEL) out.push(...(await Promise.all(items.slice(i, i + PARALLEL).map(one))))
  return out
}

/** GET /model-versions/{v}/train-contract 본문. 꼴이 맞지 않으면 null. 칸은 응답 그대로(provenance 만 글 아니면 null). */
function contractOf(body: unknown): TrainContractView | null {
  const b = rec(body)
  if (!b || typeof b.ai_model_version_id !== "number" || typeof b.trainable !== "boolean" || !Array.isArray(b.features) || !Array.isArray(b.params)) return null
  return { ...(b as TrainContractView), provenance: text(b.provenance) }
}

/** GET /ai-ready-datasets 의 items. 번호가 없는 줄은 버린다. 꼴이 아니면 null. */
function readyItems(body: unknown): ReadyDatasetItem[] | null {
  const items = rec(body)?.items
  if (!Array.isArray(items)) return null
  return items.flatMap((v) => {
    const r = rec(v)
    if (!r || typeof r.ai_ready_dataset_id !== "number") return []
    return [{
      ...(r as ReadyDatasetItem),
      name: text(r.name),
      version: text(r.version),
      format: text(r.format),
      record_count: count(r.record_count),
      column_count: count(r.column_count),
      size_bytes: count(r.size_bytes) ?? 0,
      created_at: text(r.created_at) ?? "",
    }]
  })
}

/** GET /train-algorithms 의 metrics[문제 종류]. 못 읽으면 빈 목록(합격 문턱 지표를 못 보일 뿐이다). */
function metricsOf(algorithms: unknown, problemType: string | null): TrainMetric[] {
  const list = problemType === null ? null : rec(rec(algorithms)?.metrics)?.[problemType]
  if (!Array.isArray(list)) return []
  return list.flatMap((v) => {
    const r = rec(v)
    return r && typeof r.name === "string" ? [{ name: r.name, higher_is_better: r.higher_is_better === true }] : []
  })
}

/** GET /train-algorithms 의 split_methods. 글이 아닌 줄은 버리고, 못 읽으면 빈 목록(화면이 무작위만 낸다). */
function splitMethodsOf(algorithms: unknown): string[] {
  const list = rec(algorithms)?.split_methods
  return Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : []
}

type Candidate = { catalog: CatalogModel; model: Model; versionId: number }

/** 모델 하나의 학습 정보. 짝 번호가 없거나 학습 계약을 읽지 못하면 null — 그 모델은 목록에서 뺀다. */
async function infoOf(c: Candidate, algorithms: unknown): Promise<TrainModelInfo | null> {
  const composition = c.catalog.pair?.aas_composition_id
  if (typeof composition !== "number") return null
  const [contractReply, readyReply] = await Promise.all([
    engineGet("engine", `/model-versions/${c.versionId}/train-contract`),
    engineGet("engine", `/ai-ready-datasets?ai_model_version_id=${c.versionId}&limit=200`),
  ])
  const contract = contractReply?.status === 200 ? contractOf(contractReply.body) : null
  if (!contract) return null
  const datasets = readyReply?.status === 200 ? (readyItems(readyReply.body) ?? []) : []
  const aasParams = Object.fromEntries((c.catalog.hyperparameters ?? []).map((h) => [h.name, h.value]))
  return { contract, aasCompositionId: composition, datasets, metrics: metricsOf(algorithms, contract.problem_type), splitMethods: splitMethodsOf(algorithms), aasParams }
}

/**
 * 학습 화면. 모델 목록 · 데이터셋 목록(RegistryEngine)과, 모델마다 학습 계약 · 쓸 데이터셋(DeployEngine).
 * 학습 계약을 읽지 못한 모델은 목록에서 뺀다(없는 정보를 지어내지 않는다). 읽을 수 있는 모델이 하나도 없으면 아직 없음.
 */
export async function realTraining(): Promise<Loaded<TrainingData>> {
  const [models, datasets, algorithmsReply] = await Promise.all([listCatalogModels(), listCatalogDatasets(), engineGet("engine", "/train-algorithms")])
  if (models.kind !== "ok" || datasets.kind !== "ok") return unavailable()
  const algorithms = algorithmsReply?.status === 200 ? algorithmsReply.body : null

  const candidates = models.data.flatMap((catalog) => {
    const model = toModel(catalog)
    const versionId = catalogModelVersion(model.id)
    return versionId === null ? [] : [{ catalog, model, versionId }]
  })
  const infos = await inChunks(candidates, (c) => infoOf(c, algorithms))
  const shown: Model[] = []
  const info: Record<string, TrainModelInfo> = {}
  candidates.forEach((c, i) => {
    const one = infos[i]
    if (!one) return
    shown.push(c.model)
    info[c.model.id] = one
  })
  if (shown.length === 0) return unavailable()

  const defaultModelId = (shown.find((m) => info[m.id].contract.trainable) ?? shown[0]).id
  return ok({ models: shown, datasets: datasets.data.map(toDataset), defaultModelId, info, replay: {}, nextVersions: {}, exampleRunId: null })
}

/** 줄 한 쪽 → 이어 붙일 묶음. 꼴이 틀린 줄은 버리고, 빠진 칸은 「없음」 으로 읽는다. */
function batchOf(body: Record<string, unknown>): OutputBatch {
  const lines = (body.lines as unknown[]).flatMap((v) => {
    const r = rec(v)
    return r && typeof r.seq === "number" && typeof r.text === "string" ? [{ seq: r.seq, at: text(r.at) ?? "", attempt: count(r.attempt) ?? 0, origin: text(r.origin) ?? "", text: r.text }] : []
  })
  return { lines, truncated: body.truncated === true, dropped_lines: count(body.dropped_lines) ?? 0, scope: text(body.scope) ?? undefined, expired: body.expired === true }
}

/** GET /train-runs/{id}/logs 를 이어 받는다. 못 읽으면 지금까지 받은 것만. 한 번에 LOG_PAGES 쪽까지. */
async function readLogs(jobId: number): Promise<OutputState | null> {
  let out: OutputState = EMPTY_OUTPUT
  let after = 0
  for (let page = 0; page < LOG_PAGES; page++) {
    const r = await engineGet("engine", `/train-runs/${jobId}/logs?after=${after}&limit=2000`)
    const body = rec(r?.body)
    if (r?.status !== 200 || !body || !Array.isArray(body.lines)) return page === 0 ? null : out
    out = appendOutput(out, batchOf(body))
    if (body.more !== true || typeof body.next_after !== "number" || body.next_after <= after) break
    after = body.next_after
  }
  return out
}

/** 학습에 쓴 데이터셋의 이름. 첫 쪽에서 못 찾거나 못 읽으면 null. */
async function datasetNameOf(report: TrainRunReport | null): Promise<string | null> {
  const id = datasetIdOf(report)
  if (id === null) return null
  const r = await engineGet("engine", "/ai-ready-datasets?limit=200")
  return r?.status === 200 ? (readyItems(r.body)?.find((d) => d.ai_ready_dataset_id === id)?.name ?? null) : null
}

/** 학습 기록 /training/runs/N. 꼴이 아닌 번호와 엔진에 없는 번호(404)는 data 가 null 인 ok, 엔진을 읽지 못하면 아직 없음. */
export async function realTrainRun(id: string): Promise<Loaded<TrainRunPageData | null>> {
  if (!/^[1-9]\d*$/.test(id)) return ok(null)
  const jobId = Number(id)
  const job = await engineGet("engine", `/train-runs/${jobId}`)
  if (job?.status === 404) return ok(null)
  const body = rec(job?.body)
  if (job?.status !== 200 || !body || typeof body.job_id !== "number" || typeof body.status !== "string") return unavailable()

  const [out, reportReply] = await Promise.all([readLogs(jobId), engineGet("engine", `/train-runs/${jobId}/report`)])
  const reportBody = rec(reportReply?.body)
  const report = reportReply?.status === 200 && reportBody && rec(reportBody.run) && rec(reportBody.recipe) ? (reportBody as unknown as TrainRunReport) : null
  return ok({ snapshot: runSnapshot({ job: body as unknown as JobBody, out, report, datasetName: await datasetNameOf(report) }) })
}
