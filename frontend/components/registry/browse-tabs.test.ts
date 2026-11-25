import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { BrowseTabKey } from "@/components/app-nav"
import { BrowseTabs } from "@/components/registry/browse-tabs"

// 「AI 찾아보기」 탭 셋(0143): 탭은 목록 주소로 가는 링크이고, 어느 주소로 들어와도 그 탭만 켜진다.
const render = (active: BrowseTabKey) => renderToStaticMarkup(createElement(BrowseTabs, { active }))

describe("BrowseTabs", () => {
  it.each([
    ["models", "/models"],
    ["datasets", "/datasets"],
    ["pairs", "/pairs"],
  ] as const)("%s 로 들어오면 %s 탭 하나만 aria-current 이다", (active, href) => {
    const html = render(active)
    expect(html.match(/aria-current="page"/g)).toHaveLength(1)
    const tag = html.match(new RegExp(`<a [^>]*data-testid="browse-tab-${active}"[^>]*>`))?.[0] ?? ""
    expect(tag).toContain(`href="${href}"`)
    expect(tag).toContain('aria-current="page"')
  })

  it("탭 셋은 모델 · 데이터셋 · 짝 차례이고 각각 목록 주소 링크다", () => {
    const html = render("models")
    const hrefs = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1])
    expect(hrefs).toEqual(["/models", "/datasets", "/pairs"])
    const labels = [...html.matchAll(/data-testid="browse-tab-[a-z]+"[^>]*>([^<]+)</g)].map((m) => m[1])
    expect(labels).toEqual(["모델", "데이터셋", "짝"])
    expect(html).toContain("AI 찾아보기")
  })
})
