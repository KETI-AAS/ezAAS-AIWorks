import { expect, test } from "@playwright/test"

import { openSetting, pickModel } from "./train-pick"

// 학습 넣기 일곱 단계(0189 이름 · 차례) 끝 시험 — 1 단계 「다음」 은 6 단계로 바로 가고(2 ~ 5 건너뜀), 단계 줄로 2 ~ 5 를 열면 「학습 데이터 서비스 연결 전」 을 보고 넘어간다.
// 1 · 2(데이터셋 고르기) · 6 · 7 은 진짜 길로 학습 잡까지 간다. 6 단계는 학습을 시작해도 머물고 끝나면 7 단계가 열린다. 가짜 응답 없음.
// 시험 스택에서만 돈다(사람 PoC 스택 금지). 이 시험은 잡이 만들어지는 데까지만 본다 — 끝까지 성공 · 실패는 train-submit.spec.ts 가 본다.
//   E2E_BASE_URL · E2E_TRAIN_COMPOSITION_ID(학습할 수 있는 판의 짝) · E2E_TRAIN_DATASET_ID(그 판으로 만든 AI-Ready 데이터셋)
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}

const NAMES = ["모델 고르기", "데이터 올리기", "열 뜻 잇기", "데이터 검사", "자동 전처리", "학습 실행", "결과 확인"]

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
  await expect(page.getByTestId("train-step-gate")).toHaveText("먼저 모델을 선택하세요")
  await expect(page.getByTestId("train-step-1")).toBeVisible()

  // 1 단계: 진짜 모델 카드 고르기 · 계약. 「선택한 모델로 진행하기」 는 2 ~ 5 를 건너뛰고 6 단계로 간다.
  await pickModel(page, composition)
  await expect(page.getByTestId("train-model-contract")).toBeVisible()
  await page.getByTestId("train-model-next").click()
  await expect(page.getByTestId("train-step-6")).toBeVisible()

  // 단계 줄로 2 단계: 진짜 데이터셋 고르기 + 연결 전 업로드(눌러도 아무 일 없음)
  await items.nth(1).getByRole("button").click()
  await expect(page.getByTestId("train-step-2")).toBeVisible()
  await page.getByTestId("train-dataset").selectOption(dataset)
  await expect(page.getByTestId("train-pending-banner")).toContainText("학습 데이터 서비스 연결 전")
  await expect(page.getByTestId("train-pending-body-2")).toHaveAttribute("inert", "")
  await expect(page.locator('[data-testid="train-pending-body-2"] input[type=file]')).toHaveCount(1) // 9월 부품 그대로
  await expect(page.getByText("데이터를 올렸습니다")).toHaveCount(0) // 가짜 완료 없음

  // 3 · 4 · 5 단계: 연결 전 표시 + 건너뛰기
  for (const n of [3, 4, 5]) {
    await page.getByTestId("train-next").click()
    await expect(page.getByTestId(`train-step-${n}`)).toBeVisible()
    await expect(page.getByTestId("train-pending-banner")).toContainText("학습 데이터 서비스 연결 전")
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
  // 2 단계에서 고른 데이터셋이 6 단계 「이 학습의 바탕」 에 그대로 있다
  await expect(page.getByTestId("train-dataset")).toHaveValue(dataset)
  // 하이퍼파라미터 차례: 직접 설정 타일을 눌러야 반복 칸이 나온다
  await openSetting(page, "params")
  await page.getByTestId("train-intensity").getByRole("button", { name: /직접 설정/ }).click()
  await page.getByTestId("train-param-iterations").fill("100")
  // 데이터 분할 차례: 분할 방식 · 난수 시드(접힘)
  await openSetting(page, "split")
  await page.getByTestId("train-split-method").selectOption("random")
  await page.getByTestId("train-seed-more").locator("summary").click()
  await page.getByTestId("train-seed").fill("42")
  // 비율 칸은 읽기 칸이고 손잡이 둘로 맞춘다(학습 70 · 검증 10 · 테스트 20)
  await page.getByTestId("train-handle-a").fill("70")
  await page.getByTestId("train-handle-b").fill("80")
  await expect(page.getByTestId("train-ratio-train")).toHaveValue("70")
  await expect(page.getByTestId("train-ratio-valid")).toHaveValue("10")
  await expect(page.getByTestId("train-ratio-test")).toHaveValue("20")
  // 평가 지표 차례
  await openSetting(page, "criterion")
  await page.getByTestId("train-metric").selectOption("roc_auc")
  await page.getByTestId("train-threshold").fill("0.4")
  // 요약 차례: 고른 값이 한 줄씩 보이고 「학습 시작」 은 여기에만 있다
  await expect(page.getByTestId("train-submit")).toHaveCount(0)
  await openSetting(page, "summary")
  await expect(page.getByTestId("train-review-params")).toContainText("100")
  const sent = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/de/train-runs")
  await page.getByTestId("train-submit").click()
  const posted = await sent
  const body = posted.request().postDataJSON()
  expect(body).toMatchObject({ aas_composition_id: Number(composition), ai_ready_dataset_id: Number(dataset) })
  const jobId = String((await posted.json()).job_id)
  // 시작해도 6 단계에 머문다(끝나야 7 단계)
  await expect(page.getByTestId("train-step-6")).toBeVisible()
  // 학습 중: 6 단계에 머문 채 프로그램 출력 줄이 보인다(줄은 컨테이너가 찍고 몇 초 뒤 읽힌다)
  await expect(page.getByTestId("train-output-line").first()).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId("train-run-step")).toBeVisible()
  // 끝 처리까지 30 초를 넘길 때가 있다(36 초 실측) — train-submit 과 같은 90 초를 둔다
  await expect(page.getByTestId("train-step-7")).toBeVisible({ timeout: 90_000 })
  await expect(page.getByTestId("train-result-step")).toBeVisible()
  // 7 단계: ✓ 는 끝낸 1 · 6 단계뿐, 연결 전 단계는 그대로
  for (const i of [1, 2, 3, 4]) await expect(checks(i)).toHaveCount(0)
  await expect(checks(0)).toHaveCount(1)
  await expect(checks(5)).toHaveCount(1)
  const job = await (await request.get(`/api/de/train-runs/${jobId}`)).json()
  expect(job.job_id).toBe(Number(jobId))
  await expect(page.getByTestId("train-band")).not.toContainText("학습 중", { timeout: 30_000 })
  // 끝난 것을 화면이 알면 머리띠 칩도 같이 내려간다
  await expect(page.getByTestId("activity-chip")).toHaveCount(0, { timeout: 1_000 })
  // 7 단계 「자세한 학습 기록」 에 프로그램 출력 줄이 엔진이 가진 만큼 남는다
  await page.getByTestId("train-detail").locator("summary").click()
  const logs = await (await request.get(`/api/de/train-runs/${jobId}/logs?after=0&limit=2000`)).json()
  expect(logs.lines.length).toBeGreaterThan(0)
  await expect(page.getByTestId("train-output-line")).toHaveCount(logs.lines.length, { timeout: 15_000 })
})
