// 0305: 데이터셋 · 짝 · AAS 수정 탭 제목이 0294 꼴(「… 찾을 수 없음 (Not Found) · 끝말」)이고 영어 「Not Found」 홀로 남지 않는다. 시험 자료는 지어낸 것.
import { describe, expect, it } from "vitest"

import { aasEditTitle, catalogEntryTitle, entryReadOf, sampleEntryTitle } from "./entry-title"

const ok = <T,>(data: T) => ({ kind: "ok" as const, data })

describe("등록된 줄 탭 제목", () => {
  it("살아 있음은 이름 · 끝말", () => {
    expect(catalogEntryTitle("regd-7", "Dataset", entryReadOf(ok({ n: "지어낸 제목" }), (d) => d.n))).toBe("지어낸 제목 · Dataset")
  })
  it("없음(404)은 번호 · 찾을 수 없음 (Not Found) · 끝말", () => {
    expect(catalogEntryTitle("regd-999", "Dataset", entryReadOf({ kind: "not_found" }, () => ""))).toBe("regd-999 · 찾을 수 없음 (Not Found) · Dataset")
    expect(catalogEntryTitle("regp-999", "AI Asset Pair", entryReadOf({ kind: "not_found" }, () => ""))).toBe(
      "regp-999 · 찾을 수 없음 (Not Found) · AI Asset Pair",
    )
  })
  it("연결 실패 · 서비스 오류는 읽기 실패 — 번호 · 끝말(없다고 말하지 않는다)", () => {
    for (const r of [{ kind: "unreachable" as const }, { kind: "error" as const, code: "x", message: "y" }]) {
      expect(catalogEntryTitle("regp-3", "AI Asset Pair", entryReadOf(r, () => ""))).toBe("regp-3 · AI Asset Pair")
    }
  })
})

describe("견본 줄 · AAS 수정 탭 제목", () => {
  it("견본이 없으면 찾을 수 없음 (Not Found) · 끝말", () => {
    expect(sampleEntryTitle(null, "Dataset")).toBe("찾을 수 없음 (Not Found) · Dataset")
    expect(sampleEntryTitle("지어낸 견본", "AI Asset Pair")).toBe("지어낸 견본 · AI Asset Pair")
  })
  it("AAS 수정: 이름이 있으면 이름 · AAS 모델 수정, 없으면(연결된 화면 포함) 찾을 수 없음", () => {
    expect(aasEditTitle("지어낸 모델")).toBe("지어낸 모델 · AAS 모델 수정")
    expect(aasEditTitle(undefined)).toBe("찾을 수 없음 (Not Found) · AAS 모델 수정")
    for (const t of [aasEditTitle(undefined), sampleEntryTitle(null, "Dataset")]) expect(t).not.toMatch(/^(Model|Dataset|Asset Pair) Not Found$/)
  })
  it("데이터셋 AAS 수정은 「AAS 데이터셋 수정」(ee) · 찾을 수 없음 꼴은 같다", () => {
    expect(aasEditTitle("지어낸 데이터셋", "dataset")).toBe("지어낸 데이터셋 · AAS 데이터셋 수정")
    expect(aasEditTitle(undefined, "dataset")).toBe("찾을 수 없음 (Not Found) · AAS 데이터셋 수정")
  })
})
