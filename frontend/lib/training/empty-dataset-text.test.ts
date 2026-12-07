import { expect, it } from "vitest"

import type { DatasetSource } from "@/components/training/train-dataset-field"

import { NO_DATASET_TEXT, registrationReasonLine, withRegistrationReason } from "./empty-dataset-text"
import { NO_DATASET_FOR_VERSION } from "./dataset-filter"

it("일반 문장은 6단계 꺼진 까닭과 목록 거르기의 글이 같다", () => {
  expect(NO_DATASET_TEXT).toBe(NO_DATASET_FOR_VERSION)
})

it("까닭을 아는 경우만 한 줄을 낸다(이어졌다고 하거나 모르면 null)", () => {
  expect(registrationReasonLine(null, 7)).toBeNull()
  expect(registrationReasonLine(undefined, 7)).toBeNull()
  expect(registrationReasonLine({ state: "linked", ai_ready_dataset_id: 1 }, 7)).toBeNull()
  expect(registrationReasonLine({ state: "link_failed" }, 7)).toContain("모델 버전 번호(7)")
})

it("비었을 때만 까닭 글을 바꾼다. 목록 · 읽는 중 · 막힘 · 실패는 그대로", () => {
  const mm = { state: "column_mismatch" as const, missing: ["A"], extra: [] }
  const got = withRegistrationReason({ kind: "empty", reason: NO_DATASET_TEXT }, mm, 7)
  expect(got).toMatchObject({ kind: "empty" })
  expect(got.kind === "empty" && got.reason).toContain("A(데이터셋에 없음)")
  expect(withRegistrationReason({ kind: "empty", reason: NO_DATASET_TEXT }, null, 7)).toEqual({ kind: "empty", reason: NO_DATASET_TEXT })
  expect(withRegistrationReason({ kind: "empty", reason: NO_DATASET_TEXT }, mm, null)).toEqual({ kind: "empty", reason: NO_DATASET_TEXT })
  const others: DatasetSource[] = [{ kind: "idle" }, { kind: "loading" }, { kind: "list", items: [] }, { kind: "blocked", reason: "x" }, { kind: "fail", message: "m", code: null }]
  for (const d of others) {
    expect(withRegistrationReason(d, mm, 7)).toBe(d)
  }
})
