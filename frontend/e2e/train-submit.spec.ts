import { expect, test, type Locator, type Page } from "@playwright/test"

import { algorithmName, dtypeName, problemName } from "../lib/training/korean-names"
import { openSetting, pickModel as pickCard } from "./train-pick"

// 학습 넣기 끝 시험(0189 새 흐름: 1 단계 카드 · 6 단계 학습 실행 · 7 단계 결과) — 고른 모델 판의 학습 계약으로 넣는 길. 가짜 응답 없음. 시험 스택에서만 돈다(사람 PoC 스택 금지).
// 보는 것: 계약 칸 = 엔진 학습 계약 · 잠긴 셋(알고리즘 · 문제 종류 · 정답 열) = 계약 값이고 고칠 칸이 아니다 ·
//   데이터셋 고르기 = 그 판으로 만든 것만(다른 판으로 만든 것은 없다) · 실제 나간 POST /api/de/train-runs 본문 ·
//   엔진 기록의 꼴 빌린 판 = 고른 판 · 판정 통과 · 문턱 미달 실패 코드 · 결과 화면 · 학습할 수 없는 판은 꺼진 단추 + 엔진 까닭.
// 기대값은 화면이 실제로 받은 엔진 응답과, 시험이 중계를 거쳐 엔진에서 따로 읽은 값이다(화면 글을 기대값으로 쓰지 않는다).
// 짝은 올리기 길로 올린 것을 쓴다(시험 스택 시드 짝은 「올린 모델」 목록에 없다). 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.
//   E2E_BASE_URL                    이 가지의 Next 서버(시험 스택을 가리킴)
//   E2E_TRAIN_COMPOSITION_ID        학습할 수 있는 판의 짝
//   E2E_TRAIN_DATASET_ID            그 판으로 만든 AI-Ready 데이터셋
//   E2E_UNTRAINABLE_COMPOSITION_ID  학습할 수 없는 판의 짝
//   E2E_OTHER_DATASET_ID            다른 판으로 만든 AI-Ready 데이터셋(목록에 나오면 안 된다)
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}

type Contract = {
  ai_model_version_id: number
  trainable: boolean
  reason: string | null
  algorithm: string | null
  problem_type: string | null
  features: { name: string; dtype: string }[]
  target: { name: string; labels: string[] | null } | null
  params: { name: string; default: number | string }[]
}

const CONTRACT_PATH = /^\/api\/de\/model-versions\/(\d+)\/train-contract$/

// 짝을 고르고, 그때 화면이 실제로 받은 학습 계약 응답을 돌려준다.
async function pickModel(page: Page, composition: string): Promise<Contract> {
  await page.goto("/training/start")
  await expect(page.getByTestId("train-workbench")).toBeVisible()
  const got = page.waitForResponse((r) => CONTRACT_PATH.test(new URL(r.url()).pathname) && r.request().method() === "GET")
  await pickCard(page, composition)
  const res = await got
  expect(res.status()).toBe(200)
  return (await res.json()) as Contract
}

// 학습 넣기는 일곱 단계. 위쪽 단계 이름을 눌러 간다 — 1 모델 · 2 데이터셋 고르기 · 6 학습 실행(설정 + 넣기 + 진행) · 7 결과 확인.
async function goStep(page: Page, n: number) {
  await page.getByTestId("train-stepper").getByRole("listitem").nth(n - 1).getByRole("button").click()
  await expect(page.getByTestId(`train-step-${n}`)).toBeVisible()
}

async function notAnInput(loc: Locator) {
  const tag = await loc.evaluate((e) => e.tagName)
  expect(["INPUT", "SELECT", "TEXTAREA"]).not.toContain(tag)
}

async function expectContractPanel(page: Page, c: Contract) {
  const panel = page.getByTestId("train-model-contract")
  await expect(panel.getByTestId("train-contract-trainable")).toHaveAttribute("data-trainable", String(c.trainable))
  await expect(page.getByText("엔진은 아직 학습 계약을 따로 주지 않는다")).toHaveCount(0)
  if (c.algorithm) await expect(panel.getByTestId("train-contract-algorithm")).toContainText(algorithmName(c.algorithm))
  if (c.problem_type) await expect(panel.getByTestId("train-contract-problem-type")).toContainText(problemName(c.problem_type))
  if (c.target) await expect(panel.getByTestId("train-contract-target")).toContainText(c.target.name)
  for (const l of c.target?.labels ?? []) await expect(panel.getByTestId("train-contract-labels")).toContainText(l)
  const rows = panel.getByTestId("train-contract-feature")
  await expect(rows).toHaveCount(c.features.length)
  for (const [i, f] of c.features.entries()) {
    await expect(rows.nth(i)).toHaveAttribute("data-order", String(i + 1))
    await expect(rows.nth(i)).toContainText(f.name)
    await expect(rows.nth(i)).toContainText(dtypeName(f.dtype))
  }
}

