import { expect, test } from "@playwright/test"

// 학습 넣기 일곱 단계(9월 이름 · 차례) 끝 시험 — 2 ~ 5 단계는 「AI-ready data 서비스 연결 전」 을 보고 넘어가고, 1 · 2(데이터셋 고르기) · 6 · 7 은 진짜 길로 학습 잡까지 간다. 가짜 응답 없음.
// 시험 스택에서만 돈다(사람 PoC 스택 금지). 이 시험은 잡이 만들어지는 데까지만 본다 — 끝까지 성공 · 실패는 train-submit.spec.ts 가 본다.
//   E2E_BASE_URL · E2E_TRAIN_COMPOSITION_ID(학습할 수 있는 판의 짝) · E2E_TRAIN_DATASET_ID(그 판으로 만든 AI-Ready 데이터셋)
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}

const NAMES = ["AI Model 선택", "데이터 업로드", "Semantic Mapping", "데이터 검증", "자동 전처리", "AI Training", "결과 확인"]

test("일곱 단계: 2 ~ 5 는 연결 전 표시 · 건너뛰기 · 진행률 안 오름, 진짜 길로 학습 잡까지", async ({ page, request }) => {
  test.setTimeout(120_000)
  const composition = need("E2E_TRAIN_COMPOSITION_ID")
  const dataset = need("E2E_TRAIN_DATASET_ID")

  await page.goto("/training/start")
  const items = page.getByTestId("train-stepper").getByRole("listitem")
  await expect(items).toHaveCount(7)
  for (const [i, name] of NAMES.entries()) await expect(items.nth(i)).toContainText(name)

  // 모델을 고르기 전에는 2 단계로 못 간다
  await items.nth(1).getByRole("button").click()
  await expect(page.getByTestId("train-step-gate")).toHaveText("먼저 AI 모델을 선택하세요")
  await expect(page.getByTestId("train-step-1")).toBeVisible()

  // 1 단계: 진짜 모델 판 고르기 · 계약
  await page.getByTestId("train-composition").selectOption(composition)
  await expect(page.getByTestId("train-model-contract")).toBeVisible()
  await page.getByTestId("train-next").click()

  // 2 단계: 진짜 데이터셋 고르기 + 연결 전 업로드(눌러도 아무 일 없음)
  await expect(page.getByTestId("train-step-2")).toBeVisible()
  await page.getByTestId("train-dataset").selectOption(dataset)
  await expect(page.getByTestId("train-pending-banner")).toContainText("AI-ready data 서비스 연결 전")
  await expect(page.getByTestId("train-pending-body-2")).toHaveAttribute("inert", "")
  await expect(page.locator('[data-testid="train-pending-body-2"] input[type=file]')).toHaveCount(1) // 9월 부품 그대로
  await expect(page.getByText("데이터 업로드가 완료되었습니다")).toHaveCount(0) // 가짜 완료 없음

  // 3 · 4 · 5 단계: 연결 전 표시 + 건너뛰기
  for (const n of [3, 4, 5]) {
    await page.getByTestId("train-next").click()
    await expect(page.getByTestId(`train-step-${n}`)).toBeVisible()
    await expect(page.getByTestId("train-pending-banner")).toContainText("AI-ready data 서비스 연결 전")
    await expect(page.getByTestId(`train-pending-body-${n}`)).toHaveAttribute("inert", "")
  }
  // 5 단계: 가짜 진행 없음 — 시간이 지나도 0 % · 완료 글 없음
  const body5 = page.getByTestId("train-pending-body-5")
  await expect(body5).toContainText("0% 처리됨")
  await page.waitForTimeout(1500)
  await expect(body5).toContainText("0% 처리됨")
  await expect(body5).not.toContainText("전처리 완료")
  await expect(body5).not.toContainText("Mock preprocessing result")

  // 6 단계: 진짜 설정 · 넣기 → 7 단계 결과 확인
  await page.getByTestId("train-next").click()
  await expect(page.getByTestId("train-step-6")).toBeVisible()
  // 단계 줄: 건너뛴 2 ~ 5 는 ✓(끝남) 이 아니라 「연결 전」 · 끝낸 1 단계만 ✓ (가짜 완료 없음)
  const checks = (i: number) => items.nth(i).locator("svg.lucide-check")
  for (const i of [1, 2, 3, 4]) {
    await expect(items.nth(i)).toContainText("연결 전")
    await expect(checks(i)).toHaveCount(0)
  }
  await expect(checks(0)).toHaveCount(1)
  await expect(checks(5)).toHaveCount(0)
  await test.info().attach("단계줄-6단계", { body: await page.getByTestId("train-stepper").screenshot(), contentType: "image/png" })
  await page.getByTestId("train-param-iterations").fill("100")
  await page.getByTestId("train-split-method").selectOption("random")
  await page.getByTestId("train-ratio-train").fill("0.7")
  await page.getByTestId("train-ratio-valid").fill("0.1")
  await page.getByTestId("train-ratio-test").fill("0.2")
  await page.getByTestId("train-seed").fill("42")
  await page.getByTestId("train-metric").selectOption("roc_auc")
  await page.getByTestId("train-threshold").fill("0.4")
  const sent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/de/train-runs")
  await page.getByTestId("train-submit").click()
  const body = (await sent).postDataJSON()
  expect(body).toMatchObject({ aas_composition_id: Number(composition), ai_ready_dataset_id: Number(dataset) })
  await expect(page.getByTestId("train-step-7")).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId("train-job-id")).toBeVisible()
  // 7 단계: ✓ 는 끝낸 1 · 6 단계뿐, 연결 전 단계는 그대로
  for (const i of [1, 2, 3, 4]) await expect(checks(i)).toHaveCount(0)
  await expect(checks(0)).toHaveCount(1)
  await expect(checks(5)).toHaveCount(1)
  const jobId = (await page.getByTestId("train-job-id").innerText()).trim()
  const job = await (await request.get(`/api/de/train-runs/${jobId}`)).json()
  expect(job.job_id).toBe(Number(jobId))
  await expect(page.getByTestId("train-state")).not.toHaveText("상태를 읽는 중…", { timeout: 30_000 })
})
