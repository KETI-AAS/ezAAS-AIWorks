/**
 * AI Training 워크벤치 ↔ Dataset Orchestration 백엔드 연결층 (실제 연결 모드).
 *
 * DatasetEngine 이 연결된 경우(서버가 넘긴 datasetEngineLive)에만 사용된다.
 * 설정이 없으면 워크벤치는 기존 mock 데이터(lib/training-data.ts)로 동작한다.
 *
 * 기준은 "사용자가 고른 모델"이다. 데이터 형태는 미리 정하지 않는다.
 *  1. 모델 요구조건 : 모델 AAS(/aas/{modelId}.json) → 없으면 모델 입력 정의 → 그래도 없으면 사용자가 AAS 업로드
 *  2. 데이터       : 파일 업로드(CSV·Excel·ZIP 등 → 저장소 적재) 또는 저장소 위치 연결 → 스키마 탐색 → 표 선택 → 등록
 *  3. Semantic Mapping: 요구조건 ↔ 컬럼 후보·적합성 (review)
 *  4. 데이터 검증  : 확인 필요 항목 결정 → 결정 반영 → 매핑 명세 확정
 *  5. 자동 전처리  : 확정된 명세로 AI-Ready 데이터셋 생성
 */
import {
  type AIReadyDataset,
  type AnnotationInfo,
  type CandidateEvaluation,
  type ConnectionTest,
  type CsvSourceConfig,
  type Feasibility,
  type LegacyDataset,
  OrchestrationError,
  type RequirementSet,
  type ReuseImpact,
  type Review,
  type ReviewItem,
  type SchemaGroup,
  type SpecSuggestion,
  type UploadResult,
  type UserDecision,
  ingestion,
  mapping,
} from "@/lib/api/dataset-orchestration"
import { type Model, getModel, models } from "@/lib/registry-data"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"

/* ------------------------------------------------------------------ 모델 */

/** 모델별 AAS 파일 위치: {AAS_BASE}/{modelId}.json (기본: frontend/public/aas/, git 에 올리지 않는 로컬 파일) */
export const AAS_BASE = (process.env.NEXT_PUBLIC_ORCH_AAS_BASE || "/aas").replace(/\/+$/, "")

const BASE_TABULAR = models.find((m) => m.dataType !== "이미지") ?? models[0]

/** 컬럼 단위 입력이 AAS 로 정의된 정형 데이터 모델 (레지스트리 예시 모델은 모두 텐서 입력이라 함께 제공) */
export const PCB_ETCHING_MODEL: Model = {
  ...BASE_TABULAR,
  id: "pcb-etching-rate",
  name: "PCB 에칭률 예측",
  dataType: "정형 데이터",
  industry: "전자·반도체",
  version: "v1.0",
  datasetId: "",
  description:
    "약품 농도·컨베이어 속도·용액 온도로 PCB 에칭률(A1523)을 예측하는 회귀 모델입니다. 입력 요구조건은 AAS(AIModelNameplateForManufacturing)에 기술되어 있습니다.",
  input: "공정 변수 5개 (CU, H2SO4_2, H2O2, C/V SPEED, TEMPERATE)",
  output: "에칭률 A1523",
  application: "PCB 에칭 공정",
  mainFunction: "에칭률 예측",
  expectedEffect: "공정 조건 최적화",
  tags: ["PCB", "에칭", "회귀", "AAS"],
  featured: false,
  inputs: [
    { name: "CU", type: "float", shape: "1", description: "Copper concentration (g/L)" },
    { name: "H2SO4_2", type: "float", shape: "1", description: "H2SO4 concentration (g/L)" },
    { name: "H2O2", type: "float", shape: "1", description: "Hydrogen peroxide concentration (g/L)" },
    { name: "C/V SPEED", type: "float", shape: "1", description: "Conveyor speed (m/min)" },
    { name: "TEMPERATE", type: "float", shape: "1", description: "Solution temperature (°C)" },
  ],
  outputs: [{ name: "A1523", type: "float", shape: "1", description: "Etch rate (µm/min)" }],
}

export const ORCHESTRATION_MODELS: Model[] = [PCB_ETCHING_MODEL]

/** extra: 라이브(DB 연결)에서 페이지가 넘긴 등록 모델들 — 번호가 reg-<판> 이다. */
export function findTrainingModel(id: string, extra: Model[] = []): Model | undefined {
  return extra.find((m) => m.id === id) ?? (id === PCB_ETCHING_MODEL.id ? PCB_ETCHING_MODEL : getModel(id))
}

