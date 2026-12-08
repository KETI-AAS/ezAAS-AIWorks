import { expect, test, type Page } from "@playwright/test"

import { openSetting, pickModel } from "./train-pick"

// 0252: 학습 6단계 하이퍼파라미터 처음 값 = 모델 AAS 학습 설정 값(있으면) · 엔진 기본값(없으면) · 칸마다 출처 줄 ·
// 범위 밖 AAS 값은 열자마자 칸 오류 · 학습 넣기 본문의 hyperparameters_source. 가짜 응답 — 값은 모두 지어낸 견본이다.
// 못 보는 것: 등록 서비스가 실제로 주는 AAS 를 읽는 서버 길(app/api/aas-hyperparameters 의 vitest 가 본다) · 엔진 접수(엔진 시험이 본다).
//
// 서버: 가짜 엔진 look 판과 이 가지를 지은 next start(train-v1-look.spec.ts 와 같다 — 사람 스택 포트에 닿지 않는다).
//   node e2e/fixtures/fake-engine.mjs 3158 look
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 DE_API_URL=http://127.0.0.1:3158 next start -H 127.0.0.1 -p 3157
//   E2E_BASE_URL=http://127.0.0.1:3157 playwright test e2e/train-aas-params.spec.ts
// 브라우저가 부르는 엔진 답과 AAS 학습 설정 답(/api/aas-hyperparameters)은 page.route 로 흉내 낸다.

const COMPOSITION = 3
const VERSION = 2
const DATASET = 5
const PARAMS = [
  { name: "iterations", type: "int", default: 500, minimum: 1, maximum: 10000 },
  { name: "depth", type: "int", default: 6, minimum: 1, maximum: 16 },
  { name: "learning_rate", type: "float", default: 0.05, minimum: 0.001, maximum: 1 },
  { name: "l2_leaf_reg", type: "float", default: 3, minimum: 0, maximum: 100 },
]
const FROM = "AIModelNameplate / AITypeSpecificInformation / Hyperparameter / Hyperparameter"
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) })

type Aas = { kind: "found"; values: Record<string, string>; from: string; skipped: number } | { kind: "none"; reason: string }

async function mock(page: Page, aas: Aas, posted: { body: Record<string, unknown> | null }) {
  await page.route(/\/api\/aas-hyperparameters\/\d+$/, (r) => r.fulfill(json({ ai_model_version_id: VERSION, ...aas })))
  await page.route(/\/api\/de\/model-versions\/\d+\/train-contract$/, (r) =>
    r.fulfill(
      json({
        ai_model_version_id: VERSION,
        trainable: true,
        reason: null,
        algorithm: "catboost",
        framework: "catboost",
        problem_type: "binary_classification",
        features: [{ name: "주축 온도", dtype: "float", unit: null, train_min: null, train_max: null, allowed_values: null, is_required: true }],
        target: { name: "고장 여부", dtype: "int", labels: ["0", "1"] },
        params: PARAMS,
        provenance: "real",
      }),
    ),
  )
  await page.route(/\/api\/de\/train-algorithms$/, (r) =>
    r.fulfill(
      json({
        algorithms: [{ algorithm: "catboost", framework: "catboost", problem_types: ["binary_classification"], params: PARAMS }],
        metrics: { binary_classification: [{ name: "accuracy", higher_is_better: true }] },
        split_methods: ["random"],
      }),
    ),
  )
  await page.route(/\/api\/de\/ai-ready-datasets/, (r) =>
    r.fulfill(
      json({
        items: [{ ai_ready_dataset_id: DATASET, dataset_build_id: 1, name: "설비 고장 기록", version: "1", format: "csv", record_count: 5200, column_count: 2, build_ai_model_version_id: VERSION, size_bytes: 400000, created_at: "2026-12-01T00:00:00Z" }],
        next_before: null,
      }),
    ),
  )
  await page.route(/\/api\/admin\/jobs/, (r) => r.fulfill(json({ items: [], next_before: null })))
  await page.route(
    (u) => u.pathname.startsWith("/api/de/train-runs"),
    (r) => {
      const req = r.request()
      if (req.method() === "POST") {
        posted.body = req.postDataJSON() as Record<string, unknown>
        return r.fulfill(json({ job_id: 61, kind: "train", status: "queued" }, 202))
      }
      return r.abort()
    },
  )
}

async function openParams(page: Page) {
  await page.goto("/training/start")
  await expect(page.getByTestId("train-workbench")).toBeVisible()
  await pickModel(page, COMPOSITION)
  await page.getByTestId("train-model-next").click()
  await expect(page.getByTestId("train-run-step")).toBeVisible()
  await openSetting(page, "params")
  await expect(page.getByTestId("train-param-iterations")).toBeVisible()
}

