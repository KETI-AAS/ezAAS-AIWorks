import { readFileSync } from "node:fs"
// 예시 갈래(sample-mismatch): 이 spec 은 NEXT_PUBLIC_REGISTRY_SHOW_SAMPLES 를 playwright 환경에서 읽는다 — 화면을 그 값으로 지었다면 **돌릴 때도 같은 변수**를 준다(리뷰 11-26).

import { expect, test, type Page } from "@playwright/test"

// 엔진 서빙 명세 끝 시험. 가짜 응답 없음. 시험 스택(엔진) · 그 엔진을 가리키는 개발 서버가 떠 있어야 한다.
// 사람 PoC 스택(8000 · 3000)에 대고 돌리지 않는다. 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.
//   E2E_BASE_URL  개발 서버(DE_BINDINGS 로 predictive-maintenance 를 시험 스택의 판에 묶은 것)
//   E2E_DE_URL    같은 엔진 API(중계 없이 결과를 바로 읽어 맞댄다)
//   E2E_ACTOR     엔진에 넘길 사용자 번호
//   E2E_FACTS     엔진 밖에서 같은 모델로 직접 예측한 기준값 JSON({rows, predictions})
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}

const PAGE = "/models/predictive-maintenance/deploy"
const OUTPUT = "Machine failure"

type Facts = { rows: Record<string, unknown>[]; predictions: number[] }

async function versionOf(page: Page): Promise<string> {
  const v = await page.getByTestId("inference-workbench").getAttribute("data-version-id")
  expect(v, "화면이 엔진 판에 묶여 있어야 한다").toMatch(/^\d+$/)
  return v as string
}

async function outputColumn(page: Page, name: string): Promise<string[]> {
  return page.getByTestId("result-table").evaluate((table, wanted) => {
    const heads = Array.from(table.querySelectorAll("thead th")).map((th) => (th.textContent ?? "").trim())
    const col = heads.findIndex((h) => h.startsWith(wanted))
    if (col < 0) throw new Error(`결과 표에 ${wanted} 칸이 없다: ${heads.join(" | ")}`)
    return Array.from(table.querySelectorAll("tbody tr")).map((tr) => (tr.querySelectorAll("td")[col]?.textContent ?? "").trim())
  }, name)
}

test.afterAll(async ({ playwright }) => {
  const ctx = await playwright.request.newContext({ baseURL: need("E2E_BASE_URL") })
  try {
    const html = await (await ctx.get(PAGE)).text()
    const v = /data-version-id="(\d+)"/.exec(html)?.[1]
    if (v) await ctx.post(`/api/de/model-versions/${v}/sleep`)
  } finally {
    await ctx.dispose()
  }
})

test("실제 엔진: 명세 이름(공백 · 단위)으로 칸을 그리고 보내며, 화면 값 = 엔진 답 = 직접 예측", async ({ page }) => {
  test.setTimeout(240_000)
  const de = need("E2E_DE_URL").replace(/\/+$/, "")
  const actor = need("E2E_ACTOR")
  const facts = JSON.parse(readFileSync(need("E2E_FACTS"), "utf-8")) as Facts
  const names = Object.keys(facts.rows[0])
  expect(facts.rows.length).toBe(facts.predictions.length)

  await page.goto(PAGE)
  const v = await versionOf(page)
  // 출처: 엔진 명세 · 그 판 · real. 개발 AAS 로 돌아가지 않았다.
  await expect(page.getByTestId("contract-blocked")).toHaveCount(0)
  await expect(page.getByTestId("contract-source")).toHaveText(`입력 정보 출처: AI 엔진 서빙 명세 · 버전 ${v} · 출처 실제 모델`)
  await expect(page.getByTestId("contract-provenance-badge")).toHaveCount(0)
  for (const n of names) await expect(page.getByLabel(`1번째 줄 ${n}`)).toBeVisible()
  await expect(page.getByLabel("1번째 줄 air_temperature_k")).toHaveCount(0)
  // 견본 CSV 는 개발 이름이라 맞추지 않고 다르다고 알린다(보이는 알림 · 없는 열에 엔진 명세의 첫 이름 · 불러오기 단추 없음).
  const spec = await page.request.get(`/api/de/model-versions/${v}/input-contract`)
  expect(spec.status()).toBe(200)
  const specFirst = ((await spec.json()) as { features: { name: string }[] }).features[0].name
  // 예시 자료를 숨긴 기본 판은 개발 견본과 비교한 글 자체를 그리지 않는다(NEXT_PUBLIC_REGISTRY_SHOW_SAMPLES=1 판에서만 보인다).
  if (process.env.NEXT_PUBLIC_REGISTRY_SHOW_SAMPLES === "1") {
    await expect(page.getByTestId("sample-mismatch")).toBeVisible()
    await expect(page.getByTestId("sample-mismatch")).toContainText(specFirst)
    await expect(page.getByTestId("sample-mismatch")).toContainText(names[0])
  } else {
    await expect(page.getByTestId("sample-mismatch")).toHaveCount(0)
  }
  await expect(page.getByTestId("load-sample")).toHaveCount(0)

  // 입력 탭 「JSON」 을 누른다(결과의 JSON 은 걸음 ③ 접힘 「받은 그대로 보기」 로 옮겼다).
  await page.getByTestId("input-mode-json").click()
  await page.getByLabel("입력 JSON").fill(JSON.stringify(facts.rows))
  const predicted = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith(`/api/de/model-versions/${v}/predict`) && r.status() === 200,
    { timeout: 200_000 },
  )
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  const res = await predicted
  const sent = res.request().postDataJSON() as { rows: Record<string, unknown>[] }
  const body = (await res.json()) as { result_id: number; predictions: unknown[]; provenance?: string }

  // 보낸 본문의 열쇠 = 명세 이름 그대로, 값 = 기준 입력 그대로.
  expect(sent.rows).toEqual(facts.rows)
  // 엔진 답 = 직접 예측(줄마다, 순서 그대로).
  expect(body.provenance).toBe("real")
  expect(body.predictions.map(Number)).toEqual(facts.predictions.map(Number))
  // 화면이 받은 답 = 엔진이 바로 준 결과 행.
  const direct = await page.request.get(`${de}/inference-results/${body.result_id}`, { headers: { "x-actor-user-id": actor } })
  expect(direct.status()).toBe(200)
  expect(((await direct.json()) as { predictions: unknown[] }).predictions).toEqual(body.predictions)

  // 화면 표의 그 칸 = 엔진 답.
  await expect(page.getByTestId("result-table")).toBeVisible({ timeout: 30_000 })
  const shown = await outputColumn(page, OUTPUT)
  expect(shown.map(Number)).toEqual(body.predictions.map(Number))
})
