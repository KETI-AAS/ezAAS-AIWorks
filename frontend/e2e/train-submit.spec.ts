import { expect, test, type Page } from "@playwright/test"

// 학습 넣기 끝 시험. 가짜 응답 없음. 시험 스택에서만 돈다(사람 PoC 스택 금지) — 그 스택을 가리키는 개발 서버가 떠 있어야 한다.
// 보는 것: 화면에 넣은 값 = 실제 나간 POST /api/de/train-runs 본문 · 화면 상태/출처 = 엔진 GET 잡 본문 · 문턱 미달 실패 코드.
// 짝은 올리기 화면으로 먼저 올린 것을 쓴다(upload-to-inference.spec.ts 가 올린 판). 시험 스택 시드 짝은 AAS 인스턴스 행이 없어
// 「올린 모델」 목록에 나오지 않는다. E2E_TRAIN_COMPOSITION_ID 는 그 판의 짝 번호.
// 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.
//   E2E_BASE_URL  이 가지의 Next 개발 서버(시험 스택을 가리킴)
//   E2E_TRAIN_COMPOSITION_ID  올린 판의 짝 번호(목록에 없으면 실패)
//   E2E_TRAIN_DATASET_ID      쓸 수 있는 AI-Ready 데이터셋 번호
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}

async function fillAndSubmit(page: Page, composition: string, dataset: string, threshold: string) {
  await page.goto("/training/start")
  await expect(page.getByTestId("train-workbench")).toBeVisible()
  await page.getByTestId("train-composition").selectOption(composition)
  // 엔진(이 판)은 데이터셋 목록을 내준다 — 칸은 고르기여야 하고, 쓸 데이터셋이 그 목록에 있어야 한다. 번호 칸으로 내려가면 실패.
  // 읽는 동안의 꺼진 칸은 testid 가 달라(`train-dataset-loading`) 여기서 잡히지 않는다.
  const ds = page.getByTestId("train-dataset")
  await expect(ds).toHaveJSProperty("tagName", "SELECT")
  await expect(ds.locator(`option[value="${dataset}"]`)).toHaveCount(1)
  // 「null」은 목록의 모든 줄에서 본다 — 엔진이 판 · 행 수를 비운 데이터셋(시험 스택 개발도구 씨앗)은 쓸 데이터셋과 다른 줄이다.
  await expect(ds.locator("option", { hasText: "null" })).toHaveCount(0)
  await ds.selectOption(dataset)
  await page.getByTestId("train-problem-type").selectOption("binary_classification")
  await page.getByTestId("train-algorithm").selectOption("catboost")
  await page.getByTestId("train-param-iterations").fill("100")
  await page.getByTestId("train-param-depth").fill("4")
  await page.getByTestId("train-param-learning_rate").fill("0.1")
  await page.getByTestId("train-target").fill("Machine failure")
  await page.getByTestId("train-split-method").selectOption("random")
  await page.getByTestId("train-ratio-train").fill("0.7")
  await page.getByTestId("train-ratio-valid").fill("0.1")
  await page.getByTestId("train-ratio-test").fill("0.2")
  await page.getByTestId("train-seed").fill("42")
  await page.getByTestId("train-metric").selectOption("f1")
  await page.getByTestId("train-threshold").fill(threshold)

  const sent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/de/train-runs")
  await page.getByTestId("train-submit").click()
  const body = (await sent).postDataJSON()
  expect(body).toMatchObject({
    aas_composition_id: Number(composition),
    ai_ready_dataset_id: Number(dataset),
    algorithm: "catboost",
    hyperparameters: { iterations: 100, depth: 4, learning_rate: 0.1 },
    target_name: "Machine failure",
    problem_type: "binary_classification",
    split: { method: "random", train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42 },
    requested_gpus: 0,
    validation: { metric: "f1", threshold: Number(threshold) },
  })
  await expect(page.getByTestId("train-job-id")).toBeVisible({ timeout: 30_000 })
  return (await page.getByTestId("train-job-id").innerText()).trim()
}

test("실제 엔진: 학습을 넣어 성공(출처 = 엔진) · 문턱을 높이면 below_threshold 실패(코드 = 엔진)", async ({ page, request }) => {
  test.setTimeout(240_000)
  const composition = need("E2E_TRAIN_COMPOSITION_ID")
  const dataset = need("E2E_TRAIN_DATASET_ID")

  // 첫 판: 성공
  const ok = await fillAndSubmit(page, composition, dataset, "0.4")
  await expect(page.getByTestId("train-state")).toHaveText("성공", { timeout: 90_000 })
  const okJob = await (await request.get(`/api/de/train-runs/${ok}`)).json()
  expect(okJob.status).toBe("succeeded")
  const badge = (await page.getByTestId("train-provenance").innerText()).trim()
  expect(badge).toBe(okJob.provenance === "real" ? "real" : okJob.provenance ? "시뮬레이션 · 대역" : "출처 모름")

  // 둘째 판: 문턱 미달
  const bad = await fillAndSubmit(page, composition, dataset, "0.9")
  await expect(page.getByTestId("train-state")).toHaveText("실패", { timeout: 90_000 })
  const badJob = await (await request.get(`/api/de/train-runs/${bad}`)).json()
  expect(badJob.error.code).toBe("training.below_threshold")
  await expect(page.getByTestId("train-failure-code")).toHaveText("training.below_threshold")
})
