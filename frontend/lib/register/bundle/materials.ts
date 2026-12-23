// 세 칸(모델 파일 · 기준 입력 · 기준 답)의 고른 순간 점검(카드 0226). React 없음.
// 점검은 고른 파일과 AAS 묶음의 답(타깃 열 · 문제 종류 · 분류 값 · AAS 도구)에서 매번 다시 계산한다 — 앞 물음을 고치면 글도 바뀐다.
import { isIntegerText, referenceJson, referenceRows, tooLong, type ReferenceRead, type ReferenceSide } from "@/lib/register/bundle/reference"
import { modelPlan, type ModelPlan, type Tool } from "@/lib/register/bundle/tools"
import { inputNameKey } from "@/lib/register/input-truth"

export type MaterialsInput = {
  modelFileName: string | null
  /** 사람이 고른 entry.py · requirements.txt(없으면 null) */
  entry: Blob | null
  requirements: Blob | null
  input: ReferenceRead | null
  answer: ReferenceRead | null
  /** 기준 답 파일을 골랐나(읽는 중이면 answer 는 아직 null — 답 없이 짓지 않게). 안 골라도 등록된다. */
  answerPicked: boolean
  /** A-3 타깃 열 */
  target: string
  /** A-4 문제 종류(classification · regression) · 분류 값 */
  problem: string
  classValues: string[]
  /** AAS 의 도구 글(비어 있을 수 있다) */
  aasTool: string
  /** AAS 입력 이름(Dimension 번호 순서 · 출력과 겹치는 것 뺌). 번호가 없거나 모르면 비움 — ONNX 처럼 칸 이름 없이 자리로 받는 모델의 칸 · 순서를 정한다 */
  inputOrder?: readonly string[]
  /** 기준 입력을 사람이 올린 파일이 아니라 데이터셋 앞 줄에서 우리가 채운 것인가. 그때만 AAS 입력 열로 줄인다(narrowToAas) */
  inputAuto?: boolean
}

/** 묶음을 지을 재료. 세 칸이 다 있고 점검을 모두 지나야 생긴다. */
export type Materials = {
  /** 우리가 만드는 실행 코드의 도구. 사람이 준 실행 코드면 null. */
  tool: Tool | null
  /** 사람이 준 실행 코드. 우리가 만들면 null. */
  own: { entry: Blob; requirements: Blob | null } | null
  columns: string[]
  /** 기준 답의 열 이름. 답이 없으면 null — 실행 코드가 낼 수 있는 답을 다 낸다. */
  outputs: string[] | null
  classes: (number | string)[] | null
  target: string
  inputJson: string
  /** 기준 답이 없으면 null — 묶음에 reference/output.json 을 넣지 않는다. */
  answerJson: string | null
}

export type Judged = {
  /** 고른 모델 파일이 가는 길(파일을 아직 안 골랐으면 null) */
  plan: ModelPlan | null
  entryGap: string | null
  modelGap: string | null
  /** 실행 코드(entry.py)를 함께 올려야만 되는 모델 파일인가 */
  entryNeeded: boolean
  /** 실행 코드를 올려도 못 고치는 막힘 — 모델 파일 물음에서 막는다 */
  fileBlock: string | null
  /** 막지 않는 알림(AAS 도구와 파일이 다름) */
  modelNote: string | null
  inputGap: string | null
  answerGap: string | null
  /** 기준 입력을 읽었을 때: 「이 열 n개가 추론 · 학습의 입력 칸이 됩니다: …」 */
  columnsLine: string | null
  /** 분류인데 기준 답의 값이 분류 값에 없을 때: 두 값을 나란히 알린다(막지 않는다) */
  classNote: string | null
  /** 읽은 기준 답의 열(못 읽었으면 빈 목록) — 출력 이름과 맞대어 알린다(column-checks) */
  answerColumns: string[]
  /** 자동 기준 입력을 AAS 입력 열만으로 줄였을 때(kept: AAS 순서의 남긴 열 · dropped: 뺀 열). 줄이지 않았으면 null */
  narrowed: { kept: string[]; dropped: string[] } | null
  materials: Materials | null
  /** materials 가 없을 때 등록 문이 말할 까닭. */
  gap: string | null
}

export const MISSING_MATERIALS = "모델 파일과 기준 입력이 있어야 등록할 수 있습니다."
export const MISSING_ENTRY = "이 모델 파일은 실행 코드(entry.py)가 있어야 합니다"

