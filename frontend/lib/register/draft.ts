// 등록 2단계 초안: 사람이 넣은 값과 파일, 파일을 읽은 결과, 그리고 「무엇이 모자라나」. React · fetch 없음.
// 판정은 옮겨 온 조각을 부른다 — 파일 칸 상태는 step2-choice, 묶음 재료는 bundle/materials, 추론 칸은 inference-from-aas.
import type { AasEnvironment } from "@/lib/aas/aas-types"
import type { AasInputs } from "@/lib/aas/inputs"
import { modalityWordFromFileType, type InferencePrefill } from "@/lib/aas/ai-submodel"
import { isZipName } from "@/lib/api/model-bundle"
import { aasBaseModel, aasFileType, aasLanguage, aasPythonVersion, aasToolText, type AasLanguage } from "@/lib/register/aas-values"
import { autoTable, readDatasetHead, tableRead, type DatasetHead } from "@/lib/register/bundle/auto-input"
import { datasetMismatch } from "@/lib/register/dataset-read"
import { truthOfFacts } from "@/lib/register/input-truth"
import { judgeMaterials, type Materials } from "@/lib/register/bundle/materials"
import { readReferenceFile, referenceRows, type ReferenceRead } from "@/lib/register/bundle/reference"
import { aasInputs, aasPrefill, inferenceFromAas } from "@/lib/register/inference-from-aas"
import type { InferenceFieldsBody } from "@/lib/register/inference-fields"
import { labelsFromDataset, TASK_OF_PROBLEM, PCB_DEFAULT_PROBLEM, type DatasetLabels } from "@/lib/register/pcb-defaults"
import { datasetFileState, MODEL_FILE_EMPTY, modelFileState, type FileFieldState, type ModelPath } from "@/lib/register/step2-choice"
import type { Visibility } from "@/lib/works/hub-register-fields"

export type AssetText = { title: string; task: string; summary: string; keywords: string[] }

export type Draft = {
  /** 올린 모델 파일에서 정해진다: .zip 이면 zip, 그 밖이면 files, 파일이 없으면 null. 사람이 고르는 칸이 아니다(withModelFile). */
  path: ModelPath | null
  /** 묶음(zip) 하나 또는 모델 파일 하나 */
  modelFile: File | null
  inputFile: File | null
  answerFile: File | null
  datasetFile: File | null
  model: AssetText
  dataset: AssetText
  /** 사람이 고른 문제 유형(classification · regression). 빈 글이면 AAS 값을 쓴다. */
  problem: string
  /** 사람이 고른 카테고리. 빈 글이면 데이터셋 파일 · AAS 에서 정해지는 값을 쓴다. */
  category: string
  detailType: string
  /** AAS 가 말한 값으로 미리 채우고(newDraft) 사람이 고칠 수 있다. AAS 에 없으면 빈 글에서 시작한다. */
  pythonVersion: string
  /** 바탕 모델도 같다: 이름 · NO_BASE_MODEL · 빈 글 */
  baseModel: string
  /** 빈 글은 「고르지 않음」 */
  visibility: Visibility | ""
  /**
   * 추론 정보 세 칸을 사람이 고친 값(화면에 보이는 글). null 은 고치지 않음(AAS 값을 보인다), 빈 글은 지운 것이다.
   * 12-17: 아직 등록 요청에는 실리지 않는다 — 등록은 가져온 AAS 값으로 되고, 막힘 판정(inferenceBlock)도 AAS 값으로 한다.
   */
  inferenceEdit: InferenceEdit
}

export type InferenceEdit = { modality: string | null; target: string | null; outputNames: string | null }
export const NO_INFERENCE_EDIT: InferenceEdit = { modality: null, target: null, outputNames: null }

/** 고른 항목의 AAS 가 말해 주는 것. 없는 값은 빈 글 또는 null. */
export type AasFacts = {
  prefill: InferencePrefill
  python: string | null
  /** 프로그래밍 언어가 파이썬인가(엔진 not_python 관문과 같은 규칙). 파이썬이 아니면 등록은 되고 추론만 안 된다. */
  language: AasLanguage
  baseModel: string | null
  tool: string
  category: string
  task: string
  /** 이름판 Inputs 에 적힌 입력 정의(기준). 입력 맞대기가 쓴다. */
  inputs: AasInputs
}

export function aasFactsOf(env: AasEnvironment): AasFacts {
  const prefill = aasPrefill(env)
  const fileType = aasFileType(env)
  return {
    prefill,
    python: aasPythonVersion(env),
    language: aasLanguage(env),
    baseModel: aasBaseModel(env),
    tool: aasToolText(env),
    category: fileType ? modalityWordFromFileType(fileType) : "",
    task: TASK_OF_PROBLEM[prefill.problem.value] ?? "",
    inputs: aasInputs(env),
  }
}

