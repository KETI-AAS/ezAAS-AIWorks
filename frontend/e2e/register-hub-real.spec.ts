import { expect, test } from "@playwright/test"

import { fillSteps } from "./old-flow-steps"

// 진짜 판(응답을 흉내 내지 않는다): 화면 → 중계 → 등록 서비스 → Hub 동기화 표(읽기만).
// 필요한 것: 화면 서버(E2E_BASE_URL) · 등록 서비스(REGISTRY_MODEL_REGISTRY_URL · REGISTRY_DB_URL 이 hub_ 표가 든 DB 를 가리킴 · 읽기만 한다) · DE_DEV_ACTOR_USER_ID.
// 보는 것: 목록 · 동기화 줄 · 찾기 · 가져오기 → 옛 트리 → 추출 → 「등록」이 켜짐(허브 키로 갈 준비).
// 못 보는 것: 등록 쓰기(누르지 않는다 — 누르면 서비스가 서버2 에 동기화된 Hub 자료로 AASX 를 만들어 진짜로 등록하므로). 등록까지 가는 판은 register-old-flow-real.spec.ts · upload-to-inference.spec.ts(시험 스택에 넣은 줄).
// 필수: E2E_HUB_QUERY(찾기 글 — 없으면 건너뛴다. 실제 Hub 인스턴스 이름은 리포에 두지 않는다). 선택: E2E_HUB_TOTAL(지워지지 않은 인스턴스 수를 알면 그 수와 맞대본다).

test("진짜 허브 사본: 목록 → 찾기 → 가져오기 → 트리 → 추출 → 등록 단추가 켜진다(누르지 않는다)", async ({ page }) => {
  test.skip(!process.env.E2E_HUB_QUERY?.trim(), "E2E_HUB_QUERY 를 주면 돕니다 — 실제 Hub 인스턴스 이름은 리포에 두지 않음")
  await page.goto("/register")

  // 진짜 목록: 줄이 뜨고 동기화 기준 시각이 있으며 견본은 없다
  const rows = page.getByTestId("hub-row")
  await expect(rows.first()).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId("hub-sync")).toContainText("Hub 동기화 기준 시각")
  await expect(page.getByText("Motor PdM AAS")).toHaveCount(0)
  const pagerTotal = async () => Number((await page.getByTestId("hub-pager").locator("span").first().innerText()).split("/")[1])
  const total = await pagerTotal()
  expect(total).toBeGreaterThan(20) // 한 쪽(20)보다 많다 — 쪽 나누기가 일한다
  if (process.env.E2E_HUB_TOTAL) expect(total).toBe(Number(process.env.E2E_HUB_TOTAL))
  expect(await rows.count()).toBe(20)

  // 찾기: 줄 수가 줄고 모든 줄이 찾은 글을 이름 · 식별자 어디엔가 담는다
  const query = process.env.E2E_HUB_QUERY!.trim()
  await page.getByLabel("허브 인스턴스 찾기").fill(query)
  await page.getByTestId("hub-search").click()
  await expect.poll(pagerTotal).toBeLessThan(total)
  for (const text of await rows.allInnerTexts()) expect(text.toLowerCase()).toContain(query.toLowerCase())

  // AID · AIMN 이 있는 줄을 가져온다 → 옛 트리
  await page.getByLabel("허브 인스턴스 찾기").fill("")
  await page.getByTestId("hub-search").click()
  const target = rows.filter({ hasText: "AID · AIMN" }).first()
  await expect(target).toBeVisible()
  await target.getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("ezAAS 허브에서 가져오기 완료")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText("AAS Hierarchy")).toBeVisible()
  await expect(page.getByText("AAS Environment", { exact: true })).toBeVisible()
  await expect(page.getByTestId("hub-notice")).toContainText("서버2 에 동기화된 Hub 자료로 AASX 를 만들어 등록합니다")

  // 추출 · 입력 → 등록 확인: 허브 인스턴스도 등록 단추가 켜진다(누르면 서비스가 서버2 동기화 자료로 AASX 를 만들어 진짜로 등록하므로 여기서는 누르지 않는다)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await expect(page.getByRole("heading", { name: "메타데이터 확인 및 입력" })).toBeVisible()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })
  const final = page.getByTestId("register-final")
  await expect(final).toBeEnabled()
  await expect(page.getByTestId("register-final-reason")).toHaveCount(0)
})
