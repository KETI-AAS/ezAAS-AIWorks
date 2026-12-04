import { execFileSync } from "node:child_process"

import { expect, test, type APIRequestContext, type Page } from "@playwright/test"

import { fillInferenceIfEmpty, fillSteps } from "./old-flow-steps"

// 카드 0155(0156 결정): hub 길(AAS_HUB_AASX_SOURCE=hub)을 가짜 Hub 로 끝까지 누르는 시험. 화면 응답은 흉내 내지 않는다 —
// 화면 → 중계 → 등록 서비스 → 서버2 거울 자료로 포장 → (File 값에 실제 파일이 있을 때만) 로그인 → POST /basyx/instance/download?format=aasx → 가짜 Hub(services/model-registry/tests/e2e_fake_hub.py).
// 보는 것: 첨부 있는 시드 한 줄 → 결과 「AASX 출처: 서버2 포장 · Hub 첨부 2 건」 · 못 담은 1 건과 까닭 한 줄 · 저장한 AASX 안에 두 첨부가 File 값 경로로(e2e_check_stored_aasx.py) ·
//          저장 해시 ≠ 가짜 Hub 가 준 AASX 해시(Hub 의 AASX 는 저장하지 않음) · 정답 csv annotation 이 읽힘 ·
//          첨부 없는 시드 한 줄 → 등록 성공 · 가짜 Hub 로그인 · 받기 셈 0 ·
//          가짜 Hub 실패 모드 셋(로그인 거절 · 크기 상한 · 응답 없음) → 「Hub 에서 첨부 파일을 받지 못했습니다」 + 코드 · 결과 없음.
// 못 보는 것: 진짜 Hub 의 AASX 꼴(기준 4 — 사람이 접속 값을 준 뒤 tests/hub_measure_one.py) · 등록 2 단계 화면 글(바뀌지 않음).
// 진짜 Hub 에는 닿지 않는다. 사람 PoC 스택(8000 · 8102 · 3000 · 3100)에 대고 돌리지 않는다.
//
// 돌리기 전에(개발 관제):
//   1) 가짜 Hub:   cd services/model-registry && .venv/Scripts/python.exe -m tests.e2e_fake_hub --aasx <AASX> --port 18190 --annotation default --attach b.xlsx
//                  (--aasx 의 AnnotationFile 밖 File 값은 모두 「-」 여야 한다 — 다른 값이 남으면 그 수만큼 「못 담음」 이 늘어 담음 2 · 못 담음 1 이 깨진다 · 리뷰 11-26)
//                  (AASX 의 데이터셋 AnnotationFile 값이 a.csv 로 끝나야 한다 — 시드가 /aas_files/aas/<번호>/a.csv 로 바꾼다. 가짜 Hub 의 AASX 는 aasx/files/a.csv · b.xlsx 를 담는다)
//   2) 시험 스택:  위 가짜 Hub 를 가리키는 환경으로 start-test-stack.ps1 -Name t1 -RegistryTree <이 워크트리> 를 띄운다
//                  (부른 쪽 환경이 등록 서비스로 넘어간다: AAS_HUB_AASX_SOURCE=hub · AAS_HUB_BASE_URL=http://127.0.0.1:18190 ·
//                   AAS_HUB_LOGIN_ID=e2e-fake-id · AAS_HUB_LOGIN_PW=e2e-fake-pw — 가짜 Hub 만의 시험 값, 진짜 계정이 아니다)
//   3) 목록 줄 둘: 같은 AASX 로 tests/e2e_hub_seed.py 를 두 번 — `--files attach`(첨부 있는 줄) · `--files none`(첨부 없는 줄) — 시험 스택 PG 의 Hub 표에 한 줄씩(키 · 이름)
//   4) 화면:       이 가지의 next start(시험 스택을 가리킴)
// 필요한 환경 변수(없으면 건너뛰지 않고 실패한다):
//   E2E_BASE_URL          화면 주소
//   E2E_HUB_KEY / E2E_HUB_NAME            첨부 있는 시드 줄의 instance_key · 이름
//   E2E_HUB_KEY_NONE / E2E_HUB_NAME_NONE  첨부 없는 시드 줄의 instance_key · 이름
//   E2E_BUNDLE            모델 묶음 zip 경로(성공 두 건에 씀)
//   E2E_FAKE_HUB_URL      가짜 Hub 의 앞머리 없는 주소(예 http://127.0.0.1:18190) — 모드 · 로그인/받기 셈을 읽는다
//   E2E_REGISTRY_PY / E2E_REGISTRY_DIR    저장한 AASX 를 열어 보는 스크립트용: 파이썬 실행 파일 · services/model-registry 폴더(시험 스택과 같은 저장소 환경 변수로 부른다)
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 가짜 Hub 를 가리키는 시험 스택에서만 돈다`)
  return v
}

type Last = { sha256: string; size_bytes: number; attachments: { path: string; size_bytes: number }[]; suppl_relationships: number; model_key: string; logins: number; downloads: number; served: number }
type Body = {
  aasx_source: string
  aasx_sha256: string
  aasx_size_bytes: number
  hub_attachments: { packed: number; unmatched: number; unmatched_reasons: Record<string, number> } | null
  dataset: { notes: string[] }
}

test.describe.configure({ mode: "serial" })

const versionsSeen: string[] = []

async function setMode(request: APIRequestContext, mode: Record<string, unknown>) {
  const r = await request.post(`${need("E2E_FAKE_HUB_URL")}/__e2e/mode`, { data: mode })
  expect(r.ok()).toBe(true)
}

test.afterEach(async ({ request }) => {
  await setMode(request, { login: "ok", download: "ok" })
})

test.afterAll(async ({ playwright }) => {
  if (versionsSeen.length === 0) return
  const ctx = await playwright.request.newContext({ baseURL: need("E2E_BASE_URL") })
  try {
    for (const v of versionsSeen) await ctx.post(`/api/de/model-versions/${v}/sleep`)
  } finally {
    await ctx.dispose()
  }
})

/** 1 단계: 목록에서 이름으로 그 줄 하나를 찾아 가져오기 → 트리. */
async function pickHubRow(page: Page, hubKey: string, hubName: string) {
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
async function pressRegister(page: Page, hubKey: string) {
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
  expect(seen.hubKey).toBe(hubKey)
  return { status: () => seen.status, json: async () => seen.body }
}

/** 2 · 3 단계(바뀌지 않음): 옛 칸을 채우고 「입력 내용 검토」까지 — register-old-flow-real 과 같은 줄. */
async function fillThroughReview(page: Page, modelName: string) {
  await page.getByPlaceholder("데이터셋 제목을 입력해 주세요").fill("e2e 데이터셋")
  await page.getByRole("combobox").filter({ hasText: "세부 유형 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByRole("combobox").filter({ hasText: "과제 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByPlaceholder("데이터셋의 내용과 활용 목적을 설명해 주세요").fill("e2e 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") })
  await page.getByRole("button", { name: /다음: 모델 정보/ }).click()
  await page.getByPlaceholder("모델 제목을 입력해 주세요").fill(modelName)
  await page.getByRole("combobox").first().click()
  await page.getByRole("option", { name: /모델 패키지/ }).click()
  await page.getByRole("combobox").filter({ hasText: "과제 선택" }).click()
  await page.getByRole("option", { name: "분류", exact: true }).click()
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill("e2e 모델 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles(need("E2E_BUNDLE"))
  await page.getByTestId("register-advanced").locator("summary").click() // 세부 설정(파이썬 버전)은 접혀 있다
  await page.getByRole("combobox").filter({ hasText: "고르지 않음" }).click()
  await page.getByRole("option", { name: "3.12" }).click()
  await fillInferenceIfEmpty(page)
  await page.getByRole("button", { name: /입력 내용 검토/ }).click()
}

const stamp = () => new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14)

async function versionOf(page: Page): Promise<string> {
  const result = page.getByTestId("registration-result")
  const v = (await result.locator("div", { has: page.getByText("모델 버전 번호", { exact: true }) }).last().locator("dd").first().innerText()).trim()
  expect(v).toMatch(/^\d+$/)
  versionsSeen.push(v)
  return v
}

async function lastServed(request: APIRequestContext): Promise<Last> {
  return (await (await request.get(`${need("E2E_FAKE_HUB_URL")}/__e2e/last`)).json()) as Last
}

test("가짜 Hub: 첨부 있는 줄을 등록하면 서버2 포장 안에 Hub 첨부 둘이 File 값 경로로 들어가고 결과에 「서버2 포장 · Hub 첨부 2 건」", async ({ page, request }) => {
  test.setTimeout(300_000)
  const hubKey = need("E2E_HUB_KEY")
  expect((await request.post(`${need("E2E_FAKE_HUB_URL")}/__e2e/reset`)).ok()).toBe(true) // 셈을 0 부터
  await pickHubRow(page, hubKey, need("E2E_HUB_NAME"))
  await fillThroughReview(page, `e2e-hubdl-${stamp()}`)

  const r = await pressRegister(page, hubKey)
  expect(r.status()).toBe(201)
  const body = (await r.json()) as Body

  // 결과: 등록했고, AASX 출처 한 줄이 「서버2 포장 · Hub 첨부 2 건 · 못 담은 1 건」, 까닭 한 줄
  const result = page.getByTestId("registration-result")
  await expect(result).toBeVisible({ timeout: 90_000 })
  await expect(page.getByTestId("reg-error")).toHaveCount(0)
  await expect(result).toContainText("등록했습니다")
  await expect(page.getByTestId("aasx-source")).toContainText("서버2 포장 · Hub 첨부 2 건")
  await expect(page.getByTestId("aasx-source")).toContainText("못 담은 1 건")
  await expect(page.getByTestId("aasx-unmatched")).toContainText("Hub 파일에 없음 1 (not_in_hub_aasx)")
  await versionOf(page)

  // 서비스 응답: 우리 포장(해시 ≠ 가짜 Hub 가 준 AASX) · 셈 · 정답 csv 가 읽힘
  const served = await lastServed(request)
  expect(served.model_key).toBe(hubKey)
  // 등록 한 번에 Hub 가 AASX 를 준 것은 한 번. 로그인 · 받기 시도 수는 세지 않는다 — 등록 서비스가 토큰을 쥐고 있어 가짜 Hub 를 다시 켜면 첫 받기가 401 → 다시 로그인한다(리뷰 11-26)
  expect(served.served).toBe(1)
  expect(body.aasx_source).toBe("mirror+hub")
  expect(body.hub_attachments).toEqual({ packed: 2, unmatched: 1, unmatched_reasons: { not_in_hub_aasx: 1 } })
  expect(body.aasx_sha256).not.toBe(served.sha256) // Hub 가 준 AASX 는 저장하지 않는다
  expect(body.dataset.notes.filter((n) => n.startsWith("annotation_"))).toEqual([])

  // 저장한 AASX 안: 두 첨부가 File 값이 가리키는 경로에 · aas-suppl 관계 둘 · 정답 csv 가 읽힌다
  const out = execFileSync(
    need("E2E_REGISTRY_PY"),
    [
      "-m", "tests.e2e_check_stored_aasx", "--sha", body.aasx_sha256,
      "--path", `aas_files/aas/${hubKey}/a.csv`, "--path", "b.xlsx",
      "--annotation-file", `/aas_files/aas/${hubKey}/a.csv`,
    ],
    { cwd: need("E2E_REGISTRY_DIR"), encoding: "utf8" },
  )
  const stored = JSON.parse(out.trim().split("\n").pop() ?? "{}") as {
    sha256_ok: boolean
    present: Record<string, boolean>
    suppl_relationships: number
    annotation: string
  }
  expect(stored.sha256_ok).toBe(true)
  expect(Object.values(stored.present)).toEqual([true, true])
  expect(stored.suppl_relationships).toBe(2)
  expect(stored.annotation).toBe("target")
})

test("가짜 Hub: 첨부 없는 줄은 등록되고 가짜 Hub 로그인 · 받기 셈이 0", async ({ page, request }) => {
  test.setTimeout(300_000)
  const hubKey = need("E2E_HUB_KEY_NONE")
  expect((await request.post(`${need("E2E_FAKE_HUB_URL")}/__e2e/reset`)).ok()).toBe(true)
  await pickHubRow(page, hubKey, need("E2E_HUB_NAME_NONE"))
  await fillThroughReview(page, `e2e-hubnone-${stamp()}`)

  const r = await pressRegister(page, hubKey)
  expect(r.status()).toBe(201)
  const body = (await r.json()) as Body
  await expect(page.getByTestId("registration-result")).toBeVisible({ timeout: 90_000 })
  await expect(page.getByTestId("reg-error")).toHaveCount(0)
  await expect(page.getByTestId("aasx-source")).toContainText("서버2 사본으로 만듦")
  await expect(page.getByTestId("aasx-unmatched")).toHaveCount(0)
  await versionOf(page)

  expect(body.aasx_source).toBe("mirror")
  expect(body.hub_attachments).toBeNull()
  const served = await lastServed(request)
  expect([served.logins, served.downloads]).toEqual([0, 0]) // 로그인도 받기도 없다
})

for (const c of [
  { what: "로그인 거절", mode: { login: "error" }, reason: "hub_login_failed" },
  { what: "크기 상한", mode: { download: "big" }, reason: "too_large" },
  { what: "응답 없음", mode: { download: "drop" }, reason: "hub_unavailable" },
]) {
  test(`가짜 Hub ${c.what}: 첨부 있는 줄 등록은 「Hub 에서 첨부 파일을 받지 못했습니다」 로 멈추고 결과가 없다`, async ({ page, request }) => {
    test.setTimeout(180_000)
    const hubKey = need("E2E_HUB_KEY")
    await setMode(request, c.mode)
    await pickHubRow(page, hubKey, need("E2E_HUB_NAME"))
    await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })
    const r = await pressRegister(page, hubKey)
    expect(r.status()).toBeGreaterThanOrEqual(400)
    const err = ((await r.json()) as { error: { code: string; reason: string } }).error
    expect(err.code).toBe("registration.hub_attachments_failed")
    expect(err.reason).toBe(c.reason) // 밑 까닭은 응답에 남는다(화면 글에는 쓰지 않는다)
    const shown = page.getByTestId("reg-error")
    await expect(shown).toContainText("Hub 에서 첨부 파일을 받지 못했습니다")
    await expect(shown).toContainText("registration.hub_attachments_failed")
    await expect(page.getByTestId("registration-result")).toHaveCount(0)
  })
}
