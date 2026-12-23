// ONNX 파일(.onnx)을 라이브러리 없이 읽는다 — 화면이 알아낼 것만(0343 12-23). React 없음.
// ONNX 는 protobuf 한 덩이(ModelProto)다. 읽는 것: ir_version · producer_name · producer_version · opset_import,
// graph 의 input(initializer 이름은 뺀다) · output 의 이름 · 원소 꼴 · 모양(dim_value · dim_param).
// 큰 칸(node · initializer 의 값 · raw_data)은 길이만 보고 건너뛴다. 파일을 통째로 올리지 않고 Blob.slice 로 창 하나씩 읽는다.
// 필드 번호는 onnx/onnx.proto3(onnx 1.x) 그대로다.

export type OnnxValue = {
  name: string
  /** tensor · sequence · map · optional · sparse_tensor · unknown */
  type: string
  /** 원소 꼴(float · double · int64 …). tensor 가 아니거나 모르면 null */
  elem: string | null
  /** 축마다 길이(숫자) · 이름(dim_param) · 모름(null). 모양이 적혀 있지 않으면 null */
  shape: (number | string | null)[] | null
}

export type OnnxFacts = {
  kind: "onnx"
  irVersion: number
  producer: string
  producerVersion: string
  /** 연산자 묶음(opset_import)마다 「묶음 이름 버전」 — 기본 묶음은 ai.onnx 로 적는다 */
  opsets: string[]
  inputs: OnnxValue[]
  outputs: OnnxValue[]
}

export type OnnxRead = OnnxFacts | { kind: "unreadable"; reason: string }

export const ONNX_NOT_ONNX = "ONNX 모델 파일로 읽히지 않아요. ONNX 로 내보낸 파일(.onnx)이 맞는지 확인해 주세요."
export const ONNX_TRUNCATED = "ONNX 파일이 중간에 잘린 것 같아요. 파일을 다시 내보내 올려 주세요."
export const ONNX_NO_OUTPUT = "ONNX 파일에 그래프 출력(output)이 없어요. 내보낸 파일이 맞는지 확인해 주세요."

const ELEM: Readonly<Record<number, string>> = {
  1: "float", 2: "uint8", 3: "int8", 4: "uint16", 5: "int16", 6: "int32", 7: "int64", 8: "string", 9: "bool",
  10: "float16", 11: "double", 12: "uint32", 13: "uint64", 14: "complex64", 15: "complex128", 16: "bfloat16",
}

/** 한 번에 읽는 창. 작은 필드 머리 여럿을 한 번의 slice 로 본다. */
const WINDOW = 64 * 1024
/** 이름 글이 이보다 길면 ONNX 로 보지 않는다. */
const MAX_TEXT = 64 * 1024

class Bad extends Error {
  readonly truncated: boolean
  constructor(truncated: boolean) {
    super(truncated ? "truncated" : "bad")
    this.truncated = truncated
  }
}

/** Blob 위의 창 하나. 창 밖을 물으면 그 자리부터 다시 읽는다. */
class Reader {
  private buf = new Uint8Array(0)
  private at = 0
  private readonly blob: Blob
  constructor(blob: Blob) {
    this.blob = blob
  }

  get size() {
    return this.blob.size
  }

  private async fill(pos: number, need: number): Promise<void> {
    if (pos >= this.at && pos + need <= this.at + this.buf.length) return
    const end = Math.min(this.blob.size, pos + Math.max(need, WINDOW))
    this.buf = new Uint8Array(await this.blob.slice(pos, end).arrayBuffer())
    this.at = pos
  }

  /** varint 하나 → [값, 다음 자리]. 32비트를 넘는 값도 곱셈으로 푼다(<< 는 32비트에서 깨진다). */
  async varint(pos: number): Promise<[number, number]> {
    await this.fill(pos, 10)
    let value = 0
    let scale = 1
    for (let i = 0; i < 10; i++) {
      const at = pos + i - this.at
      if (pos + i >= this.blob.size || at >= this.buf.length) throw new Bad(true)
      const b = this.buf[at]
      value += (b & 0x7f) * scale
      if ((b & 0x80) === 0) return [value, pos + i + 1]
      scale *= 128
    }
    throw new Bad(false)
  }

