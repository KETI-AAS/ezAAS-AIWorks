/** 학습 2 · 3단계 포트의 꼴과 상태. 견본 포트(prep-port.ts)와 실제 포트(lib/training/real-prep-port.ts)가 같이 쓴다. 순수 타입 · 값. */
import type { PrepProblem, PrepRow } from "./prep-rows"

export type { PrepProblem, PrepRow } from "./prep-rows"

export type PrepOp = "ingest" | "map" | "generate"
export type PrepStage = "none" | "ingested" | "reviewed" | "generated"

export type PrepLine = {
  key: string
  op: PrepOp
  label: string
  status: "waiting" | "running" | "done" | "failed"
  /** 끝난 줄에 붙는 센 값(「열 6개」 꼴). 없으면 null. */
  detail: string | null
}

/** 학습에 쓸 데이터셋. id 는 학습 시작 요청의 ai_ready_dataset_id. 견본은 id 가 없다. */
export type PrepDataset = {
  id: number | null
  name: string | null
  rows: number | null
  columns: number | null
  notes: string[]
  /** true 면 새로 만들지 않고 같은 모델 · 같은 원본 파일로 앞서 만든 것을 골랐다. */
  reused?: boolean
}

export type PrepState = {
  /** 끝난 가장 높은 단계 */
  stage: PrepStage
  /** 지금 돌고 있는 일. 없으면 null. */
  running: PrepOp | null
  lines: PrepLine[]
  /** 엔진이 찾은 표의 열 이름(짝을 고르는 목록). */
  columns: string[]
  /** 엔진이 센 행 수. */
  rowCount: number | null
  rows: PrepRow[]
  /** 엔진이 아직 막고 있는 까닭(검토 때 · 결정 뒤). 글은 엔진 그대로. */
  blocking: string[]
  problem: PrepProblem | null
  dataset: PrepDataset | null
  /** 같은 모델 · 같은 원본 파일로 앞서 만든 학습 데이터를 찾았고 사람의 고름을 기다리는 중(짝을 고친 경우). 없으면 null. */
  found: PrepDataset | null
}

export const EMPTY_PREP: PrepState = { stage: "none", running: null, lines: [], columns: [], rowCount: null, rows: [], blocking: [], problem: null, dataset: null, found: null }

/** auto: 앞서 만든 것이 있고 짝을 안 고쳤으면 그걸 쓴다 · 짝을 고쳤으면 물어본다. reuse: 앞서 만든 것을 쓴다. new: 무조건 새로 만든다. */
export type GenerateHow = "auto" | "reuse" | "new"

export type PrepPort = {
  /** 파일을 올리고 표 구조를 찾아 등록한다. 부르면 곧 돌아온다. */
  ingest(file: File): Promise<PrepState>
  /** 모델이 필요로 하는 입력과 올린 표의 열을 맞춰 본다(올리기가 끝난 뒤). */
  map(): Promise<PrepState>
  /** 사람이 확인한 줄로 결정 → 확정 → 학습 데이터 만들기(짝 맞추기가 끝난 뒤). */
  generate(rows: PrepRow[], how?: GenerateHow): Promise<PrepState>
  read(): Promise<PrepState>
  /** 있으면 화면이 일이 끝날 때까지 이만큼씩 쉬고 스스로 다시 읽는다. 타이머는 이 꼴을 만드는 쪽에만 있다. */
  pause?(): Promise<void>
}

export const prepLine = (key: string, op: PrepOp, label: string, status: PrepLine["status"] = "waiting", detail: string | null = null): PrepLine => ({ key, op, label, status, detail })
