import { expect, it, vi } from "vitest"

import { readResultAll, readResultHead, ResultFileError } from "./result-file"

// 글을 size 바이트씩 잘라 흘리는 스트림. 한글(3바이트)이 덩어리 경계에서 잘린다. cancel 이 불렸는지 본다.
function streamOf(text: string, size: number, cancel = vi.fn()) {
  const bytes = new TextEncoder().encode(text)
  let at = 0
  return {
    cancel,
    stream: new ReadableStream<Uint8Array>({
      pull(c) {
        if (at >= bytes.length) return c.close()
        c.enqueue(bytes.slice(at, at + size))
        at += size
      },
      cancel,
    }),
  }
}

const caught = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e
  }
  throw new Error("오류가 나야 한다")
}

const SAMPLE: unknown[] = [
  { 이름: "고장,]}\"\\", 값: [1, [2, { a: "]" }]], x: 0.1234567890123 },
  7,
  "문자열 ],{",
  [1, 2, [3]],
  null,
  { 라벨: "한글 가나다", 열: {} },
]
const SAMPLE_TEXT = ` \n[ ${SAMPLE.map((r) => JSON.stringify(r)).join(" ,\n")} ]\n `

it("덩어리를 1 · 2 · 3 · 7 · 64 바이트로 잘라 흘려도 전부 같고, 앞 둘만 읽으면 스트림을 끊는다", async () => {
  expect(SAMPLE.length).toBeGreaterThan(0)
  for (const size of [1, 2, 3, 7, 64, 100000]) {
    expect(await readResultAll(streamOf(SAMPLE_TEXT, size).stream)).toEqual(SAMPLE)
    expect(await readResultAll(streamOf(SAMPLE_TEXT, size).stream, SAMPLE.length)).toEqual(SAMPLE)
  }
  expect(await readResultAll(streamOf("[]", 1).stream, 0)).toEqual([])
  const s = streamOf(SAMPLE_TEXT, 5)
  const head = await readResultHead(s.stream, 2)
  expect(head.rows).toEqual(SAMPLE.slice(0, 2))
  expect(s.cancel).toHaveBeenCalledTimes(1)
})

it("끊긴 배열 · 배열 아님 · 뒤 군더더기 · 원소 오류 · 빈 원소는 format 오류다", async () => {
  const bad = ["[1,2", "{\"a\":1}", "[1,2] x", "[1,2][3]", "[1,{\"a\":}]", "[1,,2]", "[1,]", "", "[1}", "[\"abc"]
  for (const text of bad) {
    for (const size of [1, 4]) {
      const e = await caught(readResultAll(streamOf(text, size).stream))
      expect(e, text).toBeInstanceOf(ResultFileError)
      expect((e as ResultFileError).kind, text).toBe("format")
    }
  }
  expect(await caught(readResultHead(streamOf("[1,2", 2).stream, 5))).toBeInstanceOf(ResultFileError)
})

it("개수가 기대와 다르면 count 오류에 받은 수 · 기대 수가 담긴다", async () => {
  expect(SAMPLE.length).toBe(6)
  const e = (await caught(readResultAll(streamOf(SAMPLE_TEXT, 3).stream, 9))) as ResultFileError
  expect(e).toBeInstanceOf(ResultFileError)
  expect([e.kind, e.received, e.expected]).toEqual(["count", 6, 9])
})
