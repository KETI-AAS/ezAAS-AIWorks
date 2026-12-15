import { expect, test } from "vitest"

import { appendOutput, chunksOf, EMPTY_OUTPUT, lineText, omitText, type OutputLine } from "@/lib/training/output-lines"

const line = (seq: number, text = `줄 ${seq}`, origin = "container"): OutputLine => ({ seq, at: "2026-12-04T01:00:00Z", attempt: 1, origin, text })
const batch = (seqs: number[], truncated = false, dropped = 0) => ({ lines: seqs.map((s) => line(s)), truncated, dropped_lines: dropped })
const seqs = (s: { lines: OutputLine[] }) => s.lines.map((l) => l.seq)

test("이어 읽으면 순서대로 붙고, 다시 온 순번은 두 번 넣지 않는다", () => {
  const a = appendOutput(EMPTY_OUTPUT, batch([1, 2, 3]))
  const b = appendOutput(a, batch([2, 3, 4, 7]))
  expect(seqs(b)).toEqual([1, 2, 3, 4, 7])
  expect(b.lastSeq).toBe(7)
})

test("새 줄이 없고 생략 상태도 같으면 같은 값을 돌려준다(다시 그리지 않음)", () => {
  const a = appendOutput(EMPTY_OUTPUT, batch([1, 2]))
  expect(appendOutput(a, batch([1, 2]))).toBe(a)
  expect(appendOutput(a, batch([], true, 5))).toMatchObject({ truncated: true, dropped: 5, lastSeq: 2 })
})

test("생략 줄의 글은 지금 생략 수로 만들고, 컨테이너가 같은 글을 찍은 줄은 그대로 둔다", () => {
  const marker = line(3, "── 출력이 상한을 넘어 가운데를 생략한다 ──", "engine")
  expect(lineText(marker, 120)).toBe("가운데 120줄 생략")
  expect(lineText(line(3, "── 가운데 7 줄 생략 ──", "engine"), 12)).toBe("가운데 12줄 생략")
  expect(lineText(line(3, "── 가운데 7 줄 생략 ──"), 12)).toBe("── 가운데 7 줄 생략 ──")
  expect(lineText(line(1, "── 시도 2 시작 ──", "engine"), 12)).toBe("── 시도 2 시작 ──")
  expect(omitText(0)).toBe("출력이 많아 가운데를 생략합니다")
})

test("생략이 생기면 생략 줄 뒤는 정한 수만 남기고 앞 줄과 생략 줄은 지킨다", () => {
  const head = appendOutput(EMPTY_OUTPUT, batch([1, 2]), 3, 1)
  const next = appendOutput(head, { lines: [line(3, "── 가운데 2 줄 생략 ──", "engine"), line(4), line(5), line(6), line(7), line(8)], truncated: true, dropped_lines: 2 }, 3, 1)
  expect(seqs(next)).toEqual([1, 2, 3, 6, 7, 8])
  expect(next.lastSeq).toBe(8)
  // 덜어 낼 때는 묶음 크기의 배수만(넘친 2줄 · 크기 4 → 아직 덜지 않는다)
  expect(seqs(appendOutput(head, { lines: [line(3, "── 가운데 2 줄 생략 ──", "engine"), line(4), line(5), line(6), line(7), line(8)], truncated: true, dropped_lines: 2 }, 3, 4))).toHaveLength(8)
})

test("묶음 자르기는 순서를 지키고 마지막 묶음만 짧다", () => {
  expect(chunksOf([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  expect(chunksOf([], 2)).toEqual([])
})

test("scope 는 마지막으로 받은 값을 남기고, scope 없는 쪽(학습)은 지우지 않는다", () => {
  expect(EMPTY_OUTPUT.scope).toBeNull()
  const a = appendOutput(EMPTY_OUTPUT, { ...batch([1, 2]), scope: "request_tagged" })
  expect(a.scope).toBe("request_tagged")
  // 같은 줄 · 같은 scope 면 같은 값(다시 그리지 않음), 줄 없이 scope 만 바뀌어도 반영한다.
  expect(appendOutput(a, { ...batch([1, 2]), scope: "request_tagged" })).toBe(a)
  expect(appendOutput(a, batch([3])).scope).toBe("request_tagged")
  expect(appendOutput(a, { ...batch([]), scope: "all" }).scope).toBe("all")
})
