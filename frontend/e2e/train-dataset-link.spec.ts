import { expect as baseExpect, test, type Page } from "@playwright/test"

import { openSetting, pickModel } from "./train-pick"

// 0245: 등록 때 올린 데이터셋 파일이 학습 데이터셋으로 이어졌는지 — 등록 결과의 한 줄 · 학습 화면의 데이터셋 칸 · 「학습 시작」 이 꺼진 까닭.
// 서버는 가짜 엔진 trainds 판(e2e/fixtures/fake-engine.mjs)이 등록 행을 준다: 판 2(짝 3) = 이어짐(AI-Ready 번호 91) · 판 22(짝 33) = 열 어긋남(target_value · LOT_ID) · 판 23 = 이어지지 않음(타깃 열이 정해지지 않음).
//   node e2e/fixtures/fake-engine.mjs 3158 trainds
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 DE_API_URL=http://127.0.0.1:3158 pnpm exec next start -H 127.0.0.1 -p 3157
//   E2E_BASE_URL=http://127.0.0.1:3157 pnpm exec playwright test e2e/train-dataset-link.spec.ts
// 학습 계약 · 알고리즘 · AI-Ready 목록은 브라우저가 부르는 길이라 page.route 로 흉내 낸다(가짜 응답 — 실제 엔진 값이 아니다).
// 목록 대역은 엔진처럼 ai_model_version_id 로 거른다: 판 2 에만 91 번 데이터셋이 있고 판 22 는 비어 있다.
// 「영어 없음」 단언은 그 줄이 실제로 그려졌다는 한글 단언 뒤에만 둔다(오류-패턴 2).
const expect = baseExpect.configure({ timeout: 15_000 })

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) })

const PARAMS = [{ name: "iterations", type: "int", default: 500, minimum: 1, maximum: 10000 }]

async function fakeEngineReads(page: Page) {
  await page.route(/\/api\/de\/model-versions\/(\d+)\/train-contract$/, (r) => {
    const v = Number(/model-versions\/(\d+)\//.exec(r.request().url())?.[1])
    return r.fulfill(
      json({
        ai_model_version_id: v,
        trainable: true,
        reason: null,
        algorithm: "catboost",
        framework: "catboost",
        problem_type: "binary_classification",
        features: [{ name: "공정 온도", dtype: "float", unit: null, train_min: null, train_max: null, allowed_values: null, is_required: true }],
        target: { name: "고장 여부", dtype: "int", labels: ["0", "1"] },
        params: PARAMS,
        provenance: "real",
      }),
    )
  })
  await page.route(/\/api\/de\/train-algorithms$/, (r) =>
    r.fulfill(
      json({
        algorithms: [{ algorithm: "catboost", framework: "catboost", problem_types: ["binary_classification"], params: PARAMS }],
        metrics: { binary_classification: [{ name: "accuracy", higher_is_better: true }] },
        split_methods: ["random", "time_based"],
      }),
    ),
  )
  await page.route(/\/api\/de\/ai-ready-datasets/, (r) => {
    const v = Number(new URL(r.request().url()).searchParams.get("ai_model_version_id"))
    const items =
      v === 2
        ? [
            {
              ai_ready_dataset_id: 91,
              dataset_build_id: 1,
              name: "설비 고장 기록",
              version: "1",
              format: "csv",
              record_count: 5200,
              column_count: 5,
              build_ai_model_version_id: 2,
              size_bytes: 400000,
              created_at: "2026-12-07T00:00:00Z",
            },
          ]
        : []
    return r.fulfill(json({ items, next_before: null }))
  })
  await page.route(/\/api\/admin\/jobs/, (r) => r.fulfill(json({ items: [], next_before: null })))
}

test("이어짐: 등록 결과에 이어졌다는 줄 · 학습 데이터셋 칸에 그 데이터셋이 보인다", async ({ page }) => {
  await page.goto("/register/result/2")
  const line = page.getByTestId("register-training-dataset")
  await expect(line).toHaveText("학습 데이터셋으로 이어짐 — 학습 화면의 데이터셋 칸에서 이 데이터셋을 고를 수 있습니다.")
  await expect(line).toHaveAttribute("data-state", "linked")

  await fakeEngineReads(page)
  await page.goto("/training/start")
  await pickModel(page, 3)
  await page.getByTestId("train-model-next").click()
  await expect(page.getByTestId("train-run-step")).toBeVisible()
  await openSetting(page, "data")
  const option = page.getByTestId("train-dataset").locator("option", { hasText: "설비 고장 기록" })
  await expect(option).toHaveCount(1)
  await expect(page.getByTestId("train-dataset-empty")).toHaveCount(0)
})

test("열 어긋남: 등록 결과에 「다른 칸」 줄 · 학습 데이터셋 칸과 꺼진 까닭이 같은 줄이고 학습 시작은 꺼져 있다", async ({ page }) => {
  await page.goto("/register/result/22")
  const line = page.getByTestId("register-training-dataset")
  // 줄이 그려졌다는 한글 단언이 먼저, 그다음에 낱말 검사
  await expect(line).toContainText("다른 칸")
  await expect(line).toContainText("target_value(데이터셋에 없음)")
  await expect(line).toContainText("LOT_ID(모델에 없음)")
  await expect(line).toContainText("학습 데이터셋으로 잇지 않았습니다.")
  await expect(line).toHaveAttribute("data-state", "column_mismatch")
  await expect(line).not.toContainText("column_mismatch")

  await fakeEngineReads(page)
  await page.goto("/training/start")
  await pickModel(page, 33)
  await page.getByTestId("train-model-next").click()
  await expect(page.getByTestId("train-run-step")).toBeVisible()
  await openSetting(page, "data")
  const empty = page.getByTestId("train-dataset-empty")
  await expect(empty).toContainText("다른 칸: target_value(데이터셋에 없음) · LOT_ID(모델에 없음)")
  await expect(page.getByTestId("train-dataset")).toHaveCount(0)

  await openSetting(page, "summary")
  await expect(page.getByTestId("train-submit")).toBeDisabled()
  await expect(page.getByTestId("train-blocked-text")).toContainText("다른 칸: target_value(데이터셋에 없음) · LOT_ID(모델에 없음)")
  await expect(page.getByTestId("train-blocked-fix")).toContainText("열을 모델 입력 · 타깃에 맞춘 데이터셋 파일로 모델을 다시 등록하세요.")
  await expect(page.getByTestId("train-blocked-register")).toBeVisible()
})

test("이어지지 않음: 서비스의 까닭 낱말이 아니라 우리말 한 줄이 나온다", async ({ page }) => {
  await page.goto("/register/result/23")
  const line = page.getByTestId("register-training-dataset")
  await expect(line).toHaveText("타깃 열이 정해지지 않아 학습 데이터셋으로 잇지 않았습니다.")
  await expect(page.getByTestId("registration-result")).not.toContainText("target_unknown")
  await expect(page.getByTestId("registration-result")).not.toContainText("not_linked")
})
