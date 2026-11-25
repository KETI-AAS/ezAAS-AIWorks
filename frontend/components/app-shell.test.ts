import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

// 셸이 위 가로 메뉴로 바뀐 뒤(0142)에도 메뉴 항목 · 주소 · 이름 · 머리띠 칸(종 · 테마 · 로그인)이 그대로인지 정적으로 본다.
vi.mock("next/navigation", () => ({ usePathname: () => "/models/reg-1" }))
vi.mock("@/components/auth/header-auth", () => ({ HeaderAuth: () => createElement("span", { "data-stub": "header-auth" }) }))
vi.mock("@/components/jobs/job-notification-bell", () => ({ JobNotificationBell: () => createElement("span", { "data-stub": "job-bell" }) }))
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => createElement("span", { "data-stub": "theme-toggle" }) }))

import { AppShell } from "@/components/app-shell"

const html = renderToStaticMarkup(createElement(AppShell, null, createElement("p", { id: "page" }, "본문")))

describe("AppShell(위 가로 메뉴)", () => {
  it("메뉴 항목 일곱과 주소가 사이드바 때와 같다", () => {
    const items: [string, string][] = [
      ["Home", "/"],
      ["AI Asset Pairs", "/pairs"],
      ["AI Dataset", "/datasets"],
      ["AI Model", "/models"],
      ["AI Training", "/training"],
      ["AI 자산 등록", "/register"],
      ["Admin", "/admin"],
    ]
    const nav = html.slice(html.indexOf('aria-label="주 메뉴"'))
    let at = 0
    for (const [label, href] of items) {
      const i = nav.indexOf(`href="${href}"`, at)
      expect(i, `${label} → ${href}`).toBeGreaterThan(-1)
      expect(nav.slice(i, i + 400), label).toContain(label)
      at = i
    }
  })

  it("지금 있는 곳(/models/…)만 aria-current 이고, 사이드바(aside)는 없다", () => {
    expect(html.match(/aria-current="page"/g)).toHaveLength(1)
    expect(html).toMatch(/href="\/models"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/models"/)
    expect(html).not.toContain("<aside")
  })

  it("이름은 ezAAS Works 그대로이고, 종 · 테마 · 머리 로그인을 머리띠에 다시 꽂았다", () => {
    expect(html).toContain("ezAAS Works")
    for (const stub of ["job-bell", "theme-toggle", "header-auth"]) expect(html, stub).toContain(`data-stub="${stub}"`)
    expect(html.indexOf("<header")).toBeLessThan(html.indexOf('id="page"'))
  })
})
