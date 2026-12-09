import { expect, test } from "vitest"

import { buildModelCards } from "@/lib/training/model-cards"

import { ancestrySegments, ancestryText, ancestryWorthShowing, nextGeneration } from "./ancestry-text"
import { toModelAt } from "./catalog-adapter"
import { modelItem } from "./catalog-fixtures"
import { parseModel } from "./catalog-parse"
import type { CatalogAncestry } from "./catalog-types"

const A = { ai_model_version_id: 7, model_name: "A" }
const B = { ai_model_version_id: 12, model_name: "B" }
const QWEN = { name: "Qwen2.5-7B", timestamp: null }
const line = (over: Partial<CatalogAncestry>): CatalogAncestry => ({
  ai_model_version_id: 31, generation: 1, parent: null, root: A, base_model: null, from_scratch: false, broken: false, ...over,
})
const root = line({ ai_model_version_id: 7, base_model: QWEN })
const b = line({ ai_model_version_id: 12, generation: 2, parent: A, base_model: QWEN })
const c = line({ generation: 3, parent: B, base_model: QWEN })

test("계보 글 갈래 표: 전체 줄(상세) · 짧은 줄(카드)", () => {
  const rows: [CatalogAncestry, string, string][] = [
    [root, "바탕 모델 Qwen2.5-7B · 처음 등록한 모델 · 1대째", "바탕 모델 Qwen2.5-7B · 처음 등록한 모델 · 1대째"],
    [line({}), "바탕 모델 적힌 것 없음 · 처음 등록한 모델 · 1대째", "처음 등록한 모델 · 1대째"],
    [line({ from_scratch: true }), "바탕 모델 없음 — 처음부터 학습 · 1대째", "바탕 모델 없음 — 처음부터 학습 · 1대째"],
    // 「없음」 뿌리의 자손: 바탕은 뿌리 모델 · 「맨 처음」 은 되풀이하지 않는다
    [line({ generation: 3, parent: B, root_from_scratch: true }), "바탕 모델 A (버전 7 · 처음부터 학습) · 바로 위 B (버전 12) · 3대째", "바탕 모델 A (처음부터 학습) · 바로 위 B · 3대째"],
    [c, "바탕 모델 Qwen2.5-7B · 바로 위 B (버전 12) · 3대째 · 맨 처음 A (버전 7)", "바탕 모델 Qwen2.5-7B · 바로 위 B · 3대째"],
    [line({ generation: 2, parent: { ai_model_version_id: 12, model_name: null }, root: { ai_model_version_id: 12, model_name: null } }),
      "바탕 모델 적힌 것 없음 · 바로 위 지워진 모델 (버전 12) · 2대째", "바로 위 지워진 모델 · 2대째"],
    [line({ generation: 2, parent: A, broken: true }), "바탕 모델 적힌 것 없음 · 바로 위 A (버전 7) · 2대째 이상(위 기록 끊김)", "바로 위 A · 2대째 이상(위 기록 끊김)"],
    [line({ broken: true }), "바탕 모델 적힌 것 없음 · 학습에서 나온 모델 · 1대째 이상(위 기록 끊김)", "학습에서 나온 모델 · 1대째 이상(위 기록 끊김)"],
  ]
  for (const [a, full, short] of rows) {
    expect(ancestryText(a)).toBe(full)
    expect(ancestryText(a, true)).toBe(short)
  }
  // 전체 줄은 바로 위 · 맨 처음 이름에 상세 링크, 지운 모델 · 짧은 줄에는 링크가 없다
  expect(ancestrySegments(c).flat().filter((p) => p.href).map((p) => p.href)).toEqual(["/models/reg-12", "/models/reg-7"])
  expect(ancestrySegments(c, true).flat().some((p) => p.href)).toBe(false)
  // 카드에는 처음 등록하고 바탕 모델도 안 적힌 모델만 줄을 두지 않는다
  expect([line({}), root, b, line({ from_scratch: true }), line({ broken: true })].map(ancestryWorthShowing)).toEqual([false, true, true, true, true])
})

test("파서 · 줄 고르기: 옛 응답은 빈 목록 · 꼴 틀린 줄은 버림 · 카드 · 상세는 자기 버전의 줄", () => {
  const raw = (ancestry?: unknown) => JSON.parse(JSON.stringify({ ...modelItem(), ancestry: undefined, ...(ancestry === undefined ? {} : { ancestry }) }))
  expect(parseModel(raw())?.ancestry).toEqual([])
  const lines = [
    { ...c, ai_model_version_id: 61, base_model: { name: "Qwen2.5-7B" } }, // timestamp 없음 → null
    { ...root, ai_model_version_id: 55, base_model: { name: "" } }, // 빈 이름 → 바탕 모델 없음
    { ai_model_version_id: 60, generation: 0, root: A }, // 세대 0 → 버림
    { ai_model_version_id: 59, generation: 2 }, // 맨 처음 없음 → 버림
    "x",
  ]
  const parsed = parseModel(raw(lines))!
  expect(parsed.ancestry).toEqual([{ ...c, ai_model_version_id: 61 }, { ...root, ai_model_version_id: 55, base_model: null }])
  expect(toModelAt(parsed, 61).ancestry?.generation).toBe(3)
  expect(toModelAt(parsed, 55).ancestry?.generation).toBe(1)
  expect(toModelAt(parsed, 58).ancestry).toBeUndefined()
  // 학습 1단계 카드는 학습에 쓸 버전(등록 행)의 줄 — 대표 버전(첫 버전 55)이 아니라
  const pair = { aas_composition_id: 49, aas_identifier: null, aas_version_label: null }
  expect(buildModelCards([{ ...parsed, pair }], [{ composition: 49, versionId: 61 }])[0].ancestry?.ai_model_version_id).toBe(61)
  expect(buildModelCards([{ ...parsed, pair }], [])[0].ancestry?.ai_model_version_id).toBe(55)
})

test("학습 7단계: 출발 버전의 계보 + 1 은 등록한 뒤 새 버전의 계보와 같은 바탕 모델 · 세대", () => {
  expect(nextGeneration(b)).toEqual({ baseModel: "Qwen2.5-7B", generation: "3대째" })
  expect(nextGeneration(b).generation).toBe(ancestryText(c).split(" · ")[2])
  expect(nextGeneration(line({ from_scratch: true }))).toEqual({ baseModel: "A (버전 7 · 처음부터 학습)", generation: "2대째" })
  expect(nextGeneration(line({ generation: 2, parent: A, root_from_scratch: true }))).toEqual({ baseModel: "A (버전 7 · 처음부터 학습)", generation: "3대째" })
  expect(nextGeneration(line({ generation: 2, parent: A, broken: true })).generation).toBe("3대째 이상(위 기록 끊김)")
})
