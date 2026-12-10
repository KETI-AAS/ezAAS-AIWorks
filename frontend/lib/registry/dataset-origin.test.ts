// 0297: 데이터셋 줄의 출처(origin) — 응답 읽기 → 화면 Dataset.origin → 글. 시험 자료의 이름은 지어낸 것.
import { describe, expect, it } from "vitest"

import { toAssetPairs, toDataset } from "./catalog-adapter"
import { parseDataset, parseModel, parsePairLine } from "./catalog-parse"
import { DELETED_MODEL, ORIGIN_LABEL, originDetailText, originLineText, originSentence, trainRunsText } from "./dataset-origin"
import type { DatasetOrigin } from "@/lib/registry-data"

const raw = (extra: Record<string, unknown> = {}) => ({ ai_dataset_id: 7, name: "지어낸 데이터셋", version_count: 1, pair_count: 1, ...extra })
const run = (id: number, name: string | null, version = id + 10) => ({ train_run_id: id, ai_model_id: id + 100, model_name: name, ai_model_version_id: version })
const trained = (runs: { runId: number; modelEntryId: string | null; modelName: string | null }[]): DatasetOrigin => ({ kind: "trained", runs, sourceDatasetId: null })

describe("출처 칸 읽기", () => {
  it("학습 데이터는 학습 번호 · 모델 바로가기(reg-판) · 원본 바로가기(regd-)로, 올린 데이터는 kind 하나로 옮긴다", () => {
    const d = toDataset(parseDataset(raw({ origin: { kind: "trained", runs: [run(3, " 지어낸 학습 모델 ")], source_dataset_id: 4 } }))!)
    expect(d.origin).toEqual({ kind: "trained", runs: [{ runId: 3, modelEntryId: "reg-13", modelName: "지어낸 학습 모델" }], sourceDatasetId: "regd-4" })
    expect(toDataset(parseDataset(raw({ origin: { kind: "uploaded" } }))!).origin).toEqual({ kind: "uploaded" })
  })
  it("옛 응답(칸 없음) · 모르는 kind · 학습 조각이 없거나 번호가 없으면 줄은 남고 origin 칸은 없다", () => {
    for (const extra of [{}, { origin: null }, { origin: { kind: "merged" } }, { origin: { kind: "trained", runs: [] } }, { origin: { kind: "trained", runs: [{ model_name: "x" }] } }]) {
      const parsed = parseDataset(raw(extra))
      expect(parsed).not.toBeNull()
      expect("origin" in toDataset(parsed!)).toBe(false)
    }
  })
  it("쌍 카드의 데이터셋도 같은 출처를 싣는다(데이터셋 목록에서 · 새 요청 없음)", () => {
    const ds = parseDataset(raw({ origin: { kind: "trained", runs: [run(5, "지어낸 학습 모델")], source_dataset_id: null } }))!
    const line = parsePairLine({ aas_composition_id: 1, ai_model_id: 105, model_name: "지어낸 학습 모델", ai_dataset_id: 7, dataset_name: "지어낸 데이터셋" })!
    const model = parseModel({ ai_model_id: 105, first_version_id: 15, name: "지어낸 학습 모델", version_count: 1 })!
    const pairs = toAssetPairs([line], [model], [ds])
    expect(pairs[0]?.dataset.origin).toEqual({ kind: "trained", runs: [{ runId: 5, modelEntryId: "reg-15", modelName: "지어낸 학습 모델" }], sourceDatasetId: null })
  })
})

describe("출처 글", () => {
  it("배지 글은 한글 + 영어 병기이고 서비스 낱말(uploaded · trained)만 홀로 나가지 않는다", () => {
    expect(ORIGIN_LABEL).toEqual({ uploaded: "올린 데이터 (Uploaded)", trained: "학습 데이터 (Trained)" })
    expect(originLineText({ kind: "uploaded" })).toBe("올린 데이터 (Uploaded)")
    for (const text of [originLineText({ kind: "uploaded" }), originLineText(trained([{ runId: 3, modelEntryId: "reg-13", modelName: "m" }]))])
      expect(text).not.toMatch(/\b(uploaded|trained)\b/)
  })
  it("학습 하나면 「학습 N · 모델 이름」, 지운 모델이면 「지운 모델」", () => {
    expect(originDetailText(trained([{ runId: 3, modelEntryId: "reg-13", modelName: "지어낸 학습 모델" }]))).toBe("학습 3 · 지어낸 학습 모델")
    expect(originDetailText(trained([{ runId: 3, modelEntryId: "reg-13", modelName: null }]))).toBe(`학습 3 · ${DELETED_MODEL}`)
    expect(originLineText(trained([{ runId: 3, modelEntryId: "reg-13", modelName: "m" }]))).toBe("학습 데이터 (Trained) · 학습 3 · m")
    expect(originDetailText({ kind: "uploaded" })).toBeNull()
  })
  it("학습이 여럿이면 번호를 늘어놓고 모델 수를 세며, 넷부터는 「외 n」", () => {
    const two = trained([{ runId: 3, modelEntryId: "reg-13", modelName: "a" }, { runId: 4, modelEntryId: "reg-14", modelName: "b" }])
    expect(originDetailText(two)).toBe("학습 3 · 4 · 모델 2개")
    expect(trainRunsText([3, 4, 5, 6, 7].map((runId) => ({ runId })))).toBe("학습 3 · 4 · 5 외 2")
  })
  it("상세 설명 한 줄은 우리말", () => {
    expect(originSentence({ kind: "uploaded" })).toBe("사람이 등록하며 올린 데이터입니다.")
    expect(originSentence(trained([{ runId: 3, modelEntryId: null, modelName: null }]))).toContain("학습 3 결과를 등록하며 생긴 데이터입니다.")
  })
})
