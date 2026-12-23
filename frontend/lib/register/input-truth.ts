// 입력 맞대기: 기준은 AAS 다. AAS 의 입력 · 출력 정의에 모델 파일과 데이터셋 파일을 맞대고, 어긋남을 종류별로 이름 붙인다. React 없음.
// 12-17 사람 결정 — AI Works 는 AAS 를 가져오기만 하고 고치지 않는다. 막히면 AI Works 에서 쓰려는 데이터 쪽을 고친다.
//   AAS(기준)           Inputs/DimensionN(입력) · Outputs/Dimension1(출력). 별도의 「정답」 칸은 없고 출력이 곧 모델이 맞히는 값이다.
//   모델 파일(비교)      LightGBM · XGBoost 의 feature_names · 묶음의 reference/input 머리글에서 읽은 입력 이름 · 순서
//   데이터셋 파일(비교)  올린 데이터가 가진 열
// 작업 목록은 AAS 입력(출력과 겹치는 것 뺀 것)이다. AAS 에 입력 정의가 아예 없을 때만 모델 파일에서 읽은 이름을 보여 준다.
// 판정은 등록을 막지 않는다 — 막을지는 사람이 아직 정하지 않았다.
import { NO_AAS_INPUTS, type AasInput } from "@/lib/aas/inputs"
import type { AasFacts } from "@/lib/register/draft"
import type { ModelFacts } from "@/lib/register/model-read"
import { onnxInputs } from "@/lib/register/onnx-read"

export type Level = "기준" | "모델" | "데이터"
export type IssueKind = "target-in-inputs" | "aas-only" | "model-only" | "similar-name" | "order" | "dataset-missing"
export type Severity = "경고" | "알림"

/** 모델 파일이 말하는 입력. names 는 파일의 순서 그대로, order 는 그 순서를 믿을 수 있는가. */
export type ModelInputs = { names: string[]; order: boolean; level: "모델"; source: string }

export type Issue = { kind: IssueKind; severity: Severity; names: string[]; text: string }

/** 작업 목록의 한 항목. level 은 이 이름이 어디서 왔나(AAS 면 기준, AAS 에 입력이 없어 모델 파일에서 읽었으면 모델). */
export type TruthItem = { name: string; level: "기준" | "모델"; source: string; meaning: string; unit: string; range: string }

/** 표의 한 줄. model · dataset 이 null 이면 그 쪽을 읽지 못해 알 수 없다는 뜻이다. */
export type TruthRow = {
  name: string
  role: "input" | "target"
  level: "기준" | "모델"
  meaning: string
  unit: string
  range: string
  model: boolean | null
  aas: boolean
  /** 모델 파일이 다르게 적은 이름(이름 다름) */
  modelName: string | null
  dataset: boolean | null
  /** 이 줄에 걸린 어긋남 */
  flag: IssueKind | null
}

export type InputTruth = {
  /** 작업 목록이 어디서 왔나: aas = AAS 입력, model = AAS 에 입력 정의가 없어 모델 파일에서 읽은 이름 */
  basis: "aas" | "model"
  /** 작업 목록(AAS 순서). AAS 입력에서 출력과 겹치는 것을 뺀 것 */
  items: TruthItem[]
  rows: TruthRow[]
  issues: Issue[]
  /** 어긋남은 아니지만 알려 줄 말(AAS 에 입력 정의가 없음) */
  notes: string[]
  /** AAS 에 맞대 본 곳 */
  compared: { model: boolean; aas: boolean; dataset: boolean }
}

export type TruthArgs = {
  modelInputs: ModelInputs | null
  aasInputs: { items: AasInput[]; ordered: boolean }
  aasTarget: string
  aasOutputs: readonly string[]
  /** 데이터셋 파일의 열 전부(출력 포함). 읽지 못했으면 null. */
  datasetColumns: readonly string[] | null
}

export const LEVEL_TIP: Record<Level, { term: string; body: string }> = {
  기준: { term: "기준 (Reference)", body: "AI Works 가 따르는 입력 · 출력 정의예요. Hub 에서 가져온 그대로이고, AI Works 는 AAS 를 고치지 않아요." },
  모델: { term: "모델 파일 (비교)", body: "모델 파일에서 읽은 입력 이름 · 순서예요. AAS 와 맞는지 비교해요." },
  데이터: { term: "데이터셋 (비교)", body: "올린 데이터셋 파일의 열이에요. AAS 의 입력과 출력이 다 있는지 비교해요." },
}

/** 어긋남 줄 아래에 한 번만 보이는 맺음 말. */
export const CLOSING_LINE = "AI Works 는 AAS 를 고치지 않아요. AI Works 에서 쓸 입력 · 출력 정의를 여기서 고치는 기능은 준비 중이에요."

