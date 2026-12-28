// 등록한 뒤 「추론 준비」(올리기 잡)를 계속 지켜보는 화면의 순수 부분. React · fetch 없음.
// 잡 상태 · 모델 판 상태 · 로그 출처 → 단계 띠 · 상태 낱말 · 끝난 순간의 알림 글.
import type { RegistrationView } from "@/lib/data-source/contract"
import type { ModelVersionStatus, PrepJobBody } from "@/lib/deploy-engine/client"
import { isNeedsReviewJob } from "@/lib/register/prep-job-view"

/** 화면이 지켜보는 것: 엔진의 올리기 잡(없을 수 있다)과 그 판의 모델 판 상태(잡이 끝난 뒤에 읽는다). */
export type LiveInfo = {
  job: PrepJobBody | null
  version: ModelVersionStatus | null
  /** 로그 줄의 출처 낱말 중 가장 나중 것(build · trial · engine …). 줄이 없으면 null. */
  lastOrigin: string | null
  /** 준비 로그의 끝 줄(원문) · 줄 없음. 실패 안내가 까닭을 좁힐 때 쓴다. 로그를 아직 못 읽었으면 없다. */
  log?: { tail: string | null; empty: boolean } | null
}

/** 로그 줄들 → 실패 안내가 쓰는 끝 줄 · 줄 없음. 처음 읽기 전이면 null. 줄 없음은 잡이 끝난 뒤(settled)에만 참이다 — 도는 중의 빈 로그는 아직 모르는 것이다.
 * 보존 기간이 지나 지워진 로그(expired)는 빈 것이 아니라 모르는 것이다. */
export function logSummaryOf(lines: readonly { text: string }[], loaded: boolean, settled: boolean, expired = false): { tail: string | null; empty: boolean } | null {
  if (!loaded) return null
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].text.trim()) return { tail: lines[i].text.trim(), empty: false }
  return { tail: null, empty: settled && !expired && lines.length === 0 }
}

/** 기다림(줄 몇 번째) · 진행 중 · 성공 · 실패 · 확인 필요. */
export type WatchPhase = "waiting" | "running" | "succeeded" | "failed" | "review"

export function phaseOf(job: Pick<PrepJobBody, "status" | "error"> | null | undefined): WatchPhase {
  if (!job) return "waiting"
  if (isNeedsReviewJob(job)) return "review"
  if (job.status === "running") return "running"
  if (job.status === "succeeded") return "succeeded"
  if (job.status === "failed") return "failed"
  return "waiting"
}

/** 잡이 더 움직이지 않는 상태인가(성공 · 실패 · 확인 필요). */
export const isSettled = (phase: WatchPhase): boolean => phase === "succeeded" || phase === "failed" || phase === "review"

/** 「대기 3번째 · 2번째 시도」 처럼 순번 · 시도 한 줄. 알 것이 없으면 null. */
export function queueLine(job: Pick<PrepJobBody, "status" | "queue_position" | "attempt" | "max_attempts"> | null | undefined): string | null {
  if (!job) return null
  const parts: string[] = []
  if (job.status === "queued" && typeof job.queue_position === "number" && job.queue_position > 0) parts.push(`대기 ${Math.round(job.queue_position)}번째`)
  if (typeof job.attempt === "number" && job.attempt > 1) parts.push(typeof job.max_attempts === "number" && job.max_attempts >= job.attempt ? `${job.attempt}번째 시도 (최대 ${job.max_attempts})` : `${job.attempt}번째 시도`)
  return parts.length ? parts.join(" · ") : null
}

// ---- 단계 띠 ------------------------------------------------------------------------------------------

export type StageKey = "scan" | "match" | "build" | "trial" | "output"
export type StageState = "done" | "current" | "failed" | "review" | "pending"

/** 엔진 관문 순서(DeployEngine prep/gates.py): 검사 → 맞대기 → 빌드 → 시험 → 출력. 이름은 「한국어 (English)」 꼴. */
export const STAGES: readonly { key: StageKey; name: string; hint: string }[] = [
  { key: "scan", name: "검사 (Scan)", hint: "올린 파일에 위험한 코드가 없는지, 끝까지 읽을 수 있는지 살펴봐요." },
  { key: "match", name: "맞대기 (Match)", hint: "AAS 에 적은 값과 모델 파일이 서로 맞는지 맞대 봐요." },
  { key: "build", name: "이미지 짓기 (Build)", hint: "모델을 돌릴 실행 환경(컨테이너 이미지)을 만들어요. requirements 에 적은 패키지를 설치해요." },
  { key: "trial", name: "시험 실행 (Trial)", hint: "모델을 한 번 띄워 기준 입력을 넣어 봐요." },
  { key: "output", name: "출력 확인 (Output check)", hint: "시험에서 나온 답이 기준 답, 출력 이름과 맞는지 확인해요." },
]

