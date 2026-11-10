import { expect, test } from "vitest"

import { NO_LIMITS } from "./checks"
import { tableFilePlan } from "./table-file"

test("표 파일 길: 작음 rows · 큼 file-job · 상한 넘음 blocked · 명세 밖 열 rows+이유 · 필수 빠짐 rows", () => {
  const limits = { ...NO_LIMITS, onlineTable: 1000, jobInput: 5000 }
  const base = { missingRequired: [], extraColumns: [], errorCount: 0, limits }
  expect(tableFilePlan({ ...base, fileBytes: 1000 })).toEqual({ route: "rows" })
  expect(tableFilePlan({ ...base, fileBytes: 3000 })).toEqual({ route: "file-job" })
  expect(tableFilePlan({ ...base, fileBytes: 5001 })).toEqual({ route: "blocked", limit: 5000 })
  const extra = tableFilePlan({ ...base, fileBytes: 3000, extraColumns: ["memo", "id"] })
  expect(extra).toMatchObject({ route: "rows", reason: expect.stringContaining("memo, id") })
  expect(tableFilePlan({ ...base, fileBytes: 3000, missingRequired: ["a"] })).toEqual({ route: "rows" })
  expect(tableFilePlan({ ...base, fileBytes: 3000, errorCount: 2 })).toEqual({ route: "rows" })
})
