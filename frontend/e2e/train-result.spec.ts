import { createHash, randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"

import { expect, test, type APIRequestContext } from "@playwright/test"
import { trainPlanFor, type TrainPlan } from "./train-contract-of"

// 학습 결과 끝 시험. 가짜 응답 없음. 시험 스택에서만 돈다(사람 PoC 스택 금지).
// 보는 것: 프레임워크·판 칸(218 · 219) = 엔진 값 = 결과의 라이브러리 판 · 저장소 상태 present · 「등록」 링크 · 단추를 실제로 눌러 받은 파일 sha256 = 기록 해시
//   · 「등록」 단추: 통과 판 켜짐 · 미달 판 꺼짐 + 까닭 글
//   · 화면 판정 = 엔진 report 의 판정 · 번호 칸 값 = 엔진 report 값 · 목록에 없는 칸 0개 · 내려받은 파일 sha256 = 머리글 = 기록 해시
//   · 미달 판의 머리글(x-train-validation-verdict · x-produced-model-version-id).
// 못 보는 것: 「정리됨」 · 「없음」 · 「알 수 없음」 낱말(단위 시험과 엔진 통합 시험이 본다) · 「판정 안 함」 판(단위 시험만 본다) · 큰 파일 흘림(엔진 쪽이 본다).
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
  recipe: { framework: string | null; framework_version: string | null }
  result: {
    validation_verdict: string
    primary_metric_value: unknown
    input_data_hash: string
    produced_model_version_id?: unknown
    library_versions: Record<string, string>
  }
  model_file: { content_hash: string; file_name: string; file_state: string }
}

async function submitAndWait(request: APIRequestContext, composition: string, dataset: string, threshold: number, plan: TrainPlan): Promise<number> {
  const res = await request.post("/api/de/train-runs", {
    headers: { "Idempotency-Key": randomUUID() },
    data: {
      aas_composition_id: Number(composition),
      ai_ready_dataset_id: Number(dataset),
      ai_model_version_id: plan.versionId,
      algorithm: plan.algorithm, // 짝 계약에서(박아 둔 catboost 대신 — 관제 11-26)
      hyperparameters: plan.hyperparameters,
      target_name: plan.target,
      problem_type: plan.problemType,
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
    if (["succeeded", "failed", "canceled"].includes(job.status)) return id
    if (Date.now() > deadline) throw new Error(`잡 ${id} 가 120초 안에 끝나지 않았다(${job.status})`)
    await new Promise((r) => setTimeout(r, 2000))
  }
}

test("실제 엔진: 통과 판 · 미달 판의 결과 화면 값 = 엔진 report, 내려받은 파일 해시 = 기록", async ({ page, request }) => {
  test.setTimeout(420_000)
  const composition = need("E2E_TRAIN_COMPOSITION_ID")
  const dataset = need("E2E_TRAIN_DATASET_ID")
  const plan = await trainPlanFor(request, dataset)
  const runs = [
    { id: await submitAndWait(request, composition, dataset, 0.4, plan), kind: "passed" },
    { id: await submitAndWait(request, composition, dataset, 0.9, plan), kind: "below_threshold" },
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
    // 합격 임계값 미달은 엔진이 작업을 실패(training.below_threshold)로 끝낸다 — 지표 값과 모델 파일은 남는다.
    const passed = run.kind === "passed"
    expect(report.run.status).toBe(passed ? "succeeded" : "failed")
    await expect(value(108)).toHaveText(passed ? "완료" : "실패")
    const produced = report.result.produced_model_version_id
    await expect(value(303)).toHaveText(typeof produced === "number" ? String(produced) : "기록 없음")
    compared += 5

    // 218 프레임워크 · 219 판: 엔진이 더한 칸. 판은 결과의 라이브러리 판 전부 안의 같은 라이브러리 값과 같다.
    expect(report.recipe.framework).toBe(plan.framework)
    expect(report.recipe.framework_version).not.toBeNull()
    expect(report.recipe.framework_version).toBe(report.result.library_versions[plan.framework])
    await expect(value(218)).toHaveText(String(report.recipe.framework))
    await expect(value(219)).toHaveText(String(report.recipe.framework_version))
    expect(report.model_file.file_state).toBe("present")
    await expect(value(415)).toHaveText("있음")

    // 엔진 몸통에 화면 목록에 없는 칸이 없다 — 어긋나면 여기서 빨개진다.
    await expect(page.getByTestId("report-row-unlisted")).toHaveCount(0)
    await expect(page.locator('[data-missing="true"]')).toHaveCount(0)
    // 109 = 잡 32 + 요청 설정 19 + 결과 25 + 모델 파일 15 + 컨테이너 17 + 로그 1 (이벤트는 표라 행이 아니다)
    expect(await page.locator('[data-testid^="report-row-"]').count()).toBe(109)

    // 「등록」: 통과 판은 켜져 있고(누르지 않는다 — 누르는 것은 train-register.spec.ts), 미달 판은 꺼져 있고 까닭 글이 있다
    await expect(page.getByTestId("train-register-manual")).toHaveAttribute("href", "/register")
    if (run.kind === "passed") {
      await expect(page.getByTestId("train-register")).toBeEnabled()
    } else {
      await expect(page.getByTestId("train-register")).toBeDisabled()
      // 화면 글은 lib/training/register-view.ts BELOW_TEXT(말씨 묶음 1 에서 「문턱」 → 「합격 기준」)
      await expect(page.getByTestId("train-register-off-reason")).toContainText("합격 임계값 미달")
    }
    const href = await page.getByTestId("train-download").getAttribute("href")
    expect(href).toBe(`/api/de/train-runs/${run.id}/model-file`)
    // 단추를 실제로 눌러 받은 파일의 sha256 = 기록 해시
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("train-download").click()])
    const clicked = createHash("sha256").update(await readFile((await download.path())!)).digest("hex")
    expect(clicked).toBe(report.model_file.content_hash)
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
