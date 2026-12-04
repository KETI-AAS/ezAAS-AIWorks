import { mkdirSync } from "node:fs"
import path from "node:path"

import { expect, test, type APIRequestContext, type Page } from "@playwright/test"

// 학습 「프로그램 출력」 칸 끝 시험. 브라우저 → /api/de 중계 → 가짜 엔진(fixtures/fake-train-output.mjs) 길을 그대로 지난다
// (page.route 로 가로채지 않는다). 줄과 숫자는 지어낸 견본이다. 못 보는 것: 실제 엔진의 상한 계산 · 실제 학습 이미지의 줄.
// 서버:
//   node e2e/fixtures/fake-engine.mjs 3158
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 DE_API_URL=http://127.0.0.1:3158 next start -H 127.0.0.1 -p 3157
//   E2E_BASE_URL=http://127.0.0.1:3157 E2E_FAKE_ENGINE_URL=http://127.0.0.1:3158 E2E_SHOT_DIR=<png 폴더> playwright test e2e/train-output.spec.ts
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 가짜 엔진을 띄운 판에서만 돈다`)
  return v
}

const WIDTHS = [1440, 1280, 390] as const

type Page_ = { lines: { seq: number }[]; more: boolean }

// 줄 api 를 중계로 끝까지 읽은 순번 목록 — 화면과 맞댈 기대값.
async function apiSeqs(request: APIRequestContext, id: number): Promise<number[]> {
  const out: number[] = []
  let after = 0
  for (;;) {
    const page = (await (await request.get(`/api/de/train-runs/${id}/logs?after=${after}&limit=50`)).json()) as Page_
    out.push(...page.lines.map((l) => l.seq))
    if (!page.more) return out
    after = out[out.length - 1]
  }
}

const screenSeqs = (page: Page) =>
  page.getByTestId("train-output-line").evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.seq)))

const atBottom = (page: Page) =>
  page.getByTestId("train-output-lines").evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight <= 8)

async function shoot(page: Page, dir: string, name: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    // 칸 안의 긴 줄이 화면을 밀지 않는다.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    const box = page.getByTestId("train-output-lines")
    if (await box.count()) expect(await box.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
    await page.getByTestId("train-output").screenshot({ path: path.join(dir, `${name}-${width}.png`) })
  }
  await page.setViewportSize({ width: 1280, height: 900 })
}

test("출력 줄: 진행 중에 붙고 · 끊겨도 빠짐 · 겹침 없이 잇고 · 다시 열면 같고 · 생략 · 지워짐을 말한다", async ({ page, request }) => {
  test.setTimeout(90_000)
  const fake = need("E2E_FAKE_ENGINE_URL")
  const shots = need("E2E_SHOT_DIR")
  mkdirSync(shots, { recursive: true })
  await request.get(`${fake}/__train-output/reset`)

  // 1 도는 잡: 쌓인 줄을 읽고 새 줄이 붙는다. 첫 줄 흐름은 중간에 끊긴다.
  await page.goto("/training/runs/61")
  const box = page.getByTestId("train-output-lines")
  await expect(box).toBeVisible()
  await expect(page.getByTestId("train-output")).toHaveAttribute("data-phase", "live")
  await expect.poll(() => atBottom(page)).toBe(true)
  const height = await box.evaluate((e) => e.clientHeight)
  // 위로 올려 보는 동안에는 새 줄이 와도 끌어내리지 않는다.
  await box.evaluate((e) => (e.scrollTop = 0))
  const before = await page.getByTestId("train-output-line").count()
  await expect.poll(() => page.getByTestId("train-output-line").count()).toBeGreaterThan(before)
  expect(await box.evaluate((e) => e.scrollTop)).toBe(0)
  await box.evaluate((e) => (e.scrollTop = e.scrollHeight))

  await expect(page.getByTestId("train-output")).toHaveAttribute("data-phase", "done", { timeout: 30_000 })
  const calls = (await (await request.get(`${fake}/__train-output/calls`)).json()) as { logReads: number[]; streams: number[]; dropped: boolean }
  expect(calls.dropped).toBe(true)
  // 처음은 0 부터, 끊긴 뒤에는 받은 마지막 순번부터 다시 읽고 다시 연다.
  expect(calls.logReads[0]).toBe(0)
  expect(calls.streams.length).toBe(2)
  expect(calls.streams[1]).toBeGreaterThan(calls.streams[0])
  expect(calls.logReads.slice(1).every((n) => n > 0)).toBe(true)
  const want = await apiSeqs(request, 61)
  expect(want.length).toBe(120)
  expect(await screenSeqs(page)).toEqual(want)
  await expect(page.getByTestId("train-output-count")).toHaveText("120줄")
  expect(await box.evaluate((e) => e.clientHeight)).toBe(height)
  await expect.poll(() => atBottom(page)).toBe(true)

  // 2 같은 화면의 다른 글은 한글이다 — 머리 띠 · 진행 기록 · 찾은 길 · 자세한 기록의 방법 · 과제.
  await expect(page.getByTestId("train-provenance")).toHaveText("실제 학습 결과", { timeout: 15_000 })
  const log = page.getByTestId("train-log-lines")
  await expect(log).toContainText("접수")
  await expect(log).toContainText("실행기가 맡음 · 1번째 시도")
  expect(await log.innerText()).not.toMatch(/submitted|claimed|succeeded|worker|\{/)
  await expect(page.getByText("찾은 길 학습 저장 규칙")).toBeVisible()
  await expect(page.getByTestId("report-group-recipe")).toContainText("CatBoost")
  await expect(page.getByTestId("report-group-recipe")).toContainText("회귀")

  // 3 새로 열어도 같은 줄이다.
  await page.reload()
  await expect(page.getByTestId("train-output")).toHaveAttribute("data-phase", "done")
  expect(await screenSeqs(page)).toEqual(want)
  await shoot(page, shots, "output-done")

  // 4 생략된 잡: 생략 자리에 한 줄, 줄 수는 줄 api 와 같다.
  await page.goto("/training/runs/62")
  await expect(page.getByTestId("train-output")).toHaveAttribute("data-phase", "done")
  await expect(page.getByTestId("train-output-line").nth(2)).toHaveText("가운데 896줄 생략")
  await expect(page.getByTestId("train-output-count")).toHaveText("5줄 · 가운데 896줄 생략")
  expect(await screenSeqs(page)).toEqual(await apiSeqs(request, 62))
  await shoot(page, shots, "output-omitted")

  // 5 지워진 잡
  await page.goto("/training/runs/63")
  await expect(page.getByTestId("train-output-empty")).toHaveText("보존 기간이 지나 줄이 지워졌습니다")
  await expect(page.getByTestId("train-output-line")).toHaveCount(0)
})
