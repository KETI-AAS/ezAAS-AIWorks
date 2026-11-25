import { expect, test, type APIRequestContext, type Page } from "@playwright/test"

import { fillInferenceIfEmpty, fillSteps } from "./old-flow-steps"

// 카드 0155: Hub 내려받기 길(AAS_HUB_AASX_SOURCE=hub)을 가짜 Hub 로 끝까지 누르는 시험. 화면 응답은 흉내 내지 않는다 —
// 화면 → 중계 → 등록 서비스 → (로그인 → POST /basyx/instance/download?format=aasx) → 가짜 Hub(services/model-registry/tests/e2e_fake_hub.py).
// 보는 것: 허브 목록의 줄 → 등록 → 결과의 「AASX 출처: Hub 에서 받음」 · 서비스가 저장한 AASX 해시 = 가짜 Hub 가 준 AASX 해시(첨부 aasx/files/... + aas-suppl 관계가 든 것) ·
//          가짜 Hub 실패 모드 셋(로그인 거절 · 크기 상한 · 응답 없음)마다 지금 오류 글과 코드.
// 못 보는 것: 진짜 Hub 의 AASX 꼴(기준 4 — 사람이 접속 값을 준 뒤 tests/hub_measure_one.py) · 등록 2 단계 화면 글(바뀌지 않음).
// 진짜 Hub 에는 닿지 않는다. 사람 PoC 스택(8000 · 8102 · 3000 · 3100)에 대고 돌리지 않는다.
//
// 돌리기 전에(개발 관제):
//   1) 가짜 Hub:   cd services/model-registry && .venv/Scripts/python.exe -m tests.e2e_fake_hub --aasx <AASX> --port 18190 --annotation default
//   2) 시험 스택:  위 가짜 Hub 를 가리키는 환경으로 start-test-stack.ps1 -Name t1 -RegistryTree <이 워크트리> 를 띄운다
//                  (부른 쪽 환경이 등록 서비스로 넘어간다: AAS_HUB_AASX_SOURCE=hub · AAS_HUB_BASE_URL=http://127.0.0.1:18190 ·
//                   AAS_HUB_LOGIN_ID=e2e-fake-id · AAS_HUB_LOGIN_PW=e2e-fake-pw — 가짜 Hub 만의 시험 값, 진짜 계정이 아니다)
//   3) 목록 줄:    같은 AASX 로 tests/e2e_hub_seed.py 를 돌려 시험 스택 PG 의 Hub 표에 한 줄(키 · 이름)
//   4) 화면:       이 가지의 next start(시험 스택을 가리킴)
// 필요한 환경 변수(없으면 건너뛰지 않고 실패한다):
//   E2E_BASE_URL        화면 주소
//   E2E_HUB_KEY         시드가 넣은 줄의 instance_key
//   E2E_HUB_NAME        그 줄의 이름(목록 찾기에서 한 줄)
//   E2E_BUNDLE          모델 묶음 zip 경로(성공 한 건에 씀)
//   E2E_FAKE_HUB_URL    가짜 Hub 의 앞머리 없는 주소(예 http://127.0.0.1:18190) — 모드 · 마지막 받기 셈을 읽는다
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 가짜 Hub 를 가리키는 시험 스택에서만 돈다`)
  return v
}

type Last = { sha256: string; size_bytes: number; attachments: { path: string; size_bytes: number }[]; suppl_relationships: number; model_key: string }

test.describe.configure({ mode: "serial" })

let versionSeen: string | null = null

async function setMode(request: APIRequestContext, mode: Record<string, unknown>) {
  const r = await request.post(`${need("E2E_FAKE_HUB_URL")}/__e2e/mode`, { data: mode })
  expect(r.ok()).toBe(true)
}

test.afterEach(async ({ request }) => {
  await setMode(request, { login: "ok", download: "ok" })
})

test.afterAll(async ({ playwright }) => {
  if (!versionSeen) return
  const ctx = await playwright.request.newContext({ baseURL: need("E2E_BASE_URL") })
  try {
    await ctx.post(`/api/de/model-versions/${versionSeen}/sleep`)
  } finally {
    await ctx.dispose()
  }
})

/** 1 단계: 목록에서 이름으로 그 줄 하나를 찾아 가져오기 → 트리. */
async function pickHubRow(page: Page) {
  const hubKey = need("E2E_HUB_KEY")
  const hubName = need("E2E_HUB_NAME")
  await page.goto("/register")
  await expect(page.getByTestId("hub-row").first()).toBeVisible({ timeout: 20_000 })
  await page.getByLabel("AAS 찾기").fill(hubName)
  await page.getByTestId("hub-search").click()
  const row = page.getByTestId("hub-row").filter({ hasText: hubName })
  await expect(row).toHaveCount(1, { timeout: 20_000 })
  const envRes = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/hub-instances/${hubKey}/environment`, { timeout: 60_000 })
  await row.getByRole("button", { name: /가져오기/ }).click()
  expect((await envRes).status()).toBe(200)
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible({ timeout: 60_000 })
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await expect(page.getByRole("heading", { name: "메타데이터 확인 및 입력" })).toBeVisible()
}