async function submit(page: Page, dataset: string, threshold: string) {
  await goStep(page, 2)
  await page.getByTestId("train-dataset").selectOption(dataset)
  await goStep(page, 6)
  // 하이퍼파라미터 차례: 반복 칸은 늘 보이고, 고를 타일은 없다
  await openSetting(page, "params")
  await expect(page.getByTestId("train-intensity").getByRole("button")).toHaveCount(0)
  await page.getByTestId("train-param-iterations").fill("100")
  // 데이터 분할 차례: 분할 방식 · 난수 시드(접힘)
  await openSetting(page, "split")
  await page.getByTestId("train-split-method").selectOption("random")
  await page.getByTestId("train-seed-more").locator("summary").click()
  await page.getByTestId("train-seed").fill("42")
  // 비율 칸은 읽기 칸이다 — 손잡이 둘로 학습 70 · 검증 10 · 테스트 20 을 맞춘다
  await page.getByTestId("train-handle-a").fill("70")
  await page.getByTestId("train-handle-b").fill("80")
  await expect(page.getByTestId("train-ratio-train")).toHaveValue("70")
  await expect(page.getByTestId("train-ratio-valid")).toHaveValue("10")
  await expect(page.getByTestId("train-ratio-test")).toHaveValue("20")
  // 평가 지표 차례
  await openSetting(page, "criterion")
  await page.getByTestId("train-metric").selectOption("roc_auc")
  await page.getByTestId("train-threshold").fill(threshold)
  await openSetting(page, "summary")
  const sent = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/de/train-runs")
  await page.getByTestId("train-submit").click()
  const posted = await sent
  const body = posted.request().postDataJSON()
  const jobId = String((await posted.json()).job_id)
  await expect(page.getByTestId("train-step-6")).toBeVisible() // 시작해도 6 단계에 머문다
  return { body, jobId }
}