export function newDraft(facts: AasFacts): Draft {
  const text = (): AssetText => ({ title: "", task: facts.task, summary: "", keywords: [] })
  return { path: null, modelFile: null, inputFile: null, answerFile: null, datasetFile: null, model: text(), dataset: text(), problem: "", category: "", detailType: "", pythonVersion: facts.python ?? "", baseModel: facts.baseModel ?? "", visibility: "", inferenceEdit: NO_INFERENCE_EDIT }
}

/** 올린 파일이 가리키는 길: .zip 이면 묶음, 그 밖이면 파일 하나. */
export const pathOfFile = (file: { name: string } | null): ModelPath | null => (file ? (isZipName(file.name) ? "zip" : "files") : null)

/** 모델 파일(또는 묶음)을 바꾼다. 길은 파일에서 정해지고, 길이 바뀌면 길에 딸린 기준 입력 · 기준 답 파일은 비운다. */
export function withModelFile(d: Draft, modelFile: File | null): Draft {
  const path = pathOfFile(modelFile)
  if (path === d.path) return { ...d, modelFile }
  return { ...d, path, modelFile, inputFile: null, answerFile: null }
}

/** 데이터셋 파일의 확장자가 말하는 카테고리. 모르는 형식이면 빈 글. */
export function categoryFromFile(file: { name: string } | null): string {
  const ext = file?.name.includes(".") ? file.name.split(".").pop()! : ""
  if (!ext) return ""
  const found = modalityWordFromFileType(ext)
  return found === "기타 데이터" ? "" : found
}

export const categoryOf = (d: Draft, facts: AasFacts) => d.category || categoryFromFile(d.datasetFile) || facts.category

/** 고른 파일들을 읽은 결과. `of` 는 무엇을 읽은 것인지 — 파일이 바뀌면 다시 읽기 전까지 「확인 중」 이다. */
export type FileReads = {
  of: { dataset: File | null; input: File | null; answer: File | null }
  head: DatasetHead | null
  labels: DatasetLabels | null
  input: ReferenceRead | null
  answer: ReferenceRead | null
}

export const NO_READS: FileReads = { of: { dataset: null, input: null, answer: null }, head: null, labels: null, input: null, answer: null }

export async function readFiles(files: FileReads["of"], facts: AasFacts): Promise<FileReads> {
  const target = facts.prefill.outputTarget.value
  const { dataset, input, answer } = files
  const [head, labels, inputRead, answerRead] = await Promise.all([
    dataset ? readDatasetHead(dataset, target) : null,
    dataset ? labelsFromDataset(dataset, target) : null,
    input ? readReferenceFile(input, "기준 입력") : null,
    answer ? readReferenceFile(answer, "기준 답") : null,
  ])
  return { of: { dataset, input, answer }, head, labels, input: inputRead, answer: answerRead }
}

export type MissingKey =
  | "model.path" | "model.file" | "model.input" | "model.answer" | "model.inference"
  | "model.title" | "model.task" | "model.summary" | "model.keywords"
  | "dataset.file" | "dataset.title" | "dataset.category" | "dataset.task" | "dataset.summary" | "dataset.keywords"
  | "pair.visibility"

export type Missing = { key: MissingKey; message: string }

export type DraftCheck = {
  /** 화면 차례대로. 비었으면 「다음」 으로 갈 수 있다. */
  missing: Missing[]
  states: Record<"model" | "input" | "answer" | "dataset", FileFieldState>
  inference: { ok: true; body: InferenceFieldsBody } | { ok: false; reason: string }
  /** 화면이 묶음을 짓는 길일 때의 재료. zip 을 그대로 보내는 길이거나 아직 못 지으면 null. */
  materials: Materials | null
  /** 고른 파일이 이미 묶인 zip 이라 그대로 보낸다 */
  passThrough: boolean
  category: string
  /** 기준 입력을 데이터셋 앞 줄로 채웠을 때(직접 올린 파일이 없을 때)의 줄 수 · 입력 열 수. 아니면 null. */
  autoInput: { rows: number; columns: number; /** AAS 입력 열만으로 줄였으면 남긴 열(AAS 순서). 아니면 null */ narrowed: string[] | null } | null
}

export const TITLE_MAX = 100
export const SUMMARY_MAX = 500
export const KEYWORDS_MAX = 10
export const KEYWORD_MAX = 30

