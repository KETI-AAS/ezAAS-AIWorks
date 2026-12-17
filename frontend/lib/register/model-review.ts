// 올린 모델 파일을 읽는 「검수 중」 단계. React 없음.
// 단계마다 실제로 한 일의 결과다 — 파일 열기 · (zip 이면) 중앙 목록 읽기 · 안에서 알아낸 것 읽기는 이 안에서 await 로 진행되고, 「AAS 와 대조」 는 읽은 결과를 맞대는 순수 함수(applyMatch)다.
// 앞 걸음이 막히면(✕) 뒤 걸음은 하지 않는다(건너뜀). 값이 다른 것은 ✕ 가 아니라 알림(warn)이다.
import { extensionOf, toolOf } from "@/lib/register/bundle/tools"
import { itemText, readZip, type ZipItem } from "@/lib/register/bundle/zip-top"
import { MAX_REFERENCE_FILE_BYTES, parseReference } from "@/lib/register/bundle/reference"
import { readModelFacts, zipFactsOf, type ModelFacts } from "@/lib/register/model-read"

export type StepKey = "open" | "list" | "read" | "match"
export type StepState = "wait" | "run" | "ok" | "warn" | "fail" | "skip"
export type ReviewStep = { key: StepKey; label: string; state: StepState; note: string | null }

export const STEP_LABEL: Record<StepKey, string> = {
  open: "파일 열기",
  list: "파일 목록 읽기",
  read: "메타 · 모델 파일 읽기",
  match: "AAS 와 대조",
}

type Named = Blob & { name: string }

const isZip = (name: string) => extensionOf(name) === ".zip"

/** 파일 꼴에 따른 걸음: zip 만 목록 읽기 걸음이 있다. */
export const stepKeysOf = (name: string): StepKey[] => (isZip(name) ? ["open", "list", "read", "match"] : ["open", "read", "match"])

export function initialSteps(name: string): ReviewStep[] {
  return stepKeysOf(name).map((key, i) => ({ key, label: STEP_LABEL[key], state: i === 0 ? "run" : "wait", note: null }))
}

const put = (steps: ReviewStep[], key: StepKey, state: StepState, note: string | null = null): ReviewStep[] => steps.map((s) => (s.key === key ? { ...s, state, note } : s))

/** 막힌 걸음 뒤로 아직 안 한 걸음은 「건너뜀」. */
const skipRest = (steps: ReviewStep[]): ReviewStep[] => steps.map((s) => (s.state === "wait" || s.state === "run" ? { ...s, state: "skip" } : s))

/** 묶음의 reference/input.* 첫 줄(열 이름). 묶음이 아니거나 없거나 못 읽으면 null. */
export type RefInput = { names: string[]; file: string }

export type Review = { steps: ReviewStep[]; facts: ModelFacts | null; items: ZipItem[] | null; refInput?: RefInput | null }

/**
 * 파일을 열고, zip 이면 목록을, 아니면 머리를 읽는다. 걸음이 바뀔 때마다 onStep 으로 지금 전체 목록을 내보낸다.
 * 「AAS 와 대조」 는 여기서 하지 않고 wait 로 둔다 — 부르는 쪽이 applyMatch 로 마무리한다.
 */
