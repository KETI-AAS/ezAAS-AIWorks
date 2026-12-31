// 올린 모델 파일을 읽는 「검수 중」 단계. React 없음.
// 단계마다 실제로 한 일의 결과다 — 파일 열기 · (zip 이면) 중앙 목록 읽기 · 안에서 알아낸 것 읽기는 이 안에서 await 로 진행되고, 「AAS 와 대조」 는 읽은 결과를 맞대는 순수 함수(applyMatch)다.
// 앞 걸음이 막히면(✕) 뒤 걸음은 하지 않는다(건너뜀). 값이 다른 것은 ✕ 가 아니라 알림(warn)이다.
import { extensionOf, frameworkLabelOf, hasRequirementLines, isTorchArchiveHead, toolOf } from "@/lib/register/bundle/tools"
import { itemHead, itemText, readZip, type ZipItem } from "@/lib/register/bundle/zip-top"
import { MAX_REFERENCE_FILE_BYTES, parseReference } from "@/lib/register/bundle/reference"
import { readModelFacts, zipFactsOf, type ModelFacts } from "@/lib/register/model-read"
import type { MatchTable } from "@/lib/register/model-match"

export type StepKey = "open" | "list" | "read" | "match"
export type StepState = "wait" | "run" | "ok" | "info" | "warn" | "fail" | "skip"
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

export const NOT_CBM = "CatBoost 모델 파일(.cbm)이 아니에요 — 잘못 올린 파일일 수 있어요"
export const CBM_CUT = "CatBoost 모델 파일(.cbm)이 중간에서 잘린 것 같아요 — 다시 저장해서 올려 주세요"

/** .cbm 의 앞 8바이트: 첫 4바이트는 표식 CBM1, 다음 4바이트(작은 쪽부터 읽는 정수)는 본문 길이(엔진 prep/scan/formats.py 의 검사와 같다). 문제가 없으면 null. */
export function cbmProblem(head: Uint8Array, size: number): string | null {
  if (head.length < 4 || String.fromCharCode(head[0], head[1], head[2], head[3]) !== "CBM1") return NOT_CBM
  if (head.length < 8) return CBM_CUT
  const core = (head[4] | (head[5] << 8) | (head[6] << 16) | (head[7] << 24)) >>> 0
  return 8 + core <= size ? null : CBM_CUT
}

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

  let head: Uint8Array
  try {
    if (file.size === 0) return fail("open", "비어 있는 파일이에요.")
    head = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  } catch {
    return fail("open", "파일을 열지 못했어요.")
  }
  const wrong = extensionOf(file.name) === ".cbm" ? cbmProblem(head, file.size) : null
  if (wrong) return fail("open", wrong)
  emit(put(steps, "open", "ok", null))

  if (isZip(file.name)) {
    emit(put(steps, "list", "run"))
    let items: ZipItem[] | null | undefined
    try {
      items = await readZip(file)
    } catch {
      items = null
    }
    const listed = zipFactsOf(items)
    // zip64 는 우리가 못 읽을 뿐이다 — 막지 않고 엔진의 검사에 맡긴다
    if (items === undefined) {
      emit(skipRest(put(steps, "list", "info", listed.kind === "unreadable" ? listed.reason : null)))
      return { steps, facts: listed, items: null }
    }
    if (listed.kind === "unreadable" || !items) return { ...fail("list", listed.kind === "unreadable" ? listed.reason : "zip 으로 읽히지 않아요."), facts: listed }
    const facts = await withRequirements(file, items, await withMarker(file, items, listed))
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

const MARKER_HEAD = 512
const MARKER_FILES = 4

/** 확장자로 프레임워크를 못 알아본 묶음이면 model/ 안 파일 앞 표식을 본다(지금은 PyTorch 저장본 하나 — 이름만 .bin 으로 바꾼 가중치, 0343 b2). */
export async function withMarker(file: Blob, items: readonly ZipItem[], facts: ModelFacts): Promise<ModelFacts> {
  if (facts.kind !== "zip" || facts.tool) return facts
  const candidates = items.filter((i) => i.name.startsWith("model/") && !i.name.endsWith("/") && !frameworkLabelOf(i.name)).slice(0, MARKER_FILES)
  for (const item of candidates) {
    const head = await itemHead(file, item, MARKER_HEAD)
    if (head && isTorchArchiveHead(head)) return { ...facts, tool: "PyTorch", modelFile: item.name, byMarker: true }
  }
  return facts
}

const REQUIREMENTS_MAX = 64 * 1024

/** requirements.txt 가 있으면 풀어 설치할 줄이 있는지 본다(빈 줄 · # 주석만이면 없는 것 — 엔진도 얹을 것 없음으로 본다). 못 풀면(큰 파일 · 모르는 압축) 목록에서 본 크기 판정 그대로. */
export async function withRequirements(file: Blob, items: readonly ZipItem[], facts: ModelFacts): Promise<ModelFacts> {
  if (facts.kind !== "zip" || !facts.requirementsUsable) return facts
  const item = items.find((i) => i.name === "requirements.txt")
  const text = item ? await itemText(file, item, REQUIREMENTS_MAX) : null
  return text !== null && !hasRequirementLines(text) ? { ...facts, requirementsUsable: false } : facts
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
    if (facts.kind === "onnx") return "ONNX"
    if (facts.kind === "tool-only") return facts.tool
  }
  return isZip(fileName) ? null : (toolOf(fileName)?.label ?? null)
}

/**
 * 읽기가 끝난 걸음에 「AAS 와 대조」 를 붙인다. 판정은 실제로 맞댄 항목(model-match 의 표)에서만 나온다:
 * 어긋난 것이 있으면 확인 필요(warn), 안을 읽고 맞댄 것이 있고 어긋남이 없으면 완료(ok), 맞댄 것이 없거나 파일 꼴만 맞댔으면 참고(info).
 * pending 은 맞댈 데이터셋 열을 아직 읽는 중이라는 뜻이다. 읽기 단계가 막혔으면 대조는 건너뜀 그대로 둔다.
 */
export function applyMatch(steps: ReviewStep[], match: Pick<MatchTable, "verdict"> | null, pending: boolean): ReviewStep[] {
  const read = steps.find((s) => s.key === "read")
  if (!read || (read.state !== "ok" && read.state !== "warn")) return steps
  if (pending) return put(steps, "match", "run")
  return match ? put(steps, "match", match.verdict.state, match.verdict.note) : put(steps, "match", "info", "맞댈 값을 읽지 못해 AAS 와 맞대지 못했어요")
}
