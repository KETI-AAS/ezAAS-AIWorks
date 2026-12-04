// AAS v3 JSON 의 InferenceInterface 서브모델을 화면의 입력 · 출력 계약으로 읽는다. React · 파일 접근 없음, 던지지 않는다.
import {
  FILE_DTYPES,
  VALUE_DTYPES,
  type ContractProblem,
  type ContractResult,
  type InputField,
  type OutputField,
} from "../contract"
import {
  INPUTS_LIST,
  INPUT_SLOTS as S,
  KNOWN_OUTPUT_KINDS,
  OUTPUTS_LIST,
  OUTPUT_SLOTS as O,
  SUBMODEL_ID_SHORT,
} from "./slots"

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v)
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

// Property 의 값은 JSON 에서 문자열이다. 문자열이 아니면 없는 것으로 본다.
const strOf = (el: unknown): string | undefined =>
  isObj(el) && typeof el.value === "string" ? el.value.trim() : undefined

function findElement(members: unknown, idShort: string): Obj | undefined {
  for (const m of asArray(members)) if (isObj(m) && m.idShort === idShort) return m
  return undefined
}

// 컬렉션 · 리스트의 자식 목록
const childrenOf = (el: unknown): unknown[] => (isObj(el) ? asArray(el.value) : [])

function findSubmodel(doc: unknown): Obj | undefined {
  if (!isObj(doc)) return undefined
  if (doc.modelType === "Submodel" && doc.idShort === SUBMODEL_ID_SHORT) return doc
  for (const sm of asArray(doc.submodels)) {
    if (isObj(sm) && sm.idShort === SUBMODEL_ID_SHORT) return sm
  }
  return undefined
}

function parseNum(text: string | undefined): number | undefined {
  if (text === undefined || text === "") return undefined
  const n = Number(text)
  return Number.isFinite(n) ? n : undefined
}

const NUMERIC_TYPES = new Set(["xs:int", "xs:integer", "xs:long", "xs:short", "xs:float", "xs:double", "xs:decimal"])

function typedValue(el: Obj): string | number | boolean | undefined {
  const text = strOf(el)
  if (text === undefined) return undefined
  const t = typeof el.valueType === "string" ? el.valueType : ""
  if (NUMERIC_TYPES.has(t)) return parseNum(text)
  if (t === "xs:boolean") return text === "true" ? true : text === "false" ? false : undefined
  return text
}

export function readContractFromAas(doc: unknown): ContractResult {
  try {
    return read(doc)
  } catch {
    return {
      ok: false,
      source: "aas",
      problems: [{ path: SUBMODEL_ID_SHORT, message: "AAS 를 읽다가 예기치 않은 오류가 났다." }],
    }
  }
}

function read(doc: unknown): ContractResult {
  const problems: ContractProblem[] = []
  const notes: ContractProblem[] = []
  const root = SUBMODEL_ID_SHORT

  const sm = findSubmodel(doc)
  if (!sm) {
    return {
      ok: false,
      source: "aas",
      problems: [{ path: root, message: "이 모델의 AAS 에 InferenceInterface 서브모델이 없다." }],
    }
  }

  const inputsEl = findElement(sm.submodelElements, INPUTS_LIST)
  const outputsEl = findElement(sm.submodelElements, OUTPUTS_LIST)
  const inputItems = childrenOf(inputsEl)
  const outputItems = childrenOf(outputsEl)

  if (inputItems.length === 0) {
    problems.push({ path: `${root}/${INPUTS_LIST}`, message: "입력 목록이 없거나 비어 있다." })
  }
  if (outputItems.length === 0) {
    problems.push({ path: `${root}/${OUTPUTS_LIST}`, message: "출력 목록이 없거나 비어 있다." })
  }

  const inputs: InputField[] = []
  const seen = new Map<string, number>()
  inputItems.forEach((item, i) => {
    const base = `${root}/${INPUTS_LIST}[${i}]`
    const f = readInput(item, base, problems, notes)
    if (!f) return
    const first = seen.get(f.name)
    if (first !== undefined) {
      problems.push({ path: `${base}/${S.name}`, message: `입력 이름 ${f.name} 이 ${first + 1}번째 입력과 겹친다.` })
    } else {
      seen.set(f.name, i)
    }
    inputs.push(f)
  })

  const outputs: OutputField[] = []
  outputItems.forEach((item, i) => {
    const base = `${root}/${OUTPUTS_LIST}[${i}]`
    const f = readOutput(item, base, problems, notes)
    if (f) outputs.push(f)
  })

  if (problems.length > 0) return { ok: false, source: "aas", problems }
  return { ok: true, contract: { source: "aas", provenance: null, versionId: null, answerShape: null, problemType: null, inputs, outputs }, notes }
}

function readList(members: unknown[], idShort: string): string[] | undefined {
  const el = findElement(members, idShort)
  if (!el) return undefined
  const out: string[] = []
  for (const c of childrenOf(el)) {
    const t = strOf(c)
    if (t !== undefined) out.push(t)
  }
  return out
}

function numList(members: unknown[], idShort: string): number[] | undefined {
  const l = readList(members, idShort)
  if (!l || l.length === 0) return undefined
  const nums = l.map(parseNum)
  return nums.every((n) => n !== undefined) ? (nums as number[]) : undefined
}

