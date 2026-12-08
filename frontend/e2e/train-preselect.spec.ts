import { expect as baseExpect, test, type Page } from "@playwright/test"

import { expectPicked, modelCard, pickModel } from "./train-pick"

// 0168: 「이 모델로 학습」 이 그 모델 · 버전을 고른 채로 학습 1단계에 들어간다.
// 서버는 가짜 엔진(e2e/fixtures/fake-engine.mjs)이 등록 목록(판 2 · 짝 3 / 판 22 · 짝 33)과 모델 11 의 상세를 준다.
// 학습 계약은 브라우저가 부르는 길이라 page.route 로 흉내 낸다(가짜 응답 — 실제 엔진 계약이 아니다).
//   node e2e/fixtures/fake-engine.mjs 3158
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 DE_API_URL=http://127.0.0.1:3158 next start -H 127.0.0.1 -p 3157
// 1단계는 모델 카드(0189). 카드는 가짜 엔진의 읽기 길(모델 11 = 짝 33 · 둘째 줄 = 짝 3)에서 오고, 고른 카드는 aria-pressed(e2e/train-pick.ts).
const expect = baseExpect.configure({ timeout: 15_000 })

const contract = (versionId: number, over: Record<string, unknown> = {}) => ({
  ai_model_version_id: versionId,
  trainable: true,
  reason: null,
  algorithm: "catboost",
  framework: "catboost",
  problem_type: "binary_classification",
  features: [{ name: "Air temperature [K]", dtype: "float" }],
  target: { name: "Machine failure", labels: ["0", "1"] },
  params: [],
  provenance: "simulated",
  ...over,
})

// 판 번호별 학습 계약. 이 밖의 엔진 읽기(알고리즘 · 데이터셋 목록)는 1단계 시험과 상관없어 빈 답으로 둔다.
async function fakeTrainContracts(page: Page, byVersion: Record<number, Record<string, unknown>>) {
  await page.route(/\/api\/de\/model-versions\/(\d+)\/train-contract$/, (r) => {
    const v = Number(/model-versions\/(\d+)\//.exec(r.request().url())?.[1])
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(contract(v, byVersion[v] ?? {})) })
  })
  await page.route(/\/api\/de\/(train-algorithms|ai-ready-datasets)/, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ algorithms: [], items: [], next_before: null }) }),
  )
}

test("모델 상세의 「이 모델로 학습」 → 학습 1단계에 그 모델 · 그 버전이 골라져 있다 (가짜 응답)", async ({ page }) => {
  await fakeTrainContracts(page, {})
  await page.goto("/models/reg-22")
  const train = page.getByTestId("train-link")
  await expect(train).toHaveAttribute("href", "/training/start?model=reg-22")
  await train.click()
  await expect(page).toHaveURL(/\/training\/start\?model=reg-22$/)
  await expectPicked(page, 33) // 판 22 의 짝
  await expect(modelCard(page, 33)).toContainText("e2e 버전 둘 모델")
  await expect(page.getByTestId("train-model-contract").getByTestId("train-contract-trainable")).toHaveAttribute("data-trainable", "true")
  await expect(page.getByTestId("train-preselect-note")).toHaveCount(0)
  await page.screenshot({ path: "test-results/train-preselect-고름.png" })
})

test("첫 버전 주소의 학습 단추는 첫 버전(판 2 · 짝 3)을 고른 채로 연다 (가짜 응답)", async ({ page }) => {
  await fakeTrainContracts(page, {})
  await page.goto("/models/reg-2")
  await expect(page.getByTestId("train-link")).toHaveAttribute("href", "/training/start?model=reg-2")
  await page.getByTestId("train-link").click()
  await expectPicked(page, 3)
})

test("학습할 수 없는 판은 고르지 않고 1단계에 계약의 까닭 한 줄이 보인다 (가짜 응답)", async ({ page }) => {
  await fakeTrainContracts(page, { 22: { trainable: false, reason: "not_tabular", algorithm: null, problem_type: null, target: null, features: [] } })
  await page.goto("/training/start?model=reg-22")
  await expect(page.getByTestId("train-workbench")).toBeVisible()
  const note = page.getByTestId("train-preselect-note")
  await expect(note).toContainText("학습할 수 없어 고르지 않았습니다")
  await expect(note).toContainText("not_tabular")
  await expect(note).toContainText("표 형식 모델만 학습할 수 있습니다")
  await expectPicked(page, null) // 고르지 않았다
  await expect(page.getByTestId("train-model-contract").getByTestId("train-contract-trainable")).toHaveCount(0)
  await page.screenshot({ path: "test-results/train-preselect-못함.png" })
})

test("인자가 없으면 지금 그대로(아무것도 고르지 않고 말도 없다) · 목록에 없는 버전 · 읽지 못한 인자는 고르지 않고 까닭 (가짜 응답)", async ({ page }) => {
  await fakeTrainContracts(page, {})
  await page.goto("/training/start")
  await expectPicked(page, null)
  await expect(page.getByTestId("train-preselect-note")).toHaveCount(0)

  await page.goto("/training/start?model=reg-99")
  await expect(page.getByTestId("train-preselect-note")).toContainText("reg-99")
  await expectPicked(page, null)

  await page.goto("/training/start?model=abc")
  await expect(page.getByTestId("train-preselect-note")).toContainText("abc")
  await expectPicked(page, null)
})

test("미리 고른 뒤에도 사람이 다른 모델로 바꿀 수 있다 (가짜 응답)", async ({ page }) => {
  await fakeTrainContracts(page, {})
  await page.goto("/training/start?model=reg-22")
  await expectPicked(page, 33)
  await pickModel(page, 3)
  await expectPicked(page, 3)
  // 검색 칸(0241): 치는 대로 걸러지고, 지우면 고른 카드가 그대로 돌아온다
  await page.getByLabel("모델 이름 · 태그로 찾기").fill("없는글")
  await expect(page.getByTestId("train-workbench")).toContainText("「없는글」 와 맞는 항목이 없습니다")
  await page.getByLabel("모델 이름 · 태그로 찾기").fill("")
  await expectPicked(page, 3)
  await expect(page.getByTestId("train-model-contract").getByTestId("train-contract-trainable")).toHaveAttribute("data-trainable", "true")
})
