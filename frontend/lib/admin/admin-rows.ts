// 관리 화면의 타일 · AAS 표 · 「확인 필요」 탭이 읽는 줄. 순수 함수 — React · 네트워크 없음.
// 값은 등록 서비스 목록 셋(GET /catalog/...)과 엔진의 모델 판 GET 에서만 온다. 서버가 주지 않는 값은 만들지 않는다.
// 판정 낱말은 code-words 의 readinessWord 한 곳, 「real 일 때만 판정」 규칙은 readiness-view 한 곳을 쓴다.
import type { ModelVersionStatus } from "@/lib/de/client"
import { readinessWord } from "@/lib/register/code-words"
import { NEEDS_REVIEW_CODE } from "@/lib/register/prep-job-view"
import { readinessView } from "@/lib/register/readiness-view"
import { prepareFailureText } from "@/lib/register/reprepare"
import { datasetEntryId, pairEntryId } from "@/lib/registry/catalog-ids"
import type { CatalogDataset, CatalogModel, CatalogPairLine } from "@/lib/registry/catalog-types"
import { datasetNameText } from "@/lib/registry/dataset-name"
import { modelHref } from "@/lib/registry/model-links"
import { suspectLabel } from "@/lib/review/review-text"
import { taskOf } from "@/lib/registry/catalog-adapter"
import type { TaskType } from "@/lib/registry-data"

/** 목록 길의 상한. 이만큼 받았으면 더 있을 수 있다. */
export const ADMIN_LIST_LIMIT = 200

/** 등록 서비스 목록 셋. null 이면 그 목록을 읽지 못한 것(0 건이 아니다). */
export type AdminCatalog = {
  models: CatalogModel[] | null
  datasets: CatalogDataset[] | null
  pairs: CatalogPairLine[] | null
}
export const UNREAD_CATALOG: AdminCatalog = { models: null, datasets: null, pairs: null }

/** 엔진에서 읽은 모델 판 하나. 없음(missing)과 못 읽음(unreadable)을 가른다. */
export type VersionRead = { kind: "ok"; view: ModelVersionStatus } | { kind: "missing" } | { kind: "unreadable" }

export type AasType = "dataset" | "model" | "pair"
export const TYPE_WORDS: Record<AasType, string> = { dataset: "AI 데이터셋", model: "AI 모델", pair: "AI 페어" }

export type AasRow = {
  key: string
  type: AasType
  /** 모델 = 마지막 버전 번호 · 데이터셋 · 짝 = 줄 번호 */
  id: number
  name: string
  /** 썸네일을 고르는 과제. 모르면 null */
  task: TaskType | null
  version: string
  /** YYYY-MM-DD · 모르면 「—」 */
  registeredAt: string
  href: string
  /** 짝 줄만: 삭제가 부르는 모델 버전 번호(0254). 모르면 null */
  versionId?: number | null
}

const dateOf = (iso: string | null): string => (iso ? iso.slice(0, 10) : "—")

export function buildRows(catalog: AdminCatalog): AasRow[] {
  const datasets: AasRow[] = (catalog.datasets ?? []).map((d) => ({
    key: `dataset-${d.ai_dataset_id}`,
    type: "dataset",
    id: d.ai_dataset_id,
    name: datasetNameText(d.name),
    task: d.task_type ? taskOf(d.task_type) : null,
    version: d.version?.version ?? "—",
    registeredAt: dateOf(d.created_at),
    href: `/datasets/${datasetEntryId(d.ai_dataset_id)}`,
  }))
  const models: AasRow[] = (catalog.models ?? []).map((m) => {
    const id = m.latest_version?.ai_model_version_id ?? m.first_version_id
    return {
      key: `model-${m.ai_model_id}`,
      type: "model",
      id,
      name: m.name,
      task: m.task_type ? taskOf(m.task_type) : null,
      version: m.latest_version?.version ?? "—",
      registeredAt: dateOf(m.created_at),
      href: modelHref(id),
    }
  })
  const pairs: AasRow[] = (catalog.pairs ?? []).map((p) => ({
    key: `pair-${p.aas_composition_id}`,
    type: "pair",
    id: p.aas_composition_id,
    name: `${p.model_name} + ${datasetNameText(p.dataset_name)}`,
    task: null,
    version: p.aas_version_label ?? "—",
    registeredAt: dateOf(p.created_at),
    href: `/pairs/${pairEntryId(p.aas_composition_id)}`,
    versionId: p.ai_model_version_id,
  }))
  return [...datasets, ...models, ...pairs]
}

