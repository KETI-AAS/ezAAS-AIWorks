// 등록 2단계의 「자동 읽기 · 확인」 판정(카드 0360). React 없음.
// 서빙 묶음 미리보기와 실제로 보내는 묶음(v1-bundle)이 같은 judgeDataset 을 쓴다 — 보여 준 것과 보내는 것이 어긋나지 않게.
// 빠진 AAS 입력 열은 막지 않는다(사람 12-28). 예외는 ONNX 하나: 칸을 이름이 아니라 자리로 받아, 순서를 모르면 틀린 채로 등록된다.
import { DE_MODEL_FILE_EXTENSIONS, isDeployEngineModelFile, isZipName } from "@/lib/api/model-bundle"
import { autoTable, tableRead, type DatasetHead } from "@/lib/register/bundle/auto-input"
import { LABELS_NO_TARGET, LABELS_TARGET_MISSING, targetMissingText, type DatasetLabels } from "@/lib/register/pcb-defaults"
import { columnChoices, defaultPick, pickHead } from "@/lib/register/bundle/input-columns"
import { aasOrderedColumns, judgeMaterials, type Judged, type Materials } from "@/lib/register/bundle/materials"
import { extensionOf } from "@/lib/register/bundle/tools"
import { datasetReadView, type DatasetReadView } from "@/lib/register/dataset-read"
import { categoryFromFile, type AasFacts, type DraftCheck, type FileReads } from "@/lib/register/draft"
import { truthOfFacts } from "@/lib/register/input-truth"
import { DATA_CATEGORIES } from "@/lib/works/register-fields"

export type JudgeAsk = {
  modelFileName: string
  target: string
  problem: string
  classValues: string[]
  /** AAS 모델 명판의 도구 글(비어 있을 수 있다) */
  aasTool: string
  /** 모델 입력으로 쓸 열. 없으면 맞히는 열을 뺀 전부 */
  inputColumns?: readonly string[] | null
  /** AAS 입력 이름(번호 순서). AAS 에 순서가 없으면 비운다. 모두 데이터셋에 있으면 그 열만 이 순서로 쓴다 */
  inputOrder?: readonly string[] | null
}

/** 우리 읽기의 카테고리 낱말 → 이 화면의 고르기 값. 표만 이름이 다르다. 목록에 없으면 빈 글. */
const listedCategory = (word: string) => {
  const value = word === "표형 데이터" ? "표" : word
  return (DATA_CATEGORIES as readonly string[]).includes(value) ? value : ""
}

/** 데이터 카테고리: 사람이 고른 값 → 데이터셋 파일 확장자 → AAS 의 파일 형식(draft.ts categoryOf 와 같은 차례). */
export const categoryPick = (chosen: string, file: { name: string } | null, aasCategory: string) =>
  chosen || listedCategory(categoryFromFile(file)) || listedCategory(aasCategory)

export const ONNX_NO_ORDER = "ONNX 모델은 입력 열의 순서를 알아야 해요. 이 AAS 에는 모델 입력의 순서가 적혀 있지 않아 등록할 수 없어요."
/** 열을 맞대지 못했지만 분류 값은 읽은 데이터셋: 묶음(zip)은 자기 기준 입력을 가져 막히지 않는다 */
export const ZIP_IS_FINE = "모델 묶음(zip)으로 올릴 때는 이대로도 등록할 수 있어요."
const NO_COLUMNS = "데이터셋 파일에 모델 입력으로 쓸 숫자 열이 없어요."

const isOnnx = (name: string) => extensionOf(name) === ".onnx"

/** AAS 입력 이름의 순서. 번호가 없으면 순서를 믿지 않는다(null). */
export function aasInputOrder(facts: AasFacts): string[] | null {
  if (!facts.inputs.ordered) return null
  const names = truthOfFacts(facts, null, null).items.map((i) => i.name)
  return names.length > 0 ? names : null
}

/**
 * 묶음에 넣을 열만 남긴 앞 줄. AAS 입력을 모두 찾으면 그 열만 AAS 순서로 놓는다(materials 의 narrowToAas 와 같은 규칙).
 * 못 찾으면 ONNX 는 까닭을 주고 막고, 다른 도구는 고른 열(AAS 와 이름이 같은 숫자 열)로 간다.
 */