/** 등록된 모델(reg-<판>)의 AAS: 등록 때 AI Works 테이블에 저장한 원본 AAS 를 /api/catalog 중계로 읽는다. 없으면 null. */
async function registeredModelAas(model: Model): Promise<unknown | null> {
  const versionId = catalogModelVersion(model.id)
  if (versionId === null) return null
  const res = await fetch(`/api/catalog/models/${versionId}`, { cache: "no-store" }).catch(() => null)
  if (!res?.ok) return null
  const body = (await res.json().catch(() => null)) as { environment?: unknown } | null
  const env = body?.environment
  return env && typeof env === "object" ? env : null
}

/** 이미지 모델은 컬럼 매핑이 아닌 별도(이미지) 파이프라인 대상 — 기존 화면 흐름 유지 */
export function supportsTabularMapping(model: Model): boolean {
  return model.dataType !== "이미지"
}

/* ------------------------------------------------------------------ 모델 → 입력 요구조건 */

export type RequirementSource = "model-aas" | "uploaded-aas" | "model-inputs"

export interface ModelRequirements {
  model: { id: string; name: string }
  set: RequirementSet
  source: RequirementSource
  sourceLabel: string
}

/** 텐서 입력(이미지·시계열 윈도우)이라 컬럼 단위 요구조건을 만들 수 없을 때 */
export class NeedsModelAasError extends Error {}

/** shape 가 스칼라(1·[1]·빈 값)인 입력만 '컬럼 한 개' 로 볼 수 있다 */
function isColumnLike(shape: string | undefined): boolean {
  const s = (shape ?? "").replace(/\s/g, "")
  return s === "" || s === "1" || s === "[1]" || s === "()" || s === "scalar"
}

const requirementCache = new Map<string, ModelRequirements>()

export async function resolveModelRequirements(model: Model, aasFile?: File | null): Promise<ModelRequirements> {
  const key = aasFile ? `${model.id}:${aasFile.name}:${aasFile.size}:${aasFile.lastModified}` : model.id
  const cached = requirementCache.get(key)
  if (cached) return cached

  let result: ModelRequirements | null = null
  if (aasFile) {
    let env: unknown
    try {
      env = JSON.parse(await aasFile.text())
    } catch {
      throw new Error("AAS JSON 파일을 읽을 수 없습니다 (AASX 는 JSON 으로 변환 후 올려 주세요)")
    }
    result = { model: { id: model.id, name: model.name }, set: await mapping.parseRequirements(env, true), source: "uploaded-aas", sourceLabel: `업로드한 AAS (${aasFile.name})` }
  } else {
    const registered = await registeredModelAas(model)
    const res = registered ? null : await fetch(`${AAS_BASE}/${encodeURIComponent(model.id)}.json`).catch(() => null)
    if (registered) {
      result = { model: { id: model.id, name: model.name }, set: await mapping.parseRequirements(registered, true), source: "model-aas", sourceLabel: "등록된 모델 AAS (AI Works 테이블)" }
    } else if (res?.ok) {
      result = { model: { id: model.id, name: model.name }, set: await mapping.parseRequirements(await res.json(), true), source: "model-aas", sourceLabel: "모델 AAS (AI Model Nameplate)" }
    } else {
      const ins = model.inputs ?? []
      if (ins.length && ins.every((i) => isColumnLike(i.shape))) {
        const outs = (model.outputs ?? []).filter((o) => isColumnLike(o.shape))
        const env = {
          model_name: model.name,
          model_version: model.version,
          inputs: ins.map((i) => ({ name: i.name, type: i.type, description: i.description })),
          outputs: outs.map((o) => ({ name: o.name, type: o.type, description: o.description })),
        }
        result = { model: { id: model.id, name: model.name }, set: await mapping.parseRequirements(env, true), source: "model-inputs", sourceLabel: "모델 입력 정의 (레지스트리)" }
      }
    }
  }
  if (!result) {
    throw new NeedsModelAasError(
      `${model.name}의 입력은 텐서(${(model.inputs ?? []).map((i) => `${i.name} ${i.shape}`).join(", ") || "정의 없음"}) 형태로만 정의되어 있어 ` +
        "어떤 컬럼이 필요한지 알 수 없습니다. 입력 항목이 기술된 모델 AAS(JSON)를 올려 주세요.",
    )
  }
  requirementCache.set(key, result)
  return result
}

