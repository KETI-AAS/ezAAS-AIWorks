import { describe, expect, it } from "vitest"

import { detailTrainingLine, NOT_LINKED_REASON_TEXT, parseTrainingDataset, trainingDatasetLine } from "./training-dataset-line"
import { modelItem } from "@/lib/registry/catalog-fixtures"
import { parseModelDetail } from "@/lib/registry/catalog-parse"

const line = (v: unknown, versionId = 7) => trainingDatasetLine(parseTrainingDataset(v), versionId)

describe("training_dataset 읽기", () => {
  it.each([[null], [undefined], ["linked"], [3], [[]], [{}], [{ state: "mystery" }], [{ state: 5 }]])("%j 는 줄 없음(null)", (v) => {
    expect(parseTrainingDataset(v)).toBeNull()
    expect(line(v)).toBeNull()
  })

  it("linked 는 번호가 있으면 담고, 깨진 번호는 버린다", () => {
    expect(parseTrainingDataset({ state: "linked", legacy_dataset_id: 1, ai_ready_dataset_id: 9 })).toEqual({ state: "linked", ai_ready_dataset_id: 9 })
    expect(parseTrainingDataset({ state: "linked", ai_ready_dataset_id: "9" })).toEqual({ state: "linked" })
  })

  it("column_mismatch 는 문자열 아닌 값 · 빈 이름을 버린다. 배열이 아니면 빈 목록", () => {
    expect(parseTrainingDataset({ state: "column_mismatch", missing: ["a", 3, "", null], extra: "x" })).toEqual({ state: "column_mismatch", missing: ["a"], extra: [] })
  })

  it("not_linked 의 까닭이 문자열이 아니면 빈 낱말", () => {
    expect(parseTrainingDataset({ state: "not_linked", reason: 4 })).toEqual({ state: "not_linked", reason: "" })
  })
})

describe("학습 데이터셋 한 줄", () => {
  it("이어짐", () => {
    expect(line({ state: "linked", ai_ready_dataset_id: 1 })).toBe("학습 데이터셋으로 이어짐 — 학습 화면의 데이터셋 칸에서 이 데이터셋을 고를 수 있습니다.")
  })

  it("열 어긋남: 데이터셋에 없는 모델 열과 모델에 없는 파일 열을 이름과 함께 낸다", () => {
    expect(line({ state: "column_mismatch", missing: ["target_value"], extra: ["LOT_ID"] })).toBe(
      "데이터셋 열이 모델 입력 · 타깃과 다릅니다 — 다른 칸: target_value(데이터셋에 없음) · LOT_ID(모델에 없음). 학습 데이터셋으로 잇지 않았습니다.",
    )
    expect(line({ state: "column_mismatch", missing: [], extra: ["x"] })).toContain("x(모델에 없음)")
  })

  it("열 어긋남인데 이름이 하나도 없으면 「다른 칸」 을 쓰지 않는다", () => {
    expect(line({ state: "column_mismatch", missing: [], extra: [] })).toBe("데이터셋 열이 모델 입력 · 타깃과 다릅니다. 학습 데이터셋으로 잇지 않았습니다.")
  })

  it("긴 목록은 여덟 개까지 보이고 「외 n개」", () => {
    const missing = Array.from({ length: 12 }, (_, i) => `c${i}`)
    const got = line({ state: "column_mismatch", missing, extra: ["z1", "z2"] })!
    expect(got).toContain("c7(데이터셋에 없음)")
    expect(got).not.toContain("c8")
    expect(got).not.toContain("z1")
    expect(got).toContain("외 6개")
  })

  it("정확히 여덟 개면 「외」 가 없다", () => {
    const got = line({ state: "column_mismatch", missing: Array.from({ length: 8 }, (_, i) => `c${i}`), extra: [] })!
    expect(got).toContain("c7")
    expect(got).not.toContain("외 ")
  })

  it.each(Object.entries(NOT_LINKED_REASON_TEXT))("이어지지 않음 %s: 우리말 까닭 + 잇지 않았다는 말", (reason, part) => {
    const got = line({ state: "not_linked", reason })!
    expect(got).toBe(`${part} 학습 데이터셋으로 잇지 않았습니다.`)
    expect(got).not.toContain(reason)
    expect(got.replace("CSV", "")).not.toMatch(/[A-Za-z]/) // 파일 형식 이름 CSV 만 영어로 남는다
  })

  it("까닭 낱말을 모르면(not_wired · 새 낱말 · 프로토타입 열쇠 포함) 일반 문장, 낱말은 화면에 안 나간다", () => {
    for (const reason of ["not_wired", "decide_failed", "brand_new_reason", "", "constructor", "__proto__"]) {
      expect(line({ state: "not_linked", reason })).toBe("학습 데이터셋으로 잇지 않았습니다.")
    }
  })

  it("이어 붙이기 실패: 등록은 끝났다 + 관리자에게 모델 버전 번호", () => {
    expect(line({ state: "link_failed" }, 41)).toBe("학습 데이터셋으로 잇지 못했습니다 — 등록은 끝났습니다. 관리자에게 이 모델 버전 번호(41)를 알려 주세요.")
  })
})

describe("모델 상세의 까닭 줄(0247)", () => {
  const detail = (v: unknown, selected?: number) => detailTrainingLine(parseTrainingDataset(v), 41, selected)

  it("이어지지 않은 까닭은 등록 결과와 같은 글이고, 열 이름이 안 온 column_mismatch 는 이름 없이 말한다", () => {
    expect(detail({ state: "link_failed" }, 41)).toBe(line({ state: "link_failed" }, 41))
    expect(detail({ state: "not_linked", reason: "not_csv" })).toBe(line({ state: "not_linked", reason: "not_csv" }, 41))
    expect(detail({ state: "column_mismatch" })).toBe("데이터셋 열이 모델 입력 · 타깃과 다릅니다. 학습 데이터셋으로 잇지 않았습니다.")
  })

  it("이어졌거나 기록이 없거나 학습이 만든 뒤 버전을 보면 줄이 없다", () => {
    expect(detail({ state: "linked", ai_ready_dataset_id: 3 })).toBeNull()
    expect(detail(null)).toBeNull()
    expect(detail({ state: "link_failed" }, 42)).toBeNull()
  })
})

it("0247: 모델 상세 읽기는 training_dataset 을 읽어 주고, 옛 응답 · 모르는 꼴은 칸이 없다", () => {
  const body = { ...modelItem(), versions: [], pairs: [] }
  expect(parseModelDetail({ ...body, training_dataset: { state: "link_failed" } })?.training_dataset).toEqual({ state: "link_failed" })
  for (const odd of [{}, { training_dataset: null }, { training_dataset: { state: "from_the_future" } }]) {
    expect("training_dataset" in (parseModelDetail({ ...body, ...odd }) ?? {})).toBe(false)
  }
})
