import { describe, expect, it } from "vitest"

import { ALL_NAV, BROWSE_TABS, MAIN_NAV, MANAGE_NAV, isNavActive } from "@/components/app-nav"

// 위 메뉴의 항목 · 주소 · 「지금 있는 곳」 규칙(0143). 주소는 하나도 안 바뀐다.
const activeLabels = (pathname: string) => ALL_NAV.filter((i) => isNavActive(pathname, i)).map((i) => i.label)

describe("메뉴 항목", () => {
  it("가운데 넷과 오른쪽 관리 — 이름 · 주소", () => {
    expect(MAIN_NAV.map((i) => [i.label, i.href])).toEqual([
      ["홈", "/"],
      ["AI 찾아보기", "/models"],
      ["자산 등록", "/register"],
      ["내 데이터로 학습", "/training"],
    ])
    expect([MANAGE_NAV.label, MANAGE_NAV.href]).toEqual(["관리", "/admin"])
  })

  it("찾아보기 탭 셋의 주소는 목록 셋 그대로", () => {
    expect(BROWSE_TABS.map((t) => [t.key, t.href])).toEqual([
      ["models", "/models"],
      ["datasets", "/datasets"],
      ["pairs", "/pairs"],
    ])
  })
})

describe("지금 있는 곳 — 한 번에 하나만 켜진다", () => {
  it.each([
    ["/", "홈"],
    ["/models", "AI 찾아보기"],
    ["/datasets", "AI 찾아보기"],
    ["/pairs", "AI 찾아보기"],
    ["/models/reg-55", "AI 찾아보기"],
    ["/models/reg-55/deploy", "AI 찾아보기"],
    ["/models/reg-55/aas/edit", "AI 찾아보기"],
    ["/datasets/regd-4", "AI 찾아보기"],
    ["/pairs/regp-46", "AI 찾아보기"],
    ["/register", "자산 등록"],
    ["/register/aasx", "자산 등록"],
    ["/training", "내 데이터로 학습"],
    ["/training/start", "내 데이터로 학습"],
    ["/training/runs/7", "내 데이터로 학습"],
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
