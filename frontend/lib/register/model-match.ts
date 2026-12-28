// 「AAS 와 대조」: 모델 파일에서 읽어낸 값과 AAS 값을 항목별로 맞댄 표. React 없음.
// 12-23 사람: 「제대로 모델 파일을 뒤져서 원하는 데이터를 뽑고 aas 랑 대조하는 거 맞아? 뭐를 뽑고 어떤 정보를 aas 의 어떤 정보랑 비교하는 건데? 맞댄 게 없는데 그냥 보여주는 거 아니야?」
// 그래서 맞댄 항목을 한 줄씩 남기고(같음 · 다름 · 맞대지 못함), 맞댄 것이 없으면 「어긋나는 것이 없어요」 라고 하지 않는다.
//  · 프레임워크는 파일 꼴(확장자)로 본 도구와 AAS 프레임워크 칸을 맞댄다. LightGBM(.txt) · XGBoost(.json)는 안을 읽었으니 「안을 읽고」 맞댄 것이고, 그 밖은 「파일 꼴만」 본 것이다.
//  · 문제 유형 · 클래스 수 · 입력 개수 · 입력 이름 · 순서는 안을 읽을 수 있는 파일(LightGBM · XGBoost)과 묶음 안 reference/input 머리글에서만 읽는다.
//  · AAS 문제 유형이 비어 파일 값으로 채워 넣은 것은 「같음」 으로 세지 않는다. AAS 에는 분류 값이 적히지 않으므로 클래스 수는 맞댈 수 없다.
//  · 프로그래밍 언어(0343 12-23)는 파일이 아니라 AAS 글과 AI 엔진이 돌리는 언어(파이썬)를 맞댄다 — 「파일과 맞댄 항목 수」 에는 세지 않고, 다름이면 확인할 것에만 든다.
//    ONNX 파일이면 언어와 상관없이 돌리므로 「통과」 다.
//  · ONNX(.onnx · 0343)는 안을 읽는다(onnx-read): 프레임워크는 내보낸 도구(producer)와 AAS 를, 입력 개수는 [N, k] 의 k 또는 입력 수를,
//    출력은 개수를 맞댄다. ONNX 의 입력 · 출력 이름(features · predictions 따위)은 내보낸 도구가 붙인 것이라 AAS 이름과 다른 것이 보통이다 —
//    이름은 입력이 여럿([N, 1] 마다 이름)일 때만 맞댄다.
import { extensionOf, frameworkLabelOf, modelPlan, torchBundleSay, aasFramework } from "@/lib/register/bundle/tools"
import { problemWord } from "@/lib/register/code-words"
import { languageIssue, languageOnnxNote, languageUnknownWhy, servedFileName, LANGUAGE_ITEM, SERVICE_LANGUAGE } from "@/lib/register/language-gate"
import { onnxInputs, shapeText, usedOutput, type OnnxFacts } from "@/lib/register/onnx-read"
import { aasOrderedColumns } from "@/lib/register/bundle/materials"
import type { AasFacts } from "@/lib/register/draft"
import type { InputTruth, ModelInputs } from "@/lib/register/input-truth"
import type { ModelFacts, Problem } from "@/lib/register/model-read"

/** pass: 맞댄 것은 아니지만 AI 엔진이 막지 않는다(파이썬이 아닌 AAS 에 ONNX 파일) */
export type MatchResult = "same" | "diff" | "unable" | "pass"

export type MatchRow = {
  item: string
  /** 파일에서 읽은 값. 못 읽었으면 「읽지 못함」 */
  fileValue: string
  /** AAS 값. 없으면 「AAS 에 없음」 */
  aasValue: string
  result: MatchResult
  /** 다름 · 맞대지 못함의 까닭 한 줄 */
  why: string | null
  /** 파일 안을 읽은 것이 아니라 파일 꼴(확장자)만 본 것 */
  shape: boolean
  /** 파일이 아니라 AAS 글만 본 줄(프로그래밍 언어). 「맞댄 항목 수」 에 세지 않는다 */
  aasOnly?: true
}

