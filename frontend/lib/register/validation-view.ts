// 등록 결과의 「묶음 검증」 카드(모델 · 데이터셋) 한 장마다의 검사 줄. React 없음.
// 값은 결과 화면이 이미 받는 것만 옮긴다 — 업로드 검사 잡 · 보안 스캔 · 학습 스키마 맞추기 · 엔진 판정(명판) · 데이터셋 등록 응답.
// 없는 값은 지어내지 않고 「대기 / 판정 아님 / 알 수 없음」 으로 두며, 통과(ok)는 그 값이 실제로 통과를 말할 때만이다.
import { READY_UNCOMPARED_WORD } from "@/lib/register/code-words"
import type { ReviewInfo } from "@/lib/de/client"
import type { Registered, RegResult, TrainContractSynced } from "@/lib/register/client"
import { noteWord, prepFailureWord } from "@/lib/register/code-words"
import { prepJobView, type PrepJobLike } from "@/lib/register/prep-job-view"
import type { ReadinessView } from "@/lib/register/readiness-view"
import { trainContractText } from "@/lib/register/train-contract-text"
import { datasetNameText } from "@/lib/registry/dataset-name"

export type Tone = "wait" | "run" | "ok" | "err" | "warn"

export type CheckLine = { key: string; label: string; tone: Tone; word: string; text: string | null }

export type ValidationGroup = {
  key: "model" | "dataset"
  title: string
  tone: Tone
  word: string
  lines: CheckLine[]
}

// 학습 계약 맞추기: 시작 전(null) · 도는 중 · 끝(결과)
export type ContractPhase = { phase: "pending" } | { phase: "done"; result: RegResult<TrainContractSynced> } | null

export type ValidationInput = {
  result: Registered
  job: PrepJobLike | null
  jobId: number | null
  prepareError: Registered["prepare_error"]
  finished: boolean
  scanVerdict: string | null | undefined
  view: ReadinessView | null
  contract: ContractPhase
  // 확인 필요 판의 관리자 결정(모델 판 GET 의 review). 모르면 없음 — 결정 전 「확인 필요」 로 보인다.
  review?: ReviewInfo | null
}

const AFTER_JOB = "업로드 검사가 끝나면 나옵니다"

function jobLine(i: ValidationInput): CheckLine {
  const label = "업로드 검사 (Upload check)"
  if (i.prepareError) return { key: "job", label, tone: "err", word: "시작하지 못함", text: prepFailureWord(i.prepareError.code) }
  if (i.jobId === null) return { key: "job", label, tone: "wait", word: "시작 전", text: null }
  if (!i.job) return { key: "job", label, tone: "wait", word: "기다리는 중", text: null }
  const v = prepJobView(i.job, { review: i.review, readinessState: i.view?.state })
  return { key: "job", label, tone: v.tone, word: v.word, text: v.detail }
}

const SCAN: Record<string, { tone: Tone; word: string }> = {
  clean: { tone: "ok", word: "이상 없음" },
  suspicious: { tone: "warn", word: "검토 필요" },
  malicious: { tone: "err", word: "위험" },
  not_scanned: { tone: "wait", word: "검사 안 함" },
}

function scanLine(i: ValidationInput): CheckLine {
  const label = "보안 스캔 (Security scan)"
  if (!i.finished) return { key: "scan", label, tone: "wait", word: "대기", text: AFTER_JOB }
  const hit = i.scanVerdict ? SCAN[i.scanVerdict] : undefined
  if (!hit) return { key: "scan", label, tone: "wait", word: "결과 없음", text: i.view?.scanText ?? null }
  return { key: "scan", label, tone: hit.tone, word: hit.word, text: i.view?.scanText ?? null }
}

const READY_WORD: Record<string, { tone: Tone; word: string }> = {
  ready: { tone: "ok", word: "확인됨" },
  risk: { tone: "warn", word: "엇갈림" },
  degraded: { tone: "warn", word: "빠진 것" },
  blocked: { tone: "err", word: "쓸 수 없음" },
}

function plateLine(i: ValidationInput): CheckLine {
  const label = "AAS 명판 대조 (Nameplate check)"
  if (!i.finished) return { key: "plate", label, tone: "wait", word: "대기", text: AFTER_JOB }
  const v = i.view
  if (!v || !v.judged) return { key: "plate", label, tone: "wait", word: "판정 아님", text: v?.stateLabel ?? null }
  if (v.answersNotCompared) return { key: "plate", label, tone: "ok", word: READY_UNCOMPARED_WORD, text: "기준 답이 없어 값은 맞대지 않았습니다" }
  const hit = (v.state ? READY_WORD[v.state] : undefined) ?? { tone: "warn" as Tone, word: v.state ?? "확인 필요" }
  const counts = [v.reasons.length > 0 ? `빠진 것 ${v.reasons.length}` : null, v.conflicts.length > 0 ? `엇갈림 ${v.conflicts.length}` : null].filter(Boolean)
  return { key: "plate", label, tone: hit.tone, word: hit.word, text: counts.length > 0 ? `${v.stateLabel} — ${counts.join(" · ")}` : v.stateLabel }
}

