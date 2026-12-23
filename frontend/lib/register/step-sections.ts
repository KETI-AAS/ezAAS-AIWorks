// 2단계 세로 단계(① 데이터셋 ~ ⑤ 공개 범위): 칸 열쇠가 어느 단계 것인지 · 처음 어디가 열리나 · 「다음」 이 어디로 가나 ·
// 접힌 단계의 한 줄 요약 · 오른쪽 「남은 입력 항목」 줄. React 없음.
// 완료 판단은 status-items(checkDraft 의 missing 하나)의 줄만 본다 — 여기서 따로 규칙을 갖지 않는다.
import { problemWord } from "@/lib/register/code-words"
import { toolOf, extensionOf } from "@/lib/register/bundle/tools"
import { GLOSSARY, type GlossaryKey } from "@/lib/register/glossary"
import { inferenceCardOf, inferenceValues } from "@/lib/register/inference-card"
import type { AasFacts, Draft, DraftCheck, MissingKey } from "@/lib/register/draft"
import type { Status, StatusItem } from "@/lib/register/status-items"
import type { InputTruth } from "@/lib/register/input-truth"
import type { AasLanguage } from "@/lib/register/aas-values"
import { languageIssue } from "@/lib/register/language-gate"

export type SectionKey = "model" | "inference" | "info" | "dataset" | "visibility"

// 12-23 사람: 데이터셋을 먼저 올리고, 그 데이터를 읽은 것으로 입력 · 출력을 정한다(모델 파일만 올리는 사용자가 많고 입력 · 출력 문서를 만들어 올리기는 어렵다).
export const SECTIONS: readonly { key: SectionKey; title: string }[] = [
  { key: "dataset", title: "데이터셋 (Dataset)" },
  { key: "model", title: "모델 파일 (Model file)" },
  { key: "inference", title: "추론 정보 (Inference info)" },
  { key: "info", title: "모델 정보 (Model info)" },
  { key: "visibility", title: "공개 범위 (Visibility)" },
]

/** 단계마다 머리 아래 세 줄: 올리는 것 · 올리면 · 다음. 12-23 사람: 길면 안 읽는다 — 한 줄에 하나씩, 짧게. */
export type GuideLine = readonly [label: string, text: string]
export const STEP_GUIDE: Record<SectionKey, readonly GuideLine[]> = {
  dataset: [["올리는 것", "학습 · 시험에 쓴 데이터(CSV)"], ["올리면", "열을 읽어 AAS 입력 · 출력과 맞대 봐요"], ["다음", "② 모델 파일"]],
  model: [["올리는 것", "모델 파일 하나, 또는 묶음(.zip)"], ["올리면", "파일 꼴을 확인하고 AAS 와 맞대 봐요"], ["다음", "③ 추론 정보"]],
  inference: [["올리는 것", "없어요 — AAS 에서 읽은 값을 확인만 해요"], ["확인하면", "추론 요청 형식이 정해져요"], ["다음", "④ 모델 정보"]],
  info: [["적는 것", "제목 · 태스크 · 개요 · 키워드"], ["적으면", "찾아보기 · 상세 화면에 보여요"], ["다음", "⑤ 공개 범위"]],
  visibility: [["고르는 것", "공개 또는 비공개"], ["고르면", "모델과 데이터셋에 함께 적용돼요"], ["다음", "등록 내용 확인"]],
}

const SECTION_OF_KEY: Record<MissingKey, SectionKey> = {
  "model.path": "model",
  "model.file": "model",
  "model.input": "model",
  "model.answer": "model",
  "model.inference": "inference",
  "model.title": "info",
  "model.task": "info",
  "model.summary": "info",
  "model.keywords": "info",
  "dataset.file": "dataset",
  "dataset.title": "dataset",
  "dataset.category": "dataset",
  "dataset.task": "dataset",
  "dataset.summary": "dataset",
  "dataset.keywords": "dataset",
  "pair.visibility": "visibility",
}

export const sectionOfKey = (key: MissingKey): SectionKey => SECTION_OF_KEY[key]

const allItems = (status: Status): StatusItem[] => status.groups.flatMap((g) => g.items)

/** 줄이 어느 단계 것인가: 줄의 칸 열쇠들은 한 단계에 모두 든다. */
const sectionOfItem = (item: StatusItem): SectionKey => sectionOfKey(item.jump[0])

export type SectionState = { key: SectionKey; items: StatusItem[]; done: boolean; left: number }

export function sectionStates(status: Status): SectionState[] {
  const items = allItems(status)
  return SECTIONS.map(({ key }) => {
    const mine = items.filter((i) => sectionOfItem(i) === key)
    const left = mine.filter((i) => !i.done).length
    return { key, items: mine, done: mine.length > 0 && left === 0, left }
  })
}

/** 처음 열려 있을 단계: 「고치러 가기」 로 온 칸의 단계, 아니면 처음으로 덜 된 단계, 다 됐으면 없음. */
export function initialOpen(states: readonly SectionState[], focus?: MissingKey): SectionKey | null {
  if (focus) return sectionOfKey(focus)
  return states.find((s) => !s.done)?.key ?? null
}

