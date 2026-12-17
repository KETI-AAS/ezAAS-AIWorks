// 입력 맞대기: 모델의 입력 정의를 세 곳(모델 파일 · AAS · 데이터셋 파일)에서 읽어 고정한 「사실 기준」 에 맞대고, 어긋남을 종류별로 이름 붙인다. React 없음.
// 12-17 사람 결정 — 세 곳은 같은 것을 말하지 않는다:
//   모델 파일(사실)  모델이 실제로 받는 이름 · 순서 · 개수      (LightGBM · XGBoost 의 feature_names · 묶음의 reference/input 머리글)
//   AAS(선언)        만든 사람이 적은 의미 · 단위 · 범위        (Inputs/DimensionN/Information 의 「이름: 설명」)
//   데이터셋 파일(관측) 데이터가 가진 열
// 이름 · 순서 · 개수는 모델 파일을 읽었으면 그것이 정본이고, 의미 · 단위 · 범위는 AAS 에서 온다. 못 읽었으면 AAS 가 작업 목록이 되지만 「선언」 일 뿐이다.
// 판정은 등록을 막지 않는다 — 막을지는 사람이 아직 정하지 않았다.
import { NO_AAS_INPUTS, type AasInput } from "@/lib/aas/inputs"
import type { AasFacts } from "@/lib/register/draft"
import type { ModelFacts } from "@/lib/register/model-read"

export type Level = "사실" | "선언" | "관측"
export type IssueKind = "target-in-inputs" | "aas-only" | "model-only" | "similar-name" | "order" | "dataset-missing"
export type Severity = "경고" | "알림"

/** 모델 파일이 말하는 입력. names 는 파일의 순서 그대로, order 는 그 순서를 믿을 수 있는가. */
export type ModelInputs = { names: string[]; order: boolean; level: "사실"; source: string }

export type Issue = { kind: IssueKind; severity: Severity; names: string[]; text: string }

/** 작업 목록의 한 항목. level 은 이 이름이 어디서 왔나(모델 파일이면 사실, AAS 뿐이면 선언). */
export type TruthItem = { name: string; level: "사실" | "선언"; source: string; meaning: string; unit: string; range: string }

/** 표의 한 줄. model · dataset 이 null 이면 그 쪽을 읽지 못해 알 수 없다는 뜻이다. */
export type TruthRow = {
  name: string
  role: "input" | "target"
  level: "사실" | "선언"
  meaning: string
  unit: string
  range: string
  model: boolean | null
  aas: boolean
  /** AAS 가 다르게 적은 이름(이름 다름) */
  aasName: string | null
  dataset: boolean | null
  /** 이 줄에 걸린 어긋남 */
  flag: IssueKind | null
}

export type InputTruth = {
  /** 작업 목록이 어디서 왔나 */
  basis: "model" | "aas"
  /** 작업 목록(순서 있음). 모델 파일을 읽었으면 그 입력, 아니면 AAS 입력(정답 열 뺀 것) */
  items: TruthItem[]
  rows: TruthRow[]
  issues: Issue[]
  /** 어긋남은 아니지만 알려 줄 말(AAS 에 입력 정의가 없음 · 모델 파일을 못 읽음) */
  notes: string[]
  /** 맞대 본 곳 */
  compared: { model: boolean; aas: boolean; dataset: boolean }
}

export type TruthArgs = {
  modelInputs: ModelInputs | null
  aasInputs: { items: AasInput[]; ordered: boolean }
  aasTarget: string
  aasOutputs: readonly string[]
  /** 데이터셋 파일의 열 전부(맞히는 열 포함). 읽지 못했으면 null. */
  datasetColumns: readonly string[] | null
}

export const LEVEL_TIP: Record<Level, { term: string; body: string }> = {
  사실: { term: "사실 (Fact)", body: "모델 파일에서 읽은 입력 이름 · 순서예요. 모델이 실제로 받는 것이라 기준이 돼요." },
  선언: { term: "선언 (Declared)", body: "AAS 에 만든 사람이 적은 의미 · 단위 · 범위예요. 모델이 실제로 받는지는 보장하지 않아요." },
  관측: { term: "관측 (Observed)", body: "올린 데이터셋 파일의 열이에요. 데이터가 가진 것이지, 모델이 받는 것은 아니에요." },
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_\-]+/g, "")
const shown = (names: readonly string[], max = 6) => (names.length > max ? `${names.slice(0, max).join(" · ")} 외 ${names.length - max}개` : names.join(" · "))
const q = (s: string) => `〈${s}〉`

/** 모델 파일이 말하는 입력. 묶음의 reference/input 머리글이 먼저, 없으면 LightGBM · XGBoost 의 feature_names. 이름을 못 읽었으면 null. */
export function modelInputsOf(facts: ModelFacts | null, refInput: { names: string[]; file: string } | null): ModelInputs | null {
  if (refInput && refInput.names.length > 0) return { names: refInput.names, order: true, level: "사실", source: refInput.file }
  if (facts && (facts.kind === "lightgbm" || facts.kind === "xgboost") && facts.features) {
    return { names: facts.features, order: true, level: "사실", source: `${facts.kind === "lightgbm" ? "LightGBM" : "XGBoost"} feature_names` }
  }
  return null
}

export const TARGET_IN_INPUTS = (names: readonly string[]) =>
  `정답 열 ${names.map(q).join(" · ")} 이 AAS 의 입력 목록에도 들어 있어요. 등록과 추론은 되지만, 학습 데이터를 만들 때 입력 개수가 맞지 않아 실패해요.`