function headFor(head: Extract<DatasetHead, { ok: true }>, a: JudgeAsk): { ok: true; head: Extract<DatasetHead, { ok: true }> } | { ok: false; reason: string } {
  const kept = aasOrderedColumns(head.columns, a.inputOrder)
  if (!kept && !isOnnx(a.modelFileName)) {
    const picked = a.inputColumns ? pickHead(head, a.inputColumns) : head
    return picked ? { ok: true, head: picked } : { ok: false, reason: NO_COLUMNS }
  }
  const order = a.inputOrder
  if (!order || order.length === 0) return { ok: false, reason: ONNX_NO_ORDER }
  if (!kept) {
    const gone = order.filter((name) => !aasOrderedColumns(head.columns, [name]))
    const which = gone.length > 0 ? ` 찾지 못한 열: ${gone.slice(0, 6).join(", ")}${gone.length > 6 ? ` 외 ${gone.length - 6}개` : ""}` : ""
    return { ok: false, reason: `ONNX 모델은 AAS 의 입력 열이 데이터셋에 모두 있어야 해요.${which}` }
  }
  const at = kept.map((c) => head.columns.indexOf(c))
  return { ok: true, head: { ...head, columns: kept, rows: head.rows.map((r) => at.map((i) => r[i])) } }
}

export type DatasetJudged = { materials: Materials | null; /** 재료를 못 만든 까닭 */ gap: string | null; rows: number; columns: number }

/** 데이터셋 앞 줄 + 모델 파일 이름 → 묶음 재료. 미리보기와 보내기가 함께 쓴다. */
export function judgeDataset(head: DatasetHead, a: JudgeAsk): DatasetJudged {
  const none = (gap: string): DatasetJudged => ({ materials: null, gap, rows: 0, columns: 0 })
  if (!head.ok) return none(head.reason)
  const fit = headFor(head, a)
  if (!fit.ok) return none(fit.reason)
  const judged = judge(a, tableRead(autoTable(fit.head, null, {})))
  return { materials: judged.materials, gap: judged.materials ? null : judged.gap, rows: fit.head.rows.length, columns: fit.head.columns.length }
}

const judge = (a: Omit<JudgeAsk, "inputColumns" | "inputOrder">, input: Parameters<typeof judgeMaterials>[0]["input"]): Judged =>
  judgeMaterials({
    modelFileName: a.modelFileName,
    entry: null,
    requirements: null,
    input,
    answer: null,
    answerPicked: false,
    target: a.target,
    problem: a.problem,
    classValues: a.classValues,
    aasTool: a.aasTool,
  })

/** 모델 파일 하나만 보고 아는 막힘(실행 코드 없이는 못 돌리는 꼴 · 받지 않는 꼴). 묶음(zip)이거나 괜찮으면 null. */
export function modelFileProblem(fileName: string, aasTool: string): string | null {
  if (isZipName(fileName)) return null
  // 받지 않는 형식이면 실행 코드를 넣어도 안 되므로 형식부터 말한다. 글은 validateModel 과 같다.
  if (!isDeployEngineModelFile(fileName)) return `지원하지 않는 형식이에요. ${DE_MODEL_FILE_EXTENSIONS.join(" · ")} 파일 하나 또는 모델 패키지(.zip)를 올려 주세요.`
  const judged = judge({ modelFileName: fileName, target: "", problem: "", classValues: [], aasTool }, null)
  return judged.modelGap ?? judged.entryGap
}

/** 데이터셋에서 모델 입력으로 쓸 열: AAS 입력과 이름이 같은 숫자 열, 없으면 숫자 열 전부(맞히는 열 제외). */
export function inputPick(head: DatasetHead | null, aasInputs: readonly string[]): { columns: string[]; fromAas: boolean } {
  if (!head?.ok) return { columns: [], fromAas: false }
  const choices = columnChoices(head, aasInputs)
  return { columns: defaultPick(choices), fromAas: choices.some((c) => c.numeric && c.inAas) }
}

export type PlanInput = {
  modelFile: File | null
  datasetFile: File | null
  /** 데이터셋 앞 줄. 아직 읽는 중이면 null */
  head: DatasetHead | null
  /** 모델 파일의 막힘(파일을 읽어 본 결과 또는 modelFileProblem) */
  fileProblem: string | null
  ask: JudgeAsk | null
}

export type PackageCheck = Pick<DraftCheck, "materials" | "passThrough" | "autoInput" | "states" | "missing">

export type RegisterPlan = {
  /** 「다음」 을 막는 까닭. 없으면 null */
  gap: string | null
  /** 서빙 묶음 미리보기가 받는 판정 */
  check: PackageCheck
}

