// 「검토 및 등록」 에 띄울 등록 전 알림. React 없음.
// 규칙을 새로 쓰지 않는다: 2단계가 만든 판정(초안 · 읽은 파일 · checkDraft)을 이미 있는 검사에 넘길 뿐이다.
// 막는 것은 2단계(draft.checkDraft)에 있고, 여기 나오는 줄은 전부 알리기만 한다.
import { modelPlan } from "@/lib/register/bundle/tools"
import { answerOutputsNote, categoryOfFile, datasetTargetNote, modalityCategoryNote } from "@/lib/register/column-checks"
import type { AasFacts, Draft, DraftCheck, FileReads, MissingKey } from "@/lib/register/draft"
import { languageNotice } from "@/lib/register/language-gate"
import { taskMismatchLine } from "@/lib/register/task-mismatch"

export type Notice = {
  /** language 는 위 목록이 아니라 「AI 페어」 의 모델 카드 안에 보인다(review-step) — 화면에서 고칠 칸이 없다 */
  id: "language" | "answer-outputs" | "dataset-target" | "framework" | "modality" | "task"
  text: string
  /** 「고치러 가기」 가 데려갈 2단계 칸 */
  field: MissingKey
}

/** 알림이 보는 것만. 동료 등록 화면은 초안 전체가 없어 이만큼만 넘긴다. */
export type NoticeDraft = Pick<Draft, "path" | "modelFile" | "datasetFile" | "answerFile"> & { model: Pick<Draft["model"], "task"> }

export function noticesBefore(d: NoticeDraft, facts: AasFacts, check: Pick<DraftCheck, "inference" | "passThrough">, reads: FileReads): Notice[] {
  const body = check.inference.ok ? check.inference.body : null
  const builds = d.path === "files" && !check.passThrough
  const out: Notice[] = []
  const add = (id: Notice["id"], field: MissingKey, text: string | null | undefined) => {
    if (text) out.push({ id, field, text })
  }

  // 0343: AAS 프로그래밍 언어가 파이썬이 아니면 등록은 되지만 추론은 안 된다 — 등록 직전에도 놓치지 않게. ONNX 파일이면 돌아가므로 알리지 않는다.
  add("language", "model.file", languageNotice(facts.language, d.modelFile?.name))

  const answer = builds && d.answerFile && reads.of.answer === d.answerFile && reads.answer?.ok ? reads.answer.file.columns : []
  if (body) add("answer-outputs", "model.answer", answerOutputsNote(answer, body.output_dimensions.value)?.text)

  // head 는 타깃 열을 뺀 열을 준다 — 타깃을 못 찾았을 때만 파일의 열 전부다.
  const head = reads.of.dataset === d.datasetFile ? reads.head : null
  if (head?.ok && !head.targetFound) add("dataset-target", "dataset.file", datasetTargetNote(head.columns, facts.prefill.outputTarget.value))

  const plan = builds && d.modelFile ? modelPlan(d.modelFile.name, facts.tool, false) : null
  if (plan && plan.kind !== "blocked") add("framework", "model.file", plan.note)

  if (d.datasetFile) add("modality", "dataset.file", modalityCategoryNote(body?.modality.value ?? "", categoryOfFile(d.datasetFile.name)))

  add("task", "model.task", taskMismatchLine(d.model.task, body?.problem.value ?? ""))
  return out
}