/** 요구조건 표시용 요약 */
export function describeRequirement(r: RequirementSet["inputs"][number]) {
  const lbl = (k: string) => {
    const a = r.attributes[k]
    const v = a?.label ?? a?.value
    return v === null || v === undefined || v === "" ? null : String(v)
  }
  return {
    name: r.name,
    isTarget: r.role === "target",
    required: r.is_required_input,
    concept: lbl("concept")?.replace(/_/g, " ") ?? null,
    unit: lbl("unit"),
    type: lbl("data_type"),
    definition: r.definition,
  }
}

/* ------------------------------------------------------------------ 데이터: 업로드 / 저장소 연결 */

export interface Connection {
  sourceName: string
  sourceId: string
  config: CsvSourceConfig
  test: ConnectionTest
  groups: SchemaGroup[]
  upload: UploadResult | null
}

export const UPLOAD_ACCEPT = ".csv,.tsv,.txt,.xlsx,.xlsm,.xls,.parquet,.json,.zip"

async function connect(name: string, config: CsvSourceConfig, upload: UploadResult | null, onProgress: (m: string) => void): Promise<Connection> {
  onProgress("데이터 위치 등록")
  const src = await ingestion.createSource(name, config)
  onProgress("파일 접근 확인")
  const test = await ingestion.test(src.source_id)
  if (!test.ok) throw new Error(test.message)
  onProgress(`파일 ${test.file_count.toLocaleString()}개의 표 구조(스키마) 탐색`)
  const discovered = await ingestion.discover(src.source_id)
  if (!discovered.groups.length) throw new Error("읽을 수 있는 표 형식 데이터를 찾지 못했습니다")
  return {
    sourceName: name,
    sourceId: src.source_id,
    config,
    test,
    groups: [...discovered.groups].sort((a, b) => b.file_count - a.file_count),
    upload,
  }
}

export async function uploadAndConnect(
  files: File[],
  annotation: File | null,
  onProgress: (m: string) => void,
  onBytes?: (ratio: number) => void,
): Promise<Connection> {
  onProgress(`파일 ${files.length}개 업로드`)
  const up = await ingestion.upload(files, annotation, onBytes)
  onProgress(`표 ${up.tables.length}개로 표준화해 ${up.storage === "s3" ? "객체 저장소" : "서버 저장소"}에 저장`)
  const name = files.length === 1 ? files[0].name : `${files[0].name} 외 ${files.length - 1}개`
  return connect(name, { location: up.location, pattern: up.pattern, annotation_uri: up.annotation_uri }, up, onProgress)
}

export function connectStorage(config: CsvSourceConfig, onProgress: (m: string) => void): Promise<Connection> {
  const name = config.location.replace(/\/+$/, "").split("/").pop() || config.location
  return connect(name, config, null, onProgress)
}

/* ------------------------------------------------------------------ 표 선택 → 등록 → 매핑 분석 */

export interface LiveSession {
  sourceName: string
  sourceId: string
  groupId: string
  groupCount: number
  /** 스키마 확인 방식 안내 (표본 기반 탐색일 때) */
  groupNotes: string[]
  test: ConnectionTest
  upload: UploadResult | null
  annotation: AnnotationInfo | null
  legacy: LegacyDataset
  preview: Record<string, unknown>[]
  requirements: ModelRequirements
  requirementSetId: string
  buildId: string
  review: Review
  feasibility: Feasibility
  /** 이전 매핑 명세를 재사용한 경우 */
  reusedFrom?: { specId: string; version: number; impact: ReuseImpact[] }
}

export async function analyzeGroup(
  conn: Connection,
  group: SchemaGroup,
  requirements: ModelRequirements,
  onProgress: (m: string) => void,
): Promise<LiveSession> {
  const annotation = conn.config.annotation_uri ? await ingestion.annotation(conn.sourceId, group.group_id) : null
  onProgress("샘플 프로파일링 및 전체 행 수 집계")
  const legacy = await ingestion.register(conn.sourceId, group.group_id, true)
  const preview = await ingestion.preview(conn.sourceId, group.group_id).catch(() => [])
  onProgress("모델 요구조건과 컬럼 의미 비교")
  const { build_id } = await mapping.createBuild(requirements.set.requirement_set_id, legacy.legacy_dataset_id)
  const [review, feasibility] = await Promise.all([mapping.review(build_id), mapping.feasibility(build_id)])
  return {
    sourceName: conn.sourceName,
    sourceId: conn.sourceId,
    groupId: group.group_id,
    groupCount: conn.groups.length,
    groupNotes: group.notes ?? [],
    test: conn.test,
    upload: conn.upload,
    annotation,
    legacy,
    preview,
    requirements,
    requirementSetId: requirements.set.requirement_set_id,
    buildId: build_id,
    review,
    feasibility,
  }
}