export type MatchVerdict = {
  state: "ok" | "warn" | "info"
  note: string
  /** 12-23 사람: 「확인할 것 n개」 가 무엇인지 — 한 줄에 하나, 무엇이 어떻게 다른지 */
  issues: string[]
}

export type MatchTable = {
  rows: MatchRow[]
  /** 표에 넣지 않은 어긋남(데이터셋과의 맞대기 · 출력이 입력에 섞임 등) 글 */
  extras: string[]
  /** 어긋남이 아니라 알려 둘 것(막지도 확인을 요구하지도 않는다). 지금은 묶음 안 PyTorch 모델을 CPU 로 띄운다는 알림. */
  notes: string[]
  verdict: MatchVerdict
}

export const UNREAD = "읽지 못함"
export const NO_AAS = "AAS 에 없음"

export type MatchArgs = {
  fileName: string
  got: ModelFacts
  /** language 가 없으면(언어를 넘기지 않은 부름) 프로그래밍 언어 줄을 만들지 않는다 */
  facts: Pick<AasFacts, "prefill" | "inputs" | "tool"> & Partial<Pick<AasFacts, "language">>
  /** 사람이 고른 문제 유형(빈 글이면 고르지 않음. 파일 값으로 자동 채운 값도 여기 들어온다) */
  chosenProblem: string
  truth: InputTruth
  modelInputs: ModelInputs | null
  /** 이름 없는 모델의 입력 개수와 맞댈 데이터셋 열(맞히는 열 뺀 것). 못 읽었으면 null */
  datasetColumns: string[] | null
}

/** 파일이 문제 유형과 다를 때의 한 줄(기존 problemWarning 의 글을 그대로 쓴다). */
export function problemDiff(fileProblem: Problem, aasProblem: string, chosen: string): string | null {
  const current = chosen || aasProblem
  if (!current || current === fileProblem) return null
  return `${chosen ? "고른 값은" : "AAS 는"} ${problemWord(current)}, 파일은 ${problemWord(fileProblem)}로 읽혀요 — 확인해 주세요`
}

const row = (item: string, fileValue: string, aasValue: string, result: MatchResult, why: string | null, shape = false): MatchRow => ({ item, fileValue, aasValue, result, why, shape })

/** 묶음 안 모델이 PyTorch 일 때의 할 말(requirements 없음 · 알림). 묶음이 아니거나 PyTorch 가 아니면 둘 다 null. */
const torchSayOf = (got: ModelFacts) => (got.kind === "zip" ? torchBundleSay(got.tool, { entry: got.has.entry, requirementsUsable: got.requirementsUsable }) : { problem: null, note: null })

const nameList = (names: readonly string[], max = 4) => (names.length > max ? `${names.slice(0, max).join(" · ")} 외 ${names.length - max}개` : names.join(" · "))

