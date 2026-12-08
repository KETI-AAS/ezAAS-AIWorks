// 등록 2 단계: 한 번에 한 물음으로 묻는 순서 · 열린 물음 · 다음 · 이전 · 고치기 · 넘기기 · 위 띠. React 없음(카드 0224).
// 묶음은 셋(AAS → 모델 → 데이터셋)이고 묶음 안에서 물음이 하나씩 열린다. 순서를 바꾸거나 물음을 켜고 끌 때는 이 파일 한 곳만 고친다.
// 값은 여기서 들지 않는다 — 물음이 채워졌는지(ready)만 받아서 다음으로 갈 수 있는지를 판정한다.

import { inferenceFieldsGapDetail, type InferenceCheck, type InferenceGapField } from "@/lib/aas/ai-submodel"

export type GroupId = "aas" | "model" | "dataset" | "pair"

/** 물음 이름표. 앞 글자가 묶음(A = AAS · M = 모델 · D = 데이터셋 · P = AI 페어 공개 범위)이고 뒤 글자는 이름표일 뿐이다(D3 이 비어 있다).
 *  MZ ~ MO 는 M1 에서 고른 올리기 방법에 따라 나오는 물음이다: MZ 묶음 · MF 모델 파일 · ME 실행 코드 · MR 라이브러리 목록 · MI 기준 입력 · MO 기준 답. */
export type QuestionId = "A1" | "A2" | "A3" | "A4" | "M1" | "MZ" | "MF" | "ME" | "MR" | "MI" | "MO" | "M2" | "M3" | "M4" | "D1" | "D2" | "D3" | "D4" | "P1"

/** 모델 패키지를 올리는 방법: 이미 만든 묶음(zip) · 파일을 하나씩. */
export type ModelPath = "zip" | "files"

export type Question = {
  id: QuestionId
  group: GroupId
  /** false 면 목록에만 있고 화면 · 띠 셈에 나오지 않는다. */
  enabled: boolean
  /** true 면 「넘기기」 로 답 없이 지나갈 수 있다. */
  optional?: boolean
  /** 있으면 M1 에서 그 방법을 골랐을 때만 나온다. */
  path?: ModelPath
  /** true 면 실행 코드를 올렸을 때만 나온다(라이브러리 목록은 그 코드와 함께만 쓰인다). */
  needsEntry?: true
}

export const GROUPS: readonly GroupId[] = ["aas", "model", "dataset", "pair"]

/** 물음 순서의 정본. D3(데이터셋 대조)은 0222 가 켠다 — 지금은 목록에만 둔다. */
export const QUESTIONS: readonly Question[] = [
  { id: "A1", group: "aas", enabled: true },
  { id: "A2", group: "aas", enabled: true },
  { id: "A3", group: "aas", enabled: true },
  { id: "A4", group: "aas", enabled: true },
  { id: "M1", group: "model", enabled: true },
  { id: "MZ", group: "model", enabled: true, path: "zip" },
  { id: "MF", group: "model", enabled: true, path: "files" },
  { id: "ME", group: "model", enabled: true, path: "files", optional: true },
  { id: "MR", group: "model", enabled: true, path: "files", optional: true, needsEntry: true },
  { id: "M2", group: "model", enabled: true },
  { id: "M3", group: "model", enabled: true },
  { id: "M4", group: "model", enabled: true },
  { id: "D1", group: "dataset", enabled: true },
  // 기준 입력은 데이터셋 파일에서 채우므로 그 파일 물음 뒤에서 묻는다(0237 B-①)
  { id: "MI", group: "dataset", enabled: true, path: "files" },
  { id: "MO", group: "dataset", enabled: true, path: "files", optional: true },
  { id: "D2", group: "dataset", enabled: true },
  { id: "D3", group: "dataset", enabled: false },
  { id: "D4", group: "dataset", enabled: true },
  // 맨 끝 따로: AI 페어(모델 · AAS · 데이터셋) 전체의 공개 범위(검수 50 · 12-08 사람 「맨 마지막에 따로 … pairs 자체가 공개인지」).
  { id: "P1", group: "pair", enabled: true },
]

/** 지금 고른 것: 올리기 방법(모델 패키지가 아니거나 아직 안 골랐으면 null) · 실행 코드를 올렸나. */
export type Branch = { path: ModelPath | null; hasEntry: boolean }

export const NO_BRANCH: Branch = { path: null, hasEntry: false }

/** 그 선택에서 화면에 나오는 물음, 순서대로. */
export const activeFor = (b: Branch): readonly Question[] =>
  QUESTIONS.filter((q) => q.enabled && (!q.path || q.path === b.path) && (!q.needsEntry || b.hasEntry))

/** 방법을 고르기 전의 물음들. 아래 이동 함수는 list 를 안 주면 이것을 쓴다. */
export const ACTIVE: readonly Question[] = activeFor(NO_BRANCH)

export const FIRST_QUESTION: QuestionId = ACTIVE[0].id
export const LAST_QUESTION: QuestionId = ACTIVE[ACTIVE.length - 1].id

/** 「문제 종류로 돌아가기」 가 여는 물음. */
export const PROBLEM_QUESTION: QuestionId = "A4"

/** 물음마다 채워졌는지. 채워졌으면 true. */
export type Ready = Readonly<Record<QuestionId, boolean>>

const indexOf = (id: QuestionId, list: readonly Question[]) => list.findIndex((q) => q.id === id)

export const questionOf = (id: QuestionId): Question => {
  const q = QUESTIONS.find((x) => x.id === id)
  if (!q) throw new Error(`모르는 물음: ${id}`)
  return q
}