/** 고른 파일들 → 막는 까닭과 서빙 묶음 미리보기의 재료. */
export function registerPlan(p: PlanInput): RegisterPlan {
  const passThrough = !!p.modelFile && isZipName(p.modelFile.name)
  const single = !!p.modelFile && !passThrough
  const reading = !!p.datasetFile && !p.head
  const judged = single && p.head && p.ask && !p.fileProblem ? judgeDataset(p.head, p.ask) : null
  const gap = !single
    ? null
    : !p.datasetFile
      ? "모델 파일 하나로 올릴 때는 데이터셋 파일(CSV)을 함께 골라야 해요. 첫 줄로 기준 입력을 채웁니다."
      : reading
        ? "데이터셋 파일을 읽고 있어요."
        : (judged?.gap ?? null)
  const model: DraftCheck["states"]["model"] = !p.modelFile ? { kind: "empty" } : p.fileProblem ? { kind: "error", message: p.fileProblem } : { kind: "ok" }
  const input: DraftCheck["states"]["input"] = judged?.materials ? { kind: "ok" } : reading ? { kind: "checking" } : judged?.gap ? { kind: "error", message: judged.gap } : { kind: "empty" }
  return {
    gap,
    check: {
      materials: judged?.materials ?? null,
      passThrough,
      autoInput: judged?.materials ? { rows: judged.rows, columns: judged.columns, narrowed: null } : null,
      states: { model, input, answer: { kind: "empty" }, dataset: p.datasetFile ? { kind: "ok" } : { kind: "empty" } },
      missing: gap ? [{ key: "model.input", message: gap }] : [],
    },
  }
}

/**
 * 데이터셋을 읽은 결과. 빠진 AAS 입력 열은 사실만 말한다(오류도 할 일도 아니다). 맞히는 열이 없을 때만 어긋남으로 남긴다 — 그때는 등록이 막힌다.
 * picked: 모델 입력으로 쓸 열. AAS 에서 고른 것이면 나머지 열은 입력에 넣지 않는다고 말한다.
 * modelFile: 못 읽은 데이터셋이 「다음」 을 막는지는 분류 값 읽기와 모델 파일이 하나인지(기준 입력을 여기서 만든다)로 정해진다. 막을 때만 빨갛게 말한다.
 */
export function datasetView(file: File | null, reads: FileReads, facts: AasFacts, picked: { columns: string[]; fromAas: boolean }, modelFile: File | null): DatasetReadView | null {
  const view = datasetReadView(file, reads, facts, undefined, picked.fromAas ? picked.columns : null)
  if (view?.state === "unreadable" && reads.head && !reads.head.ok) {
    if (!reads.labels) return { state: "reading" }
    const severe = !reads.labels.ok || (!!modelFile && !isZipName(modelFile.name))
    return { state: "unreadable", severe, reason: severe ? reads.head.reason : `${reads.head.reason} ${ZIP_IS_FINE}` }
  }
  if (view?.state !== "read") return view
  const rows = reads.labels?.ok ? reads.labels.rows : null
  const few = rows !== null && rows < FEW_ROWS ? [`자료가 ${rows}줄뿐이에요. 등록은 할 수 있지만 학습 · 성능 확인에는 부족할 수 있어요.`] : []
  const gone = view.table.filter((r) => !r.found && r.role === "input").map((r) => r.name)
  const names = gone.length ? [`없는 입력 열: ${gone.slice(0, 6).join(" · ")}${gone.length > 6 ? ` 외 ${gone.length - 6}개` : ""}`] : []
  const notes = [...names, ...few]
  const read = notes.length ? { ...view, notes } : view
  if (read.verdict.tone !== "fail" || read.table.some((r) => !r.found && r.role === "target")) return read
  return { ...read, verdict: { tone: "info", title: `AAS 입력 열 ${gone.length}개는 데이터셋에 없어요`, todo: null } }
}

const FEW_ROWS = 10

/**
 * 고른 데이터셋 파일을 못 쓰는 까닭(파일 칸에 바로 보인다). 막는지는 「다음」 의 규칙 그대로다: 분류 값 읽기 실패, 또는 datasetView 의 severe.
 * AAS 에 맞히는 열이 없는 것은 파일 탓이 아니라 여기서 말하지 않는다.
 */
export function datasetFileFault(head: DatasetHead | null, labels: DatasetLabels | null, view: DatasetReadView | null, target: string): string | null {
  if (!head || !labels) return null
  if (!labels.ok && labels.reason !== LABELS_NO_TARGET) {
    if (!head.ok) return head.reason
    return labels.reason === LABELS_TARGET_MISSING ? targetMissingText(target) : labels.reason
  }
  return view?.state === "unreadable" && view.severe ? view.reason : null
}
