// 엔진이 어긋남을 찾은 칸만 사람이 고쳐 적는 화면의 순수 규칙(0152). React · 네트워크 없음.
// 엔진 판정의 conflicts 사전 → 고칠 수 있는 칸(AAS 값 ↔ 실제 값) · 고칠 수 없는 칸(까닭) · 저장 몸통 · 저장 뒤 출처 줄.
// 칸 이름 · 어긋남 키 · 값 꼴은 등록 서비스 overrides.py 와 엔진 0153 과 글자까지 같다. 값 검사도 서비스(inference_fields.py)와 같은 규칙이다.

import { AI_FRAMEWORK_OPTIONS } from "./inference-fields"

// registry 0267: 도구(ai_framework) 칸 — 우리 화면 09ba2fc(0197 · 사람 12-04 「도구 칸을 더해 푼다」)에서 옮김.
export type FixField = "modality" | "outputs" | "output_target" | "class_labels" | "ai_framework"

export const FIELD_LABEL: Record<FixField, string> = {
  modality: "입력 종류",
  outputs: "출력 이름",
  output_target: "출력 대상",
  class_labels: "클래스 값",
  ai_framework: "도구",
}
// 칸 아래 한 줄 설명 — 무엇이 어긋났나(엔진 판정이 말한 것)
const FIELD_HINT: Record<FixField, string> = {
  modality: "AAS 가 말한 입력 종류와 모델이 실제로 받는 종류가 다릅니다.",
  outputs: "AAS 에 적힌 출력 이름이 모델이 실제로 내놓는 답의 열쇠와 맞지 않습니다.",
  output_target: "AAS 에 적힌 출력 대상이 모델 답의 열쇠에 없습니다.",
  class_labels: "AAS 에 적힌 클래스 값이 모델 답의 값과 맞지 않습니다.",
  ai_framework: "AAS 에 적힌 도구가 실제 파일과 다르면 여기서 맞춥니다.",
}

// 엔진 어긋남 키 → 화면 칸
const CONFLICT_FIELD: Readonly<Record<string, FixField>> = {
  modality: "modality",
  output_dimensions: "outputs",
  output_names: "outputs",
  output_target: "output_target",
  output_labels: "class_labels",
  class_labels: "class_labels",
  ai_framework: "ai_framework",
}
// 파일 · 환경 쪽 어긋남 — 칸을 열지 않고 까닭만 보인다
const LOCKED_REASON: Readonly<Record<string, string>> = {
  file_extension: "모델 파일의 확장자 쪽 어긋남입니다. 파일을 고쳐 다시 올려야 합니다.",
  python_version: "실행 환경(파이썬 판) 쪽 어긋남입니다. 등록 때 고른 판을 다시 정해야 합니다.",
  input_order: "모델 파일이 받는 입력 순서 쪽 어긋남입니다. 파일을 고쳐 다시 올려야 합니다.",
}
const NO_ACTUAL_NOTE = "AI 엔진이 실제 값을 알려 주지 않았습니다. AAS 값을 채워 두었으니 모델이 실제로 내놓는 값을 적어 주세요."
const LOCKED_DEFAULT = "모델 파일 · 실행 환경 쪽 어긋남이라 화면에서 고칠 수 없습니다."

export const MODALITIES = ["tabular", "image", "audio"] as const
const FRAMEWORK_VALUES: readonly string[] = AI_FRAMEWORK_OPTIONS.map((o) => o.value) // 서비스 AI_FRAMEWORKS 와 같은 여덟 낱말
export const MODALITY_LABEL: Record<string, string> = { tabular: "표(tabular)", image: "이미지(image)", audio: "소리(audio)" }
const MARKS = /[:;：]/ // 엔진 출력 이름 꼴: : ; ： 없음
const DIM_NAME_MAX = 128
const DIM_MAX = 64
const MEANING_MAX = 200
const CLASS_MAX = 256
const CLASS_VALUE_MAX = 64
// eslint-disable-next-line no-control-regex
const CTRL = /[\x00-\x1f\x7f]/

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

/** 값 하나를 사람이 읽는 글로. 이름 목록 · {name} 목록은 쉼표로, 모르는 꼴은 JSON 그대로. */
export function valueText(v: unknown): string {
  if (v === null || v === undefined) return "—"
  if (typeof v === "string") return v === "" ? "—" : v
  if (Array.isArray(v)) {
    const names = v.map((x) => (isRecord(x) && typeof x.name === "string" ? x.name : typeof x === "string" ? x : JSON.stringify(x)))
    return names.length ? names.join(", ") : "—"
  }
  return JSON.stringify(v)
}