export const isLast = (id: QuestionId) => id === LAST_QUESTION

/** 바로 앞 물음. 첫 물음이면 null. 묶음의 첫 물음에서는 앞 묶음의 끝 물음이 된다. */
export function prevOf(id: QuestionId, list: readonly Question[] = ACTIVE): QuestionId | null {
  const i = indexOf(id, list)
  return i > 0 ? list[i - 1].id : null
}

/** 바로 뒤 물음. 끝 물음이면 null. */
export function nextOf(id: QuestionId, list: readonly Question[] = ACTIVE): QuestionId | null {
  const i = indexOf(id, list)
  return i >= 0 && i < list.length - 1 ? list[i + 1].id : null
}

/** 「다음」 을 누를 수 있나: 이 물음이 채워졌고(선택 물음은 비어도 됨) 뒤 물음이 있다. */
export function canNext(id: QuestionId, ready: Ready, list: readonly Question[] = ACTIVE): boolean {
  return nextOf(id, list) !== null && ready[id]
}

/** 「다음」: 갈 수 있으면 뒤 물음, 아니면 그대로. */
export function advance(id: QuestionId, ready: Ready, list: readonly Question[] = ACTIVE): QuestionId {
  return canNext(id, ready, list) ? (nextOf(id, list) as QuestionId) : id
}

/** 「넘기기」: 선택 물음에서만 답 없이 뒤 물음으로. 다른 물음에서는 그대로. */
export function skip(id: QuestionId, list: readonly Question[] = ACTIVE): QuestionId {
  return questionOf(id).optional ? (nextOf(id, list) ?? id) : id
}

/** 「이전」: 바로 앞 물음. 첫 물음이면 그대로. */
export function back(id: QuestionId, list: readonly Question[] = ACTIVE): QuestionId {
  return prevOf(id, list) ?? id
}

/** 「고치기」: 그 물음을 다시 연다. 뒤 물음은 접힌다(answeredBefore 가 줄어든다) — 값은 지우지 않는다. */
export const reopen = (id: QuestionId, list: readonly Question[] = ACTIVE): QuestionId => (indexOf(id, list) >= 0 ? id : FIRST_QUESTION)

/** 지금 물음 앞에서 이미 답한 물음들(위에 한 줄씩 남는다). */
export function answeredBefore(current: QuestionId, list: readonly Question[] = ACTIVE): QuestionId[] {
  return list.slice(0, Math.max(indexOf(current, list), 0)).map((q) => q.id)
}

/** 묶음 안 순서(1부터)와 묶음의 물음 수. 띠의 「물음 3 / 7」. */
export function positionIn(id: QuestionId, list: readonly Question[] = ACTIVE): { position: number; total: number } {
  const g = questionOf(id).group
  const inGroup = list.filter((q) => q.group === g)
  return { position: inGroup.findIndex((q) => q.id === id) + 1, total: inGroup.length }
}

export const firstOf = (group: GroupId): QuestionId => (ACTIVE.find((q) => q.group === group) as Question).id

export type GroupState = "done" | "current" | "later"
export type GroupBand = { group: GroupId; state: GroupState; position: number | null; total: number }

/** 위 띠: 묶음마다 끝남 · 지금 · 아직. 지금 묶음만 몇 번째 물음인지가 붙는다. 필수 칸 수는 세지 않는다(0214 결정). */
export function bandOf(current: QuestionId, list: readonly Question[] = ACTIVE): GroupBand[] {
  const nowGroup = questionOf(current).group
  const nowIndex = GROUPS.indexOf(nowGroup)
  const { position } = positionIn(current, list)
  return GROUPS.map((group, i) => ({
    group,
    state: i < nowIndex ? "done" : i === nowIndex ? "current" : "later",
    position: i === nowIndex ? position : null,
    total: list.filter((q) => q.group === group).length,
  }))
}

/** 다른 칸은 맞는 값으로 가정하고 patch 한 칸에서만 막히는지 본다. */
const gap = (patch: Partial<InferenceCheck>) => inferenceFieldsGapDetail({ modality: "tabular", outputTarget: "x", outputNames: ["x"], problem: "regression", classValues: [], ...patch })

/** 추론 칸 하나가 채워졌고 규칙에 맞나(칸의 확인 표시 · 카드 0253). */
export function inferenceFieldOk(field: InferenceGapField, f: InferenceCheck): boolean {
  if (field === "modality") return !!f.modality.trim()
  if (field === "outputTarget") return !!f.outputTarget.trim()
  if (field === "outputNames") return gap({ outputNames: f.outputNames }) === null
  if (field === "problem") return !!f.problem.trim()
  return gap({ problem: "classification", classValues: f.classValues }) === null
}

/**
 * 추론 칸 다섯이 AAS 묶음의 세 물음(입력 종류 · 타깃 열과 출력 이름 · 문제 종류와 분류 값)에 나뉘어 있다 — 물음마다 채워졌나.
 * 규칙은 inferenceFieldsGapDetail 한 곳이다: 다른 물음의 칸은 맞는 값으로 가정하고 그 물음의 칸에서 막히는지만 본다.
 */
export function inferenceReady(f: InferenceCheck): { A2: boolean; A3: boolean; A4: boolean } {
  return {
    A2: !!f.modality.trim(),
    A3: gap({ outputTarget: f.outputTarget, outputNames: f.outputNames }) === null,
    A4: gap({ problem: f.problem, classValues: f.classValues }) === null,
  }
}