export const columnsLineOf = (columns: string[]) => `이 열 ${columns.length}개가 추론 · 학습의 입력 칸이 됩니다: ${columns.join(", ")}`

/**
 * ONNX 는 입력 하나 [N, k] 에 칸을 자리로 받는다 — 파일에 칸 이름이 없어 데이터셋 열 순서가 달라도 알아챌 수 없다.
 * 그래서 AAS 입력(Dimension 번호 순서)을 기준 입력의 열에서 모두 찾으면 그 칸만 그 순서로 쓴다(데이터셋의 다른 열은 넣지 않는다).
 * 하나라도 못 찾으면 null. 이름은 같은 글이 먼저, 없으면 입력 맞대기의 열쇠(inputNameKey)로 하나만 맞을 때 — 돌려주는 것은 기준 입력의 열 이름이다.
 */
export function aasOrderedColumns(columns: readonly string[], inputOrder: readonly string[] | null | undefined): string[] | null {
  if (!inputOrder || inputOrder.length === 0) return null
  const exact = new Set(columns)
  const byKey = new Map<string, string[]>()
  for (const c of columns) byKey.set(inputNameKey(c), [...(byKey.get(inputNameKey(c)) ?? []), c])
  const out: string[] = []
  for (const name of inputOrder) {
    const same = byKey.get(inputNameKey(name)) ?? []
    const hit = exact.has(name) ? name : same.length === 1 ? same[0] : null
    if (!hit || out.includes(hit)) return null
    out.push(hit)
  }
  return out
}

/** ONNX 의 칸: AAS 순서로 찾았으면 그것, 아니면 기준 입력의 열 그대로(파일 순서). */
export const orderedColumns = (columns: readonly string[], inputOrder: readonly string[] | null | undefined): string[] => aasOrderedColumns(columns, inputOrder) ?? [...columns]

/**
 * 우리가 실행 코드를 만드는 길에서 기준 입력을 데이터셋 앞 줄로 채웠고 AAS 입력을 그 열에서 모두 찾았으면(aasOrderedColumns),
 * 기준 입력(input.json)은 그 열만 AAS 순서로 담는다 — 입력 계약(serving_feature)이 모델 입력 칸만 되게. 하나라도 못 찾으면 null(그대로 둔다).
 */
function narrowToAas(read: ReferenceRead | null, inputOrder: readonly string[] | undefined): { read: ReferenceRead; kept: string[]; dropped: string[] } | null {
  if (!read?.ok || read.file.kind !== "csv") return null
  const file = read.file
  const kept = aasOrderedColumns(file.columns, inputOrder)
  if (!kept) return null
  const at = kept.map((c) => file.columns.indexOf(c))
  const cells = file.cells.map((row) => at.map((j) => row[j] ?? ""))
  return { read: { ok: true, file: { kind: "csv", columns: kept, cells } }, kept, dropped: file.columns.filter((c) => !kept.includes(c)) }
}

type Side = { gap: string | null; columns: string[]; json: string; count: number | null }

function side(read: ReferenceRead | null, name: ReferenceSide, label?: { name: string; integer: boolean }): Side {
  const empty: Side = { gap: null, columns: [], json: "", count: null }
  if (!read) return empty
  if (!read.ok) return { ...empty, gap: read.reason }
  const rows = referenceRows(read.file, label)
  const json = referenceJson(rows)
  const base = { ...empty, columns: read.file.columns, count: rows.length }
  return json.ok ? { ...base, json: json.json } : { ...base, gap: tooLong(name, json.fits) }
}

/** 우리 실행 코드의 입력 칸은 숫자(빈 값 · true · false 포함)만 — 글 칸을 받지 않는다. */
function textColumns(read: ReferenceRead | null): string[] {
  if (!read?.ok) return []
  const rows = referenceRows(read.file)
  return read.file.columns.filter((c) => rows.some((row) => row[c] !== null && typeof row[c] !== "number" && typeof row[c] !== "boolean"))
}