/** AAS 에 입력 정의가 없어 모델 파일의 이름을 작업 목록으로 쓸 때의 안내. */
export const NO_AAS_INPUTS_NOTE = "AAS 에 입력 정의가 없어 모델 파일에서 읽은 이름을 보여 줘요."
/** AAS 에 입력 정의가 없고 모델 파일도 읽지 못했을 때의 안내. */
export const NO_INPUTS_ANYWHERE_NOTE = "AAS 에 입력 정의(Inputs / Dimension…)가 적혀 있지 않아요 — 입력의 의미 · 단위 · 범위를 알 수 없어요."

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_\-]+/g, "")
/** 이름 맞대기의 열쇠(앞뒤 공백 · 대소문자 · 공백 · _ · - 무시). 입력 맞대기와 ONNX 칸 순서(bundle/materials)가 같은 규칙을 쓴다. */
export const inputNameKey = norm
const shown = (names: readonly string[], max = 6) => (names.length > max ? `${names.slice(0, max).join(" · ")} 외 ${names.length - max}개` : names.join(" · "))
const q = (s: string) => `〈${s}〉`

/** 모델 파일이 말하는 입력. 묶음의 reference/input 머리글이 먼저, 없으면 LightGBM · XGBoost 의 feature_names. 이름을 못 읽었으면 null. */
export function modelInputsOf(facts: ModelFacts | null, refInput: { names: string[]; file: string } | null): ModelInputs | null {
  if (refInput && refInput.names.length > 0) return { names: refInput.names, order: true, level: "모델", source: refInput.file }
  if (facts && (facts.kind === "lightgbm" || facts.kind === "xgboost") && facts.features) {
    return { names: facts.features, order: true, level: "모델", source: `${facts.kind === "lightgbm" ? "LightGBM" : "XGBoost"} feature_names` }
  }
  // ONNX 는 입력이 여럿([N, 1] 마다 이름)일 때만 이름이 칸 이름이다. 2차원 입력 하나([N, k])의 이름은 칸 이름이 아니다.
  if (facts?.kind === "onnx") {
    const ins = onnxInputs(facts)
    if (ins.kind === "named") return { names: ins.names, order: true, level: "모델", source: "ONNX 입력 이름" }
  }
  return null
}

export const TARGET_IN_INPUTS = (names: readonly string[]) =>
  `AAS 의 출력 ${names.map(q).join(" · ")} 이 입력 목록에도 적혀 있어요. 등록과 추론은 되지만, 학습 데이터를 만들 때 입력 개수가 맞지 않아 실패해요.`

