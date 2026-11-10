import { expect, it } from "vitest"

import type { ReadyDatasetItem } from "@/lib/de/client"

import { datasetsForVersion, NO_BUILD_VERSION, NO_DATASET_FOR_VERSION } from "./dataset-filter"

// 이 시험이 못 보는 것: 엔진이 질의로 이미 거른 목록과 실제 응답 모양(끝 시험이 본다). 화면 쪽 거르기 규칙만 본다.
const row = (id: number, build?: number | null): ReadyDatasetItem => ({
  ai_ready_dataset_id: id,
  dataset_build_id: id,
  name: null,
  version: null,
  format: null,
  record_count: null,
  column_count: null,
  size_bytes: 1,
  created_at: "2026-11-10T00:00:00+00:00",
  ...(build === undefined ? {} : { build_ai_model_version_id: build }),
})

it("다른 판 줄은 빠지고, 칸 없는 줄이 있으면 막고, 다 빠지면 비었다고 한다", () => {
  const r = datasetsForVersion([row(1, 7), row(2, 8), row(3, null), row(4, 7)], 7)
  expect(r).toEqual({ kind: "list", items: [row(1, 7), row(4, 7)] })
  expect(datasetsForVersion([row(1, 7), row(2)], 7)).toEqual({ kind: "blocked", reason: NO_BUILD_VERSION })
  expect(datasetsForVersion([row(2, 8), row(3, null)], 7)).toEqual({ kind: "empty", reason: NO_DATASET_FOR_VERSION })
  expect(datasetsForVersion([], 7)).toEqual({ kind: "empty", reason: NO_DATASET_FOR_VERSION })
})
