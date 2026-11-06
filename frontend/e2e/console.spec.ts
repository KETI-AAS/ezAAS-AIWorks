import { expect, test } from "@playwright/test"

// 화면을 열 때 콘솔 오류 · 같은 서버의 실패 요청이 없어야 한다.
// 11-06 /models 에서 favicon 과 Vercel 분석 스크립트가 404 였다(운영 빌드를 Vercel 밖에서 띄움).
for (const path of ["/", "/models", "/models/predictive-maintenance", "/pairs", "/admin"]) {
  test(`${path} 를 열 때 콘솔 오류와 실패 요청이 없다`, async ({ page, baseURL }) => {
    const errors: string[] = []
    const failed: string[] = []
    let sameOrigin = 0
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text())
    })
    page.on("pageerror", (e) => errors.push(e.message))
    page.on("response", (r) => {
      if (!r.url().startsWith(baseURL ?? "")) return
      sameOrigin += 1
      if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`)
    })
    await page.goto(path)
    await page.waitForLoadState("networkidle")
    // 요청을 실제로 보았다(듣기가 비어 통과하지 않게)
    expect(sameOrigin).toBeGreaterThan(0)
    expect(failed).toEqual([])
    expect(errors).toEqual([])
  })
}
