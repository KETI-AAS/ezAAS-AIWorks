import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

// 셸이 v1 의 왼쪽 메뉴로 돌아온 뒤에도 메뉴 항목 · 주소 · 이름 · 위 띠 칸(상태 칩 · 종 · 테마 · 로그인)이 그대로인지 정적으로 본다.
vi.mock("next/navigation", () => ({ usePathname: () => "/models/reg-1" }))
vi.mock("@/components/auth/header-auth", () => ({ HeaderAuth: () => createElement("span", { "data-stub": "header-auth" }) }))
vi.mock("@/components/jobs/activity-chip", () => ({ ActivityChip: () => createElement("span", { "data-stub": "activity-chip" }) }))
vi.mock("@/components/jobs/job-notification-bell", () => ({ JobNotificationBell: () => createElement("span", { "data-stub": "job-bell" }) }))
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => createElement("span", { "data-stub": "theme-toggle" }) }))

import { AppShell } from "@/components/app-shell"

const html = renderToStaticMarkup(createElement(AppShell, null, createElement("p", { id: "page" }, "본문")))

describe("AppShell(왼쪽 메뉴)", () => {
  it("왼쪽 메뉴 일곱이 v1 순서 · 주소로 있다", () => {
    const items: [string, string][] = [
      ["홈", "/"],
      ["AI 페어", "/pairs"],
      ["AI 데이터셋", "/datasets"],
      ["AI 모델", "/models"],
      ["모델 학습", "/training"],
      ["AI 자산 등록", "/register"],
      ["관리", "/admin"],
    ]
    expect(html).toContain("<aside")
    const navStart = html.indexOf('aria-label="주 메뉴"')
    const navEnd = html.indexOf("</nav>", navStart)
    const nav = html.slice(navStart, navEnd)
    expect(nav.match(/<a /g), "주 메뉴 링크 수").toHaveLength(7)
    let at = 0
    for (const [label, href] of items) {
      const i = nav.indexOf(`href="${href}"`, at)
      expect(i, `${label} → ${href}`).toBeGreaterThan(-1)
      expect(nav.slice(i, nav.indexOf("</a>", i)), label).toContain(`>${label}<`)
      at = i
    }
    // 옛 영어 이름 · 11-25 위 메뉴의 이름은 메뉴에 없다
    for (const gone of ["AI Asset Pairs", "AI Dataset", "AI Model", "AI Training", "Admin", "Home", "AI 찾아보기"])
      expect(html, gone).not.toContain(`>${gone}<`)
  })

  it("지금 있는 곳(/models/…)만 aria-current 이다(AI 모델)", () => {
    expect(html.match(/aria-current="page"/g)).toHaveLength(1)
    expect(html).toMatch(/href="\/models"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/models"/)
  })

  it("이름은 AAS AIWorks 이고, 상태 칩 · 종 · 테마 · 머리 로그인이 위 띠에 있다", () => {
    expect(html).toContain("AAS AIWorks")
    for (const stub of ["job-bell", "theme-toggle", "header-auth"]) expect(html, stub).toContain(`data-stub="${stub}"`)
    expect(html.indexOf("<header")).toBeLessThan(html.indexOf('id="page"'))
    // 상태 칩(진행 중인 일이 있을 때만 보이는 칸)은 종 왼쪽에 있다
    expect(html.indexOf('data-stub="activity-chip"')).toBeGreaterThan(-1)
    expect(html.indexOf('data-stub="activity-chip"')).toBeLessThan(html.indexOf('data-stub="job-bell"'))
    // 칩 · 종은 왼쪽 메뉴가 아니라 위 띠 안에 있다
    expect(html.indexOf("<header")).toBeLessThan(html.indexOf('data-stub="activity-chip"'))
  })
})
