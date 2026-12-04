// 엔진 서빙 명세(입력 명세 + 모델 판 상태)를 화면의 입력 · 출력 계약으로 바꾼다. 순수 함수, 이름은 한 글자도 바꾸지 않는다.
import type { InputContractView, ModelVersionStatus } from "@/lib/de/client"
import { conflictRows } from "@/lib/de/conflict-text"
import { prepFailureWord, readinessWord } from "@/lib/register/code-words"
import { prepJobView } from "@/lib/register/prep-job-view"
import { reviewNotice } from "@/lib/review/review-text"
import { displayKindOf } from "../answer-shape"
import { modelSize } from "../image-fit"
import type { ContractProblem, ContractResult, InputField, OutputField } from "../contract"

const fail = (problems: ContractProblem[]): ContractResult => ({ ok: false, source: "engine", problems })

// 「확인 필요」(prep.needs_review)는 실패가 아니라 관리자 결정을 기다리는 판이다(0164 말씨 · 관제 11-28 03:0x).
// 결정 전이면 아래 글, 결정 뒤면 모델 상세 위 줄과 같은 글(reviewNotice 한 곳)을 까닭으로 준다.
export const NEEDS_REVIEW_REASON = "관리자 승인이 필요한 파일이 있습니다 — 승인되면 추론할 수 있습니다."
const NEEDS_REVIEW_CODE = "prep.needs_review"

const FILL_TEXT: Record<string, string> = {
  aas: "AAS 를 고쳐 다시 올린다",
  engine: "AI 엔진이 재야 하는 값이다(사용자가 고칠 수 없다)",
  screen: "등록 화면에서 채울 값이다",
}

function errorText(error: unknown): string {
  if (typeof error !== "object" || error === null) return ""
  const e = error as { code?: unknown; message?: unknown }
  const parts = [typeof e.code === "string" ? e.code : "", typeof e.message === "string" ? e.message : ""]
  return parts.filter(Boolean).join(" ")
}

function codeOf(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null
  const c = (error as { code?: unknown }).code
  return typeof c === "string" ? c : null
}

// 준비되지 않은 까닭을 판 상태에서 모은다.
export function problemsFromVersion(view: ModelVersionStatus | null): ContractProblem[] {
  const out: ContractProblem[] = []
  const prepare = view?.prepare ?? null
  const readiness = view?.readiness ?? null
  if (!prepare && !readiness) return [{ path: "prepare", message: "모델 올리기를 하지 않은 판이다." }]
  if (prepare && (prepare.status === "queued" || prepare.status === "running")) {
    out.push({ path: "prepare", message: `모델 올리기가 진행 중이다(${prepJobView({ status: prepare.status }).word}).` })
  } else if (prepare && prepare.status === "failed" && codeOf(prepare.error) === NEEDS_REVIEW_CODE) {
    const decided = view?.review?.decision === "approved" || view?.review?.decision === "rejected"
    const text = decided
      ? reviewNotice({ review: view?.review ?? null, readinessState: readiness?.state ?? null, message: null }).text
      : NEEDS_REVIEW_REASON
    out.push({ path: "prepare", message: text })
  } else if (prepare && prepare.status === "failed") {
    // 아는 실패 코드는 쉬운 말 + 코드(엔진 원문 「…했다」 대신) · 모르는 코드는 엔진 글 그대로
    const code = codeOf(prepare.error)
    const word = prepFailureWord(code)
    const detail = errorText(prepare.error)
    out.push({
      path: "prepare",
      message: word ? `올리기 검사가 실패했습니다 — ${word}(${code})` : `모델 올리기가 실패했다.${detail ? ` ${detail}` : ""}`,
    })
  }
  if (readiness && readiness.state !== "ready") {
    out.push({ path: "readiness", message: `판정: ${readinessWord(readiness.state)} — 추론은 확인된 모델만 받습니다.` })
    // 계약은 missing 을 목록 · conflicts 를 사전으로 약속한다. 모양이 다르면 판정 한 줄만 남기고 지어내지 않는다.
    const missing = Array.isArray(readiness.missing) ? readiness.missing : []
    for (const m of missing) {
      out.push({ path: `readiness.missing.${m.what}`, message: `${FILL_TEXT[m.fill] ?? m.fill}.` })
    }
    for (const c of conflictRows(readiness.conflicts)) {
      out.push({ path: `readiness.conflicts.${c.field}`, message: c.text })
    }
  }
  return out.length > 0 ? out : [{ path: "prepare", message: "AI 엔진이 입력 명세를 아직 주지 않는다." }]
}

function inputsOf(spec: InputContractView): InputField[] | string {
  if (spec.modality === "tabular") {
    const features = spec.features ?? []
    if (features.length === 0) return "AI 엔진 명세에 입력 칸이 없다."
    return features.map((f) => {
      const field: InputField = { name: f.name, dtype: f.dtype, required: f.is_required ?? true }
      if (f.unit) field.unit = f.unit
      if (typeof f.train_min === "number") field.trainMin = f.train_min
      if (typeof f.train_max === "number") field.trainMax = f.train_max
      if (f.allowed_values && f.allowed_values.length > 0) field.allowedValues = f.allowed_values
      return field
    })
  }
  if (spec.modality === "image" || spec.modality === "audio") {
    const field: InputField = { name: spec.modality, dtype: spec.modality, required: true }
    if (spec.modality === "image") {
      const size = modelSize(spec.input_contract?.input_size)
      if (size) field.inputSize = [size.height, size.width]
      const color = spec.input_contract?.color_mode
      if (typeof color === "string" && color) field.colorMode = color
    }
    return [field]
  }
  return `모르는 입력 종류: ${String(spec.modality)}`
}

const SCALAR_ELEMENTS = new Set(["number", "string", "bool"])

function shapeOf(spec: InputContractView, outputCount: number): "scalar" | "record" | null {
  const element = spec.output_contract?.element
  if (element === "object") return "record"
  if (typeof element === "string" && SCALAR_ELEMENTS.has(element) && outputCount === 1) return "scalar"
  return null
}

export function readContractFromDe(
  spec: InputContractView,
  version: ModelVersionStatus | null,
  versionId: number,
): ContractResult {
  if (!spec.prepared) return fail(problemsFromVersion(version))
  const inputs = inputsOf(spec)
  if (typeof inputs === "string") return fail([{ path: "input-contract", message: inputs }])
  const notes: ContractProblem[] = []
  const outputs: OutputField[] = (spec.output_contract?.outputs ?? []).map((o) => {
    const field: OutputField = {
      name: o.name,
      kind: displayKindOf(o.name, o.meaning),
      description: o.meaning ?? undefined,
      labels: o.labels ?? undefined,
    }
    // 열쇠 없음(옛 판) · null 은 둘 다 넣지 않는다.
    if (o.label_names) field.labelNames = o.label_names
    if (o.probability_of) field.probabilityOf = o.probability_of
    if (o.is_target === true) field.isTarget = true
    return field
  })
  if (outputs.length === 0) {
    notes.push({ path: "output_contract", message: "AI 엔진 명세에 출력 이름이 없어 받은 값을 그대로 보입니다." })
  }
  return {
    ok: true,
    contract: { source: "engine", provenance: spec.provenance ?? null, versionId, answerShape: shapeOf(spec, outputs.length), problemType: spec.problem_type ?? null, inputs, outputs },
    notes,
  }
}