export function inputTruth(args: TruthArgs): InputTruth {
  const { modelInputs, datasetColumns } = args
  const target = args.aasTarget.trim()
  const outputs = args.aasOutputs.map((o) => o.trim()).filter(Boolean)
  const wanted = [target, ...outputs].filter(Boolean).map(norm)
  const issues: Issue[] = []
  const notes: string[] = []

  // 1) 정답 열 · 출력 이름이 AAS 입력 목록에 섞인 것. 이 이름은 아래 어느 비교에도 다시 넣지 않는다(한 번만 말한다).
  const mixed = args.aasInputs.items.filter((a) => wanted.includes(norm(a.name)))
  const aas = args.aasInputs.items.filter((a) => !mixed.includes(a))
  if (mixed.length) issues.push({ kind: "target-in-inputs", severity: "경고", names: mixed.map((a) => a.name), text: TARGET_IN_INPUTS(mixed.map((a) => a.name)) })
  if (args.aasInputs.items.length === 0) notes.push("AAS 에 입력 정의(Inputs / Dimension…)가 적혀 있지 않아요 — 입력의 의미 · 단위 · 범위를 알 수 없어요.")

  let items: TruthItem[]
  const aasOf = new Map<string, AasInput>() // 작업 목록 이름 → 짝이 된 AAS 입력
  const spelled = new Map<string, string>() // 작업 목록 이름 → AAS 가 다르게 적은 이름
  let model: boolean | null = null

  if (modelInputs) {
    model = true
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
        spelled.set(n, same[0].name)
        pairs.push([n, same[0]])
      }
    }
    for (const [n, a] of pairs) issues.push({ kind: "similar-name", severity: "알림", names: [n, a.name], text: `이름이 조금 달라요 — 모델 파일 ${q(n)} · AAS ${q(a.name)}` })
    const aasOnly = [...left].map((a) => a.name)
    const modelOnly = names.filter((n) => !aasOf.has(n))
    if (aasOnly.length) issues.push({ kind: "aas-only", severity: "알림", names: aasOnly, text: `AAS 에는 적혀 있지만 모델 파일은 받지 않는 입력: ${shown(aasOnly)}` })
    // AAS 에 입력 정의가 아예 없으면 전부 「모델에만」 이 되므로 한 줄(notes)로 갈음한다.
    if (modelOnly.length && args.aasInputs.items.length > 0) issues.push({ kind: "model-only", severity: "알림", names: modelOnly, text: `모델 파일은 받지만 AAS 에 설명이 없는 입력: ${shown(modelOnly)} — 의미 · 단위를 알 수 없어요` })
    // 순서는 두 쪽 모두 순서를 줄 때, 이름이 모두 짝지어졌을 때만 본다.
    if (modelInputs.order && args.aasInputs.ordered && aasOnly.length === 0 && modelOnly.length === 0 && aas.length > 1) {
      const asModel = aas.map((a) => [...aasOf].find(([, v]) => v === a)![0])
      if (asModel.some((n, i) => n !== names[i])) issues.push({ kind: "order", severity: "경고", names: [...names], text: `입력 순서가 달라요 — 모델 파일 ${names.join(" · ")} / AAS ${asModel.join(" · ")}` })
    }
    items = names.map((n) => {
      const a = aasOf.get(n)
      return { name: n, level: "사실", source: modelInputs.source, meaning: a?.meaning ?? "", unit: a?.unit ?? "", range: a?.range ?? "" }
    })
  } else {
    notes.push("모델 파일에서 입력 이름을 읽지 못해 AAS 에 적힌 입력을 작업 목록으로 써요 — 선언일 뿐이라 모델이 실제로 받는지는 확인되지 않았어요.")
    items = aas.map((a) => ({ name: a.name, level: "선언", source: "AAS Inputs", meaning: a.meaning, unit: a.unit, range: a.range }))
    for (const a of aas) aasOf.set(a.name, a)
  }

  // 6) 데이터셋은 모델 입력 전부와 정답 열을 가져야 한다. 읽은 열이 없으면(CSV 아님 · 안 올림) 말하지 않는다.
  const cols = datasetColumns ? new Set(datasetColumns) : null
  if (cols) {
    const lack = [...items.map((i) => i.name), ...(target ? [target] : [])].filter((n) => !cols.has(n))
    if (lack.length) issues.push({ kind: "dataset-missing", severity: "경고", names: lack, text: `데이터셋 파일에 없는 열: ${shown(lack)}${target && lack.includes(target) ? " (정답 열 포함)" : ""}` })
  }

  const flagOf = new Map<string, IssueKind>()
  for (const i of issues) if (i.kind !== "target-in-inputs" && i.kind !== "dataset-missing") for (const n of i.names) flagOf.set(n, i.kind)
  const rows: TruthRow[] = items.map((item) => ({
    name: item.name,
    role: "input",
    level: item.level,
    meaning: item.meaning,
    unit: item.unit,
    range: item.range,
    model,
    aas: aasOf.has(item.name),
    aasName: spelled.get(item.name) ?? null,
    dataset: cols ? cols.has(item.name) : null,
    flag: flagOf.get(item.name) ?? null,
  }))
  if (modelInputs) {
    for (const a of aas.filter((x) => ![...aasOf.values()].includes(x))) {
      rows.push({ name: a.name, role: "input", level: "선언", meaning: a.meaning, unit: a.unit, range: a.range, model: false, aas: true, aasName: null, dataset: cols ? cols.has(a.name) : null, flag: "aas-only" })
    }
  }
  if (target) {
    rows.push({ name: target, role: "target", level: "선언", meaning: "", unit: "", range: "", model: modelInputs ? false : null, aas: true, aasName: null, dataset: cols ? cols.has(target) : null, flag: mixed.length ? "target-in-inputs" : null })
  }

  return { basis: modelInputs ? "model" : "aas", items, rows, issues, notes, compared: { model: !!modelInputs, aas: args.aasInputs.items.length > 0, dataset: !!cols } }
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
