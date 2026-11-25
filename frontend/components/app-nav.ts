// 위 메뉴의 항목 · 주소 · 「지금 있는 곳」 규칙(0143). 주소는 하나도 바뀌지 않았고, 메뉴만 넷 + 관리로 묶였다.
// 셸(app-shell.tsx)과 시험이 같은 표를 본다.

export type NavItem = {
  label: string
  /** 눌렀을 때 가는 주소 */
  href: string
  /** 이 주소들(과 그 아래 모든 주소)에 있으면 이 항목이 「지금 있는 곳」 이다 */
  within: readonly string[]
}

/** 가운데 메뉴 넷. 「AI 찾아보기」 는 목록 셋(/models · /datasets · /pairs)과 그 상세 · 추론 작업대를 한 곳으로 묶는다. */
export const MAIN_NAV: readonly NavItem[] = [
  { label: "홈", href: "/", within: [] },
  { label: "AI 찾아보기", href: "/models", within: ["/models", "/datasets", "/pairs"] },
  { label: "자산 등록", href: "/register", within: ["/register"] },
  { label: "내 데이터로 학습", href: "/training", within: ["/training"] },
]

/** 오른쪽 「관리」 */
export const MANAGE_NAV: NavItem = { label: "관리", href: "/admin", within: ["/admin"] }

/** 메뉴 다섯의 차례(가운데 넷 → 관리) */
export const ALL_NAV: readonly NavItem[] = [...MAIN_NAV, MANAGE_NAV]

/** 홈은 `/` 하나만, 나머지는 그 주소와 그 아래 주소(`/models` 는 `/modelsx` 가 아니다). */
export function isNavActive(pathname: string, item: NavItem): boolean {
  if (item.href === "/") return pathname === "/"
  return item.within.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

/** 찾아보기의 탭 셋. 탭은 그 주소로 가는 링크이고, 어느 탭이 켜졌는지는 주소가 정한다. */
export type BrowseTabKey = "models" | "datasets" | "pairs"

export const BROWSE_TABS: readonly { key: BrowseTabKey; label: string; href: string }[] = [
  { key: "models", label: "모델", href: "/models" },
  { key: "datasets", label: "데이터셋", href: "/datasets" },
  { key: "pairs", label: "짝", href: "/pairs" },
]