/** 「등록」을 누르고 등록 요청의 응답을 돌려준다(요청은 허브 키로만 간다). */
async function pressRegister(page: Page) {
  const final = page.getByTestId("register-final")
  await expect(final).toBeEnabled()
  // 등록이 끝나면 화면이 주소를 옮겨 응답 몸통이 버려진다 — 길에서 받아 두고(route.fetch) 그대로 넘긴다(리뷰 11-25 짚음)
  let got: { status: number; hubKey: string | undefined; body: unknown } | null = null
  const path = "**/api/model-registrations"
  await page.route(path, async (route) => {
    if (route.request().method() !== "POST") return route.continue()
    const resp = await route.fetch({ timeout: 120_000 })
    got = { status: resp.status(), hubKey: route.request().headers()["x-hub-instance-key"], body: await resp.json() }
    await route.fulfill({ response: resp })
  })
  await final.click()
  await expect.poll(() => got !== null, { timeout: 120_000 }).toBe(true)
  await page.unroute(path)
  const seen = got as unknown as { status: number; hubKey: string | undefined; body: unknown }
  expect(seen.hubKey).toBe(need("E2E_HUB_KEY"))
  return { status: () => seen.status, json: async () => seen.body }
}

test("가짜 Hub: 허브 목록의 줄을 등록하면 서비스가 Hub 에서 첨부 든 AASX 를 받아 그대로 저장하고 결과에 「Hub 에서 받음」", async ({ page, request }) => {
  test.setTimeout(300_000)
  const bundle = need("E2E_BUNDLE")
  const modelName = `e2e-hubdl-${new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14)}`
  await pickHubRow(page)

  // 2 단계(바뀌지 않음): 옛 칸을 채우기만 한다 — register-old-flow-real 과 같은 줄
  await page.getByPlaceholder("데이터셋 제목을 입력해 주세요").fill("e2e 데이터셋")
  await page.getByRole("combobox").filter({ hasText: "세부 유형 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByRole("combobox").filter({ hasText: "Task 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByPlaceholder("데이터셋의 내용과 활용 목적을 설명해 주세요").fill("e2e 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") })
  await page.getByRole("button", { name: /다음: 모델 정보/ }).click()
  await page.getByPlaceholder("모델 제목을 입력해 주세요").fill(modelName)
  await page.getByRole("combobox").first().click()
  await page.getByRole("option", { name: /모델 패키지/ }).click()
  await page.getByRole("combobox").filter({ hasText: "Task 선택" }).click()
  await page.getByRole("option", { name: "Classification", exact: true }).click()
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill("e2e 모델 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles(bundle)
  await page.getByRole("combobox").filter({ hasText: "고르지 않음" }).click()
  await page.getByRole("option", { name: "3.12" }).click()
  await fillInferenceIfEmpty(page)
  await page.getByRole("button", { name: /입력 내용 검토/ }).click()

  const r = await pressRegister(page)
  expect(r.status()).toBe(201)
  const body = (await r.json()) as { aasx_source: string; aasx_sha256: string; aasx_size_bytes: number; dataset: { notes: string[] } }

  // 결과: 등록했고, AASX 출처 한 줄이 「Hub 에서 받음」
  const result = page.getByTestId("registration-result")
  await expect(result).toBeVisible({ timeout: 90_000 })
  await expect(page.getByTestId("reg-error")).toHaveCount(0)
  await expect(result).toContainText("등록했습니다")
  await expect(page.getByTestId("aasx-source")).toContainText("Hub 에서 받음")
  const v = (await result.locator("div", { has: page.getByText("모델 버전 번호", { exact: true }) }).last().locator("dd").first().innerText()).trim()
  expect(v).toMatch(/^\d+$/)
  versionSeen = v

  // 서비스가 저장한 AASX = 가짜 Hub 가 준 바이트(해시 · 크기) · 그 안에 aasx/files 첨부와 aas-suppl 관계가 있다 · 첨부 annotation 이 읽혔다
  const last = (await (await request.get(`${need("E2E_FAKE_HUB_URL")}/__e2e/last`)).json()) as Last
  expect(body.aasx_source).toBe("hub")
  expect(last.model_key).toBe(need("E2E_HUB_KEY"))
  expect(body.aasx_sha256).toBe(last.sha256)
  expect(body.aasx_size_bytes).toBe(last.size_bytes)
  expect(last.attachments.length).toBeGreaterThanOrEqual(1)
  expect(last.attachments.every((a) => a.path.startsWith("aasx/files/"))).toBe(true)
  expect(last.suppl_relationships).toBeGreaterThanOrEqual(1)
  expect(body.dataset.notes.filter((n) => n.startsWith("annotation_"))).toEqual([])
})

for (const c of [
  { what: "로그인 거절", mode: { login: "error" }, code: "registration.hub_login_failed", text: "Hub 로그인에 실패했다" },
  { what: "크기 상한", mode: { download: "big" }, code: "registration.too_large", text: "Hub 의 AASX 파일이 너무 크다" },
  { what: "응답 없음", mode: { download: "drop" }, code: "registration.hub_unavailable", text: "Hub 에 닿지 못했다" },
]) {
  test(`가짜 Hub ${c.what}: 등록은 지금 오류 글과 코드로 멈추고 결과가 없다`, async ({ page, request }) => {
    test.setTimeout(180_000)
    await setMode(request, c.mode)
    await pickHubRow(page)
    await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })
    const r = await pressRegister(page)
    expect(r.status()).toBeGreaterThanOrEqual(400)
    const err = page.getByTestId("reg-error")
    await expect(err).toContainText(c.text)
    await expect(err).toContainText(c.code)
    await expect(page.getByTestId("registration-result")).toHaveCount(0)
  })
}