export function encodingOf(test: ConnectionTest): string {
  return test.message.match(/인코딩 (\S+)/)?.[1] ?? "-"
}

/* ------------------------------------------------------------------ review → 매핑 행 */

export type LiveStatus = "auto" | "reused" | "review" | "missing" | "excluded"

export interface LiveCandidate {
  column: string
  score: number
  tier: CandidateEvaluation["tier"]
  summary: string
  unknowns: string[]
  mismatches: string[]
  conversion: string | null
}

export interface LiveMappingRow {
  inputId: string
  inputName: string
  /** 의미(개념 · 단위) */
  meaning: string
  isTarget: boolean
  required: boolean
  type: string
  primary: string | null
  candidates: LiveCandidate[]
  column: string | null
  status: LiveStatus
  /** 데이터 검증 단계의 결정: apply = 매핑 유지, ignore = 사용하지 않음 */
  decision: "apply" | "ignore"
  /** 이전 명세에서 승계된 결정 (column=null 이면 '사용 안 함' 승계) */
  reusedFrom?: { column: string | null }
  /** 재사용했지만 다시 확인해야 하는 이유 */
  reuseReasons?: string[]
}

function str(v: unknown): string | null {
  return v === null || v === undefined || v === "" ? null : String(v)
}

function toCandidate(c: CandidateEvaluation): LiveCandidate {
  const conv = c.unit_conversion
  return {
    column: c.column_name,
    score: c.score,
    tier: c.tier,
    summary: c.summary,
    unknowns: c.unknowns,
    mismatches: c.mismatches,
    conversion:
      conv && !(conv.scale === 1 && conv.offset === 0)
        ? `${conv.source_unit} → ${conv.target_unit} (×${conv.scale}${conv.offset ? ` + ${conv.offset}` : ""})`
        : null,
  }
}

export function reviewToRows(review: Review, impact?: ReuseImpact[]): LiveMappingRow[] {
  const byInput = new Map((impact ?? []).map((i) => [i.input_id, i]))
  return review.items.map((it: ReviewItem) => {
    const req = it.requirement
    const concept = str(req.concept?.label) ?? str(req.concept?.value)
    const unit = str(req.unit?.label) ?? str(req.unit?.value)
    const candidates = it.candidates.candidates.map(toCandidate)
    const primary = it.candidates.primary
    const top = candidates.find((c) => c.tier !== "excluded")
    const base = {
      inputId: it.input_id,
      inputName: it.input_name,
      meaning: [concept?.replace(/_/g, " "), unit ? `(${unit})` : null].filter(Boolean).join(" ") || "-",
      isTarget: it.input_id.startsWith("tg_"),
      required: it.is_required_input,
      type: str(req.data_type?.value) ?? "-",
      primary,
      candidates,
      decision: "apply" as const,
    }
    const imp = byInput.get(it.input_id)
    // 재사용으로 이미 확정 상태를 승계한 항목
    if (imp?.reused && it.state.status === "confirmed" && it.state.column_name) {
      return { ...base, column: it.state.column_name, status: "reused" as const, reusedFrom: { column: it.state.column_name } }
    }
    if (imp?.reused && it.state.status === "unmapped") {
      return { ...base, column: null, status: "excluded" as const, reusedFrom: { column: null } }
    }
    const column = primary ?? top?.column ?? null
    return {
      ...base,
      column,
      status: (primary ? "auto" : column ? "review" : "missing") as LiveStatus,
      reuseReasons: imp && !imp.reused ? imp.reasons : undefined,
    }
  })
}

export function candidateOf(row: LiveMappingRow): LiveCandidate | undefined {
  return row.candidates.find((c) => c.column === row.column)
}

