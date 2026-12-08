// 학습 결과 화면의 「묶음 받기 · 등록」 단추 상태 판단. 순수 모듈(React · fetch 를 모른다).
// 상태를 판단하는 곳은 registerView 한 함수다. 모르는 값은 「등록 꺼짐」으로 둔다.
import type { ReportRecord, TrainRunReport } from "./report-body"
import { isTerminal } from "./run-view"
import { verdictView } from "./report-view"

export const REFERENCE_NOTICE =
  "묶음 안 「참조」 폴더에는 학습 데이터 줄이 그대로 들어 있습니다. 본인 데이터라 학습을 시작한 사람에게만 내려가며, 묶음을 남에게 넘기면 그 줄도 함께 갑니다."
export const RUNNING_TEXT = "학습이 끝나면 여기에 묶음이 생깁니다"
export const NO_CANDIDATE_TEXT = "이 학습은 묶음을 만들기 전의 것이라 다시 올릴 묶음이 없습니다"
export const NOT_SET_NOTE = "합격 임계값 없이 학습했습니다 — 숫자를 보고 직접 판단하세요"
export const BELOW_TEXT = "합격 임계값 미달이라 등록하지 않았습니다. 묶음을 받아 직접 올릴 수는 있습니다"

export type RegisterKind =
  | "running"
  | "no_result"
  | "ready"
  | "not_set"
  | "below_threshold"
  | "linked"
  | "no_candidate"
  | "blocked"

// name 은 원래 모델 이름을 못 읽을 때의 이름이다. baseVersionId 가 있으면 화면이 그 모델 이름으로 바꿔 보낸다(trained-name).
// taskType 은 엔진이 그대로 읽는 낱말이다(등록 2 단계 task-of-problem 과 같은 셋) — 학습 레시피의 문제 유형을 옮기지 않고 그대로 싣는다(0256).
export type TrainedTask = "binary_classification" | "multiclass_classification" | "regression"
export type RegisterDraft = { name: string; taskType: TrainedTask; baseVersionId?: number }

const TRAINED_TASKS: readonly string[] = ["binary_classification", "multiclass_classification", "regression"] satisfies TrainedTask[]
const isTrainedTask = (v: unknown): v is TrainedTask => typeof v === "string" && TRAINED_TASKS.includes(v)

export type RegisterView = {
  kind: RegisterKind
  // 받기 단추. 묶음 · AASX 칸이 각각 찬 쪽만 켠다.
  bundle: boolean
  aasx: boolean
  // none = 단추 없음, on = 눌림, off = 꺼진 단추(까닭은 offReason).
  register: "none" | "on" | "off"
  // 받기 단추 아래 줄들. 받기가 켜지면 첫 줄은 기준 줄 안내다.
  lines: string[]
  offReason: string | null
  registeredText: string | null
  versionId: number | null
  // register 가 on 일 때만 있다.
  draft: RegisterDraft | null
}

const isRecord = (v: unknown): v is ReportRecord => typeof v === "object" && v !== null && !Array.isArray(v)
const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0
const absent = (v: unknown) => v === null || v === undefined

export { deployHref } from "@/lib/registry/model-links"

// 이름 · 종류 만들기. 옮길 수 없으면 null.
export function registerDraft(report: TrainRunReport): RegisterDraft | null {
  const { algorithm, problem_type: problem } = report.recipe
  const jobId = report.run.train_run_id
  if (typeof algorithm !== "string" || !algorithm.trim() || !isId(jobId)) return null
  const base = report.run.base_ai_model_version_id
  const named = { name: `${algorithm.trim()} 학습 ${jobId}`, ...(isId(base) ? { baseVersionId: base } : {}) }
  return isTrainedTask(problem) ? { ...named, taskType: problem } : null
}

const BASE: RegisterView = {
  kind: "no_result",
  bundle: false,
  aasx: false,
  register: "none",
  lines: [],
  offReason: null,
  registeredText: null,
  versionId: null,
  draft: null,
}

export function registerView(report: TrainRunReport, jobStatus: string | null): RegisterView {
  const result = report.result
  if (!isRecord(result)) {
    if (jobStatus === null || !isTerminal(jobStatus)) return { ...BASE, kind: "running", lines: [RUNNING_TEXT] }
    return { ...BASE, kind: "no_result", lines: [verdictView(report).text] }
  }
  const link = result.produced_model_version_id
  const bundle = isId(result.bundle_storage_object_id)
  const aasx = isId(result.aasx_storage_object_id)
  const download = { bundle, aasx, lines: bundle || aasx ? [REFERENCE_NOTICE] : [] }
  const off = (reason: string, extra: string[] = []): RegisterView => ({
    ...BASE,
    ...download,
    kind: "blocked",
    register: "off",
    lines: [...download.lines, ...extra],
    offReason: reason,
  })

  if (isId(link)) {
    return { ...BASE, ...download, kind: "linked", registeredText: `등록했습니다 — 모델 버전 ${link}`, versionId: link }
  }
  if (!absent(link)) return off("만든 모델 버전 칸의 값을 읽을 수 없어 등록하지 않았습니다")
  if (absent(result.bundle_storage_object_id) && absent(result.aasx_storage_object_id)) {
    return { ...BASE, kind: "no_candidate", lines: [NO_CANDIDATE_TEXT] }
  }
  if (!bundle || !aasx) return off("묶음과 AASX 중 한쪽만 있어 등록하지 않았습니다")

  const verdict = result.validation_verdict
  if (verdict === "below_threshold") {
    return { ...BASE, ...download, kind: "below_threshold", register: "off", offReason: BELOW_TEXT }
  }
  if (verdict !== "passed" && verdict !== "not_set") return off("합격 여부를 알 수 없어 등록하지 않았습니다")
  const draft = registerDraft(report)
  if (draft === null) return off("이 학습의 문제 유형 · 알고리즘을 모델 이름 · 종류로 옮길 수 없어 등록하지 않았습니다")
  const kind = verdict === "passed" ? "ready" : "not_set"
  return {
    ...BASE,
    ...download,
    kind,
    register: "on",
    lines: kind === "not_set" ? [...download.lines, NOT_SET_NOTE] : download.lines,
    draft,
  }
}
