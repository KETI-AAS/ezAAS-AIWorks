// 등록 2단계 오른쪽 「작성 현황」 판의 줄. 채운 칸은 체크, 누르면 그 칸으로 간다. React 없음.
// 완료 판단은 checkDraft 의 missing 하나만 본다 — 이 판이 따로 규칙을 갖지 않는다.
import type { Draft, DraftCheck, MissingKey } from "@/lib/register/draft"

export type StatusItem = {
  /** 누르면 초점을 둘 칸(앞에서부터 화면에 있는 것) */
  jump: MissingKey[]
  label: string
  done: boolean
  /** 안 됐을 때의 까닭(checkDraft 의 글) */
  message: string | null
}
export type StatusGroup = { group: "model" | "dataset" | "pair"; title: string; items: StatusItem[]; done: number; total: number }
export type Status = { groups: StatusGroup[]; done: number; total: number; ready: boolean }

/** 줄 하나: 어느 열쇠들이 이 줄인가, 늘 보이나(아니면 missing 에 있을 때만). */
type Row = { keys: MissingKey[]; label: string; always: boolean | ((d: Pick<Draft, "path">, c: Pick<DraftCheck, "passThrough">) => boolean) }

const builds = (d: Pick<Draft, "path">, c: Pick<DraftCheck, "passThrough">) => d.path === "files" && !c.passThrough

const ROWS: { group: StatusGroup["group"]; title: string; rows: Row[] }[] = [
  {
    group: "model",
    title: "모델 정보",
    rows: [
      { keys: ["model.path", "model.file"], label: "모델 파일", always: true },
      { keys: ["model.input"], label: "기준 입력", always: builds },
      { keys: ["model.answer"], label: "기준 답", always: false },
      { keys: ["model.inference"], label: "추론 정보", always: true },
      { keys: ["model.title"], label: "제목", always: true },
      { keys: ["model.task"], label: "태스크", always: true },
      { keys: ["model.summary"], label: "개요", always: true },
      { keys: ["model.keywords"], label: "키워드", always: true },
    ],
  },
  {
    group: "dataset",
    title: "데이터셋 정보",
    rows: [
      { keys: ["dataset.file"], label: "데이터셋 파일", always: false },
      { keys: ["dataset.title"], label: "데이터셋 이름", always: true },
      { keys: ["dataset.category"], label: "데이터 카테고리", always: true },
      { keys: ["dataset.task"], label: "태스크", always: true },
      { keys: ["dataset.summary"], label: "개요", always: true },
      { keys: ["dataset.keywords"], label: "키워드", always: true },
    ],
  },
  { group: "pair", title: "공개", rows: [{ keys: ["pair.visibility"], label: "공개 범위", always: true }] },
]

export function statusOf(draft: Pick<Draft, "path">, check: Pick<DraftCheck, "missing" | "passThrough">): Status {
  const messageOf = (keys: MissingKey[]) => check.missing.find((m) => keys.includes(m.key))?.message ?? null
  const groups = ROWS.map(({ group, title, rows }) => {
    const items = rows.flatMap((row): StatusItem[] => {
      const message = messageOf(row.keys)
      const shown = typeof row.always === "function" ? row.always(draft, check) : row.always
      if (!shown && message === null) return []
      // 안 된 줄은 까닭이 걸린 칸부터, 된 줄은 마지막 칸(파일 칸처럼 늘 있는 칸)으로 간다.
      const first = check.missing.find((m) => row.keys.includes(m.key))?.key
      const jump = first ? [first, ...row.keys.filter((k) => k !== first)] : [...row.keys].reverse()
      return [{ jump, label: row.label, done: message === null, message }]
    })
    const done = items.filter((i) => i.done).length
    return { group, title, items, done, total: items.length }
  })
  const done = groups.reduce((n, g) => n + g.done, 0)
  const total = groups.reduce((n, g) => n + g.total, 0)
  return { groups, done, total, ready: check.missing.length === 0 }
}