  async text(start: number, end: number): Promise<string> {
    if (end - start > MAX_TEXT) throw new Bad(false)
    await this.fill(start, end - start)
    return new TextDecoder().decode(this.buf.subarray(start - this.at, end - this.at))
  }
}

type Field = { no: number; wire: number; value: number; start: number; end: number }

/** [start, end) 안의 필드를 차례로 넘긴다. 길이 칸(wire 2)은 몸통 자리만 알리고 건너뛴다 — 읽을지는 on 이 정한다. */
async function walk(r: Reader, start: number, end: number, on: (f: Field) => Promise<void> | void): Promise<void> {
  let pos = start
  while (pos < end) {
    const [tag, afterTag] = await r.varint(pos)
    const no = Math.floor(tag / 8)
    const wire = tag % 8
    if (no === 0) throw new Bad(false)
    let next: number
    let field: Field | null = null
    if (wire === 0) {
      const [value, after] = await r.varint(afterTag)
      field = { no, wire, value, start: afterTag, end: after }
      next = after
    } else if (wire === 1) next = afterTag + 8
    else if (wire === 5) next = afterTag + 4
    else if (wire === 2) {
      const [length, after] = await r.varint(afterTag)
      next = after + length
      field = { no, wire, value: length, start: after, end: next }
    } else throw new Bad(false) // 3 · 4(group) · 6 · 7 은 ONNX 에 없다
    // 맨 바깥이 파일 끝을 넘으면 잘린 것, 안쪽이 바깥 칸을 넘으면 꼴이 틀린 것
    if (next > end) throw new Bad(next > r.size)
    if (field) await on(field)
    pos = next
  }
}

const expect = (f: Field, wire: number) => {
  if (f.wire !== wire) throw new Bad(false)
}

async function readShape(r: Reader, start: number, end: number): Promise<(number | string | null)[]> {
  const dims: (number | string | null)[] = []
  await walk(r, start, end, async (f) => {
    if (f.no !== 1) return
    expect(f, 2)
    let dim: number | string | null = null
    await walk(r, f.start, f.end, async (d) => {
      if (d.no === 1 && d.wire === 0) dim = Number.isSafeInteger(d.value) ? d.value : null // 음수(-1 등)는 모름
      else if (d.no === 2 && d.wire === 2) dim = (await r.text(d.start, d.end)) || null
    })
    dims.push(dim)
  })
  return dims
}

const TYPE_NAMES: Readonly<Record<number, string>> = { 1: "tensor", 4: "sequence", 5: "map", 8: "sparse_tensor", 9: "optional" }

async function readValueInfo(r: Reader, start: number, end: number): Promise<OnnxValue> {
  const value: OnnxValue = { name: "", type: "unknown", elem: null, shape: null }
  await walk(r, start, end, async (f) => {
    if (f.no === 1) {
      expect(f, 2)
      value.name = await r.text(f.start, f.end)
    } else if (f.no === 2) {
      expect(f, 2)
      await walk(r, f.start, f.end, async (t) => {
        if (!TYPE_NAMES[t.no] || t.wire !== 2) return
        value.type = TYPE_NAMES[t.no]
        if (t.no !== 1 && t.no !== 8) return
        await walk(r, t.start, t.end, async (k) => {
          if (k.no === 1 && k.wire === 0) value.elem = ELEM[k.value] ?? null
          else if (k.no === 2 && k.wire === 2) value.shape = await readShape(r, k.start, k.end)
        })
      })
    }
  })
  return value
}

