// 마이페이지 「내 학습 이력」 — 엔진 작업 목록(GET /jobs)에서 내 학습 줄만 골라 화면 줄로 만든다. 순수 모듈(부르는 일은 넘겨받는다).
// 거름은 이 길에서만 늘 켠다. 관리 화면의 ENFORCE_ACTOR_FILTER 는 건드리지 않는다.
import type { JobBody, JobListItem } from "@/lib/deploy-engine/client"
import { jobsQueryFor } from "@/lib/jobs/actor-filter"
import { statusOfEngine } from "@/lib/jobs/engine-jobs"
import { modelHref } from "@/lib/registry/model-links"
import { statusText } from "@/lib/training/run-view"

export const PAGE_SIZE = 20
const MAX_PAGE_SIZE = 50
/** 한 번에 엔진의 학습 보고를 읽는 수. */
const PARALLEL = 6
const NONE = "—"
/** 한 번에 읽는 데이터셋 이름 수. 새것(번호 큰 것)부터 온다. */
const DATASET_LIMIT = 200

export type MyTrainRow = {
  jobId: number
  /** 화면 상태 종류. null = 모르는 상태. */
  status: ReturnType<typeof statusOfEngine>
  statusLabel: string
  createdAt: string | null
  finishedAt: string | null
  /** 학습의 출발점(바탕) 모델 — 만든 모델이 아니다. */
  baseName: string
  datasetName: string
  /** null = 만든 모델 없음 · unread = 학습 보고를 못 읽어 모름. */
  produced: { label: string; href: string } | "unread" | null
}
export type MyTrainPage = { items: MyTrainRow[]; next_before: string | null }

export type MyTrainResult =
  | { ok: true; page: MyTrainPage }
  | { ok: false; status: number; code: string; message: string; retryable: boolean }

/** 엔진 읽기 하나. 닿지 못하면 null. */
export type EngineRead = (path: string) => Promise<{ status: number; body: unknown } | null>

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const isId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0
const textOrNull = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null)

/** 행위자 값이 양의 정수가 아니면 null — 그때는 엔진을 부르지 않는다(거르지 않은 목록이 나가지 않게). */
export function actorIdOf(actor: string | undefined): number | null {
  if (!actor || !/^[1-9]\d*$/.test(actor)) return null
  const n = Number(actor)
  return Number.isSafeInteger(n) ? n : null
}

/** 브라우저 질의에서는 before 와 limit 만 옮긴다. kind 와 user_id 는 서버가 정한다. */
export function myJobsQuery(search: string, actorId: number): string {
  const from = new URLSearchParams(search)
  const asked = from.get("limit") ?? ""
  const limit = /^[1-9]\d*$/.test(asked) ? Math.min(Number(asked), MAX_PAGE_SIZE) : PAGE_SIZE
  const q = new URLSearchParams({ kind: "train", limit: String(limit) })
  const before = from.get("before")
  if (before) q.set("before", before)
  return jobsQueryFor(`?${q.toString()}`, String(actorId), true)
}

type Extra = { datasetId: number | null; producedId: number | null }

/** 학습 보고에서 데이터셋 번호와 만든 모델 버전 번호만 읽는다. 보고를 못 읽으면 null(칸이 빈 것과 다르다). */
async function extraOf(read: EngineRead, jobId: number): Promise<Extra | null> {
  try {
    const r = await read(`/train-runs/${jobId}/report`)
    const body = r?.status === 200 ? rec(r.body) : null
    if (!body) return null
    const datasetId = rec(body.run)?.ai_ready_dataset_id
    const producedId = rec(body.result)?.produced_model_version_id
    return { datasetId: isId(datasetId) ? datasetId : null, producedId: isId(producedId) ? producedId : null }
  } catch {
    return null
  }
}

type Datasets = { names: Map<number, string | null>; /** 이 번호보다 작으면 목록 밖(더 오래된 것). 목록이 전부면 0. */ from: number }

