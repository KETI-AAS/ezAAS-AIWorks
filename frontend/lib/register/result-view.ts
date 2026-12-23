// 등록 답 + 엔진 준비 판정 → 결과 화면이 그릴 상태 · 글 · 등록 값 줄. React 없음.
// 지어내지 않는다: 답에 없는 값의 줄은 만들지 않고, 모르는 code 는 화면에 내지 않는다.
import type { RegistrationView } from "@/lib/data-source/contract"
import { attachmentLine, unmatchedReasonLine } from "@/lib/register/aasx-source"
import { missingWhatWord, notesLine, prepFailureWord } from "@/lib/register/code-words"
import { failureView, type FailureView } from "@/lib/register/prep-failure"
import { hasOutputConflict, phaseOf, queueLine, stageStrip, type LiveInfo, type StageStrip, type WatchPhase } from "@/lib/register/prep-watch"
import { parseTrainingDataset, trainingDatasetLine } from "@/lib/register/training-dataset-line"

export type ResultState = "preparing" | "ready" | "conflict" | "blocked" | "failed" | "review"

export type ConflictLine = { item: string; aas: string; actual: string }

export type ResultView = {
  state: ResultState
  title: string
  detail: string
  /** 엔진이 말한 모자란 것. 무엇을 하면 되는지의 문장이다. */
  todo: string[]
  /** 엔진이 말한 모자란 것 중 이름을 아는 것: 「무엇 — 어떻게」 한 줄씩. */
  missingItems: string[]
  conflicts: ConflictLine[]
  facts: { label: string; value: string }[]
  /** 지켜보는 중일 때만: 기다림 · 진행 중 · 성공 · 실패 · 확인 필요. */
  phase: WatchPhase | null
  /** 「대기 3번째 · 2번째 시도」 한 줄. 없으면 null. */
  queue: string | null
  /** 단계 띠. 지켜보지 않는 화면(견본 · 지켜보기 전)은 null. */
  strip: StageStrip | null
  /** 멈췄을 때만: 어느 단계 · 어느 입력 · 무엇을 하면 되나. */
  failure: FailureView | null
  /** 접힌 「자세히」 에만 보이는 엔진 원문(코드 · 글). 멈추지 않았으면 null. 화면의 다른 곳에는 내지 않는다. */
  engineDetail: { code: string | null; message: string | null } | null
  /** 출력 확인이 「확인 필요」 인 까닭 한 줄(판정 엇갈림의 출력 쪽 것). 없으면 null. */
  outputCheck: string | null
}

const TEXT: Record<ResultState, { title: string; detail: string }> = {
  preparing: { title: "등록했어요. 추론 준비 중이에요", detail: "AI 엔진의 준비가 끝나면 추론할 수 있어요." },
  ready: { title: "등록했어요. 추론할 수 있어요", detail: "AI 엔진이 이 모델로 답할 준비를 마쳤어요. 우리 데이터에서 얼마나 잘 맞는지는 추론으로 직접 확인해 보세요." },
  conflict: { title: "등록했어요. 값이 맞지 않는 곳이 있어요", detail: "AAS에 적힌 값과 AI 엔진이 모델에서 본 값이 달라요." },
  blocked: { title: "등록했어요. 아직 추론할 수 없어요", detail: "AI 엔진이 추론에 필요한 것을 다 확인하지 못했어요." },
  failed: { title: "등록했어요. 추론 준비를 시작하지 못했어요", detail: "모델과 데이터셋의 등록은 저장됐어요." },
  review: { title: "등록했어요. 사람이 확인해야 해요", detail: "검사가 의심스러운 곳을 찾아서 관리자가 확인해요. 승인되면 추론할 수 있어요. 이 화면이 결정을 계속 확인해요." },
}
// 준비 잡을 지켜보는 중의 글(견본 · 지켜보기 전에는 위 preparing 글 그대로).
const WATCH_TEXT = {
  waiting: { title: "등록했어요. 준비 순서를 기다리고 있어요", detail: "AI 엔진이 다른 준비를 끝내면 바로 시작해요. 이 화면을 닫아도 준비는 이어져요." },
  running: { title: "등록했어요. 추론 준비를 하고 있어요", detail: "AI 엔진이 모델을 한 번 띄워 보며 확인해요. 보통 몇 십 초에서 몇 분 걸려요." },
  checking: { title: "등록했어요. 준비 결과를 확인하고 있어요", detail: "AI 엔진이 준비를 마쳤어요. 결과를 읽어 오고 있어요." },
  noJudgement: { title: "등록했어요. 아직 추론할 수 없어요", detail: "AI 엔진이 준비는 마쳤지만 추론해도 되는지 판정을 주지 않았어요." },
  stopped: { title: "등록했어요. 추론 준비가 멈췄어요", detail: "모델과 데이터셋의 등록은 저장됐어요." },
} as const

