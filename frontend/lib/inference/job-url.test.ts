import { expect, test } from "vitest"

import { readJobParams, writeJobParams } from "./job-url"

test("주소의 job · done 을 읽고 쓴다. done 은 job 이 있을 때만 뜻이 있다", () => {
  expect(readJobParams("?job=12&done=9")).toEqual({ jobId: 12, doneResultId: 9 })
  expect(readJobParams("?job=12")).toEqual({ jobId: 12, doneResultId: null })
  expect(readJobParams("?done=9")).toEqual({ jobId: null, doneResultId: null })
  expect(readJobParams("?job=x&done=-1")).toEqual({ jobId: null, doneResultId: null })
  expect(readJobParams("?job=12&done=abc")).toEqual({ jobId: 12, doneResultId: null })

  const url = new URL("http://x/models/1/deploy?tab=a")
  writeJobParams(url, 12, 9)
  expect(url.search).toBe("?tab=a&job=12&done=9")
  writeJobParams(url, 13, null)
  expect(url.search).toBe("?tab=a&job=13")
  writeJobParams(url, 13, 4)
  writeJobParams(url, null, null)
  expect(url.search).toBe("?tab=a")
})