// 실패 코드 → 멈춘 단계(STAGES 의 자리). 묶음을 받아 푸는 단계는 띠에 따로 없어 첫 단계에 합친다.
// 엔진은 진행률 칸을 주지 않는다 — 어느 단계인지는 로그 출처와 이 코드로 짐작한 값이다(아래 stageStrip).
const FAIL_STAGE: Readonly<Record<string, number>> = {
  "prep.model_file_missing": 0,
  "prep.bundle_unreadable": 0,
  "prep.hash_mismatch": 0,
  "prep.scan_malicious": 0,
  "prep.scan_unreadable": 0,
  "prep.cannot_launch": 1,
  "prep.build_failed": 2,
  "prep.trial_failed": 3,
  "prep.agent_lost": 3,
  "prep.opened_files_mismatch": 3,
  "prep.output_mismatch": 4,
  "prep.reference_missing": 4,
  "prep.output_unverified": 4,
}

/** 이 실패 코드가 멈춘 단계의 자리(0~4). 모르면 null. */
export const failStageIndex = (code: string | null | undefined): number | null => (code && Object.hasOwn(FAIL_STAGE, code) ? FAIL_STAGE[code] : null)

// 도는 중인 단계 짐작: build 줄이 오면 이미지 짓기, trial 줄이 오면 시험 실행. 줄이 없거나 engine 줄뿐이면 검사 · 맞대기를 도는 중으로 본다.
// 출력 확인은 시험이 끝난 뒤 엔진이 하는 일이라 로그 출처로는 알 수 없다 — 시험 실행에서 성공으로 건너뛴다.
function runningIndex(lastOrigin: string | null): number {
  if (lastOrigin === "build") return 2
  if (lastOrigin === "trial") return 3
  return 0
}

export type StageStrip = {
  stages: { key: StageKey; name: string; hint: string; state: StageState }[]
  /** 어느 단계에서 멈췄는지 · 도는 중인지 알 수 있나. 모르면 false 이고 화면이 그렇게 말한다. */
  known: boolean
}

// 엔진 판정(readiness)의 엇갈림 중 출력 확인 단계의 것(prep/output_match.py: output_names · output_target · output_labels …).
// 시험 · 답 맞대기가 통과해도 이것이 있으면 판정은 risk 이고 온라인 추론이 열리지 않는다 — 띠도 「끝남」 이 아니라 「확인 필요」 다(0343 판 24).
export const OUTPUT_CONFLICT_KEYS: readonly string[] = ["output_names", "output_dimensions", "output_target", "output_labels", "class_labels"]

/** 판정 엇갈림에 출력 확인 단계의 것이 있나. */
export const hasOutputConflict = (conflicts: Readonly<Record<string, unknown>> | null | undefined): boolean => !!conflicts && OUTPUT_CONFLICT_KEYS.some((k) => Object.hasOwn(conflicts, k))

/** 단계 띠. 성공이면 모두 done, 기다리는 중이면 모두 pending, 확인 필요면 검사만 review(나머지는 지났다).
 * conflicts(끝난 뒤 읽은 판정의 엇갈림)에 출력 쪽 것이 있으면 출력 확인 칸은 review 다. */
export function stageStrip(phase: WatchPhase, job: Pick<PrepJobBody, "error"> | null | undefined, lastOrigin: string | null, conflicts?: Readonly<Record<string, unknown>> | null): StageStrip {
  const at = (cur: number | null, mark: StageState): StageStrip["stages"] =>
    STAGES.map((s, i) => ({ ...s, state: cur === null ? "pending" : i < cur ? "done" : i === cur ? mark : "pending" }))
  const output = (i: number, passed: StageState): StageState => (i === STAGES.length - 1 && hasOutputConflict(conflicts) ? "review" : passed)
  switch (phase) {
    case "succeeded":
      return { known: true, stages: STAGES.map((s, i) => ({ ...s, state: output(i, "done") })) }
    case "waiting":
      return { known: true, stages: at(null, "pending") }
    case "running":
      return { known: lastOrigin === "build" || lastOrigin === "trial", stages: at(runningIndex(lastOrigin), "current") }
    case "review":
      // 모든 관문을 지났으나 검사가 의심으로 남아 사람이 본다.
      return { known: true, stages: STAGES.map((s, i) => ({ ...s, state: i === 0 ? ("review" as const) : output(i, "done") })) }
    case "failed": {
      const code = job?.error?.code
      const idx = failStageIndex(code)
      return { known: idx !== null, stages: at(idx, "failed") }
    }
  }
}