function classNoteOf(answer: ReferenceRead | null, target: string, classes: string[] | null): string | null {
  if (!classes || classes.length === 0 || !answer?.ok || !answer.file.columns.includes(target)) return null
  const values = [...new Set(referenceRows(answer.file).map((row) => String(row[target])))]
  if (values.every((v) => classes.includes(v))) return null
  return `기준 답의 값은 ${values.slice(0, 10).join(" · ")}, 적은 라벨은 ${classes.join(" · ")} 입니다 — 다르면 라벨 물음에서 고쳐 주세요`
}

function rowsGap(input: Side, answer: Side): string | null {
  if (input.count === null || answer.count === null) return null
  if (input.count !== answer.count) return `기준 입력은 ${input.count}줄, 기준 답은 ${answer.count}줄입니다 — 줄 수가 같아야 합니다`
  return input.count === 0 ? "기준 입력은 0줄, 기준 답은 0줄입니다 — 한 줄 이상이어야 합니다" : null
}

export function judgeMaterials(i: MaterialsInput): Judged {
  const classes = i.problem === "classification" ? i.classValues : null
  const integer = !!classes && classes.length > 0 && classes.every(isIntegerText)
  const target = i.target.trim()
  const plan = i.modelFileName ? modelPlan(i.modelFileName, i.aasTool, !!i.entry) : null
  const narrow = plan?.kind === "generated" && i.inputAuto ? narrowToAas(i.input, i.inputOrder) : null
  const inputRead = narrow?.read ?? i.input
  const input = side(inputRead, "기준 입력")
  const answer = side(i.answer, "기준 답", classes ? { name: target, integer } : undefined)
  const modelGap = plan?.kind === "blocked" ? plan.reason : null
  const bare = i.modelFileName ? modelPlan(i.modelFileName, i.aasTool, false) : null
  const withCode = i.modelFileName ? modelPlan(i.modelFileName, i.aasTool, true) : null
  const fileBlock = withCode?.kind === "blocked" ? withCode.reason : null
  const entryNeeded = !!bare && bare.kind !== "generated" && fileBlock === null
  const entryGap = plan?.kind === "own-code" && !i.entry ? MISSING_ENTRY : null
  // 실행 코드가 쓰는 칸. 자동 기준 입력을 AAS 입력 열로 줄였으면 그 열(위 narrowToAas), ONNX 는 AAS 입력 순서의 칸만(orderedColumns), 다른 도구는 기준 입력의 열 그대로
  const used = narrow ? narrow.kept : plan?.kind === "generated" && plan.tool.algorithm === "onnx" ? orderedColumns(input.columns, i.inputOrder) : input.columns
  const texts = plan?.kind === "own-code" ? [] : textColumns(inputRead).filter((c) => used.includes(c))
  const inputGap = input.gap ?? (texts.length > 0 ? `글 칸 ${texts.length}개(${texts.join(", ")}) — 이 길은 숫자 칸만 받습니다` : null)
  const noTarget = i.answer?.ok && answer.columns.length > 0 && !answer.columns.includes(target)
  const answerGap =
    answer.gap ?? rowsGap(input, answer) ?? (noTarget ? `기준 답에 타깃 열 〈${target}〉이 없습니다 — 타깃 열 물음으로` : null)

  const complete = !!plan && plan.kind !== "blocked" && !!i.input?.ok && (!i.answerPicked || !!i.answer?.ok)
  const gap = modelGap ?? entryGap ?? inputGap ?? answerGap ?? (complete ? null : MISSING_MATERIALS)
  const materials: Materials | null =
    gap === null && complete
      ? {
          tool: plan.kind === "generated" ? plan.tool : null,
          own: plan.kind === "own-code" && i.entry ? { entry: i.entry, requirements: i.requirements } : null,
          columns: used,
          outputs: i.answer ? answer.columns : null,
          classes: classes ? classes.map((c) => (integer ? Number(c) : c)) : null,
          target,
          inputJson: input.json,
          answerJson: i.answer ? answer.json : null,
        }
      : null
  const columnsLine = used.length > 0 ? columnsLineOf(used) : null
  const classNote = classNoteOf(i.answer, target, classes)
  const modelNote = plan && plan.kind !== "blocked" ? plan.note : null
  const answerColumns = i.answer?.ok ? answer.columns : []
  return { plan, modelNote, modelGap, entryNeeded, fileBlock, entryGap, inputGap, answerGap, columnsLine, classNote, answerColumns, narrowed: narrow ? { kept: narrow.kept, dropped: narrow.dropped } : null, materials, gap }
}
