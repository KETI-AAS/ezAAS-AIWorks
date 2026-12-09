// 관리 화면의 AI 페어 삭제(0254): 미리보기 · 삭제 · 서빙 끄기 부름과 글. React 없음.
import { sleepModel, type DeResult } from "@/lib/de/client"

export type DeletePlan = {
  whole_pair: boolean
  counts: Record<string, number>
  total: number
  kept_dataset: boolean
  blockers: { code: string; message: string; items: string[] }[]
  fingerprint: string
}

export type PlanResult = { kind: "ok"; plan: DeletePlan } | { kind: "failed"; message: string }
export type DeleteResult =
  | { kind: "ok"; restoreFile: string; total: number }
  /** 미리보기 뒤에 내용이 바뀌었거나 막는 것이 생겼다 — 새 미리보기를 보여야 한다 */
  | { kind: "stale"; message: string }
  | { kind: "failed"; message: string }

const TABLE_WORDS: Record<string, string> = {
  ai_model: "AI 모델",
  model_version: "모델 버전",
  aas_composition: "AI 페어",
  aas_instance: "AAS",
  ai_dataset: "데이터셋",
  dataset_version: "데이터셋 버전",
  storage_object: "저장 파일 기록",
  prep_job: "업로드 검사 작업",
  prep_job_event: "업로드 검사 사건",
  agent_task: "서버 작업",
  model_file_spec: "모델 파일 검사 결과",
  serving_spec: "서빙 설정",
  serving_feature: "입력 항목",
  model_serving: "서빙 상태",
  model_profile: "속도 측정",
  train_run: "학습",
  train_run_event: "학습 사건",
  train_container: "학습 컨테이너",
  train_result: "학습 결과",
  train_recipe: "학습 설정",
  inference_job: "추론",
  inference_job_event: "추론 사건",
  inference_result: "추론 결과",
  job_output_line: "출력 로그 줄",
  job_output_state: "출력 로그 상태",
  dataset_build: "학습 데이터 만들기",
  ai_ready_dataset: "학습 데이터",
  legacy_dataset: "원본 데이터",
}

/** 표마다 행 수. 위의 순서대로, 모르는 표는 이름 그대로 뒤에 붙인다(빠뜨리지 않는다). */
export function countLines(counts: Record<string, number>): { table: string; label: string; count: number }[] {
  const known = Object.keys(TABLE_WORDS).filter((t) => t in counts)
  const unknown = Object.keys(counts).filter((t) => !(t in TABLE_WORDS))
  return [...known, ...unknown].map((table) => ({ table, label: TABLE_WORDS[table] ?? table, count: counts[table] }))
}

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

export function parseDeletePlan(v: unknown): DeletePlan | null {
  const r = rec(v)
  const counts = rec(r?.counts)
  if (!r || !counts || typeof r.fingerprint !== "string" || typeof r.total !== "number" || !Array.isArray(r.blockers)) return null
  const blockers = r.blockers.map((b) => {
    const x = rec(b)
    return x && typeof x.message === "string"
      ? { code: String(x.code), message: x.message, items: Array.isArray(x.items) ? x.items.map(String) : [] }
      : null
  })
  if (blockers.some((b) => b === null)) return null // 막는 까닭을 못 읽으면 지울 수 있는 것처럼 보이지 않는다
  return {
    whole_pair: r.whole_pair === true,
    counts: Object.fromEntries(Object.entries(counts).filter((e): e is [string, number] => typeof e[1] === "number")),
    total: r.total,
    kept_dataset: r.kept_dataset === true,
    blockers: blockers as DeletePlan["blockers"],
    fingerprint: r.fingerprint,
  }
}

const errorOf = async (res: Response): Promise<{ code: string; message: string }> => {
  const e = rec(rec(await res.json().catch(() => null))?.error)
  return { code: String(e?.code ?? ""), message: typeof e?.message === "string" ? e.message : `등록 서버가 ${res.status} 로 답했습니다` }
}