/** initializer(TensorProto)의 이름(필드 8)만. 값 칸(float_data · raw_data …)은 건너뛴다. */
async function initializerName(r: Reader, start: number, end: number): Promise<string | null> {
  let name: string | null = null
  await walk(r, start, end, async (f) => {
    if (f.no === 8 && f.wire === 2) name = await r.text(f.start, f.end)
  })
  return name
}

/** ONNX 파일 → 알아낸 것. 못 읽으면 까닭 한 줄. 예외를 던지지 않는다. */
export async function readOnnx(file: Blob): Promise<OnnxRead> {
  const r = new Reader(file)
  let irVersion: number | null = null
  let producer = ""
  let producerVersion = ""
  const opsets: string[] = []
  let graph: { start: number; end: number } | null = null
  const inputs: OnnxValue[] = []
  const outputs: OnnxValue[] = []
  const initializers = new Set<string>()
  try {
    if (file.size === 0) return { kind: "unreadable", reason: ONNX_NOT_ONNX }
    await walk(r, 0, file.size, async (f) => {
      if (f.no === 1) {
        expect(f, 0)
        irVersion = f.value
      } else if (f.no === 2) {
        expect(f, 2)
        producer = await r.text(f.start, f.end)
      } else if (f.no === 3) {
        expect(f, 2)
        producerVersion = await r.text(f.start, f.end)
      } else if (f.no === 7) {
        expect(f, 2)
        graph = { start: f.start, end: f.end }
        await walk(r, f.start, f.end, async (g) => {
          if (g.no === 11 || g.no === 12) {
            expect(g, 2)
            ;(g.no === 11 ? inputs : outputs).push(await readValueInfo(r, g.start, g.end))
          } else if (g.no === 5) {
            expect(g, 2)
            const name = await initializerName(r, g.start, g.end)
            if (name) initializers.add(name)
          }
        })
      } else if (f.no === 8) {
        expect(f, 2)
        let domain = ""
        let version: number | null = null
        await walk(r, f.start, f.end, async (o) => {
          if (o.no === 1 && o.wire === 2) domain = await r.text(o.start, o.end)
          else if (o.no === 2 && o.wire === 0) version = o.value
        })
        if (version !== null && opsets.length < 8) opsets.push(`${domain || "ai.onnx"} ${version}`)
      }
    })
  } catch (e) {
    // 머리(ir_version · graph)를 보기 전에 깨졌으면 잘림이 아니라 ONNX 가 아니라고 말한다
    const truncated = e instanceof Bad && e.truncated && (irVersion !== null || graph !== null)
    return { kind: "unreadable", reason: truncated ? ONNX_TRUNCATED : ONNX_NOT_ONNX }
  }
  // 아무 바이트나 protobuf 로 우연히 읽힐 수 있다 — ONNX 라면 반드시 있는 것을 본다
  if (irVersion === null || irVersion < 1 || irVersion > 100 || graph === null) return { kind: "unreadable", reason: ONNX_NOT_ONNX }
  if (outputs.length === 0) return { kind: "unreadable", reason: ONNX_NO_OUTPUT }
  return {
    kind: "onnx",
    irVersion,
    producer,
    producerVersion: versionOf(producerVersion),
    opsets,
    // 옛 IR 은 initializer(학습된 값)도 graph.input 에 적는다 — 사람이 넣는 입력만 남긴다
    inputs: inputs.filter((v) => !initializers.has(v.name)),
    outputs,
  }
}

/**
 * producer_version 은 도구마다 꼴이 다르다(CatBoost 는 빌드 정보 여러 줄 · 만든 사람 메일까지 적는다).
 * 버전 숫자 꼴이면 그대로, 아니면 글 안의 첫 「숫자.숫자」 만, 그것도 없으면 빈 글 — 화면에 긴 글 · 사람 정보를 옮기지 않는다.
 */
export function versionOf(raw: string): string {
  const first = raw.trim().split(/\r?\n/)[0].trim()
  if (/^v?\d+(\.\d+)*[\w.+-]*$/.test(first) && first.length <= 32) return first
  return raw.match(/\bv?(\d+\.\d+(?:\.\d+)?)\b/)?.[1] ?? ""
}

