/**
 * 학습 2 · 3단계(데이터 올리기 · 자동 전처리)의 포트. 시작 → 읽기 → 끝, 견본과 실제가 같은 꼴(결정 ③).
 * 오래 걸리는 일 셋 — 올리기(ingest) · 짝 맞추기(map) · 학습 데이터 만들기(generate) — 은 부르면 곧 돌아오고, 끝날 때까지 read 로 읽는다.
 * 어느 출처인지는 서버가 정해 내려 준다(components 는 환경값을 읽지 않는다).
 * 견본: 브라우저에서 CSV 머리줄을 읽어 흉내 낸다(서버로 보내지 않는다). 실제: DatasetEngine 중계 포트(lib/training/real-prep-port.ts).
 * 견본 포트는 시간으로 넘기지 않는다 — 부르면 그 자리에서 끝난다. 타이머는 실제 포트에만 있다.
 */
import type { TrainModelInfo } from "@/lib/data-source/contract"
import type { SourceKind } from "@/lib/data-source/fields"
import { realPrepPort, type RealPrepOptions } from "@/lib/training/real-prep-port"

import { readFile, type FileRead } from "./file-read"
import { EMPTY_PREP, prepLine, type PrepLine, type PrepOp, type PrepPort, type PrepState } from "./prep-state"
import type { PrepRow } from "./prep-rows"

export type * from "./prep-state"

/** 견본 포트: 같은 이름의 열만 저절로 이어 주고(뜻을 짐작하지 않는다), 만든 데이터셋에는 번호가 없다. */
export function samplePrepPort(p: { info: TrainModelInfo | null; fileName: string }): PrepPort {
  let state: PrepState = EMPTY_PREP
  let headers: string[] = []
  const set = (next: Partial<PrepState>) => void (state = { ...state, ...next })
  const lines = (op: PrepOp, labels: [string, string][], detail: (key: string) => string | null): PrepLine[] => labels.map(([k, l]) => prepLine(k, op, l, "done", detail(k)))
  return {
    async ingest(file) {
      const read: FileRead = await readFile(file)
      if (read.kind !== "ok") {
        set({ ...EMPTY_PREP, problem: { code: "prep.unreadable", message: read.why, issues: [] } })
        return state
      }
      headers = read.headers
      set({
        ...EMPTY_PREP,
        stage: "ingested",
        columns: read.headers,
        rowCount: read.rowCount,
        lines: lines("ingest", [["register", "열과 행을 세요"]], () => `열 ${read.headers.length}개 · ${read.rowCount}행`),
      })
      return state
    },
    async map() {
      if (state.stage === "none") return state
      const info = p.info
      const names = info ? [...info.contract.features.map((f) => f.name), ...(info.contract.target ? [info.contract.target.name] : [])] : []
      const rows: PrepRow[] = names.map((name) => {
        const same = headers.includes(name)
        const isTarget = info?.contract.target?.name === name
        return { inputId: `${isTarget ? "tg" : "in"}_${name}`, inputName: name, meaning: "-", isTarget, required: true, primary: same ? name : null, candidates: same ? [{ column: name, score: 1, tier: "recommended", summary: "같은 이름", unknowns: [], mismatches: [], conversion: null }] : [], column: same ? name : null, status: same ? "matched" : "unmatched" }
      })
      set({ stage: "reviewed", rows, lines: [...state.lines, prepLine("review", "map", "짝 후보를 모아요", "done", `${rows.length}칸`)] })
      return state
    },
    async generate(rows) {
      if (state.stage !== "reviewed") return state
      const left = rows.filter((r) => r.required && !r.isTarget && !r.column).length
      if (left > 0) {
        set({ problem: { code: "prep.unmatched", message: `모델 입력 ${left}칸에 짝지은 열이 없어요.`, issues: [] } })
        return state
      }
      set({ stage: "generated", problem: null, rows, dataset: { id: null, name: p.fileName, rows: state.rowCount, columns: headers.length, notes: [] } })
      return state
    },
    async read() {
      return state
    },
  }
}

export type PrepPortOptions = { real: RealPrepOptions; sample: { info: TrainModelInfo | null; fileName: string } }

export function prepPort(kind: SourceKind, p: PrepPortOptions): PrepPort {
  return kind === "real" ? realPrepPort(p.real) : samplePrepPort(p.sample)
}