const UNKNOWN_PREP = "까닭을 아직 알 수 없어요."

// 판정의 fill(누가 채우나) → 할 일. 무엇이 모자란지(what)는 내부 이름이라 내지 않는다.
const FILL_TODO: Record<string, string> = {
  screen: "등록 화면에서 채울 값이 있어요.",
  aas: "AAS의 값을 고쳐야 해요.",
  file: "파일을 고쳐 다시 올려야 하는 것이 있어요.",
  engine: "AI 엔진이 직접 확인해야 하는 값이 있어요. 지금 하실 일은 없어요.",
}
const UNKNOWN_TODO = "AI 엔진이 더 확인해야 하는 것이 있어요."
// 모자란 것 한 칸의 할 일(이름을 아는 것만 「무엇 — 어떻게」 로 적는다).
const FILL_HOW: Record<string, string> = {
  screen: "등록 화면에서 채워 주세요",
  aas: "AAS 를 고쳐 주세요",
  file: "파일을 고쳐 다시 올려 주세요",
  engine: "AI 엔진이 직접 확인해요",
}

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

const names = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])
const listed = (xs: string[]) => (xs.length ? `(${xs.length > 4 ? `${xs.slice(0, 4).join(" · ")} 외 ${xs.length - 4}개` : xs.join(" · ")})` : "")

/** 판정 엇갈림의 출력 쪽 것 → 한 줄. 엔진 prep/output_match.py 의 칸: output_names {declared · answer_keys · absent · undescribed} · output_target {target · answer_keys}. */
export function outputCheckLine(conflicts: Readonly<Record<string, unknown>> | null | undefined): string | null {
  if (!hasOutputConflict(conflicts)) return null
  const c = conflicts as Record<string, unknown>
  const parts: string[] = []
  const n = isRecord(c.output_names) ? c.output_names : null
  if (n) {
    const declared = names(n.declared)
    const keys = names(n.answer_keys)
    const extra = names(n.undescribed)
    const absent = names(n.absent)
    let line = `출력 이름이 AAS 와 달라요 — AAS 출력 ${declared.length}개${listed(declared)}, 모델 답의 열쇠 ${keys.length}개${listed(keys)}`
    if (extra.length) line += `, AAS 에 없는 답 ${extra.length}개${listed(extra)}`
    if (absent.length) line += `, 답에 없는 AAS 출력 ${absent.length}개${listed(absent)}`
    parts.push(line)
  }
  const t = isRecord(c.output_target) ? c.output_target : null
  if (t) parts.push(`타깃 열${typeof t.target === "string" && t.target ? `(${t.target})` : ""}이 모델 답에 없어요`)
  if (Object.hasOwn(c, "output_labels") || Object.hasOwn(c, "class_labels")) parts.push("모델이 낸 라벨이 AAS 라벨 목록에 없어요")
  if (Object.hasOwn(c, "output_dimensions") && !n) parts.push("출력 정의가 모델 답과 달라요")
  return `${parts.join(" · ")}. 이대로는 추론할 수 없어요 — AAS 출력 정의를 모델 답에 맞춰 주세요.`
}

function stateOf(v: RegistrationView, conflicts: ConflictLine[], live?: LiveInfo): ResultState {
  if (v.registered.prepare_error) return "failed"
  if (live?.job) {
    const phase = phaseOf(live.job)
    if (phase === "waiting" || phase === "running") return "preparing"
    if (phase === "failed") return "failed"
    if (phase === "review") {
      const decision = live.version?.review?.decision
      if (decision === "rejected") return "failed"
      if (decision !== "approved") return "review"
    }
    // 성공(또는 승인된 확인 필요): 모델 판 상태를 읽기 전이면 읽는 중, 읽었는데 판정이 없으면 판정 없음.
    if (!v.readiness) return live.version === null ? "preparing" : "blocked"
  }
  if (!v.readiness) return "preparing"
  if (conflicts.length > 0) return "conflict"
  return v.readiness.state === "ready" ? "ready" : "blocked"
}

