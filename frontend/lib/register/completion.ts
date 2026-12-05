// 등록 화면 오른쪽 「필수 n/m 완료」 패널의 칸 목록. React 없음. 패널은 0214 에서 걷어 내 지금 화면은 쓰지 않는다(시험만).
// 새 규칙이 아니다 — 「등록」 단추를 막는 registerGate 와 같은 조건을 칸 하나씩 풀어 센 것이다.
// 모든 칸이 차면(ready) registerGate 가 ok 인 것과 같아야 하고, 그 같음은 completion.test.ts 가 같은 입력 표로 지킨다.
import { inferenceFieldsGap, type InferenceCheck } from "@/lib/aas/ai-submodel"
import { keywordsGap, summaryGap } from "@/lib/register/model-card"
import { ZIP_ASSET_TYPES, type DatasetStepInput, type GateInput } from "@/lib/register/old-flow"

export type CheckKey = "aas" | "dsTitle" | "dsDetailType" | "dsTask" | "dsLicense" | "dsSummary" | "dsKeywords" | "dsSummaryLen" | "dsKeywordsLen" | "assetType" | "file" | "title" | "task" | "summary" | "keywords" | "modality" | "target" | "names" | "problem" | "classValues"

export type CheckItem = {
  key: CheckKey
  label: string
  done: boolean
  // 이 칸이 있는 곳: 1 단계(AAS 고르기) · 2 단계 데이터셋 정보 · 2 단계 모델 정보. 패널이 누르면 그 자리로 보낸다.
  where: "pick" | "dataset" | "model"
}

export type Checklist = {
  items: CheckItem[]
  done: number
  total: number
  ready: boolean
  missing: CheckItem[]
}

// 출력 이름 · 분류 값의 모양 규칙은 inferenceFieldsGap 안에 있다. 그 규칙을 따로 베끼지 않으려고
// 나머지 칸을 채워 둔 입력으로 같은 함수를 불러 그 칸만 따진다.
const FILLER = { modality: "x", outputTarget: "x" } as const

function namesOk(names: string[]): boolean {
  const kept = names.map((n) => n.trim()).filter(Boolean)
  return kept.length > 0 && inferenceFieldsGap({ ...FILLER, outputNames: kept, problem: "regression", classValues: [] }) === null
}

function classValuesOk(values: string[]): boolean {
  const kept = values.map((v) => v.trim()).filter(Boolean)
  return kept.length > 0 && inferenceFieldsGap({ ...FILLER, outputNames: ["x"], problem: "classification", classValues: kept }) === null
}

// 2 단계 데이터셋 정보의 필수 칸 여섯(상한을 넘으면 길이 칸이 더해진다). 칸 판정은 datasetStepComplete 와 같다(데이터셋 파일은 선택이라 세지 않는다).
function datasetItems(d: DatasetStepInput): CheckItem[] {
  const items: CheckItem[] = [
    { key: "dsTitle", label: "데이터셋 제목", done: d.title.trim() !== "", where: "dataset" },
    { key: "dsDetailType", label: "데이터셋 세부 유형", done: !!d.detailType, where: "dataset" },
    { key: "dsTask", label: "데이터셋 적용 과제", done: !!d.task, where: "dataset" },
    { key: "dsLicense", label: "데이터셋 공개 범위", done: !!d.visibility, where: "dataset" },
    { key: "dsSummary", label: "데이터셋 개요", done: d.summary.trim() !== "", where: "dataset" },
    { key: "dsKeywords", label: "데이터셋 키워드", done: d.keywords.trim() !== "", where: "dataset" },
  ]
  // 개요 · 키워드의 저장 상한은 넘었을 때만 칸으로 센다(모델 쪽과 같다 — 평소의 칸 수는 그대로)
  if (summaryGap(d.summary)) items.push({ key: "dsSummaryLen", label: "데이터셋 개요 길이", done: false, where: "dataset" })
  if (keywordsGap(d.keywords)) items.push({ key: "dsKeywordsLen", label: "데이터셋 키워드 길이", done: false, where: "dataset" })
  return items
}

// dataset 을 주면 2 단계 데이터셋 필수 칸도 센다(등록 요청에 실리는 칸은 아니지만 3 단계로 가려면 차야 하는 칸이다). 주지 않으면 모델 쪽 칸만 센다 — 이때 ready 는 registerGate 와 같다.
export function registerChecklist(i: GateInput, dataset?: DatasetStepInput): Checklist {
  const f: InferenceCheck = i.inference
  const items: CheckItem[] = [
    { key: "aas", label: "AAS 허브에서 AAS 고르기", done: i.source === "hub" && !!i.hubKey, where: "pick" },
    ...(dataset ? datasetItems(dataset) : []),
    { key: "assetType", label: "모델 자산 유형", done: (ZIP_ASSET_TYPES as readonly string[]).includes(i.assetType), where: "model" },
    { key: "file", label: "모델 파일(.zip)", done: !!i.fileName && i.fileName.toLowerCase().endsWith(".zip"), where: "model" },
    { key: "title", label: "모델 제목", done: i.title.trim() !== "", where: "model" },
    { key: "task", label: "적용 과제", done: i.task !== "", where: "model" },
    { key: "modality", label: "입력 종류", done: f.modality.trim() !== "", where: "model" },
    { key: "target", label: "맞히는 열", done: f.outputTarget.trim() !== "", where: "model" },
    { key: "names", label: "출력 이름", done: namesOk(f.outputNames), where: "model" },
    { key: "problem", label: "문제 종류", done: f.problem.trim() !== "", where: "model" },
  ]
  // 분류 값은 분류일 때만 필요하다(회귀면 칸 자체가 없다). 문제 종류를 아직 안 골랐으면 있는 칸으로 센다.
  if (f.problem === "classification" || f.problem.trim() === "") {
    items.push({ key: "classValues", label: "분류 값", done: f.problem === "classification" && classValuesOk(f.classValues), where: "model" })
  }
  // 개요 · 키워드의 저장 상한은 넘었을 때만 칸으로 센다(평소의 칸 수는 그대로)
  if (summaryGap(i.summary ?? "")) items.push({ key: "summary", label: "모델 개요 길이", done: false, where: "model" })
  if (keywordsGap(i.keywords ?? "")) items.push({ key: "keywords", label: "모델 키워드 길이", done: false, where: "model" })
  const done = items.filter((it) => it.done).length
  return { items, done, total: items.length, ready: done === items.length, missing: items.filter((it) => !it.done) }
}