/** 「다음」: 지금 단계 뒤에서 덜 된 단계, 없으면 앞에서부터 덜 된 단계, 다 됐으면 없음(접기만 한다). */
export function nextIncomplete(states: readonly SectionState[], from: SectionKey): SectionKey | null {
  const at = states.findIndex((s) => s.key === from)
  const after = states.slice(at + 1).find((s) => !s.done)
  const before = states.slice(0, Math.max(at, 0)).find((s) => !s.done)
  return (after ?? before)?.key ?? null
}

const kw = (n: number) => `키워드 ${n}개`

/** 접힌 단계에 보이는 한 줄. 지금 초안의 값으로만 만든다. */
export function summaryOf(key: SectionKey, draft: Draft, check: DraftCheck, facts: AasFacts): string {
  switch (key) {
    case "model": {
      const file = draft.modelFile
      if (!file) return "아직 올린 파일이 없어요"
      const kind = draft.path === "zip" ? "묶음(zip)" : (toolOf(file.name)?.label ?? (extensionOf(file.name) || "형식 모름"))
      return `${file.name} · ${kind}`
    }
    case "inference": {
      const card = inferenceCardOf(facts, check)
      if (card.kind !== "ok") return card.title
      const v = inferenceValues(draft, facts)
      const problem = check.inference.ok ? check.inference.body.problem.value : ""
      return [v.modality.value, problem ? problemWord(problem) : "", v.target.value && `타깃 ${v.target.value}`].filter(Boolean).join(" · ")
    }
    case "info": {
      const t = draft.model
      if (!t.title.trim() && t.keywords.length === 0) return "아직 입력하지 않았어요"
      return [t.title.trim() || "제목 없음", kw(t.keywords.length)].join(" · ")
    }
    case "dataset": {
      const file = draft.datasetFile
      if (!file) return "아직 올린 파일이 없어요"
      return [file.name, check.category || "카테고리 미정"].join(" · ")
    }
    case "visibility":
      return draft.visibility || "아직 고르지 않았어요"
  }
}

// ── 오른쪽 「남은 입력 항목」 ──────────────────────────────────────────────

/** 줄 이름 → 용어 풀이. 풀이가 있는 줄은 그 첫 문장을 도움말로 쓰고, 없으면 checkDraft 가 말한 까닭을 쓴다. */
const GLOSSARY_OF_LABEL: Record<string, GlossaryKey> = {
  "모델 파일": "modelFile",
  "기준 입력": "refInput",
  "기준 답": "refAnswer",
  "추론 정보": "inference",
  "태스크": "task",
  "데이터 카테고리": "category",
  "공개 범위": "visibility",
}

const firstSentence = (body: string) => body.split(/(?<=[.。])\s/)[0]

export type RemainingRow = { id: string; section: SectionKey; label: string; help: string; message: string | null; jump: MissingKey[] }

/** 안 된 줄만, 화면 차례대로. */
export function remainingRows(status: Status): RemainingRow[] {
  const order = new Map(SECTIONS.map((s, i) => [s.key, i]))
  return allItems(status)
    .filter((i) => !i.done)
    .map((item) => {
      const section = sectionOfItem(item)
      const glossary = GLOSSARY_OF_LABEL[item.label]
      const help = glossary ? firstSentence(GLOSSARY[glossary].body) : (item.message ?? "")
      return { id: `${section}:${item.label}:${item.jump[0]}`, section, label: item.label, help, message: item.message, jump: item.jump }
    })
    .sort((a, b) => order.get(a.section)! - order.get(b.section)!)
}

/** 프로그래밍 언어 줄의 이름(오른쪽 「확인할 것」). */
export const LANGUAGE_WARNING_LABEL = "추론 안 됨 · 파이썬 아님"

/**
 * 필수는 아니지만 알려 줄 어긋남을 「남은 입력 항목」 에 한 줄씩 얹는다. 필수 완료 수 · 「다음」 판정에는 들어가지 않는다.
 *  · AAS 프로그래밍 언어가 파이썬이 아님(0343 — 등록은 되지만 추론은 안 된다. 「등록은 받고 서빙만 막기」 라 막지 않는다)
 *  · AAS 의 출력이 입력에 섞인 것(학습 데이터 생성이 실패한다)
 */
export function warningRows(truth: InputTruth | null, language?: AasLanguage | null, modelFileName?: string | null): RemainingRow[] {
  const out: RemainingRow[] = []
  // ONNX 파일을 골랐으면 언어와 상관없이 돌린다 — 「추론 안 됨」 줄을 얹지 않는다
  const lang = languageIssue(language, modelFileName)
  if (lang) out.push({ id: "model:language", section: "model", label: LANGUAGE_WARNING_LABEL, help: "", message: lang, jump: ["model.file"] })
  const issue = truth?.issues.find((i) => i.kind === "target-in-inputs")
  if (issue) out.push({ id: "inference:target-in-inputs", section: "inference", label: "출력이 입력에 섞임", help: "", message: issue.text, jump: ["model.inference"] })
  return out
}

/** 줄이 속한 단계의 이름(번호 붙은 짧은 말). */
export const SECTION_SHORT: Record<SectionKey, string> = { dataset: "① 데이터셋", model: "② 모델 파일", inference: "③ 추론 정보", info: "④ 모델 정보", visibility: "⑤ 공개 범위" }
