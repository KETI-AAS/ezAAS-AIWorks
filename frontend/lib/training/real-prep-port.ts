// 출처: develop 535096b frontend/lib/training-dataset-engine.ts(올리기 · 분석 · 확정 · 만들기 순서) · 바꿈: 한 번에 하나씩 돌고 read 로 읽는 포트로 감쌈 · 학습 데이터셋의 이름 · 행 수는 DeployEngine 목록에서 다시 읽음
/**
 * 실제 학습 2 · 3단계 포트 — 같은 출처의 /api/dataset-engine 중계로 DatasetEngine 을 부른다(브라우저에서). 주소 · 환경값은 모른다.
 * 꼴은 lib/works/train/prep-port.ts 의 PrepPort 와 같다.
 *   올리기: 파일 올리기 → 위치 등록 → 읽을 수 있는지 확인 → 표 구조 찾기 → 열 · 행 세기
 *   짝 맞추기: 모델 AAS 의 입력 읽기 → 짝 만들기 → 짝 검토 받기
 *   만들기: 결정 보내기 → 확정 → 학습 데이터 만들기 → DeployEngine 목록에서 다시 읽기
 * DatasetEngine 에는 일 번호가 없다(표 찾기 · 만들기는 한 번의 요청이 끝날 때 답한다). 그래서 시작은 요청 줄을 띄워 두고 곧 돌아오고,
 * read 는 줄이 끝날 때까지 「돌고 있음」 을 답한다. 지어낸 일 번호 · 지어낸 성공 없음. 오류는 엔진이 준 코드 · 글 그대로.
 * 기다리는 타이머는 이 파일에만 둔다(화면 · 학습 갈래 파일들에는 타이머가 없다는 시험이 있다).
 */
import { createDatasetEngine, type DatasetEngine } from "@/lib/api/dataset-engine"
import type { DeployEngineFail, ReadyDatasetItem } from "@/lib/data-source/contract"
import * as deploy from "@/lib/deploy-engine/client"
import { fingerprintFromName, fingerprintOf, nameWithFingerprint, shortFingerprint } from "@/lib/training/data-fingerprint"
import { EMPTY_PREP, prepLine, type GenerateHow, type PrepDataset, type PrepLine, type PrepOp, type PrepPort, type PrepState } from "@/lib/works/train/prep-state"
import { decisionsFor, problemOf, reviewToRows, validationLines, type PrepProblem, type PrepRow } from "@/lib/works/train/prep-rows"

export type ModelAas = { aas: unknown | null; reason: string | null }

export type RealPrepOptions = {
  /** 학습할 모델: 화면 번호(reg-N) · 등록 서비스의 모델 판 번호 · 모델의 과제 종류(Regression · Classification …). */
  model: { id: string; versionId: number | null; task: string | null }
  engine?: DatasetEngine
  /** 모델의 AAS 를 읽는 법. 기본은 /api/catalog/models/번호 중계. */
  loadAas?: () => Promise<ModelAas>
  /** 만든 학습 데이터셋을 DeployEngine 쪽에서 다시 읽는 법. 기본은 DeployEngine 목록. */
  readReady?: (want: ReadyWant) => Promise<ReadyDatasetItem | null>
  /** 같은 모델 · 같은 원본 파일(지문)로 앞서 만든 학습 데이터를 AI 엔진 목록에서 찾는 법. 기본은 DeployEngine 목록. 못 읽으면 null 이어도 된다. */
  findMade?: (want: MadeWant) => Promise<ReadyDatasetItem | null>
  /** 원본 파일의 지문(sha256 16진). 기본은 브라우저의 crypto.subtle. 못 구하면 null. */
  fingerprint?: (file: File) => Promise<string | null>
  /** 다시 읽기 사이에 쉬는 시간(초). */
  intervalSeconds?: number
  pause?: (seconds: number) => Promise<void>
  /** 데이터셋 이름에 붙는 시각. 시험이 바꿔 끼운다. */
  now?: () => Date
}

