import { expect, test } from "@playwright/test"

import { openSetting, pickModel } from "./train-pick"

// 보안 문맥이 아닌 화면(http://서버주소)에서도 「학습 시작」 이 학습 요청을 보낸다 — 가짜 응답(실제 엔진 값이 아니다).
// localhost 는 늘 보안 문맥이라, 그런 화면에 없는 crypto.randomUUID 를 초기 스크립트로 지워 흉내 낸다.
//
// 서버: 가짜 엔진 look 판(분류 모델 판 2 · 짝 3)과 이 가지를 지은 next start. 브라우저가 부르는 엔진 답은 page.route 로 흉내 낸다.
//   node e2e/fixtures/fake-engine.mjs 3158 look
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 DE_API_URL=http://127.0.0.1:3158 pnpm exec next start -H 127.0.0.1 -p 3157
//   E2E_BASE_URL=http://127.0.0.1:3157 pnpm exec playwright test e2e/train-insecure-context.spec.ts

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) })

test("crypto.randomUUID 가 없는 화면에서 「학습 시작」 → 학습 POST 1 · 진행 표시 (가짜 응답)", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined, configurable: true })
  })
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))

  await page.route(/\/api\/de\/model-versions\/\d+\/train-contract$/, (r) =>
    r.fulfill(
      json({
        ai_model_version_id: 2,
        trainable: true,
        reason: null,
        algorithm: "catboost",
        framework: "catboost",
        problem_type: "binary_classification",
        features: [{ name: "회전 속도", dtype: "float", unit: null, train_min: null, train_max: null, allowed_values: null, is_required: true }],
        target: { name: "고장 여부", dtype: "int", labels: ["0", "1"] },
        params: [],
        provenance: "real",
      }),
    ),
  )
  await page.route(/\/api\/de\/train-algorithms$/, (r) =>
    r.fulfill(
      json({
        algorithms: [{ algorithm: "catboost", framework: "catboost", problem_types: ["binary_classification"], params: [] }],
        metrics: { binary_classification: [{ name: "accuracy", higher_is_better: true }] },
        split_methods: ["random"],
      }),
    ),
  )
  await page.route(/\/api\/de\/ai-ready-datasets/, (r) =>
    r.fulfill(
      json({
        items: [{ ai_ready_dataset_id: 5, dataset_build_id: 1, name: "설비 고장 기록", version: "1", format: "csv", record_count: 5200, column_count: 2, build_ai_model_version_id: 2, size_bytes: 400000, created_at: "2026-12-01T00:00:00Z" }],
        next_before: null,
      }),
    ),
  )
  await page.route(/\/api\/admin\/jobs/, (r) => r.fulfill(json({ items: [], next_before: null })))

  const keys: string[] = []
  await page.route(
    (u) => u.pathname.startsWith("/api/de/train-runs"),
    (r) => {
      const req = r.request()
      const p = new URL(req.url()).pathname
      if (req.method() === "POST" && p === "/api/de/train-runs") {
        keys.push(req.headers()["idempotency-key"] ?? "")
        return r.fulfill(json({ job_id: 51, kind: "train", status: "queued" }, 202))
      }
      if (/\/events$/.test(p)) return r.abort() // 쪽지 흐름을 끊어 다시 읽기로 간다
      if (/\/logs$/.test(p)) return r.fulfill(json({ lines: [], next_after: 0, more: false, finished: false, truncated: false, dropped_lines: 0, expired: false }))
      return r.fulfill(json({ job_id: 51, kind: "train", status: "running", processed: 1, total: 100, attempt: 1, max_attempts: 3, restarted: false, silent_seconds: 0, error: null, provenance: "real" }))
    },
  )

  await page.goto("/training/start")
  expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe("undefined") // 흉내가 실제로 걸렸다
  await pickModel(page, 3)
  await page.getByTestId("train-model-next").click()
  await page.getByTestId("train-dataset").selectOption("5")
  await openSetting(page, "criterion")
  await page.getByTestId("train-metric").selectOption("accuracy")
  await openSetting(page, "summary")
  await page.getByTestId("train-submit").click()

  await expect(page.getByTestId("train-state")).toBeVisible()
  await expect(page.getByTestId("train-cancel")).toBeVisible()
  await expect(page.getByTestId("train-step-6")).toBeVisible()
  expect(keys).toHaveLength(1)
  expect(keys[0]).toMatch(/^k-[0-9a-z]+-[0-9a-z]*$/) // 대신 키 길로 갔다
  expect(keys[0].length).toBeLessThanOrEqual(200)
  expect(errors).toEqual([])
})