function factsOf(v: RegistrationView): ResultView["facts"] {
  const r = v.registered
  // 등록 서버가 행을 숨긴 대신된 판: 모르는 값(이름 · 모델 번호 · 데이터셋)은 줄을 만들지 않는다.
  if (v.rowHidden) return [{ label: "모델", value: `버전 ${r.ai_model_version_id} · 이름 · 데이터셋은 등록 서버가 보여 주지 않아요` }]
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

export function resultView(v: RegistrationView, live?: LiveInfo): ResultView {
  const conflicts = conflictLines(v)
  const state = stateOf(v, conflicts, live)
  const phase = live ? phaseOf(live.job) : null
  const missing = v.readiness?.missing ?? []
  const todo = [...new Set(missing.map((m) => (Object.hasOwn(FILL_TODO, m.fill) ? FILL_TODO[m.fill] : UNKNOWN_TODO)))]
  const missingItems = [
    ...new Set(
      missing.flatMap((m) => {
        const word = missingWhatWord(m.what)
        return word ? [`${word} — ${Object.hasOwn(FILL_HOW, m.fill) ? FILL_HOW[m.fill] : "AI 엔진이 더 확인해야 해요"}`] : []
      }),
    ),
  ]
  // 멈춘 까닭: 준비를 맡기다 낸 오류(등록 답)가 먼저, 아니면 잡이 낸 오류. 관리자가 거절한 판은 거절 안내.
  const rejected = state === "failed" && live?.version?.review?.decision === "rejected"
  const start = v.registered.prepare_error
  const jobError = live?.job?.error ?? null
  const failure = state !== "failed" ? null : rejected ? failureView("review.rejected") : start ? failureView(start.code) : failureView(jobError?.code, jobError?.detail, live?.log)
  const text =
    state === "preparing" && live
      ? phase === "waiting"
        ? WATCH_TEXT.waiting
        : phase === "running"
          ? WATCH_TEXT.running
          : WATCH_TEXT.checking
      : state === "blocked" && live && !v.readiness
        ? WATCH_TEXT.noJudgement
        : state === "failed" && live?.job && !start
          ? WATCH_TEXT.stopped
          : TEXT[state]
  const jobCode = start?.code ?? jobError?.code
  return {
    state,
    title: text.title,
    detail: state === "failed" ? `${rejected ? "관리자가 이 모델 파일을 거절했어요." : failureText(jobCode)} ${TEXT.failed.detail}` : text.detail,
    todo,
    missingItems,
    conflicts,
    facts: factsOf(v),
    phase,
    queue: live?.job ? queueLine(live.job) : null,
    // 12-23 사람: 다섯 단계는 처음부터 그대로 있고, 로그를 받는 대로 끝남 · 하는 중 · 멈춤(빨강)을 칠한다.
    // 엔진에 준비를 맡긴 판이면 잡을 아직 못 읽었어도 띠를 「기다림」 으로 세운다(맡기지 못한 판은 띠 없음).
    // 끝난 뒤 읽은 판정에 출력 쪽 엇갈림이 있으면 출력 확인 칸은 「확인 필요」(0343: 시험 · 답 맞대기는 통과했는데 판정은 risk).
    strip: live && (live.job || v.registered.prepare) ? stageStrip(live.job ? (phase ?? "waiting") : "waiting", live.job, live.lastOrigin, v.readiness?.conflicts) : null,
    failure,
    engineDetail: failure ? { code: jobCode ?? null, message: start ? null : (jobError?.message ?? null) } : null,
    outputCheck: state === "failed" || state === "preparing" ? null : outputCheckLine(v.readiness?.conflicts),
  }
}

function failureText(code: string | undefined): string {
  const word = prepFailureWord(code)
  return word ? `${word}.` : UNKNOWN_PREP
}