function frameworkRow(a: MatchArgs): MatchRow {
  const { fileName, got, facts } = a
  const ext = extensionOf(fileName)
  const raw = facts.tool.trim()
  if (got.kind === "onnx") return onnxFrameworkRow(got, raw)
  const content = got.kind === "lightgbm" || got.kind === "xgboost"
  const shape = !content
  let label: string | null = null
  if (got.kind === "zip") label = got.tool
  else if (content) label = got.kind === "lightgbm" ? "LightGBM" : "XGBoost"
  else label = frameworkLabelOf(fileName)
  const how = content ? "파일 안을 읽음" : got.kind === "zip" ? (got.byMarker ? "묶음 안 model/ 파일 앞 표식" : "묶음 안 model/ 파일 꼴") : `${ext} 파일 꼴`
  const fileValue = label ? `${label} (${how})` : UNREAD
  const aasValue = raw || NO_AAS
  if (!label) return row("프레임워크", UNREAD, aasValue, "unable", got.kind === "zip" ? "묶음 안 model/ 에서 알려진 모델 파일을 찾지 못했어요" : "파일 꼴(확장자)로는 어떤 프레임워크인지 알 수 없어요", shape)
  if (!raw) return row("프레임워크", fileValue, NO_AAS, "unable", "AAS 에 프레임워크가 적혀 있지 않아요", shape)
  const declared = aasFramework(raw)
  if (!declared) return row("프레임워크", fileValue, aasValue, "unable", "AAS 프레임워크 칸에서 어느 도구인지 하나로 읽을 수 없어요(이름이 둘 이상이거나 모르는 이름)", shape)
  if (aasFramework(label) === declared) return row("프레임워크", fileValue, aasValue, "same", null, shape)
  // 확장자가 말하는 도구와 AAS 가 다를 때의 알림은 tools.ts 가 이미 정확히 말해 둔 것을 그대로 쓴다.
  // 묶음 안 model/ 이 PyTorch 인데 requirements 가 없으면 그 글이다(받기는 그대로 — 12-23 사람 「등록은 받고 서빙만 막기」).
  const plan = modelPlan(fileName, facts.tool, false)
  const why = got.kind === "zip" ? torchSayOf(got).problem : plan.kind === "blocked" ? plan.reason : plan.note
  return row("프레임워크", fileValue, aasValue, "diff", why ?? `AAS 는 ${aasValue}, 파일은 ${label} 로 보여요 — 확인해 주세요`, shape)
}

/** ONNX 를 내보낸 도구 이름(producer_name) 가운데 AAS 프레임워크 낱말과 이름이 다른 것. 나머지는 aasFramework 로 읽는다(CatBoost · pytorch 따위). */
const ONNX_PRODUCERS: Readonly<Record<string, string>> = { skl2onnx: "sklearn", tf2onnx: "tensorflow", keras2onnx: "keras" }
const producerFramework = (producer: string) => ONNX_PRODUCERS[producer.trim().toLowerCase()] ?? aasFramework(producer)

/** ONNX: 내보낸 도구(producer)와 AAS 프레임워크를 맞댄다. AI 엔진은 어느 쪽이든 ONNX 런타임으로 띄운다(엔진 NOTICE_ONNX). */
function onnxFrameworkRow(got: OnnxFacts, raw: string): MatchRow {
  const producer = [got.producer.trim(), got.producerVersion.trim()].filter(Boolean).join(" ")
  const fileValue = `ONNX (${producer ? `${producer} 에서 내보냄 · ` : ""}파일 안을 읽음)`
  const runs = "AI 엔진은 ONNX 런타임으로 띄워요"
  if (!raw) return row("프레임워크", fileValue, NO_AAS, "unable", `AAS 에 프레임워크가 적혀 있지 않아요 — ${runs}`)
  const declared = aasFramework(raw)
  if (declared === "onnx") return row("프레임워크", fileValue, raw, "same", null)
  if (!declared) return row("프레임워크", fileValue, raw, "unable", `AAS 프레임워크 칸에서 어느 도구인지 하나로 읽을 수 없어요 — ${runs}`)
  const from = got.producer.trim() ? producerFramework(got.producer) : null
  if (from === declared) return row("프레임워크", fileValue, raw, "same", `AAS 의 ${raw} 로 만든 모델을 ONNX 로 내보낸 파일이에요 — ${runs}`)
  if (from) return row("프레임워크", fileValue, raw, "diff", `AAS 는 ${raw} 인데 이 ONNX 파일은 ${got.producer.trim()} 에서 내보낸 것으로 적혀 있어요 — 같은 모델이 맞는지 확인해 주세요. ${runs}`)
  return row("프레임워크", fileValue, raw, "unable", `ONNX 파일에 내보낸 도구(Producer)가 ${got.producer.trim() ? `「${got.producer.trim()}」 로만` : "적혀 있지 않아"} AAS 프레임워크와 맞댈 수 없어요 — ${runs}`)
}

