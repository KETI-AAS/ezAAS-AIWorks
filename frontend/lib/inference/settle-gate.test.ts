import { expect, test } from "vitest"

import { createSettleGate } from "./settle-gate"

const defer = () => {
  let resolve!: (v: boolean) => void
  const promise = new Promise<boolean>((r) => (resolve = r))
  return { promise, resolve }
}
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

test("첫 읽기 중에 들어온 요청은 잊지 않고, 첫 읽기가 안 끝난 채 멈추면 한 번 더 돈다", async () => {
  const gates = [defer(), defer()]
  const calls: [number, boolean][] = []
  const trigger = createSettleGate((id, poll) => {
    calls.push([id, poll])
    return gates[calls.length - 1].promise
  })
  const first = trigger(7, false) // 다시 붙는 첫 읽기
  await trigger(7, true) // 그 사이 SSE end 가 온다. 바로 돌아오고 기록만 남긴다
  expect(calls).toEqual([[7, false]])
  gates[0].resolve(false) // 첫 읽기: 아직 안 끝났고 poll 이 아니라 멈춤
  await flush()
  expect(calls).toEqual([
    [7, false],
    [7, true],
  ])
  gates[1].resolve(true)
  await first
  expect(calls).toHaveLength(2)
})

test("첫 읽기가 이미 끝을 봤다면 그 사이 요청이 있어도 다시 읽지 않고, 끝난 뒤의 새 요청은 돈다", async () => {
  const gate = defer()
  let n = 0
  const trigger = createSettleGate(() => {
    n += 1
    return n === 1 ? gate.promise : Promise.resolve(true)
  })
  const first = trigger(7, false)
  await trigger(7, true)
  gate.resolve(true)
  await first
  expect(n).toBe(1)
  await trigger(7, false)
  expect(n).toBe(2)
})
