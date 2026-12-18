// AI 이름판(nameplate) · AI 데이터셋 서브모델을 읽는 순수 모듈. React · fetch 없음.
// 하는 일: 서브모델 정확 판별 · 화면에 보일 구역(section) 펴기 · 클래스 이름 · 데이터 카테고리 · 추론 세 칸 미리 채우기.
// 추론 세 칸의 읽는 규칙은 배포 엔진(DE)의 읽기와 같다 — 엔진 파일이 정본이고 여기는 낱말 목록만 베낀 것이다(import 하지 않는다).
import { aasText, isBlank } from "./blank"
import { problemPrefill, type ProblemPrefill } from "./problem-kind"
import type { AasReference, Submodel, SubmodelElement } from "./aas-types"

export type SubmodelKind = "dataset" | "model"

/* ------------------------------------------------------------------ */
/* 정확 판별                                                           */
/* ------------------------------------------------------------------ */

const MODEL_SEMANTIC_IDS = [
  "https://admin-shell.io/idta/SubmodelTemplate/AIModelNameplate/1/0",
  "https://ezmodel-hub.re.kr/SubmodelTemplate/AIModelNameplateForManufacturing/1/0",
  "https://ezmodel-hub.re.kr/Submodel/AIModelNameplateForManufacturing/1/0",
]
const DATASET_SEMANTIC_IDS = [
  "https://admin-shell.io/idta/SubmodelTemplate/AIDataset/1/0",
  "https://ezmodel-hub.re.kr/SubmodelTemplate/AIDatasetForManufacturing/1/0",
  "https://ezmodel-hub.re.kr/Submodel/AIDatasetForManufacturing/1/0",
]
const MODEL_ID_SHORTS = ["AIModelNameplate", "AINAMEPLATE", "AIModelNameplateForManufacturing"]
const DATASET_ID_SHORTS = ["AIDataset", "AIDATASET", "AIDatasetForManufacturing"]

function semanticValues(ref?: AasReference): string[] {
  return (ref?.keys ?? []).map((k) => (k?.value ?? "").trim()).filter(Boolean)
}

/** 의미 번호(semanticId 열쇠 값 아무거나) → 그다음 idShort 가 목록과 똑같을 때만 종류를 돌려준다. 못 맞추면 null. */
export function exactSubmodelKind(sm: Submodel): SubmodelKind | null {
  const sem = semanticValues(sm.semanticId)
  if (sem.some((v) => DATASET_SEMANTIC_IDS.includes(v))) return "dataset"
  if (sem.some((v) => MODEL_SEMANTIC_IDS.includes(v))) return "model"
  const id = (sm.idShort ?? "").trim()
  if (DATASET_ID_SHORTS.includes(id)) return "dataset"
  if (MODEL_ID_SHORTS.includes(id)) return "model"
  return null
}

/* ------------------------------------------------------------------ */
/* 잎 값 읽기                                                          */
/* ------------------------------------------------------------------ */

/** 빈 칸 · 템플릿이 남긴 자리 글("Null" · "None" · "-" · "없음" …)은 값이 아니다. 목록은 lib/aas/blank.ts 한 곳에 있다. */
export function isPlaceholder(text: string | null | undefined): boolean {
  return isBlank(text ?? "")
}

const isContainer = (el: SubmodelElement) => el.modelType === "SubmodelElementCollection" || el.modelType === "SubmodelElementList"

function children(el: SubmodelElement): SubmodelElement[] {
  return isContainer(el) && Array.isArray(el.value) ? (el.value as SubmodelElement[]) : []
}

/** 잎 하나의 글. 속성 · 파일은 value, 다국어는 prefer 언어 우선, 범위는 min~max. 잎이 아니거나 안 적혔으면(자리 글 포함) "". 값을 거르는 곳은 aasText 한 곳이다. */
function leafText(el: SubmodelElement, prefer: "ko" | "en" = "ko"): string {
  if (isContainer(el)) return ""
  if (el.modelType === "Range") {
    const [min, max] = [aasText(el.min), aasText(el.max)]
    return min && max ? `${min}~${max}` : ""
  }
  return aasText(el.value, prefer) ?? ""
}

/** 열쇠 비교: 소문자 · 영문 숫자 아닌 글자 뺌. */
const keyOf = (s?: string) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")

/* ------------------------------------------------------------------ */
/* 구역 펴기                                                           */
/* ------------------------------------------------------------------ */

export type AasRow = { path: string; value: string }
export type AasSection = { title: string; rows: AasRow[] }

function flatten(el: SubmodelElement, trail: string[], out: AasRow[]): void {
  if (isContainer(el)) {
    children(el).forEach((c, i) => flatten(c, [...trail, c.idShort || String(i + 1)], out))
    return
  }
  const text = leafText(el)
  if (!isPlaceholder(text)) out.push({ path: trail.join(" / "), value: text })
}

