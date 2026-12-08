// 엔진 결과 파일(최상위 JSON 배열)을 흘려 받으며 원소 단위로 자른다. React · fetch · DOM 을 모른다(웹 표준 스트림 · TextDecoder 만).
// 3.6 MB · 15만 원소도 덩어리마다 새로 잇지 않고 한 번만 훑는다. 지어낸 줄은 만들지 않고, 꼴이 어긋나면 ResultFileError 로 알린다.

export const RESULT_FILE_HEAD_ROWS = 1000

export class ResultFileError extends Error {
  readonly kind: "format" | "count"
  readonly received?: number
  readonly expected?: number
  constructor(kind: "format" | "count", message: string, counts?: { received: number; expected: number }) {
    super(message)
    this.name = "ResultFileError"
    this.kind = kind
    this.received = counts?.received
    this.expected = counts?.expected
  }
}

const format = (why: string) => new ResultFileError("format", `결과 파일이 JSON 배열이 아니다: ${why}`)

const isSpace = (c: number) => c === 32 || c === 10 || c === 13 || c === 9
const QUOTE = 34
const BACKSLASH = 92
const COMMA = 44
const OPEN_BRACKET = 91
const CLOSE_BRACKET = 93
const OPEN_BRACE = 123
const CLOSE_BRACE = 125

// 글자 덩어리를 받아 끝난 원소를 내놓는다. 앞부분은 원소가 끝나는 대로 버린다.
export class ElementSplitter {
  private phase: "head" | "items" | "done" = "head"
  private parts: string[] = []
  private inElem = false
  private depth = 0
  private inStr = false
  private esc = false
  private afterComma = false

  push(chunk: string): unknown[] {
    const out: unknown[] = []
    let start = 0
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk.charCodeAt(i)
      if (this.phase === "head") {
        if (isSpace(c)) continue
        if (c !== OPEN_BRACKET) throw format("처음이 [ 가 아니다")
        this.phase = "items"
      } else if (this.phase === "done") {
        if (!isSpace(c)) throw format("끝 ] 뒤에 다른 글자가 있다")
      } else if (!this.inElem) {
        if (isSpace(c)) continue
        if (c === CLOSE_BRACKET) {
          if (this.afterComma) throw format("마지막 쉼표 뒤에 원소가 없다")
          this.phase = "done"
        } else if (c === COMMA) {
          throw format("빈 원소가 있다")
        } else {
          this.inElem = true
          start = i
          this.afterComma = false
          this.step(c)
        }
      } else if (this.step(c) === "end") {
        this.finishElement(this.parts.join("") + chunk.slice(start, i), out)
        this.parts = []
        this.inElem = false
        if (c === COMMA) this.afterComma = true
        else this.phase = "done"
      }
    }
    if (this.inElem) this.parts.push(chunk.slice(start))
    return out
  }

  // 흐름이 끝났을 때 불러 끝 ] 까지 읽었는지 본다.
  finish(): void {
    if (this.phase !== "done") throw format("끝 ] 가 없다(중간에 끊겼다)")
  }

  // 원소 안의 글자 하나를 본다. 깊이 0 의 , 또는 ] 면 "end".
  private step(c: number): "end" | "go" {
    if (this.inStr) {
      if (this.esc) this.esc = false
      else if (c === BACKSLASH) this.esc = true
      else if (c === QUOTE) this.inStr = false
      return "go"
    }
    if (c === QUOTE) this.inStr = true
    else if (c === OPEN_BRACKET || c === OPEN_BRACE) this.depth++
    else if (c === CLOSE_BRACKET || c === CLOSE_BRACE) {
      if (this.depth === 0) {
        if (c === CLOSE_BRACKET) return "end"
        throw format("짝이 맞지 않는 }")
      }
      this.depth--
    } else if (c === COMMA && this.depth === 0) return "end"
    return "go"
  }

  private finishElement(text: string, out: unknown[]): void {
    try {
      out.push(JSON.parse(text))
    } catch {
      throw format("원소 하나가 JSON 이 아니다")
    }
  }
}

// 스트림을 글자로 풀어 원소가 나올 때마다 onRows 에 준다. onRows 가 true 를 돌려 주면 더 읽지 않고 끊는다.
async function pump(stream: ReadableStream<Uint8Array>, onRows: (rows: unknown[]) => boolean): Promise<void> {
  const reader = stream.getReader()
  const decoder = new TextDecoder("utf-8")
  const splitter = new ElementSplitter()
  try {
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>
      try {
        chunk = await reader.read()
      } catch {
        throw format("받는 도중 끊겼다")
      }
      if (chunk.done) break
      if (onRows(splitter.push(decoder.decode(chunk.value, { stream: true })))) {
        await reader.cancel()
        return
      }
    }
    const rest = decoder.decode()
    if (rest) onRows(splitter.push(rest))
    splitter.finish()
  } finally {
    reader.releaseLock()
  }
}

// 앞 limit 개만 모은다. 다 모으면 나머지는 받지 않는다.
export async function readResultHead(stream: ReadableStream<Uint8Array>, limit: number): Promise<{ rows: unknown[] }> {
  const rows: unknown[] = []
  await pump(stream, (more) => {
    for (const r of more) if (rows.length < limit) rows.push(r)
    return rows.length >= limit
  })
  return { rows }
}

// 전부 모은다. expected 를 주면 개수가 같아야 한다.
export async function readResultAll(stream: ReadableStream<Uint8Array>, expected?: number): Promise<unknown[]> {
  const rows: unknown[] = []
  await pump(stream, (more) => {
    for (const r of more) rows.push(r)
    return false
  })
  if (expected !== undefined && rows.length !== expected) {
    throw new ResultFileError("count", `결과 파일의 줄 수 ${rows.length} 가 기대한 ${expected} 와 다르다.`, {
      received: rows.length,
      expected,
    })
  }
  return rows
}