test("실제 엔진: 고른 판의 계약으로 넣어 성공 · 미달 실패 · 결과 화면 · 다른 판 데이터셋 없음 · 학습할 수 없는 판은 막힘", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000)
  const composition = need("E2E_TRAIN_COMPOSITION_ID")
  const dataset = need("E2E_TRAIN_DATASET_ID")
  const untrainable = need("E2E_UNTRAINABLE_COMPOSITION_ID")
  const other = need("E2E_OTHER_DATASET_ID")

  // 1 학습할 수 있는 판: 계약 칸 · 잠긴 셋 · 설정 칸 = 엔진 계약
  const c = await pickModel(page, composition)
  expect(c.trainable).toBe(true)
  const direct = (await (await request.get(`/api/de/model-versions/${c.ai_model_version_id}/train-contract`)).json()) as Contract
  expect(direct.features).toEqual(c.features)
  await expectContractPanel(page, c)
  await goStep(page, 6)
  for (const [id, want] of [
    ["train-algorithm", algorithmName(String(c.algorithm))],
    ["train-problem-type", problemName(String(c.problem_type))],
    ["train-target", c.target?.name],
  ] as const) {
    await expect(page.getByTestId(id)).toContainText(String(want))
    await notAnInput(page.getByTestId(id))
  }
  // 반복 칸은 늘 보이고, 나머지 매개변수는 「세부 설정」 접힘 안에 있다(처음 닫힘) — 값은 계약의 기본값
  await openSetting(page, "params")
  await expect(page.getByTestId("train-param-iterations")).toBeVisible()
  await expect(page.getByTestId("train-advanced")).not.toHaveAttribute("open", /.*/)
  for (const p of c.params) await expect(page.getByTestId(`train-param-${p.name}`)).toHaveValue(String(p.default))

  // 2 데이터셋 고르기 = 그 판으로 만든 것만. 엔진 전체 목록(거르지 않음)의 빌드 판으로 따로 맞댄다.
  await goStep(page, 2)
  const ds = page.getByTestId("train-dataset")
  await expect(ds).toHaveJSProperty("tagName", "SELECT")
  await expect(ds.locator(`option[value="${dataset}"]`)).toHaveCount(1)
  await expect(ds.locator(`option[value="${other}"]`)).toHaveCount(0)
  // 「null」은 거른 목록의 모든 줄에서 본다 — 엔진이 비운 칸을 화면이 글자로 찍지 않는다(0061 고침의 단언).
  await expect(ds.locator("option", { hasText: "null" })).toHaveCount(0)
  const all =(await (await request.get("/api/de/ai-ready-datasets?limit=200")).json()) as {
    items: { ai_ready_dataset_id: number; build_ai_model_version_id: number | null }[]
  }
  const byId = new Map(all.items.map((i) => [String(i.ai_ready_dataset_id), i.build_ai_model_version_id]))
  expect(byId.get(other)).not.toBe(c.ai_model_version_id)
  const shown = (await ds.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))).filter((v) => v)
  expect(shown.length).toBeGreaterThan(0)
  for (const v of shown) expect(byId.get(v)).toBe(c.ai_model_version_id)

  // 3 넣기: 본문 = 계약 셋 + 고른 판, 설정은 바꾼 칸만 → 성공 · 꼴 빌린 판 = 고른 판 · 판정 통과
  const ok = await submit(page, dataset, "0.4")
  expect(ok.body).toMatchObject({
    aas_composition_id: Number(composition),
    ai_ready_dataset_id: Number(dataset),
    ai_model_version_id: c.ai_model_version_id,
    algorithm: c.algorithm,
    problem_type: c.problem_type,
    target_name: c.target?.name,
    split: { method: "random", train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42 },
    validation: { metric: "roc_auc", threshold: 0.4 },
  })
  expect(ok.body.hyperparameters).toEqual({ iterations: 100 })
  expect(ok.body).not.toHaveProperty("requested_gpus")
  await expect(page.getByTestId("train-step-7")).toBeVisible({ timeout: 90_000 })
  await expect(page.getByTestId("train-band")).toHaveAttribute("data-tone", "ok", { timeout: 30_000 })
  await expect(page.getByTestId("train-band")).toContainText("학습 완료")
  const okJob = await (await request.get(`/api/de/train-runs/${ok.jobId}`)).json()
  expect(okJob.status).toBe("succeeded")
  const report = await (await request.get(`/api/de/train-runs/${ok.jobId}/report`)).json()
  expect(report.run.base_ai_model_version_id).toBe(c.ai_model_version_id)
  expect(report.recipe.hyperparameters_source).toBe("user")
  expect(report.result.validation_verdict).toBe("passed")

  // 4 결과 화면이 그대로 열린다
  await page.goto(`/training/runs/${ok.jobId}`)
  await expect(page.getByTestId("train-verdict")).toHaveAttribute("data-kind", "passed", { timeout: 30_000 })
  const badge = (await page.getByTestId("train-provenance").innerText()).trim()
  expect(badge).toBe(okJob.provenance === "real" ? "실제 학습 결과" : okJob.provenance ? "예시 결과(실제 모델 값 아님)" : "실제 값인지 모름")

  // 5 같은 판 · 문턱 미달 → 엔진 실패 코드
  await pickModel(page, composition)
  const bad = await submit(page, dataset, "0.999")
  expect(bad.body.ai_model_version_id).toBe(c.ai_model_version_id)
  await expect(page.getByTestId("train-step-7")).toBeVisible({ timeout: 90_000 })
  await expect(page.getByTestId("train-band")).toHaveAttribute("data-tone", "bad", { timeout: 30_000 })
  await expect(page.getByTestId("train-band")).toContainText("학습 실패")
  const badJob = await (await request.get(`/api/de/train-runs/${bad.jobId}`)).json()
  expect(badJob.error.code).toBe("training.below_threshold")
  // 실패 코드 글은 학습 잡 화면이 보인다(7 단계 띠는 까닭 글만)
  await page.goto(`/training/runs/${bad.jobId}`)
  await expect(page.getByTestId("train-failure-message")).toHaveAttribute("data-code", "training.below_threshold", { timeout: 30_000 })

  // 6 학습할 수 없는 판: 꺼진 단추 + 엔진 까닭 낱말과 뜻
  const u = await pickModel(page, untrainable)
  expect(u.trainable).toBe(false)
  expect(u.reason).toBeTruthy()
  await expectContractPanel(page, u)
  await expect(page.getByTestId("train-contract-reason")).toHaveText(String(u.reason))
  await expect(page.getByTestId("train-contract-reason-text")).not.toBeEmpty()
  await goStep(page, 6)
  await expect(page.getByTestId("train-submit")).toBeDisabled()
  // 단추 곁에 왜 꺼졌는지와 할 일이 보인다(검수 45 · 60)
  await expect(page.getByTestId("train-blocked-text")).toContainText("학습할 수 없습니다")
  await expect(page.getByTestId("train-blocked-fix")).not.toBeEmpty()
  await goStep(page, 2)
  // 그 판으로 만든 데이터셋이 없다 — 고르기 대신 없음 글이고, 꺼진 칸 · 없음 글 · 계약 칸 어디에도 「null」 글자가 없다.
  await expect(page.getByTestId("train-dataset")).toHaveCount(0)
  await expect(page.getByTestId("train-dataset-empty")).toHaveText("이 모델 버전에 맞는 학습 데이터셋이 없습니다.")
  await expect(page.getByTestId("train-workbench")).not.toContainText("null")
})