/** 최상위 구역마다 잎 값을 펴 보인다. 빈 칸 · 자리 표시 글은 빼고, 보일 값이 없는 구역은 목록에서 뺀다. 경로는 구역 아래 idShort 를 " / " 로 이은 것(최상위 잎은 빈 경로). */
export function submodelSections(sm: Submodel | undefined): AasSection[] {
  const sections: AasSection[] = []
  for (const top of sm?.submodelElements ?? []) {
    const rows: AasRow[] = []
    if (isContainer(top)) children(top).forEach((c, i) => flatten(c, [c.idShort || String(i + 1)], rows))
    else {
      const text = leafText(top)
      if (!isPlaceholder(text)) rows.push({ path: "", value: text })
    }
    if (rows.length) sections.push({ title: top.idShort || "(이름 없음)", rows })
  }
  return sections
}

/* ------------------------------------------------------------------ */
/* 데이터셋: 클래스 이름 · 데이터 카테고리                              */
/* ------------------------------------------------------------------ */

function childByKey(els: SubmodelElement[], key: string): SubmodelElement | undefined {
  return els.find((e) => keyOf(e.idShort) === key)
}

/** Labeled / Classification / Labels / <항목> / ClassName 의 값. 비었거나 자리 표시 글이면 빼고 같은 글은 한 번만. 글은 그대로("0:정상" 유지). */
export function classNames(datasetSm: Submodel | undefined): string[] {
  const top = datasetSm?.submodelElements ?? []
  const labels = ["labeled", "classification", "labels"].reduce<SubmodelElement[] | undefined>((els, key) => {
    const hit = els ? childByKey(els, key) : undefined
    return hit ? children(hit) : undefined
  }, top)
  const out: string[] = []
  for (const item of labels ?? []) {
    const cn = childByKey(children(item), "classname")
    const text = cn ? leafText(cn) : ""
    if (!isPlaceholder(text) && !out.includes(text)) out.push(text)
  }
  return out
}

const CATEGORY_TABLE: [string, string[]][] = [
  ["이미지", ["png", "jpg", "jpeg", "bmp", "gif", "tif", "tiff", "webp"]],
  ["표", ["csv", "tsv", "xls", "xlsx", "parquet"]],
  ["오디오", ["wav", "mp3", "flac", "aac", "ogg"]],
  ["영상", ["mp4", "avi", "mov", "mkv", "webm"]],
  ["텍스트", ["txt", "md", "pdf", "doc", "docx", "json", "jsonl", "xml", "yaml", "yml"]],
]

/** 파일 형식 글 → 데이터 카테고리. 영문 숫자가 아닌 글자로 잘라 처음으로 알려진 확장자 · 형식 낱말인 조각의 카테고리를 쓴다("CSV (UTF-8 BOM)" → 표). 모르면 기타. */
export function dataCategoryFromFileType(fileType: string): string {
  for (const token of fileType.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)) {
    const hit = CATEGORY_TABLE.find(([, words]) => words.includes(token))
    if (hit) return hit[0]
  }
  return "기타 데이터"
}

// 12-18 합침: 우리 등록 점검(입력 모달리티 ↔ 데이터셋 파일 · 단계 요약)은 「… 데이터」 이름으로 비교한다.
// 동료가 위 표를 짧은 이름(이미지 · 표 …)으로 바꿨으므로(동료 화면은 안내로만 씀) 우리 것은 따로 둔다.
const MODALITY_WORD_TABLE: [string, string[]][] = [
  ["이미지 데이터", ["png", "jpg", "jpeg", "bmp", "gif", "tif", "tiff", "webp"]],
  ["표형 데이터", ["csv", "tsv", "xls", "xlsx", "parquet"]],
  ["오디오 데이터", ["wav", "mp3", "flac", "aac", "ogg"]],
  ["영상 데이터", ["mp4", "avi", "mov", "mkv", "webm"]],
  ["텍스트 데이터", ["txt", "md", "pdf", "doc", "docx", "json", "jsonl", "xml", "yaml", "yml"]],
]

/** dataCategoryFromFileType 과 같은 규칙, 이름만 「… 데이터」 꼴(우리 등록 점검용). */
export function modalityWordFromFileType(fileType: string): string {
  for (const token of fileType.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)) {
    const hit = MODALITY_WORD_TABLE.find(([, words]) => words.includes(token))
    if (hit) return hit[0]
  }
  return "기타 데이터"
}

/* ------------------------------------------------------------------ */
/* 추론 세 칸 미리 채우기(엔진 읽기와 같은 규칙)                         */
/* ------------------------------------------------------------------ */

