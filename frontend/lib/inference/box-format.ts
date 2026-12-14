// 상자 결과를 그릴 수 있는 모양으로 바꾼다. React 없음, 던지지 않는다.
// 받는 모양: {x1,y1,x2,y2} · {x,y,width,height} · [x1,y1,x2,y2]. 이름은 label 또는 class, 점수는 score 또는 confidence.

export type ParsedBox = { x1: number; y1: number; x2: number; y2: number; label: string; score: number | null }
export type ParsedBoxes =
  | { ok: true; boxes: ParsedBox[]; relative: boolean }
  | { ok: false }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)

function coords(b: unknown): [number, number, number, number] | null {
  if (Array.isArray(b)) {
    const n = b.slice(0, 4).map(num)
    return b.length >= 4 && n.every((x) => x !== null) ? (n as [number, number, number, number]) : null
  }
  if (!isRecord(b)) return null
  const xyxy = [b.x1, b.y1, b.x2, b.y2].map(num)
  if (xyxy.every((x) => x !== null)) return xyxy as [number, number, number, number]
  const xywh = [b.x, b.y, b.width, b.height].map(num)
  if (xywh.every((x) => x !== null)) {
    const [x, y, w, h] = xywh as number[]
    return [x, y, x + w, y + h]
  }
  return null
}

function nameOf(b: unknown): string {
  if (!isRecord(b)) return ""
  const v = b.label ?? b.class
  return typeof v === "string" || typeof v === "number" ? String(v) : ""
}

// 모든 좌표가 0~1 이면 상대값, 아니면 입력 이미지의 픽셀로 본다. 모르는 모양이 하나라도 있으면 ok:false.
export function parseBoxes(value: unknown): ParsedBoxes {
  if (!Array.isArray(value)) return { ok: false }
  const boxes: ParsedBox[] = []
  for (const b of value) {
    const c = coords(b)
    if (!c) return { ok: false }
    const score = isRecord(b) ? num(b.score ?? b.confidence) : null
    boxes.push({ x1: c[0], y1: c[1], x2: c[2], y2: c[3], label: nameOf(b), score })
  }
  const relative = boxes.length > 0 && boxes.every((b) => [b.x1, b.y1, b.x2, b.y2].every((n) => n >= 0 && n <= 1))
  return { ok: true, boxes, relative }
}

// 그림 좌표(입력 이미지 픽셀)로 바꾼다.
export function toPixelBoxes(p: Extract<ParsedBoxes, { ok: true }>, width: number, height: number): ParsedBox[] {
  if (!p.relative) return p.boxes
  return p.boxes.map((b) => ({ ...b, x1: b.x1 * width, x2: b.x2 * width, y1: b.y1 * height, y2: b.y2 * height }))
}

// 구간 목록: {start,end} 에 글(text)은 있을 수도 없을 수도 있다. 말소리 구간만 찾는 모델은 글이 없다. 모르는 모양이면 null.
export type Segment = { start: number; end: number; text: string }
export function parseSegments(value: unknown): Segment[] | null {
  if (!Array.isArray(value)) return null
  const out: Segment[] = []
  for (const s of value) {
    if (!isRecord(s)) return null
    const start = num(s.start)
    const end = num(s.end)
    if (start === null || end === null) return null
    if (s.text !== undefined && typeof s.text !== "string") return null
    out.push({ start, end, text: s.text ?? "" })
  }
  return out
}

// 순위 라벨: [{label, probability}, ...]. 이름은 label · name · class, 값은 probability · score · confidence. 모르는 모양이면 null.
export type RankedLabel = { label: string; probability: number | null }
export function parseRankedLabels(value: unknown): RankedLabel[] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const out: RankedLabel[] = []
  for (const item of value) {
    if (!isRecord(item)) return null
    const name = item.label ?? item.name ?? item.class
    if (typeof name !== "string" && typeof name !== "number") return null
    out.push({ label: String(name), probability: num(item.probability ?? item.score ?? item.confidence) })
  }
  return out
}

// 초 → m:ss.s. 소수 한 자리로 먼저 반올림한 뒤 나눠서 0:60.0 같은 글자가 나오지 않게 한다.
export function clockText(seconds: number): string {
  const sign = seconds < 0 ? "-" : ""
  const tenths = Math.round(Math.abs(seconds) * 10)
  const m = Math.floor(tenths / 600)
  const sec = (tenths - m * 600) / 10
  return `${sign}${m}:${sec.toFixed(1).padStart(4, "0")}`
}