/** 엔진 어긋남 값에서 「AAS 가 말한 값」(서비스 overrides.py 의 _AAS_KEYS 와 같은 차례). */
export function aasValueOf(conflict: unknown): unknown {
  if (!isRecord(conflict)) return null
  for (const k of ["aas", "declared", "labels", "target"]) if (k in conflict) return conflict[k]
  return null
}
/** 엔진이 준 「실제 값」: actual · registry(등록 2단계 값) · file · answer_keys 차례. 없으면 null. */
export function actualValueOf(conflict: unknown): unknown {
  if (!isRecord(conflict)) return null
  for (const k of ["actual", "registry", "file", "answer_keys"]) if (k in conflict) return conflict[k]
  return null
}

// ── 편집 중인 값(draft) ──
export type OutputDraft = { name: string; meaning: string }
export type Draft =
  | { field: "modality"; value: string }
  | { field: "output_target"; value: string }
  | { field: "outputs"; rows: OutputDraft[] }
  | { field: "class_labels"; text: string }
  | { field: "ai_framework"; value: string }

export type FixItem = {
  field: FixField
  label: string
  hint: string
  conflictKey: string
  aasText: string
  actualText: string | null
  /** 엔진이 준 실제 값으로 미리 채운 편집 값 */
  initial: Draft
  /** 엔진이 실제 값을 주지 않은 칸의 안내(AAS 값으로 채웠으니 실제 값을 적게 한다). 줬으면 null */
  note: string | null
  /** 출력 대상처럼 고를 수 있는 후보(답의 열쇠). 없으면 빈 목록 */
  options: string[]
}
export type LockedItem = { conflictKey: string; text: string; reason: string }
export type ConflictPlan = { fix: FixItem[]; locked: LockedItem[] }

function initialDraft(field: FixField, conflict: unknown): { draft: Draft; options: string[] } {
  const actual = actualValueOf(conflict)
  const aas = aasValueOf(conflict)
  switch (field) {
    case "modality":
      return { draft: { field, value: typeof actual === "string" && (MODALITIES as readonly string[]).includes(actual) ? actual : "" }, options: [] }
    case "output_target": {
      const keys = strings(actual)
      return { draft: { field, value: keys.length === 1 ? keys[0] : "" }, options: keys }
    }
    case "outputs": {
      const keys = strings(actual)
      const names = keys.length ? keys : strings(aas)
      return { draft: { field, rows: names.map((name) => ({ name, meaning: "" })) }, options: [] }
    }
    case "class_labels": {
      const labels = strings(actual).length ? strings(actual) : strings(aas)
      return { draft: { field, text: labels.join("\n") }, options: [] }
    }
    case "ai_framework":
      return { draft: { field, value: typeof actual === "string" && FRAMEWORK_VALUES.includes(actual) ? actual : "" }, options: [] }
  }
}

/** 엔진 판정의 conflicts → 고칠 칸 · 고칠 수 없는 칸. 한 칸에 어긋남 키가 둘이면(출력 이름) 앞의 것을 대표로 쓴다. */
export function planConflicts(conflicts: unknown, textOf: (conflict: unknown) => string): ConflictPlan {
  const plan: ConflictPlan = { fix: [], locked: [] }
  if (!isRecord(conflicts)) return plan
  const seen = new Set<FixField>()
  for (const [key, conflict] of Object.entries(conflicts)) {
    const field = CONFLICT_FIELD[key]
    if (!field) {
      plan.locked.push({ conflictKey: key, text: textOf(conflict), reason: LOCKED_REASON[key] ?? LOCKED_DEFAULT })
      continue
    }
    if (seen.has(field)) continue
    seen.add(field)
    const { draft, options } = initialDraft(field, conflict)
    const actual = actualValueOf(conflict)
    plan.fix.push({
      field,
      label: FIELD_LABEL[field],
      hint: FIELD_HINT[field],
      conflictKey: key,
      aasText: valueText(aasValueOf(conflict)),
      actualText: actual === null ? null : valueText(actual),
      initial: draft,
      note: actual === null ? NO_ACTUAL_NOTE : null,
      options,
    })
  }
  return plan
}

// ── 검사 · 저장 몸통 ──
export type Checked = { ok: true; value: unknown } | { ok: false; reason: string } | { ok: "empty" }

const badName = (s: string, max: number) => s === "" || s.length > max || CTRL.test(s)
const dup = (xs: string[]) => new Set(xs).size !== xs.length

