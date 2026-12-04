import { expect, type Locator, type Page } from "@playwright/test"

// 0192 추론 화면 시험(inference-steps · inference-regression)이 같이 쓰는 도구. 시험 파일이 아니다.
// 화면 서버는 가짜 엔진의 회귀 판(판 23 · `/models/reg-23/deploy`)에 닿아 있어야 한다: e2e/fixtures/fake-engine.mjs 머리말의 regress.
// 못 보는 것: 실제 엔진 답 · 실제 모델이 내는 값(엔진 응답은 page.route 로 흉내 낸 값이다).

export const PAGE = "/models/reg-23/deploy"
export const VERSION = 23
// 가짜 엔진 회귀 판의 입력 다섯(지어낸 이름)과 출력 하나.
export const INPUTS = ["회전수", "공급 전류", "냉각수 온도", "진동 속도", "가동 시간"] as const
export const OUTPUT = "load_ratio"
export const SHOTS = process.env.E2E_SHOT_DIR?.trim() || "test-results"

// 모델 상태를 답하고(기본 켜짐), 이력 · 잡 목록은 「있는데 비어 있음」 으로 답한다(이력 경로가 없는 엔진의 안내 글이 영어 훑기에 끼지 않게). state 를 함수로 주면 시험이 도중에 바꿀 수 있다.
export async function mockServing(page: Page, state: () => string = () => "on") {
  await page.route(/\/api\/de\/model-versions\/\d+$/, (r) =>
    r.fulfill({ json: { ai_model_version_id: VERSION, prepare: null, serving: { state: state(), desired_state: "on", changed_at: null } } }),
  )
  await page.route(/\/api\/de\/model-versions\/\d+\/events$/, () => {}) // 열린 SSE 흉내: 답하지 않는다
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill({ json: { items: [], next_before: null } }))
  await page.route("**/api/admin/jobs*", (r) => r.fulfill({ json: { items: [], next_before: null } }))
}

// 엔진이 바로 끝낸 추론의 답(줄마다 {load_ratio}).
export const answerBody = (resultId: number, values: number[]) => ({
  result_id: resultId,
  predictions: values.map((v) => ({ [OUTPUT]: v })),
  provenance: "real",
  execution_ms: 38,
})

// 시드를 주면 같은 수열이 나오는 의사난수(0 이상 1 미만).
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 입력 칸 다섯을 채운다(첫 줄).
export async function fillRow(page: Page, values: string[], row = 1) {
  for (const [i, name] of INPUTS.entries()) await page.getByLabel(`${row}번째 줄 ${name}`).fill(values[i])
}

export const stepStates = (page: Page) =>
  page.getByTestId("step-indicator").locator("li").evaluateAll((lis) => lis.map((li) => (li as HTMLElement).dataset.state ?? ""))

export const runButton = (page: Page) => page.getByRole("button", { name: "입력값으로 추론하기" })

// 화면 글에 영어가 없는지: 작업대 안의 보이는 글에서 고정폭 글꼴(font-mono) 요소 · 「CSV」 · 「JSON」 을 빼고 영어 낱말(두 글자 이상)을 모은다.
// 먼저 있어야 할 한글 줄(must)을 단언하고(화면이 그려졌다는 증거), 걸린 낱말은 실패 글에 그대로 적는다.
export async function expectNoEnglish(page: Page, where: string, must: string) {
  await expect(page.getByTestId("inference-workbench"), `${where}: 먼저 있어야 할 한글 줄`).toContainText(must)
  const found = await page.getByTestId("inference-workbench").evaluate((root) => {
    const words: string[] = []
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement
      if (!el || el.closest(".font-mono, script, style, textarea") || !el.checkVisibility()) continue
      // 빼는 것: CSV · JSON(형식 이름) · 「AI 엔진」(제품 이름, 「AI」 홀로는 잡힘) · 숫자 뒤 바이트 단위 기호(KB · MB · GB).
      const text = (n.textContent ?? "")
        .replace(/\bCSV\b/g, " ")
        .replace(/\bJSON\b/g, " ")
        .replace(/\bAI(?= 엔진)/g, " ")
        .replace(/(\d) ?[KMG]B\b/g, "$1 ")
      for (const m of text.match(/[A-Za-z]{2,}/g) ?? []) words.push(`${m}(${text.trim().slice(0, 40)})`)
    }
    return words
  })
  // soft: 걸린 낱말이 있어도 시험을 끝까지 돌려 모든 걸음의 낱말을 한 번에 모은다.
  expect.soft(found, `${where}: 영어 낱말(낱말 · 그 글 앞머리)`).toEqual([])
}

type Box = { x: number; y: number; width: number; height: number }
async function boxOf(l: Locator, what: string): Promise<Box> {
  const b = await l.boundingBox()
  expect(b, `${what} 이 그려져 있어야 한다`).not.toBeNull()
  return b as Box
}

// 폭마다: 가로 넘침 0 · 단추가 화면 가로 안 · (넓은 폭이면) 단추가 짝 요소와 같은 줄(내려가지 않음).
export async function expectFits(page: Page, width: number, button: Locator, mate: Locator | null, what: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(over, `${width}px ${what}: 가로 넘침`).toBeLessThanOrEqual(0)
  const b = await boxOf(button, `${what} 단추`)
  expect(b.x, `${width}px ${what} 단추 왼쪽`).toBeGreaterThanOrEqual(0)
  expect(b.x + b.width, `${width}px ${what} 단추 오른쪽`).toBeLessThanOrEqual(width)
  if (mate && width >= 640) {
    const m = await boxOf(mate, `${what} 짝 요소`)
    expect(Math.abs(b.y - m.y), `${width}px ${what}: 단추가 짝 요소와 같은 줄`).toBeLessThanOrEqual(6)
  }
}
