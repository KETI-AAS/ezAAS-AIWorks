// 이미 만든 zip 묶음의 맨 위 meta.json 을 읽어, 앞에서 적은 AAS 답(A3 타깃 · 출력 이름 · A4 문제 유형 · 라벨)과 맞댄다(0256 감사 5). React 없음.
// 엔진은 묶음 meta.json 을 먼저 읽는다(prep/problem_type.py · 추론 출력) — 화면 값과 다르면 추론과 학습 계약이 갈라진다.
// zip 은 끝 머리글 · 중앙 목록 · meta.json 한 항목만 File.slice 로 읽는다. 압축(deflate)은 브라우저 DecompressionStream 으로 푼다.
// 못 읽으면(zip64 · 다른 압축 · 깨짐 · 너무 큼) 맞대지 않는다 — 엔진이 다시 모두 읽는다.

const EOCD_SEARCH = 22 + 0xffff
/** meta.json 은 열 이름 · 라벨 몇 개의 작은 글이다 — 이보다 크면 읽지 않는다. */
export const META_MAX_BYTES = 64 * 1024

type Entry = { name: string; method: number; compressed: number; size: number; offset: number }

async function centralEntries(file: Blob): Promise<Entry[] | null> {
  const base = Math.max(0, file.size - EOCD_SEARCH)
  const tail = new DataView(await file.slice(base).arrayBuffer())
  let at = tail.byteLength - 22
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--
  if (at < 0) return null
  const count = tail.getUint16(at + 10, true)
  const size = tail.getUint32(at + 12, true)
  if (count === 0xffff || size === 0xffffffff) return null
  const start = base + at - size
  if (start < 0) return null
  const bytes = new Uint8Array(await file.slice(start, start + size).arrayBuffer())
  const view = new DataView(bytes.buffer)
  const out: Entry[] = []
  let p = 0
  for (let i = 0; i < count; i++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) return null
    const nameLength = view.getUint16(p + 28, true)
    out.push({
      name: new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength)),
      method: view.getUint16(p + 10, true),
      compressed: view.getUint32(p + 20, true),
      size: view.getUint32(p + 24, true),
      offset: view.getUint32(p + 42, true),
    })
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true)
  }
  return out
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** 맨 위 meta.json 의 글. 없거나 못 읽으면 null. */
export async function readZipMeta(file: Blob): Promise<string | null> {
  try {
    const entry = (await centralEntries(file))?.find((e) => e.name === "meta.json")
    if (!entry || entry.size > META_MAX_BYTES || entry.compressed > META_MAX_BYTES) return null
    const head = new DataView(await file.slice(entry.offset, entry.offset + 30).arrayBuffer())
    if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) return null
    const dataAt = entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true)
    const raw = new Uint8Array(await file.slice(dataAt, dataAt + entry.compressed).arrayBuffer())
    const body = entry.method === 0 ? raw : entry.method === 8 ? await inflate(raw) : null
    return body ? new TextDecoder().decode(body) : null
  } catch {
    return null
  }
}

/** meta.json 에서 맞댈 값(엔진이 읽는 칸). */
export type ZipMeta = { problem: "classification" | "regression" | null; target: string | null; outputs: string[] | null; classes: string[] | null }

const PROBLEM: Record<string, "classification" | "regression"> = {
  regression: "regression",
  classification: "classification",
  binary_classification: "classification",
  multiclass_classification: "classification",
}

export function parseZipMeta(text: string): ZipMeta | null {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return null
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const strings = (x: unknown) => (Array.isArray(x) && x.length > 0 && x.every((s) => typeof s === "string" || typeof s === "number") ? x.map(String) : null)
  return {
    problem: typeof o.problem_type === "string" ? (PROBLEM[o.problem_type] ?? null) : null,
    target: typeof o.target === "string" && o.target.trim() ? o.target.trim() : null,
    outputs: strings(o.outputs),
    classes: strings(o.classes),
  }
}

/** 앞에서 적은 값(A3 · A4). */
export type AnsweredInference = { outputTarget: string; outputNames: string[]; problem: string; classValues: string[] }

export type ZipMetaGap = { field: "problem" | "target" | "outputs" | "classes"; meta: string; answered: string }

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x))
const listText = (xs: readonly string[]) => (xs.length ? xs.join(" · ") : "없음")

/** meta.json 이 말한 칸 중 앞 답과 다른 것. meta 가 말하지 않은 칸은 맞대지 않는다. */
export function zipMetaGaps(meta: ZipMeta, a: AnsweredInference): ZipMetaGap[] {
  const gaps: ZipMetaGap[] = []
  if (meta.problem && meta.problem !== a.problem) gaps.push({ field: "problem", meta: meta.problem, answered: a.problem || "없음" })
  if (meta.target && meta.target !== a.outputTarget.trim()) gaps.push({ field: "target", meta: meta.target, answered: a.outputTarget.trim() || "없음" })
  if (meta.outputs && !sameSet(meta.outputs, a.outputNames)) gaps.push({ field: "outputs", meta: listText(meta.outputs), answered: listText(a.outputNames) })
  if (meta.classes && (meta.problem ?? a.problem) === "classification" && !sameSet(meta.classes, a.classValues))
    gaps.push({ field: "classes", meta: listText(meta.classes), answered: listText(a.classValues) })
  return gaps
}