/** AAS 프로그래밍 언어 ↔ AI 엔진이 돌리는 언어(파이썬). 엔진 not_python 관문과 같은 규칙(aas-values languageKindOf). ONNX 파일이면 언어와 상관없이 통과다. */
export function languageRow(language: AasFacts["language"], fileName?: string | null): MatchRow {
  const aasValue = language.raw ?? NO_AAS
  const at = (result: MatchResult, why: string | null): MatchRow => ({ ...row(LANGUAGE_ITEM, SERVICE_LANGUAGE, aasValue, result, why), aasOnly: true })
  if (language.kind === "python") return at("same", null)
  const onnx = languageOnnxNote(language, fileName)
  if (onnx) return { ...row(LANGUAGE_ITEM, "ONNX 파일: 언어와 상관없이 돌려요", aasValue, "pass", onnx), aasOnly: true }
  if (language.kind === "unknown") return at("unable", languageUnknownWhy(language))
  return at("diff", languageIssue(language))
}

function problemRow(a: MatchArgs, tabular: Extract<ModelFacts, { kind: "lightgbm" | "xgboost" }> | null): MatchRow | null {
  const aas = a.facts.prefill.problem.value
  const chosen = a.chosenProblem
  const file = tabular?.problem ?? null
  if (a.got.kind === "unreadable") return null
  if (!file) {
    const why = tabular ? "파일의 학습 목적(objective)을 해석하지 못했어요" : a.got.kind === "onnx" ? "ONNX 파일은 문제 유형(분류 · 회귀)을 적지 않아 맞댈 수 없어요" : "이 파일은 안을 읽지 못해 문제 유형을 알 수 없어요"
    return row("문제 유형", UNREAD, aas ? problemWord(aas) : NO_AAS, "unable", why)
  }
  const fileValue = problemWord(file)
  const diff = problemDiff(file, aas, chosen)
  if (!aas) {
    // AAS 에 없는 칸은 파일 값으로 채워졌을 뿐이다 — 맞댄 것이 아니다. 사람이 파일과 다르게 골랐으면 그 어긋남은 알린다.
    if (chosen && chosen !== file) return row("문제 유형", fileValue, `${NO_AAS} (고른 값: ${problemWord(chosen)})`, "diff", diff)
    return row("문제 유형", fileValue, NO_AAS, "unable", `AAS 에 문제 유형이 없어 파일 값(${fileValue})을 채워 넣었어요 — 맞댄 것이 아니에요`)
  }
  const aasValue = chosen && chosen !== aas ? `${problemWord(aas)} (고른 값: ${problemWord(chosen)})` : problemWord(aas)
  return diff ? row("문제 유형", fileValue, aasValue, "diff", diff) : row("문제 유형", fileValue, aasValue, "same", null)
}

function classRow(tabular: Extract<ModelFacts, { kind: "lightgbm" | "xgboost" }> | null): MatchRow | null {
  if (!tabular || (tabular.problem !== "classification" && tabular.classes === null)) return null
  return row("클래스 수", tabular.classes ? `${tabular.classes}개` : UNREAD, NO_AAS, "unable", "AAS 에는 분류 값(라벨)의 목록이 적히지 않아 클래스 수를 맞댈 수 없어요")
}

