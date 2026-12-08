// 왼쪽 메뉴의 항목 · 이름 · 주소 · 「지금 있는 곳」 규칙. 순서와 주소는 v1(982659c) 화면 그대로 일곱이다.
// 메뉴 이름은 이 파일 한 곳에서만 바꾼다. 셸(app-shell.tsx)과 시험이 같은 표를 본다.
import { Boxes, Brain, Database, FilePlus2, Home, Link2, ShieldCheck, type LucideIcon } from "lucide-react"

export type NavItem = {
  label: string
  /** 눌렀을 때 가는 주소 */
  href: string
  icon: LucideIcon
  /** 이름 옆 작은 표시 */
  badge?: string
}

export const NAV: readonly NavItem[] = [
  { label: "홈", href: "/", icon: Home },
  { label: "AI 페어", href: "/pairs", icon: Link2 },
  { label: "AI 데이터셋", href: "/datasets", icon: Database },
  { label: "AI 모델", href: "/models", icon: Boxes },
  { label: "모델 학습", href: "/training", icon: Brain, badge: "신규" },
  { label: "AI 자산 등록", href: "/register", icon: FilePlus2 },
  { label: "관리", href: "/admin", icon: ShieldCheck },
]

/** 홈은 `/` 하나만, 나머지는 그 주소와 그 아래 주소(`/models` 는 `/modelsx` 가 아니다). */
export function isNavActive(pathname: string, item: NavItem): boolean {
  if (item.href === "/") return pathname === "/"
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}