export function inputTruth(args: TruthArgs): InputTruth {
  const { modelInputs, datasetColumns } = args
  const target = args.aasTarget.trim()
  const outputs = args.aasOutputs.map((o) => o.trim()).filter(Boolean)
  const wanted = [target, ...outputs].filter(Boolean).map(norm)
  const issues: Issue[] = []
  const notes: string[] = []
  const aasHas = args.aasInputs.items.length > 0

  // 1) 출력 이름이 AAS 입력 목록에 섞인 것. 이 이름은 아래 어느 비교에도 다시 넣지 않는다(한 번만 말한다).
  const mixed = args.aasInputs.items.filter((a) => wanted.includes(norm(a.name)))
  const aas = args.aasInputs.items.filter((a) => !mixed.includes(a))
  if (mixed.length) issues.push({ kind: "target-in-inputs", severity: "경고", names: mixed.map((a) => a.name), text: TARGET_IN_INPUTS(mixed.map((a) => a.name)) })

  let items: TruthItem[]
  const aasOf = new Map<string, AasInput>() // 모델 파일 이름 → 짝이 된 AAS 입력
  const spelled = new Map<AasInput, string>() // AAS 입력 → 모델 파일이 다르게 적은 이름
  let modelOnly: string[] = []

  if (aasHas) {
    items = aas.map((a) => ({ name: a.name, level: "기준", source: "AAS Inputs", meaning: a.meaning, unit: a.unit, range: a.range }))
    if (modelInputs) {
      const names = modelInputs.names
      const left = new Set(aas)
      for (const n of names) {
        const hit = aas.find((a) => left.has(a) && a.name === n)
        if (hit) {
          left.delete(hit)
          aasOf.set(n, hit)
        }
      }
      // 이름이 조금 다른 짝(대소문자 · 공백 · 밑줄). 한쪽에 둘 이상이면 짝으로 보지 않는다.
      const pairs: [string, AasInput][] = []
      for (const n of names.filter((x) => !aasOf.has(x))) {
        const same = [...left].filter((a) => norm(a.name) === norm(n))
        const rival = names.filter((x) => !aasOf.has(x) && norm(x) === norm(n))
        if (same.length === 1 && rival.length === 1) {
          left.delete(same[0])
          aasOf.set(n, same[0])
          spelled.set(same[0], n)
          pairs.push([n, same[0]])
        }
      }
      for (const [n, a] of pairs) issues.push({ kind: "similar-name", severity: "알림", names: [n, a.name], text: `이름이 조금 달라요 — AAS ${q(a.name)} · 모델 파일 ${q(n)}` })
      const aasOnly = [...left].map((a) => a.name)
      modelOnly = names.filter((n) => !aasOf.has(n))
      if (aasOnly.length) issues.push({ kind: "aas-only", severity: "알림", names: aasOnly, text: `AAS 입력인데 모델 파일이 받지 않아요: ${shown(aasOnly)}` })
      if (modelOnly.length) issues.push({ kind: "model-only", severity: "알림", names: modelOnly, text: `모델 파일이 받지만 AAS 에 없는 입력: ${shown(modelOnly)}` })
      // 순서는 두 쪽 모두 순서를 줄 때, 이름이 모두 짝지어졌을 때만 본다.
      if (modelInputs.order && args.aasInputs.ordered && aasOnly.length === 0 && modelOnly.length === 0 && aas.length > 1) {
        const asModel = aas.map((a) => [...aasOf].find(([, v]) => v === a)![0])
        if (asModel.some((n, i) => n !== names[i])) issues.push({ kind: "order", severity: "경고", names: [...names], text: `모델 파일의 입력 순서가 AAS 와 달라요 — AAS ${asModel.join(" · ")} / 모델 파일 ${names.join(" · ")}` })
      }
    }
  } else if (modelInputs) {
    // AAS 에 입력 정의가 없을 때만 모델 파일에서 읽은 이름을 작업 목록으로 보여 준다.
    notes.push(NO_AAS_INPUTS_NOTE)
    items = modelInputs.names.map((n) => ({ name: n, level: "모델", source: modelInputs.source, meaning: "", unit: "", range: "" }))
  } else {
    notes.push(NO_INPUTS_ANYWHERE_NOTE)
    items = []
  }

  // 데이터셋은 AAS 의 입력과 출력을 다 가져야 한다. 읽은 열이 없으면(CSV 아님 · 안 올림) 말하지 않는다.
  const cols = datasetColumns ? new Set(datasetColumns) : null
  if (cols) {
    const lack = [...items.map((i) => i.name), ...(target ? [target] : [])].filter((n) => !cols.has(n))
    if (lack.length) issues.push({ kind: "dataset-missing", severity: "경고", names: lack, text: `데이터셋 파일에 없는 AAS 항목: ${shown(lack)}${target && lack.includes(target) ? " (출력 포함)" : ""}` })
  }

  const flagOf = new Map<string, IssueKind>()
  for (const i of issues) if (i.kind !== "target-in-inputs" && i.kind !== "dataset-missing") for (const n of i.names) flagOf.set(n, i.kind)
  const modelNameOf = new Map<AasInput, string>()
  for (const [n, a] of aasOf) modelNameOf.set(a, n)
  const rows: TruthRow[] = items.map((item) => {
    const a = aas.find((x) => x.name === item.name && aasHas)
    const paired = a ? modelNameOf.get(a) : undefined
    return {
      name: item.name,
      role: "input",
      level: item.level,
      meaning: item.meaning,
      unit: item.unit,
      range: item.range,
      model: !aasHas ? true : modelInputs ? paired !== undefined : null,
      aas: aasHas,
      modelName: a ? (spelled.get(a) ?? null) : null,
      dataset: cols ? cols.has(item.name) : null,
      flag: flagOf.get(item.name) ?? (paired ? flagOf.get(paired) : undefined) ?? null,
    }
  })
  for (const n of modelOnly) {
    rows.push({ name: n, role: "input", level: "모델", meaning: "", unit: "", range: "", model: true, aas: false, modelName: null, dataset: cols ? cols.has(n) : null, flag: "model-only" })
  }
  if (target) {
    rows.push({ name: target, role: "target", level: "기준", meaning: "", unit: "", range: "", model: modelInputs && aasHas ? false : null, aas: true, modelName: null, dataset: cols ? cols.has(target) : null, flag: mixed.length ? "target-in-inputs" : null })
  }

  return { basis: aasHas ? "aas" : "model", items, rows, issues, notes, compared: { model: aasHas && !!modelInputs, aas: aasHas, dataset: !!cols } }
}

/** 어긋남 중 경고만. */
export const warningsOf = (truth: InputTruth) => truth.issues.filter((i) => i.severity === "경고")

/** 화면이 가진 AAS 값(AasFacts)에서 맞댈 재료를 꺼내 맞댄다. 읽지 못한 쪽은 null 로 둔다. */
export function truthOfFacts(facts: Pick<AasFacts, "inputs" | "prefill">, modelInputs: ModelInputs | null, datasetColumns: readonly string[] | null): InputTruth {
  return inputTruth({
    modelInputs,
    aasInputs: facts.inputs ?? NO_AAS_INPUTS,
    aasTarget: facts.prefill?.outputTarget?.value ?? "",
    aasOutputs: facts.prefill?.outputNames?.value ?? [],
    datasetColumns,
  })
}