function readInput(item: unknown, base: string, problems: ContractProblem[], notes: ContractProblem[]): InputField | undefined {
  const m = isObj(item) ? asArray(item.value) : []
  if (m.length === 0) {
    problems.push({ path: base, message: "입력 항목이 비어 있다." })
    return undefined
  }
  const str = (id: string) => {
    const t = strOf(findElement(m, id))
    return t === "" ? undefined : t
  }
  const bad = (id: string, message: string) => problems.push({ path: `${base}/${id}`, message })

  const name = str(S.name)
  const dtype = str(S.dtype)
  if (!name) bad(S.name, "입력에 name 이 없다.")
  if (!dtype) bad(S.dtype, "입력에 dtype 이 없다.")

  const f: InputField = { name: name ?? "", dtype: dtype ?? "", required: true }

  const req = str(S.isRequired)
  if (req === "false") f.required = false
  else if (req !== undefined && req !== "true") {
    notes.push({ path: `${base}/${S.isRequired}`, message: `is_required 가 true/false 가 아니라서 필수로 본다: ${req}` })
  }

  const description = str(S.description)
  if (description) f.description = description
  const unit = str(S.unit)
  if (unit) f.unit = unit

  const numSlot = (id: string, key: "trainMin" | "trainMax" | "sampleRate" | "maxSeconds") => {
    const t = str(id)
    if (t === undefined) return
    const n = parseNum(t)
    if (n === undefined) notes.push({ path: `${base}/${id}`, message: `${id} 가 숫자가 아니라서 무시한다: ${t}` })
    else f[key] = n
  }
  numSlot(S.trainMin, "trainMin")
  numSlot(S.trainMax, "trainMax")
  numSlot(S.sampleRate, "sampleRate")
  numSlot(S.maxSeconds, "maxSeconds")

  const mapEl = findElement(m, S.valueMapping)
  if (mapEl) {
    const mapping: Record<string, string | number | boolean> = {}
    // 범주 값은 idShort 로 쓸 수 없다(표준이 한 글자 · 한글 · 공백을 막는다). 그래서 category · model_value 묶음의 목록이다.
    childrenOf(mapEl).forEach((c, i) => {
      const pair = childrenOf(c)
      const category = strOf(findElement(pair, S.valueMappingCategory))
      const modelEl = findElement(pair, S.valueMappingModelValue)
      const v = modelEl ? typedValue(modelEl) : undefined
      if (category && v !== undefined) mapping[category] = v
      else notes.push({ path: `${base}/${S.valueMapping}[${i}]`, message: "category · model_value 를 읽지 못해 건너뛴다." })
    })
    if (Object.keys(mapping).length > 0) f.valueMapping = mapping
  }

  const allowed = readList(m, S.allowedValues)?.filter((s) => s !== "")
  if (allowed && allowed.length > 0) f.allowedValues = allowed
  if (dtype === "category" && !f.allowedValues) bad(S.allowedValues, "category 입력에 allowed_values 가 없다.")

  if ((FILE_DTYPES as readonly string[]).includes(dtype ?? "")) {
    const formats = readList(m, S.fileFormats)?.filter((s) => s !== "")
    if (formats && formats.length > 0) f.fileFormats = formats
    else bad(S.fileFormats, `${dtype} 입력에 file_formats 가 없다.`)
  }

  if (dtype === "image") {
    const size = numList(m, S.inputSize)
    if (size && size.length === 2 && size.every(Number.isInteger)) f.inputSize = [size[0], size[1]]
    else bad(S.inputSize, "image 입력의 input_size 는 정수 두 개여야 한다.")

    const color = str(S.colorMode)
    if (color) f.colorMode = color
    else bad(S.colorMode, "image 입력에 color_mode 가 없다.")

    const nm = childrenOf(findElement(m, S.normalization))
    const mean = numList(nm, S.normMean)
    const std = numList(nm, S.normStd)
    if (mean && std) f.normalization = { mean, std }
    else bad(S.normalization, "image 입력의 normalization 에는 숫자 목록 mean · std 가 모두 있어야 한다.")
  }

  const known = [...VALUE_DTYPES, ...FILE_DTYPES] as readonly string[]
  if (dtype && !known.includes(dtype)) {
    notes.push({ path: `${base}/${S.dtype}`, message: `모르는 dtype ${dtype} 이라 JSON 으로 받는다.` })
  }
  return name && dtype ? f : undefined
}

function readOutput(item: unknown, base: string, problems: ContractProblem[], notes: ContractProblem[]): OutputField | undefined {
  const m = isObj(item) ? asArray(item.value) : []
  if (m.length === 0) {
    problems.push({ path: base, message: "출력 항목이 비어 있다." })
    return undefined
  }
  const str = (id: string) => {
    const t = strOf(findElement(m, id))
    return t === "" ? undefined : t
  }
  const name = str(O.name)
  const kind = str(O.kind)
  if (!name) problems.push({ path: `${base}/${O.name}`, message: "출력에 name 이 없다." })
  if (!kind) problems.push({ path: `${base}/${O.kind}`, message: "출력에 kind 가 없다." })
  if (!name || !kind) return undefined

  const f: OutputField = { name, kind }
  const description = str(O.description)
  if (description) f.description = description
  const unit = str(O.unit)
  if (unit) f.unit = unit
  const labels = readList(m, O.labels)?.filter((s) => s !== "")
  if (labels && labels.length > 0) f.labels = labels
  if (!(KNOWN_OUTPUT_KINDS as readonly string[]).includes(kind)) {
    notes.push({ path: `${base}/${O.kind}`, message: `모르는 kind ${kind} 이라 JSON 으로 보인다.` })
  }
  return f
}