function inputRows(a: MatchArgs, tabular: Extract<ModelFacts, { kind: "lightgbm" | "xgboost" }> | null): MatchRow[] {
  const { truth, modelInputs } = a
  const aasCount = truth.basis === "aas" ? truth.items.length : null
  const noAas = "AAS 에 입력 정의가 없어 맞댈 수 없어요"
  const onnx = a.got.kind === "onnx" ? onnxInputs(a.got) : null
  const stacked = onnx?.kind === "stacked" ? onnx : null
  const fileCount = modelInputs?.names.length ?? tabular?.featureCount ?? stacked?.count ?? null
  const countFrom = modelInputs
    ? `${modelInputs.names.length}개 (${modelInputs.source})`
    : stacked && a.got.kind === "onnx" && fileCount !== null
      ? `${fileCount}개 (입력 ${stacked.name} ${shapeText(a.got.inputs[0].shape)})`
      : fileCount !== null
        ? `${fileCount}개`
        : UNREAD
  const rows: MatchRow[] = []

  // 입력 개수 — 이름 없는 모델(Column_N · 0,1,2…)도 개수는 있다.
  if (aasCount === null) rows.push(row("입력 개수", countFrom, NO_AAS, "unable", noAas))
  else if (fileCount === null) rows.push(row("입력 개수", UNREAD, `${aasCount}개`, "unable", onnx ? "ONNX 입력의 칸 수가 이름(dim_param)이거나 적혀 있지 않아요" : "이 파일은 입력이 몇 개인지 알려 주지 않아요(안을 읽지 못해요)"))
  else if (fileCount === aasCount) rows.push(row("입력 개수", countFrom, `${aasCount}개`, "same", null))
  else rows.push(row("입력 개수", countFrom, `${aasCount}개`, "diff", `AAS 입력은 ${aasCount}개인데 파일은 ${fileCount}개로 읽혀요 — 확인해 주세요`))

  // 입력 이름 · 순서
  if (!modelInputs) {
    const why = tabular
      ? "이름이 없는 모델이에요(Column_N · 0, 1, 2…) — 이름은 맞댈 수 없어요"
      : stacked
        ? "ONNX 입력이 2차원 텐서 하나([N, k])라 칸 이름이 파일에 없어요 — 이름은 맞댈 수 없어요"
        : "이 파일은 입력 이름을 알려 주지 않아요(안을 읽지 못해요)"
    rows.push(row("입력 이름", UNREAD, aasCount === null ? NO_AAS : nameList(truth.items.map((i) => i.name)), "unable", aasCount === null ? noAas : why))
    if (aasCount === null) rows.push(row("입력 순서", UNREAD, NO_AAS, "unable", noAas))
    else if (stacked) rows.push(onnxOrderRow(a))
    else rows.push(row("입력 순서", UNREAD, "—", "unable", why))
    return rows
  }
  const names = modelInputs.names
  const from = ` (${modelInputs.source})`
  if (aasCount === null) {
    rows.push(row("입력 이름", nameList(names) + from, NO_AAS, "unable", noAas))
    rows.push(row("입력 순서", names.join(" · ") + from, NO_AAS, "unable", noAas))
    return rows
  }
  const aasNames = truth.items.map((i) => i.name)
  const nameIssues = truth.issues.filter((i) => i.kind === "aas-only" || i.kind === "model-only" || i.kind === "similar-name")
  rows.push(
    nameIssues.length
      ? row("입력 이름", nameList(names) + from, nameList(aasNames), "diff", nameIssues.map((i) => i.text).join(" / "))
      : row("입력 이름", nameList(names) + from, nameList(aasNames), "same", null),
  )
  if (nameIssues.length) rows.push(row("입력 순서", names.join(" · ") + from, aasNames.join(" · "), "unable", "이름이 서로 달라 순서를 맞댈 수 없어요"))
  else if (aasNames.length < 2) rows.push(row("입력 순서", names.join(" · ") + from, aasNames.join(" · "), "unable", "입력이 하나뿐이라 순서를 맞댈 수 없어요"))
  else if (!a.facts.inputs.ordered) rows.push(row("입력 순서", names.join(" · ") + from, aasNames.join(" · "), "unable", "AAS 입력에 번호(Dimension 번호)가 없어 순서를 알 수 없어요"))
  else if (truth.issues.some((i) => i.kind === "order")) rows.push(row("입력 순서", names.join(" · ") + from, aasNames.join(" · "), "diff", truth.issues.find((i) => i.kind === "order")!.text))
  else rows.push(row("입력 순서", names.join(" · ") + from, aasNames.join(" · "), "same", null))
  return rows
}

/**
 * ONNX [N, k] 의 입력 순서: 파일에 칸 이름이 없어 맞댈 수 없다 — 실행 코드가 어떤 칸을 어떤 순서로 넣는지 묶음과 같은 규칙(aasOrderedColumns)으로 말한다.
 * AAS 순서를 쓸 수 없으면(번호 없음 · 데이터셋 열에서 못 찾음) 데이터셋 열 순서대로 들어가 값이 조용히 틀릴 수 있다 — 확인할 것이다.
 */