export type Prefill = { value: string; source: "aas" | null; from: string | null; raw: string | null }
export type PrefillList = { value: string[]; source: "aas" | null; from: string | null; raw: string | null }
export type InferencePrefill = { modality: Prefill; outputTarget: Prefill; outputNames: PrefillList; problem: ProblemPrefill }

// 엔진이 받는 입력 종류는 tabular · image · audio 셋. text 는 받지 않는다(낱말은 알아보되 값은 비워 둔다).
const MODALITY_ALIASES: Record<string, string[]> = {
  tabular: ["tabular", "tabulardata", "table", "structured", "timeseries", "표", "정형", "시계열"],
  image: ["image", "images", "imagedata", "vision", "이미지", "영상"],
  audio: ["audio", "audiodata", "sound", "speech", "음성", "소리", "사운드"],
  text: ["text", "textdata", "nlp", "텍스트", "글"],
}

function modalityOf(text: string): string {
  const t = text.toLowerCase().replace(/[\s\-_]/g, "")
  const hit = Object.entries(MODALITY_ALIASES).find(([, words]) => words.includes(t))
  return hit && hit[0] !== "text" ? hit[0] : ""
}

type Found = { el: SubmodelElement; path: string[] }

/** root 아래에서 keys 중 하나와 열쇠가 같은 잎을 찾는다. 바로 아래를 먼저, 없으면 하위 묶음을 깊이 우선으로. */
function findLeaf(els: SubmodelElement[], keys: string[], trail: string[]): Found | undefined {
  const direct = els.find((e) => !isContainer(e) && keys.includes(keyOf(e.idShort)))
  if (direct) return { el: direct, path: [...trail, direct.idShort ?? ""] }
  for (const c of els.filter(isContainer)) {
    const hit = findLeaf(children(c), keys, [...trail, c.idShort ?? ""])
    if (hit) return hit
  }
  return undefined
}

function findUnder(sm: Submodel | undefined, rootKey: string, leafKeys: string[]): Found | undefined {
  const root = childByKey(sm?.submodelElements ?? [], rootKey)
  return root ? findLeaf(children(root), leafKeys, [root.idShort ?? ""]) : undefined
}

const EMPTY = { source: null, from: null, raw: null } as const

function modalityPrefill(modelSm: Submodel | undefined): Prefill {
  const hit = findUnder(modelSm, "inputs", ["kindofinput", "inputtype"])
  if (!hit) return { value: "", ...EMPTY }
  const text = leafText(hit.el)
  if (isPlaceholder(text)) return { value: "", ...EMPTY }
  const value = modalityOf(text)
  const from = hit.path.join(" / ")
  return value ? { value, source: "aas", from, raw: text } : { value: "", source: null, from, raw: text }
}

function targetPrefill(datasetSm: Submodel | undefined): Prefill {
  const hit = findUnder(datasetSm, "metadata", ["targetvariable"])
  const text = hit ? leafText(hit.el) : ""
  if (!hit || isPlaceholder(text)) return { value: "", ...EMPTY }
  return { value: text, source: "aas", from: hit.path.join(" / "), raw: text }
}

/** Result 글 → 출력 이름. ":" 가 있으면 앞쪽을 ";" 로 나눠 모두, 없으면 공백 · ":" · ";" 없는 낱말 묶음일 때만. */
function namesOf(text: string): string[] {
  const colon = text.search(/[:：]/)
  const head = colon >= 0 ? text.slice(0, colon) : /^[^\s:;]+(;[^\s:;]+)*$/.test(text) ? text : ""
  return head.split(";").map((s) => s.trim()).filter(Boolean)
}

function outputNamesPrefill(modelSm: Submodel | undefined): PrefillList {
  const outputs = childByKey(modelSm?.submodelElements ?? [], "outputs")
  const dims = (outputs ? children(outputs) : [])
    .map((el) => ({ el, m: /^dimension(\d*)$/.exec(keyOf(el.idShort)) }))
    .filter((d): d is { el: SubmodelElement; m: RegExpExecArray } => d.m !== null)
    .sort((a, b) => Number(a.m[1] || 0) - Number(b.m[1] || 0))
  const names: string[] = []
  const used: string[] = []
  const raws: string[] = []
  for (const { el } of dims) {
    const result = childByKey(children(el), "result")
    const text = result ? leafText(result, "en") : ""
    if (isPlaceholder(text)) continue
    raws.push(text)
    const found = namesOf(text)
    if (found.length) used.push(el.idShort ?? "")
    for (const n of found) if (!names.includes(n)) names.push(n)
  }
  if (names.length) return { value: names, source: "aas", from: `${outputs?.idShort ?? "Outputs"} / ${used.join(" · ")} / Result`, raw: raws.join(" / ") }
  if (!raws.length) {
    // 엔진이 읽는 꼴(Dimension<번호>)이 아니어도 화면에는 AAS 가 적은 글을 보여 준다(예: DimensionN)
    for (const el of outputs ? children(outputs) : []) {
      const r = keyOf(el.idShort).startsWith("dimension") ? childByKey(children(el), "result") : undefined
      const text = r ? leafText(r, "en") : ""
      if (!isPlaceholder(text)) raws.push(text)
    }
  }
  return { value: [], source: null, from: null, raw: raws.length ? raws.join(" / ") : null }
}

