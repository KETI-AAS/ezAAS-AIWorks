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
  produced: { label: string; href: string } | null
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

/** 학습 보고에서 데이터셋 번호와 만든 모델 버전 번호만 읽는다. 못 읽으면 둘 다 null. */
async function extraOf(read: EngineRead, jobId: number): Promise<Extra> {
  try {
    const r = await read(`/train-runs/${jobId}/report`)
    const body = r?.status === 200 ? rec(r.body) : null
    const datasetId = rec(body?.run)?.ai_ready_dataset_id
    const producedId = rec(body?.result)?.produced_model_version_id
    return { datasetId: isId(datasetId) ? datasetId : null, producedId: isId(producedId) ? producedId : null }
  } catch {
    return { datasetId: null, producedId: null }
  }
}

/** 데이터셋 번호 → 이름. 한 쪽에 한 번만 읽는다. 못 읽으면 빈 사전. */
async function datasetNames(read: EngineRead): Promise<Map<number, string>> {
  const r = await read("/ai-ready-datasets?limit=200").catch(() => null)
  const items = r?.status === 200 ? rec(r.body)?.items : null
  const out = new Map<number, string>()
  for (const v of Array.isArray(items) ? items : []) {
    const d = rec(v)
    const name = textOrNull(d?.name)
    if (d && isId(d.ai_ready_dataset_id) && name) out.set(d.ai_ready_dataset_id, name)
  }
  return out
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

  const extras: Extra[] = []
  for (let i = 0; i < mine.length; i += PARALLEL) extras.push(...(await Promise.all(mine.slice(i, i + PARALLEL).map((j) => extraOf(p.read, j.job_id)))))
  const [names, datasets] = await Promise.all([
    mine.length ? p.modelNames().catch((): Record<number, string> => ({})) : ({} as Record<number, string>),
    extras.some((e) => e.datasetId !== null) ? datasetNames(p.read) : new Map<number, string>(),
  ])
  const modelName = (id: number) => names[id] ?? `버전 ${id}`

  const items = mine.map((job, i): MyTrainRow => {
    const { datasetId, producedId } = extras[i]
    return {
      jobId: job.job_id,
      status: statusOfEngine(job.status),
      statusLabel: labelOf(job),
      createdAt: textOrNull(job.created_at),
      finishedAt: textOrNull(job.finished_at),
      baseName: isId(job.ai_model_version_id) ? modelName(job.ai_model_version_id) : NONE,
      datasetName: (datasetId === null ? undefined : datasets.get(datasetId)) ?? NONE,
      produced: producedId === null ? null : { label: modelName(producedId), href: modelHref(producedId) },
    }
  })
  return { ok: true, page: { items, next_before: textOrNull(body.next_before) } }
}
