import { expect, test, vi } from "vitest"

import { registeredVersionsFromBody, UNKNOWN_REGISTERED, type RegisteredVersions } from "@/lib/registry/registered-versions"

import { createRegisteredReader } from "./registered-reader"

const list = (...v: number[]): RegisteredVersions => registeredVersionsFromBody({ items: v.map((n) => ({ ai_model_version_id: n })) }, 200)

test("여러 번호를 한 번의 읽기로 묻고, 모두 있으면 다시 읽지 않는다", async () => {
  const fetchList = vi.fn(async () => list(3, 4, 5))
  const r = createRegisteredReader(fetchList, () => 0)
  await r.ensure([3, 4, 5])
  expect(fetchList).toHaveBeenCalledTimes(1)
  await r.ensure([3, 5])
  await r.ensure([4])
  expect(fetchList).toHaveBeenCalledTimes(1)
})

test("동시에 물으면 읽기는 하나다", async () => {
  const fetchList = vi.fn(async () => list(3))
  const r = createRegisteredReader(fetchList, () => 0)
  await Promise.all([r.ensure([3, 9]), r.ensure([9]), r.ensure([3])])
  expect(fetchList).toHaveBeenCalledTimes(1)
})

test("번호가 없으면 읽지 않는다", async () => {
  const fetchList = vi.fn(async () => list(3))
  const r = createRegisteredReader(fetchList, () => 0)
  expect(await r.ensure([])).toBe(UNKNOWN_REGISTERED)
  expect(fetchList).not.toHaveBeenCalled()
})

test("목록에 없는 번호는 간격이 지난 뒤에만 다시 읽는다(막 등록했을 수 있다)", async () => {
  let t = 0
  const fetchList = vi.fn(async () => list(3))
  const r = createRegisteredReader(fetchList, () => t, 10_000)
  await r.ensure([3, 9])
  t = 5_000
  await r.ensure([3, 9])
  expect(fetchList).toHaveBeenCalledTimes(1)
  t = 10_000
  fetchList.mockResolvedValueOnce(list(3, 9))
  const after = await r.ensure([3, 9])
  expect(fetchList).toHaveBeenCalledTimes(2)
  expect(after).toMatchObject({ kind: "known" })
  expect(r.peek()).toBe(after)
})

test("읽지 못해도 읽은 적 있는 목록을 버리지 않고, 읽은 적 없으면 unknown", async () => {
  let t = 0
  const fetchList = vi.fn<() => Promise<RegisteredVersions>>(async () => UNKNOWN_REGISTERED)
  const r = createRegisteredReader(fetchList, () => t, 10_000)
  expect(await r.ensure([3])).toBe(UNKNOWN_REGISTERED)
  t = 10_000
  fetchList.mockResolvedValueOnce(list(3))
  const good = await r.ensure([3, 9])
  t = 20_000
  fetchList.mockResolvedValueOnce(UNKNOWN_REGISTERED)
  expect(await r.ensure([3, 9])).toBe(good)
})