/**
 * 띠를 한 칸씩 따라 그린다(12-23 사람: 엔진이 몇 초 만에 끝나도 1 → 2 → 3 이 차례로 끝남이 되고 멈춘 곳이 빨개져야 한다).
 * target 은 엔진이 말한 지금 띠, shown 은 지금까지 그린 칸 수(0~5). 그린 칸 앞은 끝남, 그린 칸 자리가 target 의 그 칸이면 그 상태, 아직 따라가는 중이면 「하는 중」.
 */
export function pacedStages(target: StageStrip["stages"], shown: number): StageStrip["stages"] {
  if (doneAfterStop(target)) return target
  const goal = paceGoal(target)
  const at = Math.min(shown, goal)
  return target.map((s, i) => {
    if (i < at) return { ...s, state: "done" as const }
    if (i === at) return { ...s, state: at === goal ? s.state : ("current" as const) }
    return { ...s, state: "pending" as const }
  })
}

/** 멈춘 칸 뒤에 끝난 칸이 있는 띠(검사만 확인 필요 · 나머지 끝남)는 차례로 따라 그릴 수 없다 — 그대로 보인다. 출력 확인만 확인 필요인 띠는 따라 그린다. */
const doneAfterStop = (target: StageStrip["stages"]): boolean => {
  const i = target.findIndex((s) => s.state !== "done")
  return i !== -1 && target.slice(i + 1).some((s) => s.state === "done")
}

/** 따라 그릴 칸 수: 끝남이 이어진 칸 수(멈춘 칸 뒤에 끝난 칸이 있는 띠는 따라 그리지 않고 그대로 — 0, 곧 바로 따라잡음). */
export function paceGoal(target: StageStrip["stages"]): number {
  if (doneAfterStop(target)) return 0
  const i = target.findIndex((s) => s.state !== "done")
  return i === -1 ? target.length : i
}

// ---- 끝난 순간의 알림 ---------------------------------------------------------------------------------

export type SettleNotice = { tone: "ok" | "err" | "warn"; text: string }

/** 지켜보는 동안 도는 중에서 끝남으로 넘어간 순간 화면 안에 띄울 한 줄. 끝나지 않았으면 null. 알림 종의 토스트와 따로 화면 안에서만 보인다. */
export function settleNotice(phase: WatchPhase): SettleNotice | null {
  if (phase === "succeeded") return { tone: "ok", text: "추론 준비가 끝났어요. 아래에서 결과를 확인해 보세요." }
  if (phase === "failed") return { tone: "err", text: "추론 준비가 멈췄어요. 아래에서 어디가 문제인지 확인해 보세요." }
  if (phase === "review") return { tone: "warn", text: "사람이 확인해야 하는 것이 있어요. 아래 안내를 확인해 보세요." }
  return null
}

// ---- 지켜본 것을 등록 한 건에 얹기 --------------------------------------------------------------------

/**
 * 등록 직후의 한 건(RegistrationView)에 지금 엔진이 말하는 것을 덮는다: 준비 잡 · 판정(readiness).
 * 잡이 있으면 「준비를 시작하지 못함」 오류는 지난 일이라 치운다(다시 준비로 시작한 경우). 엔진이 아직 말하지 않은 칸은 원래 값을 둔다.
 */
export function withLive(view: RegistrationView, live: LiveInfo | null): RegistrationView {
  if (!live || (!live.job && !live.version)) return view
  const versionPrepare = live.version?.prepare ?? null
  const prepare = live.job ? { job_id: live.job.job_id, status: live.job.status } : versionPrepare ? { job_id: versionPrepare.job_id, status: versionPrepare.status } : view.registered.prepare
  const started = live.job !== null || versionPrepare !== null
  // 잡이 도는 동안 모델 판의 판정은 지난 준비의 것일 수 있어 쓰지 않는다. 끝난 뒤(또는 잡을 모를 때)에만 읽은 값을 쓴다.
  const settled = !live.job || isSettled(phaseOf(live.job))
  return {
    ...view,
    readiness: settled ? (live.version?.readiness ?? view.readiness) : null,
    registered: { ...view.registered, prepare, prepare_error: started ? null : view.registered.prepare_error },
  }
}

/** 로그 줄들에서 지금 단계를 짐작할 출처 낱말: 가장 나중의 build · trial 줄, 없으면 마지막 줄의 출처. 줄이 없으면 null. */
export function lastOriginOf(lines: readonly { origin: string }[]): string | null {
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].origin === "build" || lines[i].origin === "trial") return lines[i].origin
  return lines.length ? lines[lines.length - 1].origin : null
}
