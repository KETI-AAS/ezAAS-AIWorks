// 등록 답 + 엔진 준비 판정 → 결과 화면이 그릴 상태 · 글 · 사실 줄. React 없음.
// 지어내지 않는다: 답에 없는 값의 줄은 만들지 않고, 모르는 code 는 화면에 내지 않는다.
import type { RegistrationView } from "@/lib/data-source/contract"
import { attachmentLine, unmatchedReasonLine } from "@/lib/register/aasx-source"
import { notesLine, prepFailureWord } from "@/lib/register/code-words"
import { parseTrainingDataset, trainingDatasetLine } from "@/lib/register/training-dataset-line"

export type ResultState = "preparing" | "ready" | "conflict" | "blocked" | "failed"

export type ConflictLine = { item: string; aas: string; actual: string }

export type ResultView = {
  state: ResultState
  title: string
  detail: string
  /** 엔진이 말한 모자란 것. 무엇을 하면 되는지의 문장이다. */
  todo: string[]
  conflicts: ConflictLine[]
  facts: { label: string; value: string }[]
}

const TEXT: Record<ResultState, { title: string; detail: string }> = {
  preparing: { title: "등록했어요. 추론 준비 중이에요", detail: "AI 엔진의 준비가 끝나면 추론할 수 있어요." },
  ready: { title: "등록했어요. 추론할 수 있어요", detail: "AI 엔진이 이 모델로 답할 준비를 마쳤어요. 우리 데이터에서 얼마나 잘 맞는지는 추론으로 직접 확인해 보세요." },
  conflict: { title: "등록했어요. 값이 맞지 않는 곳이 있어요", detail: "AAS에 적힌 값과 AI 엔진이 모델에서 본 값이 달라요." },
  blocked: { title: "등록했어요. 아직 추론할 수 없어요", detail: "AI 엔진이 추론에 필요한 것을 다 확인하지 못했어요." },
  failed: { title: "등록했어요. 추론 준비를 시작하지 못했어요", detail: "모델과 데이터셋의 등록은 저장됐어요." },
}

const UNKNOWN_PREP = "까닭을 아직 알 수 없어요."

// 판정의 fill(누가 채우나) → 할 일. 무엇이 모자란지(what)는 내부 이름이라 내지 않는다.
const FILL_TODO: Record<string, string> = {
  screen: "등록 화면에서 채울 값이 있어요.",
  aas: "Model Hub의 AAS를 고쳐야 하는 값이 있어요.",
  file: "파일을 고쳐 다시 올려야 하는 것이 있어요.",
  engine: "AI 엔진이 직접 확인해야 하는 값이 있어요. 지금 하실 일은 없어요.",
}
const UNKNOWN_TODO = "AI 엔진이 더 확인해야 하는 것이 있어요."

// 엔진 어긋남 열쇠 → 사람 말.
const CONFLICT_ITEM: Record<string, string> = {
  modality: "모달리티",
  output_dimensions: "출력 이름",
  output_names: "출력 이름",
  output_target: "타깃 열",
  output_labels: "라벨",
  class_labels: "라벨",
  file_extension: "모델 파일 확장자",
  ai_framework: "AI 프레임워크",
  python_version: "파이썬 버전",
  input_order: "입력 순서",
}
const UNKNOWN_ITEM = "그 밖의 값"

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

function valueText(v: unknown): string {
  if (typeof v === "string") return v || "—"
  if (typeof v === "number" || typeof v === "boolean") return String(v)
  if (Array.isArray(v)) {
    const names = v.map((x) => (isRecord(x) ? x.name : x)).filter((x): x is string | number => typeof x === "string" || typeof x === "number")
    return names.length ? names.join(", ") : "—"
  }
  return "—"
}

function first(conflict: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const k of keys) if (k in conflict) return conflict[k]
  return null
}

function conflictLines(v: RegistrationView): ConflictLine[] {
  return Object.entries(v.readiness?.conflicts ?? {}).map(([key, conflict]) => ({
    item: Object.hasOwn(CONFLICT_ITEM, key) ? CONFLICT_ITEM[key] : UNKNOWN_ITEM,
    // 값을 찾는 차례는 757707f lib/register/conflict-fix.ts 와 같다.
    aas: valueText(first(conflict, ["aas", "declared", "labels", "target"])),
    actual: valueText(first(conflict, ["actual", "registry", "file", "answer_keys"])),
  }))
}

function stateOf(v: RegistrationView, conflicts: ConflictLine[]): ResultState {
  if (v.registered.prepare_error) return "failed"
  if (!v.readiness) return "preparing"
  if (conflicts.length > 0) return "conflict"
  return v.readiness.state === "ready" ? "ready" : "blocked"
}

function factsOf(v: RegistrationView): ResultView["facts"] {
  const r = v.registered
  const d = r.dataset
  const out: ResultView["facts"] = [{ label: "모델", value: `${v.modelName} · 모델 ${r.ai_model_id} · 버전 ${r.ai_model_version_id}` }]
  const datasetName = d.title || d.name
  if (datasetName) {
    const how = r.from_row ? "" : d.reused ? " · 있던 데이터셋을 다시 썼어요" : " · 새로 등록했어요"
    out.push({ label: "데이터셋", value: `${datasetName}${how}` })
  }
  if (v.visibility) out.push({ label: "AI 페어 공개 범위", value: v.visibility === "public" ? "공개" : "비공개" })
  const attached = attachmentLine(r.hub_attachments)
  if (attached) out.push({ label: "Hub 첨부", value: attached })
  const why = unmatchedReasonLine(r.hub_attachments)
  if (why) out.push({ label: "못 담은 까닭", value: why })
  const training = trainingDatasetLine(parseTrainingDataset(v.trainingDataset), r.ai_model_version_id)
  if (training) out.push({ label: "학습 데이터셋", value: training })
  // code-words 는 모르는 낱말을 그대로 돌려준다 — 그런 줄은 빼고 잇는다.
  const known = (d.notes ?? []).filter((code) => notesLine([code]) !== code)
  if (known.length) out.push({ label: "알림", value: notesLine(known) })
  return out
}

export function resultView(v: RegistrationView): ResultView {
  const conflicts = conflictLines(v)
  const state = stateOf(v, conflicts)
  const failure = v.registered.prepare_error
  const todo = [...new Set((v.readiness?.missing ?? []).map((m) => (Object.hasOwn(FILL_TODO, m.fill) ? FILL_TODO[m.fill] : UNKNOWN_TODO)))]
  return {
    state,
    title: TEXT[state].title,
    detail: state === "failed" ? `${failureText(failure?.code)} ${TEXT.failed.detail}` : TEXT[state].detail,
    todo,
    conflicts,
    facts: factsOf(v),
  }
}

function failureText(code: string | undefined): string {
  const word = prepFailureWord(code)
  return word ? `${word}.` : UNKNOWN_PREP
}
