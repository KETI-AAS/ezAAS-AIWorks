import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

// 셸이 위 가로 메뉴로 바뀐 뒤(0142) · 메뉴가 넷 + 관리로 묶인 뒤(0143)에도 메뉴 항목 · 주소 · 이름 · 머리띠 칸(종 · 테마 · 로그인)이 그대로인지 정적으로 본다.
vi.mock("next/navigation", () => ({ usePathname: () => "/models/reg-1" }))
vi.mock("@/components/auth/header-auth", () => ({ HeaderAuth: () => createElement("span", { "data-stub": "header-auth" }) }))
vi.mock("@/components/jobs/activity-chip", () => ({ ActivityChip: () => createElement("span", { "data-stub": "activity-chip" }) }))
vi.mock("@/components/jobs/job-notification-bell", () => ({ JobNotificationBell: () => createElement("span", { "data-stub": "job-bell" }) }))
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => createElement("span", { "data-stub": "theme-toggle" }) }))

import { AppShell } from "@/components/app-shell"

const html = renderToStaticMarkup(createElement(AppShell, null, createElement("p", { id: "page" }, "본문")))

describe("AppShell(위 가로 메뉴)", () => {
  it("메뉴는 넷(홈 · AI 찾아보기 · 자산 등록 · 내 데이터로 학습)이 주 메뉴에, 「관리」 가 오른쪽에 있고 주소는 그대로다", () => {
    const items: [string, string][] = [
      ["홈", "/"],
      ["AI 찾아보기", "/models"],
      ["자산 등록", "/register"],
      ["내 데이터로 학습", "/training"],
    ]
    const navStart = html.indexOf('aria-label="주 메뉴"')
    const navEnd = html.indexOf("</nav>", navStart)
    const nav = html.slice(navStart, navEnd)
    expect(nav.match(/<a /g), "주 메뉴 링크 수").toHaveLength(4)
    let at = 0
    for (const [label, href] of items) {
      const i = nav.indexOf(`href="${href}"`, at)
      expect(i, `${label} → ${href}`).toBeGreaterThan(-1)
      expect(nav.slice(i, i + 400), label).toContain(label)
      at = i
    }
    // 관리는 주 메뉴 밖 오른쪽 묶음(종 · 테마 · 로그인 앞)에 있다
    const right = html.slice(navEnd)
    expect(right).toContain('href="/admin"')
    expect(right.indexOf('href="/admin"')).toBeLessThan(right.indexOf('data-stub="job-bell"'))
    // 옛 이름은 메뉴에 없다
    for (const gone of ["AI Asset Pairs", "AI Dataset", "AI Model", "AI Training"]) expect(html, gone).not.toContain(`>${gone}<`)
  })

  it("지금 있는 곳(/models/…)만 aria-current 이고(AI 찾아보기), 사이드바(aside)는 없다", () => {
    expect(html.match(/aria-current="page"/g)).toHaveLength(1)
    expect(html).toMatch(/href="\/models"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/models"/)
    expect(html).not.toContain("<aside")
  })

  it("이름은 ezAAS Works 그대로이고, 종 · 테마 · 머리 로그인을 머리띠에 다시 꽂았다", () => {
    expect(html).toContain("ezAAS Works")
    for (const stub of ["job-bell", "theme-toggle", "header-auth"]) expect(html, stub).toContain(`data-stub="${stub}"`)
    expect(html.indexOf("<header")).toBeLessThan(html.indexOf('id="page"'))
    // 상태 칩(진행 중인 일이 있을 때만 보이는 칸)은 종 왼쪽에 있다
    expect(html.indexOf('data-stub="activity-chip"')).toBeGreaterThan(-1)
    expect(html.indexOf('data-stub="activity-chip"')).toBeLessThan(html.indexOf('data-stub="job-bell"'))
  })
})
