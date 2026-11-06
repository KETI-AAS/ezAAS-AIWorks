import { expect, test, vi } from "vitest"

import { sendOnce, type SendDeps } from "./send"

const wait = { kind: "wait", retryAfterSeconds: 5, code: "inference.model_waking", message: "깨우는 중" } as const

test("파일 실행의 503 뒤 다시 보내기: 같은 저장 객체 번호 · 같은 키로 predict-file 만 부르고 줄 경로는 쓰지 않는다", async () => {
  const deps: SendDeps = {
    predict: vi.fn(async () => wait),
    predictFile: vi.fn(async () => wait),
  }
  const args = { versionId: 3, compositionId: 4, storageObjectId: 88, rows: [{ f: "a.csv" }], key: "k-1" }
  await sendOnce(deps, args)
  await sendOnce(deps, args) // 503 뒤 재시도
  expect(deps.predictFile).toHaveBeenCalledTimes(2)
  expect(deps.predictFile).toHaveBeenNthCalledWith(1, 3, 4, 88, "k-1")
  expect(deps.predictFile).toHaveBeenNthCalledWith(2, 3, 4, 88, "k-1")
  expect(deps.predict).not.toHaveBeenCalled()

  await sendOnce(deps, { ...args, storageObjectId: null })
  expect(deps.predict).toHaveBeenCalledWith(3, 4, [{ f: "a.csv" }], "k-1")
  expect(deps.predictFile).toHaveBeenCalledTimes(2)
})