function textMissing(group: "model" | "dataset", t: AssetText): Missing[] {
  const out: Missing[] = []
  const add = (key: string, message: string) => out.push({ key: `${group}.${key}` as MissingKey, message })
  const title = t.title.trim()
  if (!title) add("title", group === "model" ? "제목을 입력해 주세요." : "데이터셋 이름을 입력해 주세요.")
  else if (title.length > TITLE_MAX) add("title", `${TITLE_MAX}자 이내로 입력해 주세요.`)
  if (!t.task) add("task", "태스크를 골라 주세요.")
  if (!t.summary.trim()) add("summary", "개요를 입력해 주세요.")
  else if (t.summary.trim().length > SUMMARY_MAX) add("summary", `개요는 ${SUMMARY_MAX}자 이내로 입력해 주세요.`)
  if (t.keywords.length === 0) add("keywords", "키워드를 1개 이상 추가해 주세요.")
  else if (t.keywords.length > KEYWORDS_MAX) add("keywords", `키워드는 ${KEYWORDS_MAX}개까지예요.`)
  else if (t.keywords.some((k) => k.length > KEYWORD_MAX)) add("keywords", `키워드 하나는 ${KEYWORD_MAX}자까지예요.`)
  return out
}

const CHECKING: FileFieldState = { kind: "checking" }
const CHECKING_MESSAGE = "파일을 확인하고 있어요."

/** 추론 정보가 모자라 「다음」 이 막힌 까닭. 화면에서 풀 수 있는 것은 문제 유형과 데이터셋 파일뿐이라 그에 맞춰 말한다. */
function inferenceBlock(d: Draft, facts: AasFacts, labels: DatasetLabels | null, reason: string): string {
  const { modality, outputTarget, outputNames, problem } = facts.prefill
  const absent = [!modality.value && "모달리티", !outputTarget.value && "타깃 열", !outputNames.value.length && "출력 이름"].filter(Boolean)
  if (absent.length) return `이 항목의 AAS에는 추론에 필요한 정보(${absent.join(" · ")})가 적혀 있지 않아요. AI Works에서 쓸 값으로 등록하는 기능이 아직 준비 중이라, 지금은 이 항목을 등록할 수 없어요.`
  const chosen = d.problem || problem.value
  if (chosen === "classification") {
    if (!d.datasetFile) return "분류 모델이에요. 분류 값을 읽을 데이터셋 파일(CSV)을 올려 주세요."
    if (!labels) return CHECKING_MESSAGE
    if (!labels.ok) return labels.reason
    if (labels.classValues.length === 0) return "타깃 열의 값이 너무 많아 분류 값으로 읽지 못했어요. 문제 유형이 회귀인지 확인해 주세요."
  }
  if (!chosen) return "문제 유형을 고르거나 데이터셋 파일(CSV)을 올려 주세요."
  return reason
}