export const PREP_POLL_SECONDS = 1
const READY_PAGES = 5

const sleepFor = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(seconds, 0) * 1000))

const OMITTED: Record<string, string> = {
  missing: "등록된 모델에 AAS 가 없어요.",
  too_large: "등록된 AAS 가 너무 커서 불러오지 못했어요.",
  bad_shape: "등록된 AAS 의 모양을 읽을 수 없어요.",
}

async function catalogAas(versionId: number | null): Promise<ModelAas> {
  if (versionId === null) return { aas: null, reason: "등록된 모델이 아니라서 AAS 를 읽을 수 없어요." }
  let res: Response
  try {
    res = await fetch(`/api/catalog/models/${versionId}`, { cache: "no-store" })
  } catch {
    return { aas: null, reason: "등록 서버에 연결하지 못했어요." }
  }
  if (!res.ok) return { aas: null, reason: "모델 정보를 읽지 못했어요. 잠시 뒤 다시 해 주세요." }
  const body = (await res.json().catch(() => null)) as { environment?: unknown; environment_omitted?: string | null } | null
  const env = body?.environment
  if (env && typeof env === "object") return { aas: env, reason: null }
  const why = body?.environment_omitted
  return { aas: null, reason: (why && Object.hasOwn(OMITTED, why) ? OMITTED[why] : null) ?? "모델 AAS 를 읽지 못했어요." }
}

const deployProblem = (r: DeployEngineFail | { kind: "wait"; code: string; message: string }): PrepProblem => ({ code: r.code, message: r.message, issues: [] })

/** 만든 데이터를 AI 엔진 목록에서 찾는 열쇠. DatasetEngine 은 자기 안의 번호(ard_…)를 주므로 DB 번호(숫자)가 아닐 수 있다 — 그때는 우리가 붙인 이름으로 찾는다. */
export type ReadyWant = { id: number | null; name: string | null }

async function deployReady(want: ReadyWant): Promise<ReadyDatasetItem | null> {
  let before: number | string | null = null
  for (let page = 0; page < READY_PAGES; page++) {
    const r = await deploy.listReadyDatasets({ limit: 100, before })
    if (r.kind !== "ok") throw new Stop(deployProblem(r))
    const hit = r.data.items.find((i) => (want.id !== null ? i.ai_ready_dataset_id === want.id : want.name !== null && i.name === want.name))
    if (hit) return hit
    if (r.data.next_before === null || r.data.next_before === undefined) return null
    before = r.data.next_before
  }
  return null
}

/** 앞서 만든 것을 찾는 열쇠: 모델의 판 번호 + 원본 파일 지문(sha256 16진). */
export type MadeWant = { versionId: number; fingerprint: string }

/** 목록은 새것부터 온다 — 처음 맞는 것이 가장 최근에 만든 것이다. 못 읽으면 null(말없이 새로 만든다). */
async function deployMade(want: MadeWant): Promise<ReadyDatasetItem | null> {
  const tag = shortFingerprint(want.fingerprint)
  let before: number | string | null = null
  for (let page = 0; page < READY_PAGES; page++) {
    const r = await deploy.listReadyDatasets({ limit: 100, before })
    if (r.kind !== "ok") return null
    const hit = r.data.items.find((i) => i.build_ai_model_version_id === want.versionId && fingerprintFromName(i.name) === tag)
    if (hit) return hit
    if (r.data.next_before === null || r.data.next_before === undefined) return null
    before = r.data.next_before
  }
  return null
}

/** 한 줄이 막혀 일을 멈출 때 던진다. 문제는 이미 상태에 적혔거나 함께 실려 있다. */
class Stop extends Error {
  problem: PrepProblem | null
  constructor(problem: PrepProblem | null = null) {
    super(problem?.message ?? "stopped")
    this.problem = problem
  }
}