export async function reviewModelFile(file: Named, onStep: (steps: ReviewStep[]) => void): Promise<Review> {
  let steps = initialSteps(file.name)
  const emit = (next: ReviewStep[]) => {
    steps = next
    onStep(steps)
  }
  emit(steps)
  const fail = (key: StepKey, note: string): Review => {
    emit(skipRest(put(steps, key, "fail", note)))
    return { steps, facts: null, items: null }
  }

  try {
    if (file.size === 0) return fail("open", "비어 있는 파일이에요.")
    await file.slice(0, 4).arrayBuffer()
  } catch {
    return fail("open", "파일을 열지 못했어요.")
  }
  emit(put(steps, "open", "ok", null))

  if (isZip(file.name)) {
    emit(put(steps, "list", "run"))
    let items: ZipItem[] | null | undefined
    try {
      items = await readZip(file)
    } catch {
      items = null
    }
    const facts = zipFactsOf(items)
    if (facts.kind === "unreadable" || !items) return { ...fail("list", facts.kind === "unreadable" ? facts.reason : "zip 으로 읽히지 않아요."), facts }
    emit(put(steps, "list", "ok", `파일 ${countFiles(items)}개`))
    emit(put(steps, "read", "run"))
    // meta.json 이 있으면 실제로 열어 JSON 인지 본다(보이기만 한다 — 등록 판정에는 쓰지 않는다).
    const tool = facts.kind === "zip" ? facts.tool : null
    const meta = items.find((i) => i.name === "meta.json")
    if (!meta) emit(put(steps, "read", "ok", [tool, "meta.json 없음"].filter(Boolean).join(" · ")))
    else if (!(await metaReadable(file, meta))) emit(put(steps, "read", "warn", "meta.json 을 JSON 으로 읽지 못했어요"))
    else emit(put(steps, "read", "ok", [tool, "meta.json 읽음"].filter(Boolean).join(" · ")))
    return { steps, facts, items, refInput: await readRefInput(file, items) }
  }

  emit(put(steps, "read", "run"))
  const facts = await readModelFacts(file)
  if (facts.kind === "unreadable") return { ...fail("read", facts.reason), facts }
  emit(put(steps, "read", "ok", toolLabelOf(facts, file.name)))
  return { steps, facts, items: null }
}

/** meta.json 을 풀어 JSON 으로 읽히는지(상한 안에서). */
async function metaReadable(file: Blob, item: ZipItem): Promise<boolean> {
  const text = await itemText(file, item, META_MAX)
  if (text === null) return false
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}
const META_MAX = 64 * 1024

/** 묶음 안 reference/input.json · .csv 의 열 이름 — 모델이 실제로 받는 입력 이름 · 순서(엔진도 여기서 읽는다). 못 읽으면 null. */
export async function readRefInput(file: Blob, items: readonly ZipItem[]): Promise<RefInput | null> {
  const item = items.find((i) => /^reference\/input\.(json|csv)$/i.test(i.name))
  if (!item) return null
  const text = await itemText(file, item, MAX_REFERENCE_FILE_BYTES)
  if (text === null) return null
  const read = parseReference(text, item.name)
  return read.ok && read.file.columns.length > 0 ? { names: read.file.columns, file: item.name } : null
}

/** 묶음 안의 파일 수(폴더 항목 · 묶는 도구가 붙인 것 제외). */
export function countFiles(items: readonly ZipItem[]): number {
  return items.filter((i) => !i.name.endsWith("/") && i.name.split("/")[0] !== "__MACOSX" && i.name.split("/").pop() !== ".DS_Store").length
}

/** 머리 카드의 도구 칩. 파일이 말하는 도구, 없으면 확장자가 말하는 도구, 둘 다 없으면 null. */
export function toolLabelOf(facts: ModelFacts | null, fileName: string): string | null {
  if (facts) {
    if (facts.kind === "zip") return facts.tool
    if (facts.kind === "lightgbm") return "LightGBM"
    if (facts.kind === "xgboost") return "XGBoost"
    if (facts.kind === "tool-only") return facts.tool
  }
  return isZip(fileName) ? null : (toolOf(fileName)?.label ?? null)
}

/**
 * 읽기가 끝난 걸음에 「AAS 와 대조」 를 붙인다.
 * notes 는 파일이 말하는 값과 AAS 값이 다른 줄들 · pending 은 맞댈 데이터셋 열을 아직 읽는 중이라는 뜻이다.
 * 읽기 단계가 막혔으면 대조는 건너뜀 그대로 둔다.
 */
export function applyMatch(steps: ReviewStep[], notes: readonly string[], pending: boolean): ReviewStep[] {
  const read = steps.find((s) => s.key === "read")
  if (!read || (read.state !== "ok" && read.state !== "warn")) return steps
  if (pending) return put(steps, "match", "run")
  return notes.length ? put(steps, "match", "warn", `확인할 것 ${notes.length}개`) : put(steps, "match", "ok", "AAS 와 어긋나는 것이 없어요")
}
