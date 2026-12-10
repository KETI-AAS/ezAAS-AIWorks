// 0296: 서비스의 데이터셋 제목 칸(title · dataset_title)을 읽어 화면 Dataset 의 name(제목) · aasName(저장된 이름)으로. 시험 자료는 지어낸 것.
import { describe, expect, it } from "vitest"

import { registeredFromRow } from "@/lib/register/result-from-row"
import { datasetNameParts } from "./dataset-name"
import { toDataset, withPairTitle } from "./catalog-adapter"
import { parseDataset, parsePairLine } from "./catalog-parse"

const URN = "urn:example:dataset:title-test:0001"
const rawDataset = (extra: Record<string, unknown> = {}) => ({ ai_dataset_id: 7, name: URN, version_count: 1, pair_count: 1, ...extra })
const rawPair = (extra: Record<string, unknown> = {}) => ({
  aas_composition_id: 3, ai_model_id: 2, model_name: "지어낸 모델", ai_dataset_id: 7, dataset_name: URN, ...extra,
})

describe("데이터셋 제목 읽기", () => {
  it("제목이 있으면 화면 이름은 제목 · 곁의 이름은 저장된 이름(urn)", () => {
    const d = toDataset(parseDataset(rawDataset({ title: " 지어낸 제목 " }))!)
    expect([d.name, d.aasName]).toEqual(["지어낸 제목", URN])
  })
  it("옛 응답(칸 없음) · null · 공백이면 지금과 같은 이름 하나 · aasName 칸 없음", () => {
    for (const extra of [{}, { title: null }, { title: "  " }]) {
      const parsed = parseDataset(rawDataset(extra))!
      expect("title" in parsed).toBe(false)
      const d = toDataset(parsed)
      expect(d.name).toBe(URN)
      expect("aasName" in d).toBe(false)
    }
  })
  it("짝 줄은 dataset_title 을 읽고, 없으면 칸이 없다(옛 응답도 줄이 버려지지 않는다)", () => {
    expect(parsePairLine(rawPair({ dataset_title: "지어낸 제목" }))?.dataset_title).toBe("지어낸 제목")
    const old = parsePairLine(rawPair())
    expect(old).not.toBeNull()
    expect(old && "dataset_title" in old).toBe(false)
  })
  it("짝 · 모델 단위는 그 짝의 제목으로 바꾸고, 그 짝에 제목이 없으면 데이터셋 줄의 제목도 쓰지 않는다", () => {
    const parsed = parseDataset(rawDataset({ title: "가장 새 제목" }))!
    expect(toDataset(withPairTitle(parsed, "이 짝의 제목")).name).toBe("이 짝의 제목")
    const none = toDataset(withPairTitle(parsed, undefined))
    expect([none.name, none.aasName]).toEqual([URN, undefined])
    expect(parsed.title).toBe("가장 새 제목") // 입력은 고치지 않는다
  })
})

describe("주소로 다시 연 등록 결과", () => {
  const row = (title?: string) => ({
    ai_model_version_id: 5, ai_model_id: 2, name: "지어낸 모델", task_type: null, created_at: "2026-12-10T00:00:00Z",
    aas_composition_id: 3, aas_identifier: null, aas_version_label: null,
    dataset: { ai_dataset_id: 7, name: URN, product_aas_identifier: null, undecided: false, current_aid_version_id: 9, current_version: "1.0",
      ...(title ? { title } : {}) },
  })
  it("행의 제목을 결과에 싣고, 결과 화면 글은 제목 앞 · urn 곁", () => {
    const r = registeredFromRow(row("지어낸 제목"), null)
    expect(datasetNameParts(r.dataset.name, r.dataset.title)).toEqual({ main: "지어낸 제목", sub: URN })
  })
  it("옛 행(제목 없음)은 칸이 없고 이름 하나", () => {
    const r = registeredFromRow(row(), null)
    expect("title" in r.dataset).toBe(false)
    expect(datasetNameParts(r.dataset.name, r.dataset.title)).toEqual({ main: URN })
  })
})
