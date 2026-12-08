import { describe, expect, it } from "vitest"

import { NAV, isNavActive } from "@/components/app-nav"

// 왼쪽 메뉴의 항목 · 주소 · 「지금 있는 곳」 규칙. 순서 · 주소는 v1(982659c) 일곱 그대로다.
const activeLabels = (pathname: string) => NAV.filter((i) => isNavActive(pathname, i)).map((i) => i.label)

describe("메뉴 항목", () => {
  it("일곱이 v1 순서 · 주소 그대로이고 이름은 한글", () => {
    expect(NAV.map((i) => [i.label, i.href])).toEqual([
      ["홈", "/"],
      ["AI 페어", "/pairs"],
      ["AI 데이터셋", "/datasets"],
      ["AI 모델", "/models"],
      ["모델 학습", "/training"],
      ["AI 자산 등록", "/register"],
      ["관리", "/admin"],
    ])
  })
})

describe("지금 있는 곳 — 한 번에 하나만 켜진다", () => {
  it.each([
    ["/", "홈"],
    ["/models", "AI 모델"],
    ["/datasets", "AI 데이터셋"],
    ["/pairs", "AI 페어"],
    ["/models/reg-55", "AI 모델"],
    ["/models/reg-55/deploy", "AI 모델"],
    ["/models/reg-55/aas/edit", "AI 모델"],
    ["/datasets/regd-4", "AI 데이터셋"],
    ["/pairs/regp-46", "AI 페어"],
    ["/register", "AI 자산 등록"],
    ["/register/aasx", "AI 자산 등록"],
    ["/training", "모델 학습"],
    ["/training/start", "모델 학습"],
    ["/training/runs/7", "모델 학습"],
    ["/admin", "관리"],
  ])("%s → %s", (pathname, label) => {
    expect(activeLabels(pathname)).toEqual([label])
  })

  it("이름만 닮은 주소(/modelsx · /registers)는 켜지 않는다", () => {
    expect(activeLabels("/modelsx")).toEqual([])
    expect(activeLabels("/registers")).toEqual([])
    expect(activeLabels("/administrator")).toEqual([])
  })
})