/* ---- 읽은 것을 화면 · 대조 · 실행 코드가 같은 규칙으로 쓰게 ---- */

/** 모양 → 「[N, 5]」. 모르는 축은 ?, 모양이 없으면 「모양 모름」. */
export function shapeText(shape: OnnxValue["shape"]): string {
  if (!shape) return "모양 모름"
  return `[${shape.map((d) => (d === null ? "?" : String(d))).join(", ")}]`
}

/** 값 하나 → 「이름 · float · [N, 5]」. tensor 가 아니면 꼴 이름을 쓴다. */
export function valueText(v: OnnxValue): string {
  const kind = v.type === "tensor" ? (v.elem ?? "원소 꼴 모름") : v.type
  return `${v.name || "(이름 없음)"} · ${kind} · ${shapeText(v.shape)}`
}

/**
 * 입력이 어떤 꼴인가 — 실행 코드(assets/bundle/entry.py)와 같은 규칙.
 *  · stacked: 입력 하나가 2차원 [N, k] — 칸 k 개를 한 줄로 쌓아 넣는다. 칸 이름은 파일에 없다.
 *  · named: 입력 여럿 — 칸 하나씩 이름으로 넣는다. 이름이 곧 칸 이름이다.
 *  · other: 그 밖(입력 없음 · 3차원 이상 · 숫자 아닌 원소). 표 입력으로 넣을 수 없다.
 */
export type OnnxInputs =
  | { kind: "stacked"; name: string; count: number | null }
  | { kind: "named"; names: string[] }
  | { kind: "other"; why: string }

const NUMERIC = new Set(["float", "double", "int64"])

export function onnxInputs(f: OnnxFacts): OnnxInputs {
  const ins = f.inputs
  if (ins.length === 0) return { kind: "other", why: "ONNX 파일에 사람이 넣는 입력이 없어요" }
  const odd = ins.find((v) => v.type !== "tensor" || !v.elem || !NUMERIC.has(v.elem))
  if (odd) return { kind: "other", why: `입력 ${odd.name || "(이름 없음)"} 의 꼴(${odd.type === "tensor" ? (odd.elem ?? "모름") : odd.type})은 숫자 표 입력이 아니에요 — float · double · int64 만 돼요` }
  if (ins.length === 1) {
    const shape = ins[0].shape
    // 모양이 적혀 있지 않으면 실행 코드처럼 쌓아 넣는 꼴로 본다(칸 수는 모름)
    if (!shape) return { kind: "stacked", name: ins[0].name, count: null }
    if (shape.length === 2) return { kind: "stacked", name: ins[0].name, count: typeof shape[1] === "number" ? shape[1] : null }
    if (shape.length === 1) return { kind: "named", names: [ins[0].name] }
    return { kind: "other", why: `입력 ${ins[0].name} 의 모양 ${shapeText(shape)} 은 표 한 줄로 넣을 수 없어요 — 이미지 · 소리 같은 입력은 아직 안 돼요` }
  }
  const deep = ins.find((v) => v.shape && (v.shape.length > 2 || (v.shape.length === 2 && typeof v.shape[1] === "number" && v.shape[1] !== 1)))
  if (deep) return { kind: "other", why: `입력 ${deep.name} 의 모양 ${shapeText(deep.shape)} 은 칸 하나로 넣을 수 없어요 — 입력이 여럿이면 하나마다 [N, 1] 이어야 해요` }
  return { kind: "named", names: ins.map((v) => v.name) }
}

/** 실행 코드가 쓰는 출력: tensor 인 첫 출력(분류기의 라벨 · 확률 둘이면 앞의 라벨). 없으면 null. */
export const usedOutput = (f: OnnxFacts): OnnxValue | null => f.outputs.find((v) => v.type === "tensor") ?? null