const UNREACHABLE = "등록 서버에 연결하지 못했습니다"

export async function readDeletePlan(versionId: number, send: typeof fetch = fetch): Promise<PlanResult> {
  try {
    const res = await send(`/api/admin/pairs/${versionId}/delete-plan`, { cache: "no-store" })
    if (!res.ok) return { kind: "failed", message: (await errorOf(res)).message }
    const plan = parseDeletePlan(await res.json())
    return plan ? { kind: "ok", plan } : { kind: "failed", message: "미리보기 응답을 읽지 못했습니다" }
  } catch {
    return { kind: "failed", message: UNREACHABLE }
  }
}

export async function deletePair(versionId: number, fingerprint: string, send: typeof fetch = fetch): Promise<DeleteResult> {
  try {
    const res = await send(`/api/admin/pairs/${versionId}?fingerprint=${encodeURIComponent(fingerprint)}`, { method: "DELETE", cache: "no-store" })
    if (!res.ok) {
      const e = await errorOf(res)
      const stale = res.status === 409 && (e.code === "registration.delete_plan_changed" || e.code === "registration.delete_blocked")
      return { kind: stale ? "stale" : "failed", message: e.message }
    }
    const body = rec(await res.json())
    return { kind: "ok", restoreFile: String(body?.restore_file ?? ""), total: Number(body?.total ?? 0) }
  } catch {
    // 보낸 뒤에 끊기면 지워졌는지 모른다 — 실패라고 단정하지 않는다
    return { kind: "failed", message: "응답을 받지 못해 지워졌는지 알 수 없습니다. 목록을 다시 열어 확인해 주세요" }
  }
}

/** 막는 것이 켜진 서빙뿐일 때 끌 모델 버전. 다른 까닭이 있으면 꺼도 못 지우므로 비운다(도는 추론을 건드리지 않는다). */
export function servingToSleep(plan: DeletePlan): number[] {
  if (plan.blockers.length === 0 || plan.blockers.some((b) => b.code !== "serving_on")) return []
  return plan.blockers.flatMap((b) => b.items.map(Number)).filter((n) => Number.isInteger(n) && n > 0)
}

export type SleepDeps = {
  sleep: (id: number) => Promise<DeResult<unknown>>
  read: (id: number) => Promise<PlanResult>
  pause: () => Promise<void>
  /** 창이 닫히면 false — 그만 읽는다 */
  alive: () => boolean
}

const SLEEP_DEPS: SleepDeps = {
  sleep: sleepModel,
  read: (id) => readDeletePlan(id),
  pause: () => new Promise((done) => setTimeout(done, 2000)),
  alive: () => true,
}

/** 엔진에 끄기를 부른다(삭제 트랜잭션 밖). 바로 off 가 되지 않으므로 서빙 막힘이 없어질 때까지 미리보기를 다시 읽는다. */
export async function sleepThenReadPlan(
  versionId: number,
  servingIds: number[],
  deps: Partial<SleepDeps> = {},
  tries = 45,
): Promise<PlanResult & { notice?: string }> {
  const { sleep, read, pause, alive } = { ...SLEEP_DEPS, ...deps }
  for (const id of servingIds) {
    const r = await sleep(id)
    if (r.kind !== "ok") return { ...(await read(versionId)), notice: `서빙을 끄지 못했습니다: ${r.message}.` }
  }
  let found = await read(versionId)
  for (let n = 1; n < tries && alive(); n++) {
    if (found.kind !== "ok" || !found.plan.blockers.some((b) => b.code === "serving_on")) break
    await pause()
    found = await read(versionId)
  }
  const still = found.kind === "ok" && found.plan.blockers.some((b) => b.code === "serving_on")
  return { ...found, notice: still ? "아직 서빙이 꺼지는 중입니다. 잠시 뒤 다시 눌러 주세요." : "서빙을 껐습니다." }
}