function onnxOrderRow(a: MatchArgs): MatchRow {
  const aasNames = a.truth.items.map((i) => i.name)
  const aasValue = aasNames.join(" · ")
  const check = "학습 때 순서와 같은지 확인해 주세요"
  if (!a.facts.inputs.ordered) return row("입력 순서", UNREAD, aasValue, "diff", `파일에 칸 이름이 없고 AAS 입력에 번호(Dimension 번호)가 없어 데이터셋 열 순서대로 넣어요 — ${check}`)
  if (a.datasetColumns && !aasOrderedColumns(a.datasetColumns, aasNames)) return row("입력 순서", UNREAD, aasValue, "diff", `데이터셋 열에서 AAS 입력을 다 찾지 못해 데이터셋 열 순서대로 넣어요 — ${check}`)
  return row("입력 순서", UNREAD, aasValue, "unable", "파일에 칸 이름이 없어 맞댈 수 없어요 — 실행 코드는 AAS 입력 순서(Dimension 번호)대로 그 칸만 넣어요")
}

/** ONNX 출력: 실행 코드는 tensor 인 첫 출력 하나를 AAS 출력(맞히는 값) 이름으로 낸다. 이름은 달라도 되고 개수를 맞댄다. */
function onnxOutputRow(a: MatchArgs, got: OnnxFacts): MatchRow {
  const used = usedOutput(got)
  const names = a.facts.prefill.outputNames.value.length ? a.facts.prefill.outputNames.value : a.facts.prefill.outputTarget.value ? [a.facts.prefill.outputTarget.value] : []
  const fileValue = used ? `${got.outputs.length}개 — 첫 출력 ${used.name} (${used.elem ?? "원소 꼴 모름"} ${shapeText(used.shape)}) 을 씀` : `${got.outputs.length}개 — tensor 출력이 없음`
  const aasValue = names.length ? `${names.length}개 (${nameList(names)})` : NO_AAS
  if (!used) return row("출력", fileValue, aasValue, "diff", "ONNX 출력에 tensor 가 없어 실행 코드가 답을 낼 수 없어요")
  if (!names.length) return row("출력", fileValue, NO_AAS, "unable", "AAS 에 출력 정의가 없어 맞댈 수 없어요")
  if (names.length > 1) return row("출력", fileValue, aasValue, "diff", `AAS 출력은 ${names.length}개인데 실행 코드는 첫 출력 하나만 내요 — 확인해 주세요`)
  return row("출력", fileValue, aasValue, "same", `실행 코드가 첫 출력 값을 AAS 출력 이름(${names[0]})으로 내요 — 파일 안의 출력 이름은 달라도 돼요`)
}

export function buildMatch(a: MatchArgs): MatchTable {
  const tabular = a.got.kind === "lightgbm" || a.got.kind === "xgboost" ? a.got : null
  // 엔진이 맨 먼저 보는 관문이라 맨 위에 둔다.
  const rows: MatchRow[] = [...(a.facts.language ? [languageRow(a.facts.language, servedFileName(a.fileName, a.got))] : []), frameworkRow(a)]
  const problem = problemRow(a, tabular)
  if (problem) rows.push(problem)
  const classes = classRow(tabular)
  if (classes) rows.push(classes)
  if (a.got.kind !== "unreadable") rows.push(...inputRows(a, tabular))
  if (a.got.kind === "onnx") rows.push(onnxOutputRow(a, a.got))

  const extras: string[] = []
  // ONNX 입력이 숫자 표가 아니면(이미지 · 글 · 3차원 이상) 실행 코드가 넣을 수 없다
  const onnx = a.got.kind === "onnx" ? onnxInputs(a.got) : null
  if (onnx?.kind === "other") extras.push(`ONNX 입력: ${onnx.why}`)
  // 이름이 없는 모델의 입력 개수와 데이터셋 열 수(AAS 가 아니라 데이터셋과의 맞대기)
  if (tabular && !modelHasNames(a) && tabular.featureCount !== null && a.datasetColumns && tabular.featureCount !== a.datasetColumns.length) {
    extras.push(`모델 파일의 입력 칸은 ${tabular.featureCount}개, 데이터셋 파일의 열은 ${a.datasetColumns.length}개예요 — 확인해 주세요`)
  }
  // 묶음 안 model/ 이 PyTorch 인데 requirements 가 없거나 비었으면, 프레임워크 줄이 「다름」 으로 그 글을 말하지 않았을 때(AAS 가 같은 도구 · 비었음) 따로 알린다.
  // requirements 와 실행 코드가 다 있으면 막지 않고 알림만 남긴다(notes). 실행 코드가 없는 말은 묶음 목록의 entry.py 줄이 한다.
  const say = torchSayOf(a.got)
  if (say.problem && !rows.some((r) => r.result === "diff" && r.why === say.problem)) extras.push(say.problem)
  const notes = say.note ? [say.note] : []
  // 데이터셋에 없는 AAS 항목은 ① 데이터셋 단계가 막는다(12-23) — 모델 파일 대조에 섞지 않는다.
  for (const issue of a.truth.issues) if (issue.kind === "target-in-inputs") extras.push(issue.text)
  return { rows, extras, notes, verdict: verdictOf(rows, extras, a) }
}

