// 어긋남 고침 칸의 후보 · 「다른 모델」 판정 · 고친 뒤 한 줄(0243). 순수 함수 — React · 네트워크 없음.
// 후보는 우리가 가진 값에서만 만든다(AAS 값 · 준비 검사가 받은 모델의 출력 키 · 등록 때 적은 값 · 데이터셋). 지어내지 않는다.

import { aasFramework } from "./bundle/tools"
import { FIELD_LABEL, MODALITIES, MODALITY_LABEL, valueText, type Draft, type FixField, type SavedOverride } from "./conflict-fix"
import { SOURCE_WORDS } from "./field-names"
import { AI_FRAMEWORK_OPTIONS } from "./inference-fields"

/** 모델 상세가 이미 읽은 데이터셋 값. target · labels 는 데이터셋 정보, columns · fileLabels 는 올린 파일에서 읽은 것. */
export type DatasetHints = { target: string | null; labels: string[]; columns: string[]; fileLabels: string[] }

export type Candidate = { text: string; sources: string[]; draft: Draft }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const names = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : [])
const word = (v: unknown): string => (typeof v === "string" ? v : "")
const frameworkLabel = (v: string) => AI_FRAMEWORK_OPTIONS.find((o) => o.value === v)?.label

/** 두 편집 값이 같은 선택인가. 출력 이름은 뜻을 빼고 이름만 맞댄다(뜻을 적어도 고른 후보는 그대로다). */
export function sameChoice(a: Draft, b: Draft): boolean {
  const key = (d: Draft) =>
    d.field === "outputs" ? JSON.stringify(d.rows.map((r) => r.name)) : d.field === "class_labels" ? d.text : d.value
  return a.field === b.field && key(a) === key(b)
}

/** 칸 하나의 후보. 같은 값이 여러 곳에서 오면 한 줄에 출처를 모은다. */
export function candidatesOf(field: FixField, conflicts: unknown, hints?: DatasetHints): Candidate[] {
  const out: Candidate[] = []
  const of = (key: string): Record<string, unknown> => {
    const c = isRecord(conflicts) ? conflicts[key] : null
    return isRecord(c) ? c : {}
  }
  const add = (source: string, draft: Draft, text: string) => {
    const same = out.find((c) => sameChoice(c.draft, draft))
    if (!same) out.push({ text, sources: [source], draft })
    else if (!same.sources.includes(source)) same.sources.push(source)
  }

  if (field === "modality") {
    for (const [source, v] of [[SOURCE_WORDS.aas, of("modality").aas], [SOURCE_WORDS.registerScreen, of("modality").registry]] as const) {
      if ((MODALITIES as readonly string[]).includes(word(v))) add(source, { field, value: word(v) }, MODALITY_LABEL[word(v)])
    }
  } else if (field === "ai_framework") {
    const c = of("ai_framework")
    // AAS 글(「scikit-learn 1.7」)은 이름 하나로 읽힐 때만 후보다
    for (const [source, v] of [[SOURCE_WORDS.modelFile, word(c.file)], [SOURCE_WORDS.aas, aasFramework(word(c.aas)) ?? ""]] as const) {
      const label = frameworkLabel(v)
      if (label) add(source, { field, value: v }, label)
    }
  } else if (field === "output_target") {
    const c = of("output_target")
    for (const key of names(c.answer_keys)) add(SOURCE_WORDS.modelAnswer, { field, value: key }, key)
    if (word(c.target)) add(c.source === "annotation" ? SOURCE_WORDS.annotation : SOURCE_WORDS.aas, { field, value: word(c.target) }, word(c.target))
    if (hints?.target) add(SOURCE_WORDS.datasetRecord, { field, value: hints.target }, hints.target)
  } else if (field === "outputs") {
    const set = (source: string, list: string[]) => {
      if (list.length) add(source, { field, rows: list.map((name) => ({ name, meaning: "" })) }, list.join(", "))
    }
    set(SOURCE_WORDS.modelAnswer, names(of("output_names").answer_keys))
    set(SOURCE_WORDS.aas, names(of("output_dimensions").aas))
    set(SOURCE_WORDS.aas, names(of("output_names").declared))
    set(SOURCE_WORDS.registerScreen, names(of("output_dimensions").registry))
    set(SOURCE_WORDS.datasetRecord, hints?.target ? [hints.target] : [])
  } else {
    const set = (source: string, list: string[]) => {
      if (list.length) add(source, { field, text: list.join("\n") }, list.join(", "))
    }
    set(SOURCE_WORDS.aas, names(of("class_labels").aas))
    set(SOURCE_WORDS.aas, names(of("output_labels").labels))
    set(SOURCE_WORDS.registerScreen, names(of("class_labels").registry))
    set(SOURCE_WORDS.datasetRecord, hints?.labels ?? [])
    set(SOURCE_WORDS.datasetFile, hints?.fileLabels ?? [])
  }
  return out
}

const SHOWN = 5
const short = (list: string[]) => (list.length > SHOWN ? `${list.slice(0, SHOWN).join(", ")} 밖 ${list.length - SHOWN}개` : list.join(", "))

/**
 * 올린 파일이 이 AAS 의 모델이 아닌 것 같으면 까닭 한 줄, 아니면 null. 두 가지뿐이다:
 * AAS 의 파일 형식과 올린 파일의 확장자가 다르다 · AAS 의 출력 이름이 모델이 낸 키에 하나도 없다.
 * 프레임워크 이름만 다른 것은 여기 넣지 않는다 — 고쳐 저장하면 지나가는 길이다(0197).
 */
export function otherModelReason(conflicts: unknown): string | null {
  if (!isRecord(conflicts)) return null
  const reasons: string[] = []
  const ext = conflicts.file_extension
  if (isRecord(ext)) reasons.push(`AAS 의 파일 형식은 ${valueText(ext.aas)} 인데 올린 모델 파일은 ${valueText(ext.file)} 입니다.`)
  const out = conflicts.output_names
  if (isRecord(out)) {
    const declared = names(out.declared)
    const keys = names(out.answer_keys)
    if (declared.length && keys.length && !declared.some((n) => keys.includes(n))) {
      reasons.push(`AAS 의 출력 이름(${short(declared)})이 모델이 낸 키(${short(keys)})에 하나도 없습니다.`)
    }
  }
  return reasons.length ? reasons.join(" ") : null
}

function shownValue(field: FixField, v: unknown): string {
  if (typeof v === "string" && field === "ai_framework") return frameworkLabel(v) ?? v
  if (typeof v === "string" && field === "modality") return MODALITY_LABEL[v] ?? v
  return valueText(v)
}

/** 고친 값이 지나간 뒤의 접힌 한 줄: 칸마다 고친 값과 원래 AAS 값. */
export function fixedSummary(saved: SavedOverride[]): string {
  const parts = saved.map((o) => `${FIELD_LABEL[o.field]} ${shownValue(o.field, o.value)} (AAS 값은 ${valueText(o.aasValue)})`)
  return `직접 고친 칸 ${saved.length}개 — ${parts.join(" · ")}`
}