export type StateKey = "loading" | "unreadable" | "checking" | "ready" | "pending" | "failed" | "attention" | "unjudged" | "missing"
export type RowState = {
  key: StateKey
  label: string
  tone: "neutral" | "progress" | "success" | "warning" | "danger"
  /** 「확인 필요」 탭의 「어떤 문제」. 문제가 없으면 빈 목록 */
  problems: string[]
}

const state = (key: StateKey, label: string, tone: RowState["tone"], problems: string[] = []): RowState => ({ key, label, tone, problems })

const messageOf = (error: unknown): { code: string | null; message: string | null } => {
  const e = (error && typeof error === "object" ? error : {}) as { code?: unknown; message?: unknown }
  return { code: typeof e.code === "string" ? e.code : null, message: typeof e.message === "string" ? e.message : null }
}

/** 판정의 빠진 것 · 엇갈림 → 글 줄. 판정이 없으면 빈 목록. */
function judgedProblems(view: ModelVersionStatus): string[] {
  const r = readinessView(view)
  return [...r.reasons.map((m) => `빠진 것 ${m.what} — ${m.fillText}`), ...r.conflicts.map((c) => `${c.field}: ${c.text}`)]
}

/** 모델 판 하나의 상태. 아직 안 읽었으면 read 가 없다. */
export function stateOfVersion(read: VersionRead | undefined): RowState {
  if (!read) return state("loading", "읽는 중", "neutral")
  if (read.kind === "unreadable") return state("unreadable", "읽지 못함", "neutral")
  if (read.kind === "missing") return state("missing", "AI 엔진에 없음", "warning", ["AI 엔진에 이 버전의 기록이 없습니다."])
  const view = read.view
  const prepare = view.prepare
  if (prepare?.status === "queued" || prepare?.status === "running") return state("checking", "검사 중", "progress")
  if (view.review?.decision === "rejected") {
    return state("failed", "거절됨", "danger", [`관리자가 거절했습니다 — ${view.review.reason?.trim() || "까닭을 받지 못했습니다"}`])
  }
  if (prepare?.status === "failed" && !view.review) {
    const { code, message } = messageOf(prepare.error)
    if (code === NEEDS_REVIEW_CODE) return state("pending", "검토 대기", "warning", [`검사가 의심으로 남긴 파일: ${suspectLabel(message)}`])
    return state("failed", "검사 실패", "danger", [prepareFailureText(view)])
  }
  const r = readinessView(view)
  if (!r.judged || r.state === null) {
    return state("unjudged", "판정 없음", "neutral", ["AI 엔진의 판정이 아직 없거나 실제 검사 결과가 아닙니다."])
  }
  if (r.state === "ready") return state("ready", r.stateLabel, "success")
  const approved = view.review?.decision === "approved" ? ["관리자가 승인했지만 아직 추론할 수 없습니다."] : []
  const problems = [...approved, ...judgedProblems(view)]
  const withText = problems.length > 0 ? problems : [`올리기 판정: ${readinessWord(r.state)}`]
  return r.state === "blocked"
    ? state("failed", readinessWord(r.state), "danger", withText)
    : state("attention", readinessWord(r.state), "warning", withText)
}

const PROBLEM_KEYS: readonly StateKey[] = ["pending", "failed", "attention", "unjudged", "missing"]

/** 「확인 필요」 탭에 들어가는가: 확인됨이 아니라고 알게 된 판. 읽는 중 · 검사 중 · 못 읽음은 아직 모르는 것이라 뺀다. */
export const needsAttention = (s: RowState): boolean => PROBLEM_KEYS.includes(s.key)

export const modelRowsOf = (rows: readonly AasRow[]) => rows.filter((r) => r.type === "model")

/** 타일의 「검증 실패」 수. 하나라도 아직 모르면(읽는 중 · 못 읽음) null — 모르는 것을 0 으로 세지 않는다. */
export function failedCount(rows: readonly AasRow[], reads: Readonly<Record<number, VersionRead | undefined>>, modelsRead: boolean): number | null {
  if (!modelsRead) return null
  let n = 0
  for (const row of modelRowsOf(rows)) {
    const key = stateOfVersion(reads[row.id]).key
    if (key === "loading" || key === "unreadable") return null
    if (key === "failed") n += 1
  }
  return n
}

/** 타일 · 탭에 보일 수. 못 읽었으면 「—」, 상한까지 받았으면 「200 이상」. */
export function countText(items: readonly unknown[] | null): string {
  if (items === null) return "—"
  return items.length >= ADMIN_LIST_LIMIT ? `${ADMIN_LIST_LIMIT} 이상` : String(items.length)
}
