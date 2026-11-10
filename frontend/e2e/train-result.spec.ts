import { createHash, randomUUID } from "node:crypto"

import { expect, test, type APIRequestContext } from "@playwright/test"

// 학습 결과 끝 시험. 가짜 응답 없음. 시험 스택에서만 돈다(사람 PoC 스택 금지).
// 보는 것: 화면 판정 = 엔진 report 의 판정 · 번호 칸 값 = 엔진 report 값 · 목록에 없는 칸 0개 · 내려받은 파일 sha256 = 머리글 = 기록 해시
//   · 미달 판의 머리글(x-train-validation-verdict · x-produced-model-version-id).
// 못 보는 것: 「판정 안 함」 판(단위 시험만 본다) · 큰 파일 흘림(엔진 쪽이 본다).
// 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.
//   E2E_BASE_URL  이 가지의 Next 서버(시험 스택을 가리킴)
//   E2E_TRAIN_COMPOSITION_ID  올린 판의 짝 번호
//   E2E_TRAIN_DATASET_ID      쓸 수 있는 AI-Ready 데이터셋 번호
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}

type Report = {
  run: { status: string }
  result: { validation_verdict: string; primary_metric_value: unknown; input_data_hash: string; produced_model_version_id?: unknown }
  model_file: { content_hash: string; file_name: string }
}

async function submitAndWait(request: APIRequestContext, composition: string, dataset: string, threshold: number): Promise<number> {
  const res = await request.post("/api/de/train-runs", {
    headers: { "Idempotency-Key": randomUUID() },
    data: {
      aas_composition_id: Number(composition),
      ai_ready_dataset_id: Number(dataset),
      algorithm: "catboost",
      hyperparameters: { iterations: 100, depth: 4, learning_rate: 0.1 },
      target_name: "Machine failure",
      problem_type: "binary_classification",
      split: { method: "random", train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42 },
      requested_gpus: 0,
      validation: { metric: "f1", threshold },
    },
  })
  expect(res.status()).toBeLessThan(300)
  const id = Number((await res.json()).job_id)
  expect(id).toBeGreaterThan(0)
  const deadline = Date.now() + 120_000
  for (;;) {
    const job = await (await request.get(`/api/de/train-runs/${id}`)).json()
    if (["succeeded", "failed", "cancelled"].includes(job.status)) return id
    if (Date.now() > deadline) throw new Error(`잡 ${id} 가 120초 안에 끝나지 않았다(${job.status})`)
    await new Promise((r) => setTimeout(r, 2000))
  }
}

test("실제 엔진: 통과 판 · 미달 판의 결과 화면 값 = 엔진 report, 내려받은 파일 해시 = 기록", async ({ page, request }) => {
  test.setTimeout(420_000)
  const composition = need("E2E_TRAIN_COMPOSITION_ID")
  const dataset = need("E2E_TRAIN_DATASET_ID")
  const runs = [
    { id: await submitAndWait(request, composition, dataset, 0.4), kind: "passed" },
    { id: await submitAndWait(request, composition, dataset, 0.9), kind: "below_threshold" },
  ]

  let compared = 0
  for (const run of runs) {
    const report: Report = await (await request.get(`/api/de/train-runs/${run.id}/report`)).json()
    expect(report.result.validation_verdict).toBe(run.kind)

    await page.goto(`/training/runs/${run.id}`)
    await expect(page.getByTestId("train-verdict")).toHaveAttribute("data-kind", report.result.validation_verdict, { timeout: 30_000 })
    const value = (no: number) => page.getByTestId(`report-value-${no}`)
    await expect(value(312)).toHaveText(String(report.result.primary_metric_value))
    await expect(value(304)).toHaveText(report.result.input_data_hash)
    await expect(value(407)).toHaveText(report.model_file.content_hash)
    await expect(value(108)).toHaveText(report.run.status)
    const produced = report.result.produced_model_version_id
    await expect(value(303)).toHaveText(typeof produced === "number" ? String(produced) : "엔진 기록 없음")
    compared += 5

    // 엔진 몸통에 화면 목록에 없는 칸이 없다 — 어긋나면 여기서 빨개진다.
    await expect(page.getByTestId("report-row-unlisted")).toHaveCount(0)
    await expect(page.locator('[data-missing="true"]')).toHaveCount(0)
    expect(await page.locator('[data-testid^="report-row-"]').count()).toBe(101)

    const href = await page.getByTestId("train-download").getAttribute("href")
    expect(href).toBe(`/api/de/train-runs/${run.id}/model-file`)
    const file = await request.get(href!)
    expect(file.status()).toBe(200)
    const sha = createHash("sha256").update(await file.body()).digest("hex")
    expect(sha).toBe(file.headers()["x-content-sha256"])
    expect(sha).toBe(report.model_file.content_hash)
    const disposition = decodeURIComponent(file.headers()["content-disposition"] ?? "")
    expect(disposition).toContain(report.model_file.file_name)
    if (run.kind === "below_threshold") {
      expect(file.headers()["x-train-validation-verdict"]).toBe("below_threshold")
      expect(file.headers()["x-produced-model-version-id"]).toBe("none")
    }
  }
  expect(compared).toBeGreaterThan(0)
})
