// 엔진 올리기 판정의 엇갈림(readiness.conflicts) → 사용자 글. 순수 함수. 올리기 결과 칸과 추론 화면 까닭 줄이 같이 쓴다.
// 엔진(prep/match.py · prep/gates.py · prep/output_match.py · prep/order_gate.py)이 내는 꼴을 열쇠 묶음으로 가른다. 열쇠가 하나라도 다르면
// 모르는 꼴이고, 그때는 엔진 원값(JSON)을 그대로 보인다 — 아는 열쇠만 골라 읽거나 빈 칸을 「—」로 메우지 않는다.

export type ConflictRow = { field: string; text: string }

type Shape = {
  keys: readonly string[]
  optional?: readonly string[]
  // 열쇠는 맞아도 값 모양이 다르면 모르는 꼴이다
  valid?: (c: Record<string, unknown>) => boolean
  text: (c: Record<string, unknown>) => string
}

const CHOSEN: Record<string, string> = { file: "파일", aas: "AAS", installed: "설치된 판" }

// 글자는 그대로, 그 밖(목록 · 숫자 · null · 빈 글자)은 JSON 으로. 엔진 이름은 한 글자도 바꾸지 않는다.
const val = (v: unknown): string => (typeof v === "string" && v !== "" ? v : (JSON.stringify(v) ?? String(v)))
const chosen = (v: unknown): string => (typeof v === "string" && CHOSEN[v]) || val(v)

// 입력 순서 엇갈림은 자리가 많을 수 있다 — 앞 몇 자리만 적고 나머지는 수를 말한다
const ORDER_SHOWN = 5
const orderLists = (c: Record<string, unknown>): { positions: number[]; placed: string[]; candidates: string[][] } | null => {
  const { positions, placed, candidates } = c
  if (!Array.isArray(positions) || !Array.isArray(placed) || !Array.isArray(candidates)) return null
  if (positions.length === 0 || placed.length !== positions.length || candidates.length !== positions.length) return null
  if (!positions.every((p) => Number.isInteger(p) && p >= 0) || !placed.every((n) => typeof n === "string")) return null
  if (!candidates.every((x) => Array.isArray(x) && x.every((n) => typeof n === "string"))) return null
  return { positions, placed, candidates }
}

const SHAPES: readonly Shape[] = [
  // file_extension · ai_framework (match.py)
  {
    keys: ["aas", "file", "chosen"],
    text: (c) => `AAS 신고값과 파일 실측이 다르다 — AAS: ${val(c.aas)} · 파일: ${val(c.file)} · 채택: ${chosen(c.chosen)}.`,
  },
  // ai_framework 를 사람이 고쳤는데 고친 값도 파일과 다름 (match.py) — AAS 에 도구가 없었으면 aas 는 null
  {
    keys: ["aas", "file", "override", "chosen"],
    text: (c) =>
      `직접 고친 값과 파일 실측이 다르다 — AAS: ${c.aas === null ? "없음" : val(c.aas)} · 직접 고친 값: ${val(c.override)} · ` +
      `파일: ${val(c.file)} · 채택: ${chosen(c.chosen)}.`,
  },
  // input_order (order_gate.py) — 자리 번호는 0 부터라 화면에는 1 을 더한다
  {
    keys: ["positions", "placed", "candidates"],
    valid: (c) => orderLists(c) !== null,
    text: (c) => {
      const o = orderLists(c)!
      const lines = o.positions.slice(0, ORDER_SHOWN).map((p, i) => `${p + 1}번째 자리: 지금 ${o.placed[i]}, 맞을 수 있는 칸 ${o.candidates[i].join(", ") || "없음"}`)
      const rest = o.positions.length - lines.length
      return `모델 파일이 받는 입력 순서가 선언과 다르다 — ${lines.join(" · ")}${rest > 0 ? ` · 그 밖 ${rest}자리` : ""}.`
    },
  },
  // python_version (match.py) — registry 는 등록 화면이 준 판
  {
    keys: ["aas", "registry", "chosen"],
    text: (c) =>
      `AAS 신고값과 등록 화면 값이 다르다 — AAS: ${val(c.aas)} · 등록 화면: ${val(c.registry)} · 채택: ${chosen(c.chosen)}.`,
  },
  // <framework>_version (gates.py) — file 은 묶음에 적힌 판 목록
  {
    keys: ["file", "installed", "chosen"],
    text: (c) =>
      `파일에 적힌 판과 AI 엔진에 설치된 판이 다르다 — 파일: ${val(c.file)} · 설치: ${val(c.installed)} · 채택: ${chosen(c.chosen)}.`,
  },
  // output_target (output_match.py)
  {
    keys: ["target", "source", "answer_keys"],
    text: (c) => `타깃 이름이 모델 출력 키에 없다 — 타깃: ${val(c.target)}(출처 ${val(c.source)}) · 모델 출력 키: ${val(c.answer_keys)}.`,
  },
  // output_names (output_match.py) — undescribed 는 타깃을 알 때만 온다
  {
    keys: ["declared", "answer_keys", "absent"],
    optional: ["undescribed"],
    text: (c) =>
      `AAS 의 출력 이름과 모델 출력 키가 맞지 않다 — AAS: ${val(c.declared)} · 모델 출력 키: ${val(c.answer_keys)} · ` +
      `모델 출력에 없는 이름: ${val(c.absent)}${"undescribed" in c ? ` · AAS 에 설명이 없는 출력 키: ${val(c.undescribed)}` : ""}.`,
  },
  // output_labels (output_match.py)
  {
    keys: ["target", "labels"],
    text: (c) => `분류 답 값이 클래스 목록 밖이다 — 타깃: ${val(c.target)} · 클래스: ${val(c.labels)}.`,
  },
]

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

function fits(shape: Shape, c: Record<string, unknown>): boolean {
  const allowed = new Set([...shape.keys, ...(shape.optional ?? [])])
  return shape.keys.every((k) => k in c) && Object.keys(c).every((k) => allowed.has(k)) && (shape.valid?.(c) ?? true)
}

/** 엇갈림 한 칸의 값 → 글 한 줄. 모르는 꼴이면 엔진 원값을 그대로 싣는다. */
export function conflictText(value: unknown): string {
  if (isRecord(value)) {
    const shape = SHAPES.find((s) => fits(s, value))
    if (shape) return shape.text(value)
  }
  return `모르는 꼴 — AI 엔진 원값 그대로: ${JSON.stringify(value) ?? String(value)}`
}

/** 엔진 conflicts 사전 → 칸 이름 · 글 줄. 사전이 아니면(계약 밖) 줄을 만들지 않는다. */
export function conflictRows(conflicts: unknown): ConflictRow[] {
  if (!isRecord(conflicts)) return []
  return Object.entries(conflicts).map(([field, c]) => ({ field, text: conflictText(c) }))
}