const modelHasNames = (a: MatchArgs) => !!a.modelInputs

export function verdictOf(rows: readonly MatchRow[], extras: readonly string[], a: Pick<MatchArgs, "fileName" | "got">): MatchVerdict {
  const issueOf = (r: MatchRow) => (r.aasOnly ? `${r.item}: ${r.why ?? `AAS 는 ${r.aasValue}`}` : `${r.item}: 파일은 ${r.fileValue}, AAS 는 ${r.aasValue}${r.why ? ` — ${r.why}` : ""}`)
  const issues = [...rows.filter((r) => r.result === "diff").map(issueOf), ...extras]
  const diffs = issues.length
  // AAS 글만 본 줄(프로그래밍 언어)은 파일과 맞댄 것이 아니다 — 「n개 항목을 맞대 봤고」 · 파일 꼴 판단에 세지 않는다.
  const compared = rows.filter((r) => r.result !== "unable" && !r.aasOnly)
  const inside = compared.filter((r) => !r.shape)
  const ext = extensionOf(a.fileName)
  if (diffs > 0) return { state: "warn", note: `확인할 것 ${diffs}개`, issues }
  // 묶음에서 프레임워크를 맞대지 못했으면(model/ 파일을 못 알아봄) 「어긋난 것이 없어요」 로 끝내지 않는다(0343 b2 · b3).
  const frameworkUnchecked = ext === ".zip" && rows.some((r) => r.item === "프레임워크" && r.result === "unable")
  if (inside.length > 0) return { state: "ok", note: `${compared.length}개 항목을 맞대 봤고 어긋난 것이 없어요${frameworkUnchecked ? " — 프레임워크는 맞대지 못했어요" : ""}`, issues }
  // 묶음은 목록과 meta.json 을 이미 읽었다 — 「안을 읽지 못해」 라고 하지 않는다.
  if (a.got.kind === "zip")
    return { state: "info", note: `묶음은 읽었지만 ${compared.length > 0 ? "맞댈 정보가 없어 프레임워크만 맞댔어요 — 나머지는" : "AAS 와 맞댈 정보가 없어요 —"} 등록 뒤 서빙 시험에서 AI 엔진이 확인해요`, issues }
  if (compared.length > 0) return { state: "info", note: `파일 꼴${ext ? `(${ext})` : ""}로 본 프레임워크만 맞댔어요 — 안은 읽지 못해 나머지는 등록 뒤 서빙 시험에서 AI 엔진이 확인해요`, issues }
  return { state: "info", note: `이 파일${ext ? `(${ext})` : ""}은 안을 읽지 못해 AAS 와 맞대지 못했어요 — 등록 뒤 서빙 시험에서 AI 엔진이 확인해요`, issues }
}
