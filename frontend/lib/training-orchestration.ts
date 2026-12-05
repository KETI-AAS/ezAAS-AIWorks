/**
 * AI Training 워크벤치 ↔ Dataset Orchestration 백엔드 연결층 (실제 연결 모드).
 *
 * NEXT_PUBLIC_DATASET_ORCHESTRATION_API_URL 이 설정된 경우에만 사용된다.
 * 설정이 없으면 워크벤치는 기존 mock 데이터(lib/training-data.ts)로 동작한다.
 *
 *  2. 데이터 업로드   : 데이터 위치 등록 → 연결 확인 → 스키마 탐색 → 레거시 데이터셋 등록
 *  3. Semantic Mapping: 모델 AAS 입력 요구조건 ↔ 컬럼 후보·적합성 (review)
 *  4. 데이터 검증     : 확인 필요 항목 결정 → 결정 반영 → 매핑 명세 확정
 *  5. 자동 전처리     : 확정된 명세로 AI-Ready 데이터셋 생성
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
  type Review,
  type ReviewItem,
  type UserDecision,
  ingestion,
  mapping,
} from "@/lib/api/dataset-orchestration"
import { type Model, getModel, models } from "@/lib/registry-data"

/* ------------------------------------------------------------------ 시연용 모델 */

/** 모델 AAS 위치. 기본값: frontend/public/aas/pcb-etching-rate.json (git 에 올리지 않는 로컬 파일) */
export const AAS_URL = process.env.NEXT_PUBLIC_ORCH_AAS_URL || "/aas/pcb-etching-rate.json"

const BASE_TABULAR = models.find((m) => m.dataType !== "이미지") ?? models[0]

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
}

export const ORCHESTRATION_MODELS: Model[] = [PCB_ETCHING_MODEL]

export function findTrainingModel(id: string): Model | undefined {
  return id === PCB_ETCHING_MODEL.id ? PCB_ETCHING_MODEL : getModel(id)
}

/* ------------------------------------------------------------------ 데이터 소스 */

export interface SourcePreset {
  id: string
  title: string
  description: string
  config: CsvSourceConfig
}

export const SOURCE_PRESETS: SourcePreset[] = [
  {
    id: "integrated",
    title: "통합 공정 데이터",
    description: "약품 농도 · 컨베이어 속도 · 온도 · 에칭률이 한 표에 있는 데이터",
    config: {
      location: "s3://landing/pcb_integrated/",
      pattern: "*.csv",
      annotation_uri: "s3://landing/pcb_integrated/annotation.xlsx",
    },
  },
  {
    id: "cv-raw",
    title: "설비 원본 기록 (CV)",
    description: "날짜 폴더별 시간 단위 CSV · 컨베이어 속도와 온도만 있음",
    config: { location: "s3://landing/daeduck_cv/", pattern: "**/*.csv" },
  },
]

/* ------------------------------------------------------------------ 연결·분석 */

export interface LiveSession {
  sourceName: string
  sourceId: string
  groupId: string
  groupCount: number
  test: ConnectionTest
  annotation: AnnotationInfo | null
  legacy: LegacyDataset
  preview: Record<string, unknown>[]
  requirementSetId: string
  buildId: string
  review: Review
  feasibility: Feasibility
}

const requirementCache = new Map<string, string>()

async function requirementSetFor(aasUrl: string): Promise<string> {
  const cached = requirementCache.get(aasUrl)
  if (cached) return cached
  const res = await fetch(aasUrl)
  if (!res.ok) throw new Error(`모델 AAS를 불러오지 못했습니다 (${aasUrl}). frontend/public/aas/ 에 파일이 있는지 확인하세요.`)
  const rs = await mapping.parseRequirements(await res.json(), true)
  requirementCache.set(aasUrl, rs.requirement_set_id)
  return rs.requirement_set_id
}