/** 편집 값 하나 → 저장 값. 서비스와 같은 규칙으로 미리 거른다(서버가 마지막 문이다). 비어 있으면 「empty」 — 저장에서 빼고 막지 않는다. */
export function checkDraft(d: Draft): Checked {
  switch (d.field) {
    case "modality":
      return d.value === "" ? { ok: "empty" } : (MODALITIES as readonly string[]).includes(d.value) ? { ok: true, value: d.value } : { ok: false, reason: "입력 종류를 골라 주세요." }
    case "output_target": {
      const v = d.value.trim()
      if (v === "") return { ok: "empty" }
      if (MARKS.test(v)) return { ok: false, reason: "출력 대상에는 : ; ： 를 쓸 수 없습니다." }
      return badName(v, DIM_NAME_MAX) ? { ok: false, reason: `출력 대상은 1 ~ ${DIM_NAME_MAX}자 글이어야 합니다.` } : { ok: true, value: v }
    }
    case "outputs": {
      const rows = d.rows.map((r) => ({ name: r.name.trim(), meaning: r.meaning.trim() }))
      if (rows.length === 0 || rows.every((r) => r.name === "" && r.meaning === "")) return { ok: "empty" }
      const names = rows.map((r) => r.name)
      if (names.length > DIM_MAX || names.some((n) => badName(n, DIM_NAME_MAX))) return { ok: false, reason: `출력 이름은 1 ~ ${DIM_MAX}개, 각 1 ~ ${DIM_NAME_MAX}자여야 합니다.` }
      if (names.some((n) => MARKS.test(n))) return { ok: false, reason: "출력 이름에는 : ; ： 를 쓸 수 없습니다." }
      if (dup(names)) return { ok: false, reason: "출력 이름이 겹칩니다." }
      if (rows.some((r) => r.meaning.length > MEANING_MAX || CTRL.test(r.meaning))) return { ok: false, reason: `뜻은 ${MEANING_MAX}자까지입니다.` }
      return { ok: true, value: rows.map((r) => (r.meaning === "" ? { name: r.name } : { name: r.name, meaning: r.meaning })) }
    }
    case "class_labels": {
      const values = d.text.split(/[\n,]/).map((s) => s.trim()).filter((s) => s !== "")
      if (values.length === 0) return { ok: "empty" }
      if (values.length > CLASS_MAX || values.some((v) => badName(v, CLASS_VALUE_MAX) || v.includes(";"))) {
        return { ok: false, reason: `클래스 값은 1 ~ ${CLASS_MAX}개, 각 1 ~ ${CLASS_VALUE_MAX}자이고 ; 를 쓸 수 없습니다.` }
      }
      if (dup(values)) return { ok: false, reason: "클래스 값이 겹칩니다." }
      return { ok: true, value: values }
    }
    case "ai_framework":
      return d.value === "" ? { ok: "empty" } : FRAMEWORK_VALUES.includes(d.value) ? { ok: true, value: d.value } : { ok: false, reason: "도구를 골라 주세요." }
  }
}

export type SaveBody = { fields: Partial<Record<FixField, unknown>> }
export type BodyResult = { body: SaveBody | null; errors: Partial<Record<FixField, string>> }

/** 칸마다 편집 값을 검사해 저장 몸통을 만든다. 틀린 칸이 하나라도 있으면 몸통은 null(저장을 막는다). 빈 칸은 몸통에서 뺀다. */
export function buildSaveBody(drafts: Partial<Record<FixField, Draft>>): BodyResult {
  const fields: SaveBody["fields"] = {}
  const errors: BodyResult["errors"] = {}
  for (const [field, draft] of Object.entries(drafts) as [FixField, Draft][]) {
    const c = checkDraft(draft)
    if (c.ok === true) fields[field] = c.value
    else if (c.ok === false) errors[field] = c.reason
  }
  const bad = Object.keys(errors).length > 0
  return { body: bad || Object.keys(fields).length === 0 ? null : { fields }, errors }
}

// ── 저장된 고침(출처 줄) ──
export type SavedOverride = { field: FixField; value: unknown; aasValue: unknown; conflict: string; actor: number | null; at: string | null }

/** 서비스가 준 overrides 사전 → 칸 순서대로 안전하게 읽은 목록. 모르는 칸 · 꼴은 건너뛴다(지어내지 않는다). */
export function parseOverrides(raw: unknown): SavedOverride[] {
  if (!isRecord(raw)) return []
  const out: SavedOverride[] = []
  for (const field of Object.keys(FIELD_LABEL) as FixField[]) {
    const e = raw[field]
    if (!isRecord(e) || e.source !== "user" || !("value" in e)) continue
    out.push({
      field,
      value: e.value,
      aasValue: e.aas_value ?? null,
      conflict: typeof e.conflict === "string" ? e.conflict : "",
      actor: typeof e.actor === "number" ? e.actor : null,
      at: typeof e.at === "string" ? e.at : null,
    })
  }
  return out
}

const pad = (n: number) => String(n).padStart(2, "0")
/** ISO 시각 → 「11-25 17:00」(브라우저 시간대). 읽을 수 없으면 null. */
export function shortTime(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 출처 줄: 「직접 고침 · AAS 값은 … · 사용자 7 · 11-25 17:00」. 값 자체는 칸에 따로 보인다. */
export function sourceLine(o: SavedOverride): string {
  const who = o.actor === null ? null : `사용자 ${o.actor}`
  return ["직접 고침", `AAS 값은 ${valueText(o.aasValue)}`, who, shortTime(o.at)].filter((x): x is string => x !== null).join(" · ")
}