/** 이름판 · 데이터셋 서브모델에서 추론 칸(입력 종류 · 출력 대상 · 출력 이름 · 문제 종류)을 미리 채운다. 클래스 값은 AAS 에 값 짝이 없어 미리 채우지 않는다. 엔진이 못 읽는 꼴이면 값은 비우고 AAS 글만 raw 에 남긴다. */
export function inferencePrefill(modelSm: Submodel | undefined, datasetSm: Submodel | undefined): InferencePrefill {
  return { modality: modalityPrefill(modelSm), outputTarget: targetPrefill(datasetSm), outputNames: outputNamesPrefill(modelSm), problem: problemPrefill(datasetSm) }
}

export const INFERENCE_GAP_REASON = "추론에 필요한 칸(입력 종류 · 맞히는 열 · 출력 이름 · 문제 종류, 분류면 분류 값)을 채워야 등록할 수 있습니다."
export const OUTPUT_NAMES_REASON = "출력 이름은 ; 로 나눈 이름이어야 합니다(콜론 없이 · 이름마다 128자 이하 · 서로 다르게)."
export const CLASS_VALUES_REASON = "분류 값은 ; 로 나눈 값이어야 합니다(값마다 64자 이하 · 서로 다르게)."

// 서비스가 받는 한도(어기면 400 이라 화면에서 먼저 막는다)
const MAX_NAMES = 64
const MAX_NAME_LENGTH = 128
const MAX_CLASS_VALUES = 256
const MAX_CLASS_VALUE_LENGTH = 64

const hasDuplicate = (list: string[]) => new Set(list).size !== list.length

function namesProblem(names: string[]): boolean {
  return names.length > MAX_NAMES || names.some((n) => n.includes(":") || n.length > MAX_NAME_LENGTH) || hasDuplicate(names)
}

function classValuesProblem(values: string[]): boolean {
  return values.length > MAX_CLASS_VALUES || values.some((v) => v.length > MAX_CLASS_VALUE_LENGTH) || hasDuplicate(values)
}

/** 등록 문이 보는 추론 칸. 이름 · 값은 ";" 로 나눠 다듬은 조각(겹침을 남긴 채), 클래스 값은 분류일 때만 쓴다. */
export type InferenceCheck = { modality: string; outputTarget: string; outputNames: string[]; problem: string; classValues: string[] }

/** 까닭이 걸린 칸. 화면 칸 다섯(입력 종류 · 맞히는 열 · 출력 이름 · 문제 종류 · 분류 값)과 하나씩 짝이 맞는다. */
export type InferenceGapField = "modality" | "outputTarget" | "outputNames" | "problem" | "classValues"

/** 가장 앞선 막힘 하나: 어느 칸이고 까닭 글이 무엇인가. 칸이 비었으면 그 칸(분류일 때만 클래스 값도 필수), 이름 · 클래스 값이 서비스 규칙을 어기면 그 칸, 다 맞으면 null. 규칙은 여기 한 곳뿐이다. */
export function inferenceFieldsGapDetail(f: InferenceCheck): { field: InferenceGapField; reason: string } | null {
  const names = f.outputNames.map((n) => n.trim()).filter(Boolean)
  const values = f.classValues.map((v) => v.trim()).filter(Boolean)
  const classification = f.problem === "classification"
  if (!f.modality.trim()) return { field: "modality", reason: INFERENCE_GAP_REASON }
  if (!f.outputTarget.trim()) return { field: "outputTarget", reason: INFERENCE_GAP_REASON }
  if (names.length === 0) return { field: "outputNames", reason: INFERENCE_GAP_REASON }
  if (!f.problem.trim()) return { field: "problem", reason: INFERENCE_GAP_REASON }
  if (classification && values.length === 0) return { field: "classValues", reason: INFERENCE_GAP_REASON }
  if (namesProblem(names)) return { field: "outputNames", reason: OUTPUT_NAMES_REASON }
  return classification && classValuesProblem(values) ? { field: "classValues", reason: CLASS_VALUES_REASON } : null
}

/** 칸이 비었으면 까닭 글(분류일 때만 클래스 값도 필수), 이름 · 클래스 값이 서비스 규칙을 어기면 그 까닭, 다 맞으면 null. */
export function inferenceFieldsGap(f: InferenceCheck): string | null {
  return inferenceFieldsGapDetail(f)?.reason ?? null
}