const count = (n: number) => n.toLocaleString("ko-KR")

export function realPrepPort({ model, engine = createDatasetEngine(), loadAas, readReady, findMade, fingerprint = fingerprintOf, intervalSeconds = PREP_POLL_SECONDS, pause = sleepFor, now = () => new Date() }: RealPrepOptions): PrepPort {
  let state: PrepState = EMPTY_PREP
  let legacyId: string | null = null
  let buildId: string | null = null
  // 올린 원본 파일의 지문(2단계에서 구한다). 구하는 중이거나 못 구했으면 null.
  let fingerprintHex: string | null = null
  let fingerprintTask: Promise<void> = Promise.resolve()
  // 짝 맞추기 끝에 엔진이 낸 열. 사람이 이것과 다르게 골랐는지 본다.
  let suggested = new Map<string, string | null>()
  // 파일을 바꾸거나 새로 올리면 앞 일의 늦은 답은 버린다.
  let epoch = 0

  const update = (fn: (s: PrepState) => PrepState) => void (state = fn(state))
  const setLine = (key: string, patch: Partial<PrepLine>) => update((s) => ({ ...s, lines: s.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }))
  const addLines = (lines: PrepLine[]) => update((s) => ({ ...s, lines: [...s.lines.filter((l) => !lines.some((n) => n.key === l.key)), ...lines] }))

  /** 줄 하나를 돌린다. 엔진 오류는 코드 · 글 그대로 문제로 적고 일을 멈춘다. */
  async function step<T>(mine: number, key: string, run: () => Promise<{ value: T; detail?: string | null }>): Promise<T> {
    if (mine !== epoch) throw new Stop()
    setLine(key, { status: "running", detail: null })
    try {
      const { value, detail = null } = await run()
      if (mine !== epoch) throw new Stop()
      setLine(key, { status: "done", detail })
      return value
    } catch (e) {
      if (mine !== epoch) throw new Stop()
      const problem = e instanceof Stop ? e.problem : problemOf(e)
      setLine(key, { status: "failed" })
      if (problem) update((s) => ({ ...s, problem }))
      throw e instanceof Stop ? e : new Stop(problem)
    }
  }

  async function launch(op: PrepOp, lines: PrepLine[], work: (mine: number) => Promise<void>): Promise<PrepState> {
    if (state.running) return state
    const mine = op === "ingest" ? ++epoch : epoch
    update((s) => ({ ...(op === "ingest" ? EMPTY_PREP : s), running: op, problem: null, lines: [...(op === "ingest" ? [] : s.lines.filter((l) => l.op !== op)), ...lines] }))
    void work(mine)
      .catch((e: unknown) => {
        // 줄 밖에서 막힌 것(먼저 할 일을 안 함 · 뜻밖의 오류)도 문제로 남긴다. 줄 안 오류는 이미 적혀 있다.
        if (mine !== epoch) return
        const problem = e instanceof Stop ? e.problem : problemOf(e)
        if (problem) update((s) => (s.problem ? s : { ...s, problem }))
      })
      .finally(() => {
        if (mine === epoch) update((s) => ({ ...s, running: null }))
      })
    return state
  }

  /** 앞서 만든 학습 데이터 찾기. 지문 · 모델 판 번호가 없거나 목록을 못 읽으면 null — 아무 말 없이 새로 만든다. */
  async function lookupMade(mine: number): Promise<ReadyDatasetItem | null> {
    await fingerprintTask
    if (mine !== epoch) throw new Stop()
    if (!fingerprintHex || model.versionId === null) return null
    try {
      const found = await (findMade ?? deployMade)({ versionId: model.versionId, fingerprint: fingerprintHex })
      if (mine !== epoch) throw new Stop()
      return found
    } catch (e) {
      if (e instanceof Stop) throw e
      return null
    }
  }

  const missing = (what: string): Stop => new Stop({ code: "prep.not_ready", message: what, issues: [] })

  return {
    async ingest(file) {
      return launch(
        "ingest",
        [prepLine("upload", "ingest", "파일을 올려요"), prepLine("source", "ingest", "데이터 위치를 등록해요"), prepLine("check", "ingest", "파일을 읽을 수 있는지 확인해요"), prepLine("discover", "ingest", "표 구조를 찾아요"), prepLine("register", "ingest", "열과 행을 세요")],
        async (mine) => {
          legacyId = buildId = null
          fingerprintHex = null
          fingerprintTask = fingerprint(file).then(
            (hex) => void (mine === epoch && (fingerprintHex = hex)),
            () => undefined,
          )
          const up = await step(mine, "upload", async () => {
            const r = await engine.ingestion.upload(file)
            return { value: r, detail: `표 ${count(r.tables.length)}개 · ${r.storage === "s3" ? "객체 저장소" : "서버 저장소"}` }
          })
          const src = await step(mine, "source", async () => ({ value: await engine.ingestion.createSource(file.name, { location: up.location, pattern: up.pattern, annotation_uri: up.annotation_uri }), detail: null }))
          await step(mine, "check", async () => {
            const t = await engine.ingestion.test(src.source_id)
            if (!t.ok) throw new Stop({ code: "dataset_engine.check_failed", message: t.message, issues: t.warnings })
            return { value: t, detail: `파일 ${count(t.file_count)}개` }
          })
          const group = await step(mine, "discover", async () => {
            const d = await engine.ingestion.discover(src.source_id)
            const found = [...d.groups].sort((a, b) => b.file_count - a.file_count)[0]
            if (!found) throw new Stop({ code: "dataset_engine.no_table", message: "읽을 수 있는 표 형식 데이터를 찾지 못했습니다", issues: [] })
            return { value: found, detail: `열 ${count(found.columns.length)}개` }
          })
          const legacy = await step(mine, "register", async () => {
            const l = await engine.ingestion.register(src.source_id, group.group_id, true)
            return { value: l, detail: `${count(l.record_count)}행` }
          })
          legacyId = legacy.legacy_dataset_id
          update((s) => ({ ...s, stage: "ingested", columns: group.columns.map((c) => c.name), rowCount: legacy.record_count }))
        },
      )
    },

    async map() {
      return launch(
        "map",
        [prepLine("parse", "map", "모델이 필요로 하는 입력을 읽어요"), prepLine("build", "map", "내 열과 모델 입력을 맞춰 봐요"), prepLine("review", "map", "짝 후보를 모아요")],
        async (mine) => {
          if (state.stage === "none" || legacyId === null) throw missing("먼저 데이터를 올려 주세요.")
          const legacy = legacyId
          const set = await step(mine, "parse", async () => {
            const { aas, reason } = await (loadAas ?? (() => catalogAas(model.versionId)))()
            if (!aas) throw new Stop({ code: "prep.model_aas_missing", message: reason ?? "모델 AAS 를 읽지 못했어요.", issues: [] })
            const s = await engine.mapping.parseRequirements(aas, true)
            return { value: s, detail: `입력 ${count(s.inputs.length)}칸` }
          })
          const build = await step(mine, "build", async () => ({ value: await engine.mapping.createBuild(set.requirement_set_id, legacy), detail: null }))
          const review = await step(mine, "review", async () => {
            const r = await engine.mapping.review(build.build_id)
            return { value: r, detail: `${count(r.items.length)}칸` }
          })
          buildId = build.build_id
          const reviewed = reviewToRows(review)
          suggested = new Map(reviewed.map((r) => [r.inputId, r.column]))
          update((s) => ({ ...s, stage: "reviewed", rows: reviewed, blocking: review.blocking_issues }))
        },
      )
    },

    async generate(rows: PrepRow[], how: GenerateHow = "auto") {
      return launch(
        "generate",
        [prepLine("decide", "generate", "고른 짝을 엔진에 보내요"), prepLine("confirm", "generate", "짝을 확정해요"), prepLine("generate", "generate", "학습 데이터를 만들어요"), prepLine("readback", "generate", "만든 데이터를 AI 엔진에서 확인해요")],
        async (mine) => {
          if (state.stage === "none" || state.stage === "ingested" || buildId === null) throw missing("먼저 짝 맞추기를 끝내 주세요.")
          const build = buildId
          update((s) => ({ ...s, rows, dataset: null, found: null, stage: "reviewed" }))
          // 같은 모델 · 같은 원본 파일로 앞서 만든 것이 있으면 새로 만들지 않고 쓴다(새로 만들기를 고르면 건너뛴다). 목록을 못 읽으면 말없이 새로 만든다.
          const earlier = how === "new" ? null : await lookupMade(mine)
          if (earlier) {
            const dataset: PrepDataset = { id: earlier.ai_ready_dataset_id, name: earlier.name, rows: earlier.record_count, columns: earlier.column_count, notes: [], reused: true }
            const changed = rows.some((r) => (suggested.get(r.inputId) ?? null) !== r.column)
            const ask = how === "auto" && changed
            update((s) => ({ ...s, lines: s.lines.filter((l) => l.op !== "generate"), found: ask ? dataset : null, ...(ask ? {} : { stage: "generated" as const, dataset }) }))
            return
          }
          await step(mine, "decide", async () => {
            const review = await engine.mapping.decide(build, decisionsFor(rows))
            update((s) => ({ ...s, blocking: review.blocking_issues }))
            if (!review.ready_to_confirm) throw new Stop({ code: "dataset_engine.not_ready_to_confirm", message: "엔진이 아직 확정할 수 없다고 했어요.", issues: review.blocking_issues })
            return { value: review, detail: `결정 ${count(decisionsFor(rows).length)}개` }
          })
          await step(mine, "confirm", async () => ({ value: await engine.mapping.confirm(build), detail: null }))
          const made = await step(mine, "generate", async () => {
            const stamp = now().toISOString().slice(0, 16).replace(/[-:T]/g, "")
            const d = await engine.mapping.generate(build, { outputFormat: "csv", catalogKey: model.id, name: nameWithFingerprint(`${model.id}-ai-ready-${stamp}`, fingerprintHex), ...(model.task ? { task: model.task } : {}) })
            const v = validationLines(d.validation)
            if (v.failed) throw new Stop({ code: "dataset_engine.validation_failed", message: "만든 데이터가 엔진의 검사를 통과하지 못했어요.", issues: v.blocking })
            return { value: { d, notes: v.notes }, detail: `${count(d.record_count)}행 · 열 ${count(d.column_count)}개` }
          })
          const engineId = Number(made.d.ai_ready_dataset_id)
          const want: ReadyWant = { id: Number.isInteger(engineId) && engineId > 0 ? engineId : null, name: made.d.name ?? null }
          const ready = await step(mine, "readback", async () => {
            if (want.id === null && !want.name) throw new Stop({ code: "prep.bad_dataset_id", message: "만든 데이터를 AI 엔진 목록에서 찾을 열쇠(번호 · 이름)가 없어요.", issues: [] })
            const r = await (readReady ?? deployReady)(want)
            if (!r) throw new Stop({ code: "prep.dataset_not_listed", message: "AI 엔진의 학습 데이터 목록에 아직 보이지 않아요.", issues: [] })
            return { value: r, detail: null }
          })
          update((s) => ({
            ...s,
            stage: "generated",
            dataset: { id: ready.ai_ready_dataset_id, name: ready.name ?? made.d.name, rows: ready.record_count ?? made.d.record_count, columns: ready.column_count ?? made.d.column_count, notes: made.notes },
          }))
        },
      )
    },

    async read() {
      return state
    },
    pause: () => pause(intervalSeconds),
  }
}