export async function connectAndAnalyze(
  name: string,
  config: CsvSourceConfig,
  onProgress: (message: string) => void,
  aasUrl: string = AAS_URL,
): Promise<LiveSession> {
  onProgress("데이터 위치 등록")
  const src = await ingestion.createSource(name, config)

  onProgress("파일 접근 확인")
  const test = await ingestion.test(src.source_id)
  if (!test.ok) throw new Error(test.message)

  onProgress(`파일 ${test.file_count.toLocaleString()}개 스키마 탐색`)
  const discovered = await ingestion.discover(src.source_id)
  const group = [...discovered.groups].sort((a, b) => b.file_count - a.file_count)[0]
  if (!group) throw new Error("읽을 수 있는 표 형식 데이터를 찾지 못했습니다")

  const annotation = config.annotation_uri ? await ingestion.annotation(src.source_id, group.group_id) : null

  onProgress("샘플 프로파일링 및 전체 행 수 집계")
  const legacy = await ingestion.register(src.source_id, group.group_id, true)
  const preview = await ingestion.preview(src.source_id, group.group_id).catch(() => [])

  onProgress("모델 AAS 입력 요구조건 해석")
  const requirementSetId = await requirementSetFor(aasUrl)

  onProgress("의미 기반 컬럼 후보 검색 및 적합성 판단")
  const { build_id } = await mapping.createBuild(requirementSetId, legacy.legacy_dataset_id)
  const [review, feasibility] = await Promise.all([mapping.review(build_id), mapping.feasibility(build_id)])

  return {
    sourceName: name,
    sourceId: src.source_id,
    groupId: group.group_id,
    groupCount: discovered.groups.length,
    test,
    annotation,
    legacy,
    preview,
    requirementSetId,
    buildId: build_id,
    review,
    feasibility,
  }
}

export function encodingOf(test: ConnectionTest): string {
  return test.message.match(/인코딩 (\S+)/)?.[1] ?? "-"
}

/* ------------------------------------------------------------------ review → 매핑 행 */

export type LiveStatus = "auto" | "review" | "missing" | "excluded"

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

export function reviewToRows(review: Review): LiveMappingRow[] {
  return review.items.map((it: ReviewItem) => {
    const req = it.requirement
    const concept = str(req.concept?.label) ?? str(req.concept?.value)
    const unit = str(req.unit?.label) ?? str(req.unit?.value)
    const candidates = it.candidates.candidates.map(toCandidate)
    const primary = it.candidates.primary
    const top = candidates.find((c) => c.tier !== "excluded")
    const column = primary ?? top?.column ?? null
    return {
      inputId: it.input_id,
      inputName: it.input_name,
      meaning: [concept, unit ? `(${unit})` : null].filter(Boolean).join(" ") || "-",
      isTarget: it.input_id.startsWith("tg_"),
      required: it.is_required_input,
      type: str(req.data_type?.value) ?? "-",
      primary,
      candidates,
      column,
      status: primary ? "auto" : column ? "review" : "missing",
      decision: "apply",
    }
  })
}

export function candidateOf(row: LiveMappingRow): LiveCandidate | undefined {
  return row.candidates.find((c) => c.column === row.column)
}

/** 매핑 테이블에서 컬럼을 바꿨을 때의 새 상태 */
export function selectColumn(row: LiveMappingRow, column: string | null): LiveMappingRow {
  if (!column) return { ...row, column: null, status: row.candidates.length ? "excluded" : "missing" }
  return { ...row, column, status: column === row.primary ? "auto" : "review", decision: "apply" }
}

/* ------------------------------------------------------------------ 결정 → 명세 확정 */

export function decisionsFor(rows: LiveMappingRow[]): UserDecision[] {
  const out: UserDecision[] = []
  for (const r of rows) {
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
    return { ok: true, dataset: await mapping.generate(session.buildId, "csv") }
  } catch (e) {
    return { ok: false, issues: issuesOf(e) }
  }
}