export function checkDraft(d: Draft, env: AasEnvironment, facts: AasFacts, reads: FileReads): DraftCheck {
  const fresh = {
    dataset: reads.of.dataset === d.datasetFile,
    input: reads.of.input === d.inputFile,
    answer: reads.of.answer === d.answerFile,
  }
  const labels = fresh.dataset ? reads.labels : null
  const head = fresh.dataset ? reads.head : null
  const inference = inferenceFromAas(env, labels?.ok ? { problem: PCB_DEFAULT_PROBLEM, classValues: labels.classValues } : undefined, d.problem)
  const problem = inference.ok ? inference.body.problem.value : d.problem || facts.prefill.problem.value

  const passThrough = !!d.modelFile && d.path !== null && isZipName(d.modelFile.name)
  const builds = d.path === "files" && !passThrough

  let model = modelFileState({ live: true, fileName: d.modelFile?.name })
  let input: FileFieldState = { kind: "empty" }
  let answer: FileFieldState = { kind: "empty" }
  let materials: Materials | null = null
  let autoInput: DraftCheck["autoInput"] = null
  let inputGap: string | null = null
  let answerGap: string | null = null

  if (builds) {
    const answerRead = d.answerFile && fresh.answer ? reads.answer : null
    const answerRows = answerRead?.ok ? referenceRows(answerRead.file).length : null
    const inputRead = d.inputFile ? (fresh.input ? reads.input : null) : head?.ok ? tableRead(autoTable(head, answerRows, {})) : null
    const judged = judgeMaterials({
      modelFileName: d.modelFile?.name ?? null,
      entry: null,
      requirements: null,
      input: inputRead,
      answer: answerRead,
      answerPicked: !!d.answerFile,
      target: facts.prefill.outputTarget.value,
      problem,
      classValues: inference.ok ? inference.body.class_values.value : [],
      aasTool: facts.tool,
      // ONNX 처럼 칸을 자리로 받는 모델의 칸 · 순서 — AAS 입력에 번호가 있을 때만 믿는다. 「AAS 와 대조」 의 입력 순서 줄과 같은 목록(출력과 겹치는 것 뺌)
      inputAuto: !d.inputFile,
      inputOrder: facts.inputs.ordered ? truthOfFacts(facts, null, null).items.map((item) => item.name) : undefined,
    })
    materials = judged.materials
    const fileGap = judged.modelGap ?? judged.entryGap
    if (model.kind === "ok" && fileGap) model = { kind: "error", message: fileGap }

    if (d.inputFile && !fresh.input) input = CHECKING
    else if (!d.inputFile && d.datasetFile && !fresh.dataset) input = CHECKING
    else if (judged.inputGap) input = { kind: "error", message: judged.inputGap }
    else if (inputRead?.ok) input = { kind: "ok" }
    if (input.kind === "ok" && !d.inputFile && inputRead?.ok && inputRead.file.kind === "csv") autoInput = { rows: inputRead.file.cells.length, columns: judged.narrowed ? judged.narrowed.kept.length : inputRead.file.columns.length, narrowed: judged.narrowed?.kept ?? null }
    if (input.kind === "checking") inputGap = CHECKING_MESSAGE
    else if (input.kind === "error") inputGap = input.message
    else if (input.kind === "empty") inputGap = head && !head.ok ? head.reason : "데이터셋 파일(CSV)을 올리거나 기준 입력 파일을 골라 주세요."

    if (d.answerFile) {
      answer = !fresh.answer ? CHECKING : judged.answerGap ? { kind: "error", message: judged.answerGap } : { kind: "ok" }
      if (answer.kind === "checking") answerGap = CHECKING_MESSAGE
      else if (answer.kind === "error") answerGap = answer.message
    }
  }

  // 데이터셋 파일을 읽어야 하는 때: 기준 입력을 그 첫 줄로 만들 때, 그리고 분류 값을 그 파일에서 모을 때.
  const needsRead = (builds && !d.inputFile) || problem === "classification"
  let dataset = datasetFileState({ live: needsRead, fileName: d.datasetFile?.name, labels })
  // 12-23 사람: 데이터셋이 AAS 와 어긋나면 ① 이 완료가 아니고 문제로 보여야 하고, 다음으로 넘어가지 못한다.
  const mismatch = d.datasetFile && dataset.kind !== "error" && dataset.kind !== "checking" ? datasetMismatch(head, facts) : null
  if (mismatch) dataset = { kind: "error", message: mismatch }

  // 화면 차례(① 데이터셋 → ② 모델 파일 → ③ 추론 정보 → ④ 모델 정보 → ⑤ 공개 범위)대로 쌓는다.
  const missing: Missing[] = []
  // 12-17 사람: 등록은 AAS · 모델 파일 · 데이터셋 파일 셋이 한 짝(AI 페어)이라 데이터셋 파일은 필수.
  if (!d.datasetFile) missing.push({ key: "dataset.file", message: "데이터셋 파일을 올려 주세요." })
  else if (dataset.kind === "error") missing.push({ key: "dataset.file", message: dataset.message })
  else if (dataset.kind === "checking") missing.push({ key: "dataset.file", message: CHECKING_MESSAGE })
  const category = categoryOf(d, facts)
  const texts = textMissing("dataset", d.dataset)
  missing.push(...texts.filter((m) => m.key === "dataset.title"))
  if (!category) missing.push({ key: "dataset.category", message: "데이터 카테고리를 골라 주세요." })
  missing.push(...texts.filter((m) => m.key !== "dataset.title"))
  if (!d.modelFile) missing.push({ key: "model.file", message: MODEL_FILE_EMPTY })
  else if (model.kind === "error") missing.push({ key: "model.file", message: model.message })
  if (builds && inputGap) missing.push({ key: "model.input", message: inputGap })
  if (builds && answerGap) missing.push({ key: "model.answer", message: answerGap })
  if (!inference.ok) missing.push({ key: "model.inference", message: inferenceBlock(d, facts, labels, inference.reason) })
  missing.push(...textMissing("model", d.model))
  if (!d.visibility) missing.push({ key: "pair.visibility", message: "공개할지 비공개로 둘지 골라 주세요." })

  return { missing, states: { model, input, answer, dataset }, inference, materials, passThrough, category, autoInput }
}