const source = (page: Page, name: string) => page.getByTestId(`train-param-source-${name}`)

test("AAS 에 학습 설정 넷이 있으면 처음 값 넷이 AAS 값이고 칸마다 「AAS 에서」 — 그대로 넣으면 출처 aas, 고치면 user (가짜 응답)", async ({ page }) => {
  const posted: { body: Record<string, unknown> | null } = { body: null }
  await mock(page, { kind: "found", values: { iterations: "300", depth: "4", learning_rate: "0.08", l2_leaf_reg: "5" }, from: FROM, skipped: 0 }, posted)
  await openParams(page)
  await page.getByTestId("train-advanced").locator("summary").click()
  const want = { iterations: "300", depth: "4", learning_rate: "0.08", l2_leaf_reg: "5" }
  for (const [name, value] of Object.entries(want)) {
    await expect(page.getByTestId(`train-param-${name}`)).toHaveValue(value)
    await expect(source(page, name)).toHaveText("출처: AAS 에서 (모델 학습 설정)")
    await expect(source(page, name)).toHaveAttribute("data-from", FROM)
  }
  await expect(page.getByTestId("train-param-note")).toHaveCount(0)

  await openSetting(page, "summary")
  await expect(page.getByTestId("train-review")).toContainText("처음 값 4개는 모델 AAS 학습 설정에서")
  await page.getByTestId("train-submit").click()
  await expect.poll(() => posted.body).not.toBeNull()
  expect(posted.body).toMatchObject({ hyperparameters: { iterations: 300, depth: 4, learning_rate: 0.08, l2_leaf_reg: 5 }, hyperparameters_source: "aas" })

  // 새 판에서 한 칸을 고치면 그 칸 출처가 「직접 입력」 이고 본문 출처는 user
  posted.body = null
  await openParams(page)
  await page.getByTestId("train-param-iterations").fill("800")
  await expect(source(page, "iterations")).toHaveText("출처: 직접 입력 · AAS 값은 300")
  await openSetting(page, "summary")
  await page.getByTestId("train-submit").click()
  await expect.poll(() => posted.body).not.toBeNull()
  expect(posted.body).toMatchObject({ hyperparameters: { iterations: 800, depth: 4, learning_rate: 0.08, l2_leaf_reg: 5 }, hyperparameters_source: "user" })
})

test("AAS 값이 엔진 범위 밖이면 엔진 기본값으로 돌리지 않고 열자마자 그 칸 오류 — 세부 설정이 펼쳐져 있다 (가짜 응답)", async ({ page }) => {
  await mock(page, { kind: "found", values: { iterations: "300", depth: "40" }, from: FROM, skipped: 0 }, { body: null })
  await openParams(page)
  await expect(page.getByTestId("train-advanced")).toHaveAttribute("open", "")
  await expect(page.getByTestId("train-param-depth")).toHaveValue("40")
  await expect(page.getByTestId("train-error-param:depth")).toHaveText("트리 깊이 (depth): 1 이상 16 이하 이어야 합니다. (모델 AAS 학습 설정 값 40)")
  await expect(source(page, "learning_rate")).toHaveText("출처: 엔진 기본값 0.05")
  await page.getByTestId("train-param-depth").fill("8")
  await expect(page.getByTestId("train-error-param:depth")).toHaveCount(0)
})

test("AAS 에 학습 설정이 없으면 엔진 기본값 · 출처 「엔진 기본값」 · 까닭 한 줄, 본문에 출처를 싣지 않는다 (가짜 응답)", async ({ page }) => {
  const posted: { body: Record<string, unknown> | null } = { body: null }
  await mock(page, { kind: "none", reason: "모델 AAS 에 학습 설정 칸이 없어 엔진 기본값으로 채웠습니다." }, posted)
  await openParams(page)
  await expect(page.getByTestId("train-param-note")).toHaveText("모델 AAS 에 학습 설정 칸이 없어 엔진 기본값으로 채웠습니다.")
  await expect(page.getByTestId("train-param-iterations")).toHaveValue("500")
  await expect(source(page, "iterations")).toHaveText("출처: 엔진 기본값 500")
  await openSetting(page, "summary")
  await page.getByTestId("train-submit").click()
  await expect.poll(() => posted.body).not.toBeNull()
  expect(posted.body).toMatchObject({ hyperparameters: {} })
  expect(posted.body).not.toHaveProperty("hyperparameters_source")
})