/** 매핑 테이블에서 컬럼을 바꿨을 때의 새 상태 */
export function selectColumn(row: LiveMappingRow, column: string | null): LiveMappingRow {
  if (!column) return { ...row, column: null, status: row.candidates.length || row.reusedFrom ? "excluded" : "missing" }
  if (row.reusedFrom && column === row.reusedFrom.column) return { ...row, column, status: "reused", decision: "apply" }
  return { ...row, column, status: column === row.primary ? "auto" : "review", decision: "apply" }
}

/** 이전 명세 그대로 승계해서 백엔드에 이미 확정된 항목 (결정을 다시 보낼 필요 없음) */
function inherited(r: LiveMappingRow): boolean {
  if (!r.reusedFrom) return false
  return (r.status === "reused" && r.column === r.reusedFrom.column) || (r.status === "excluded" && r.reusedFrom.column === null)
}

/* ------------------------------------------------------------------ 결정 → 명세 확정 */

export function decisionsFor(rows: LiveMappingRow[]): UserDecision[] {
  const out: UserDecision[] = []
  for (const r of rows) {
    if (inherited(r)) continue
    const use = r.column && r.status !== "excluded" && !(r.status === "review" && r.decision === "ignore")
    if (use && r.status === "auto" && r.column === r.primary) {
      out.push({ input_id: r.inputId, decision: "accept_recommendation" })
    } else if (use && r.column) {
      const c = candidateOf(r)
      out.push({
        input_id: r.inputId,
        decision: c ? "select_candidate" : "select_column",
        column_name: r.column,
        assume_target_unit: Boolean(c?.unknowns.includes("단위")),
        acknowledge_mismatch: c?.tier === "suspected_mismatch",
        comment: "AI Training 데이터 검증 단계에서 사용자 확인",
      })
    } else if (!r.required) {
      out.push({ input_id: r.inputId, decision: "leave_unmapped" })
    }
  }
  return out
}

export type ConfirmResult = { ok: true; specId: string } | { ok: false; issues: string[] }

function issuesOf(e: unknown): string[] {
  if (e instanceof OrchestrationError) {
    const validation = (e.detail as { validation?: { issues?: { message: string }[] } } | null)?.validation
    if (e.blockingIssues.length) return e.blockingIssues
    return validation?.issues?.map((i) => i.message) ?? [e.message]
  }
  return [(e as Error).message]
}

export async function confirmMapping(session: LiveSession, rows: LiveMappingRow[], decidedBy?: string): Promise<ConfirmResult> {
  try {
    const review = await mapping.decide(session.buildId, decisionsFor(rows), decidedBy)
    if (!review.ready_to_confirm) return { ok: false, issues: review.blocking_issues }
    const spec = await mapping.confirm(session.buildId, decidedBy)
    return { ok: true, specId: spec.spec_id }
  } catch (e) {
    return { ok: false, issues: issuesOf(e) }
  }
}

export type GenerateResult = { ok: true; dataset: AIReadyDataset } | { ok: false; issues: string[] }

export async function generateDataset(session: LiveSession): Promise<GenerateResult> {
  try {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")
    const m = session.requirements.model
    return {
      ok: true,
      dataset: await mapping.generate(session.buildId, { outputFormat: "csv", catalogKey: m.id, name: `${m.id}-ai-ready-${stamp}` }),
    }
  } catch (e) {
    return { ok: false, issues: issuesOf(e) }
  }
}

/* ------------------------------------------------------------------ 매핑 명세 재사용 */

/** 같은 모델로 확정했던 명세 중 이번 데이터에 쓸 만한 것 (컬럼 일치율 순) */
export function suggestSpecs(session: LiveSession): Promise<SpecSuggestion[]> {
  return mapping.suggestSpecs(session.requirementSetId, session.legacy.legacy_dataset_id)
}

/** 명세 재사용: 바뀌지 않은 항목은 이전 결정을 승계하고, 영향받은 항목만 다시 검토한다 */
export async function applyReuse(session: LiveSession, spec: SpecSuggestion) {
  const result = await mapping.reuseSpec(spec.spec_id, session.legacy.legacy_dataset_id, session.requirementSetId)
  const [review, feasibility] = await Promise.all([mapping.review(result.build_id), mapping.feasibility(result.build_id)])
  const next: LiveSession = {
    ...session,
    buildId: result.build_id,
    review,
    feasibility,
    reusedFrom: { specId: spec.spec_id, version: spec.version, impact: result.impact },
  }
  return { session: next, rows: reviewToRows(review, result.impact), result }
}