function contractLine(i: ValidationInput): CheckLine {
  const label = "학습 스키마 (Training schema)"
  const c = i.contract
  if (!c) return i.finished ? { key: "contract", label, tone: "run", word: "맞추는 중", text: null } : { key: "contract", label, tone: "wait", word: "대기", text: AFTER_JOB }
  if (c.phase === "pending") return { key: "contract", label, tone: "run", word: "맞추는 중", text: null }
  const r = c.result
  const text = trainContractText(r)
  if (!r.ok) return { key: "contract", label, tone: "err", word: "맞추지 못함", text }
  switch (r.data.status) {
    case "written":
    case "unchanged":
      return { key: "contract", label, tone: "ok", word: "맞춤", text }
    case "not_judged":
      return { key: "contract", label, tone: "wait", word: "판정 전", text }
    case "skipped":
      return { key: "contract", label, tone: "warn", word: "적지 않음", text }
  }
}

/** 한 카드 줄들의 합: 실패 > 확인 필요 > 도는 중 > 전부 통과 > (끝나기 전) 대기 > 일부 결과 없음. 통과는 모든 줄이 통과일 때만이다. */
export function rollUp(lines: CheckLine[], finished: boolean): { tone: Tone; word: string } {
  if (lines.some((l) => l.tone === "err")) return { tone: "err", word: "검증 실패" }
  if (lines.some((l) => l.tone === "warn")) return { tone: "warn", word: "확인 필요" }
  if (lines.some((l) => l.tone === "run")) return { tone: "run", word: "검증 중" }
  if (lines.every((l) => l.tone === "ok")) return { tone: "ok", word: lines.some((l) => l.word === READY_UNCOMPARED_WORD) ? READY_UNCOMPARED_WORD : "검증 통과" }
  return { tone: "wait", word: finished ? "일부 결과 없음" : "대기" }
}

function datasetLines(r: Registered): CheckLine[] {
  const d = r.dataset
  const notes = d.notes ?? []
  const fromRequest = !r.from_row && r.aasx_source !== undefined // 등록 요청의 응답이 있어야 읽기 알림이 실제로 비었는지 안다(주소로 다시 연 결과는 알림을 못 받는다 — 행에 출처가 남아 있어도 같다)
  return [
    { key: "dataset", label: "등록", tone: "ok", word: "등록됨", text: `${d.ai_dataset_id} · ${datasetNameText(d.name)}${d.reused ? " (이미 등록된 데이터셋)" : ""}` },
    d.aid_version_id > 0
      ? { key: "version", label: "등록 버전", tone: "ok", word: "정해짐", text: `${d.aid_version_id} · ${d.version}` }
      : { key: "version", label: "등록 버전", tone: "wait", word: "미정", text: null },
    notes.length > 0
      ? { key: "notes", label: "읽기 알림", tone: "warn", word: `알림 ${notes.length}건`, text: notes.map(noteWord).join(" · ") }
      : fromRequest
        ? { key: "notes", label: "읽기 알림", tone: "ok", word: "알림 없음", text: null }
        : { key: "notes", label: "읽기 알림", tone: "wait", word: "알 수 없음", text: "다시 연 결과라 읽기 알림은 받지 못했습니다" },
  ]
}

export function validationGroups(i: ValidationInput): ValidationGroup[] {
  const model = [jobLine(i), scanLine(i), plateLine(i), contractLine(i)]
  const data = datasetLines(i.result)
  // 확인 필요 판이 관리자 결정을 받았으면(승인 · 거절) 카드 머리도 그 결정 낱말 — 줄 합(rollUp)이 남은 「검토 필요」 줄로 「확인 필요」 를 계속 내지 않게(0171 걷기 ⑤-9)
  const phase = i.job && !i.prepareError ? prepJobView(i.job, { review: i.review, readinessState: i.view?.state }).phase : null
  const m = phase && phase !== "pending" ? { tone: model[0].tone, word: model[0].word } : rollUp(model, i.finished)
  // 데이터셋 카드는 검사를 돌리지 않는다 — 등록 응답이 준 사실만 보이므로 「검증」 말을 쓰지 않는다.
  const d: { tone: Tone; word: string } = data.some((l) => l.tone === "warn")
    ? { tone: "warn", word: "확인 필요" }
    : data.every((l) => l.tone === "ok")
      ? { tone: "ok", word: "문제 없음" }
      : { tone: "wait", word: "일부 미정" }
  return [
    { key: "model", title: `모델 · 버전 ${i.result.ai_model_version_id}`, ...m, lines: model },
    { key: "dataset", title: `데이터셋 · ${datasetNameText(i.result.dataset.name)}`, ...d, lines: data },
  ]
}