/** 데이터셋 번호 → 이름. 한 쪽에 한 번만 읽는다. 못 읽으면 null. */
async function readDatasets(read: EngineRead): Promise<Datasets | null> {
  const r = await read(`/ai-ready-datasets?limit=${DATASET_LIMIT}`).catch(() => null)
  const body = r?.status === 200 ? rec(r.body) : null
  if (!body || !Array.isArray(body.items)) return null
  const names = new Map<number, string | null>()
  for (const v of body.items) {
    const d = rec(v)
    if (d && isId(d.ai_ready_dataset_id)) names.set(d.ai_ready_dataset_id, textOrNull(d.name))
  }
  return { names, from: isId(body.next_before) && names.size ? Math.min(...names.keys()) : 0 }
}

/** 데이터 칸의 글. 못 읽음 · 목록에서 빠짐(지움 · 파일 정리) · 목록 밖을 서로 다르게 말한다. */
function datasetText(extra: Extra | null, datasets: Datasets | null): string {
  if (!extra) return "못 읽음"
  const id = extra.datasetId
  if (id === null) return NONE
  if (!datasets) return `데이터셋 ${id} (이름을 못 읽음)`
  if (datasets.names.has(id)) return datasets.names.get(id) ?? `데이터셋 ${id}`
  return id < datasets.from ? `데이터셋 ${id} (최근 ${DATASET_LIMIT}개 밖)` : `데이터셋 ${id} (지워졌거나 쓸 수 없음)`
}

function labelOf(item: JobListItem): string {
  if (statusOfEngine(item.status) === null) return "상태를 알 수 없음"
  // 처리한 횟수를 엔진이 주지 않으면 0 으로 지어내지 않는다.
  if (item.status === "running" && typeof item.processed !== "number") return "실행 중"
  return statusText(item as unknown as JobBody)
}

export async function loadMyTraining(p: {
  actor: string | undefined
  search: string
  read: EngineRead
  /** 모델 버전 번호 → 모델 이름. 못 읽으면 빈 사전. */
  modelNames: () => Promise<Record<number, string>>
}): Promise<MyTrainResult> {
  const actorId = actorIdOf(p.actor)
  if (actorId === null) {
    return { ok: false, status: 503, code: "my.actor_unknown", message: "사용자를 알 수 없어 학습 이력을 읽지 않았습니다.", retryable: false }
  }
  const reply = await p.read(`/jobs${myJobsQuery(p.search, actorId)}`)
  if (!reply) {
    return { ok: false, status: 503, code: "relay.deploy_engine_unreachable", message: "AI 엔진에 연결하지 못했습니다.", retryable: true }
  }
  const body = reply.status === 200 ? rec(reply.body) : null
  if (!body || !Array.isArray(body.items)) {
    return { ok: false, status: 502, code: "my.engine_error", message: "AI 엔진에서 학습 이력을 읽지 못했습니다.", retryable: true }
  }
  // 엔진이 걸렀어도 한 번 더 본다. 내 학습 줄이 아니면 버린다. 순서는 엔진 그대로(만든 때 새것부터).
  const mine = (body.items as unknown[]).flatMap((v) => {
    const r = rec(v)
    return r && r.user_id === actorId && r.kind === "train" && isId(r.job_id) && typeof r.status === "string" ? [r as unknown as JobListItem] : []
  })

  const extras: (Extra | null)[] = []
  for (let i = 0; i < mine.length; i += PARALLEL) extras.push(...(await Promise.all(mine.slice(i, i + PARALLEL).map((j) => extraOf(p.read, j.job_id)))))
  const [names, datasets] = await Promise.all([
    mine.length ? p.modelNames().catch((): Record<number, string> => ({})) : ({} as Record<number, string>),
    extras.some((e) => e && e.datasetId !== null) ? readDatasets(p.read) : null,
  ])
  const modelName = (id: number) => names[id] ?? `버전 ${id}`

  const items = mine.map((job, i): MyTrainRow => {
    const extra = extras[i]
    const producedId = extra?.producedId ?? null
    return {
      jobId: job.job_id,
      status: statusOfEngine(job.status),
      statusLabel: labelOf(job),
      createdAt: textOrNull(job.created_at),
      finishedAt: textOrNull(job.finished_at),
      baseName: isId(job.ai_model_version_id) ? modelName(job.ai_model_version_id) : NONE,
      datasetName: datasetText(extra, datasets),
      produced: !extra ? "unread" : producedId === null ? null : { label: modelName(producedId), href: modelHref(producedId) },
    }
  })
  return { ok: true, page: { items, next_before: textOrNull(body.next_before) } }
}
