import { createHash, randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"

import { expect, test, type APIRequestContext } from "@playwright/test"
import { readinessWord } from "../lib/register/code-words"
import { trainPlanFor, type TrainPlan } from "./train-contract-of"

import { readZipJson } from "./zip-entry"

// 「느린 끝 시험」 — 상한 120초(개발 지도 8-6). 학습을 가짜로 줄이지 않는다. 다른 브라우저 시험(60초)과 따로 돌린다.
// 학습 결과 화면 → 묶음 · AASX 받기 → 「등록」 한 번 → 모델 판 ready · real → 그 판의 기준 입력 답 = 묶음 reference/output.json.
// 가짜 응답 없음. 시험 스택(엔진 · 등록 서비스 · 객체 저장소)과 그것을 가리키는 Next 서버가 떠 있어야 한다. 사람 PoC 스택에 대고 돌리지 않는다.
// 보는 것:
//   · 통과 학습 한 판(문턱 f1 0.4)의 결과 화면에 받기 단추 둘과 기준 줄 안내가 있고, 누르면 받은 파일 sha256 = 응답 머리글 X-Content-SHA256
//   · 「등록」 한 번 → 201 · state=created · skipped 0 → 화면 「등록됨 — 모델 판 N」 · 추론 화면 링크 = /models/reg-N/deploy
//   · 엔진 결과 produced_model_version_id = N · 올리기(준비) 잡 succeeded · 출처 real
//   · 그 판에 묶음 reference/input.json 을 보내 받은 답 = reference/output.json(받은 묶음 zip 에서 시험이 직접 읽음)
//   · 화면을 새로고침해도 「등록됨」 · 같은 판 · 같은 학습을 다시 등록해도 같은 판 번호(state=already, 새 판 0)
// 못 보는 것: 미달 학습(받기는 되고 「등록」 단추가 꺼짐 — train-result.spec.ts 의 두 판이 화면을 보고, 서비스의 409 는 서비스 단위 시험이 본다) · 시험 조각 2000줄 대조 · 정답 일치율(검증 세션이 끝단과 같은 방법으로 한다) · 준비 안 받아짐(「다시 준비」) ·
//   정리됨 · 저장소 안 닿음(단위 시험이 낱말 옮기기를 본다) · 문턱 없이 학습한 판(단위 시험이 상태를 본다) · 큰 묶음 흘림 시간.
// 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.
//   E2E_BASE_URL  이 가지의 Next 서버(시험 스택을 가리킴)
//   E2E_TRAIN_COMPOSITION_ID  올린 판의 짝 번호
//   E2E_TRAIN_DATASET_ID      쓸 수 있는 AI-Ready 데이터셋 번호
//   E2E_TRAIN_TARGET          (선택) 그 판의 학습 계약이 정한 정답 열 이름. 없으면 "Machine failure". 0068 시험 스택 준비 판은 machine_failure.
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}

type Report = { result: { validation_verdict: string; produced_model_version_id: number | null } }
type Registered = {
  state: string
  ai_model_version_id: number
  aas_composition_id: number | null
  prepare: { job_id: number; status: string } | null
  prepare_error: unknown
  skipped: unknown[] | null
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

async function register(request: APIRequestContext, jobId: number) {
  return request.post(`/api/train-runs/${jobId}/registration`, {
    headers: { "X-Model-Name": encodeURIComponent(`끝 시험 학습 ${jobId}`), "X-Task-Type": "Classification" },
  })
}

const sha256 = (buf: Buffer) => createHash("sha256").update(buf).digest("hex")

let versionSeen: number | null = null

test.afterAll(async ({ playwright }) => {
  if (versionSeen === null) return
  const ctx = await playwright.request.newContext({ baseURL: need("E2E_BASE_URL") })
  try {
    await ctx.post(`/api/de/model-versions/${versionSeen}/sleep`)
  } finally {
    await ctx.dispose()
  }
})

test("느린 끝 시험 — 실제 엔진: 통과 학습을 받아 보고 「등록」 한 번 → ready · real → 기준 입력 답 = 묶음의 답", async ({ page, request }) => {
  test.setTimeout(120_000)
  const composition = need("E2E_TRAIN_COMPOSITION_ID")
  const dataset = need("E2E_TRAIN_DATASET_ID")
  const plan = await trainPlanFor(request, dataset)
  const passedId = await submitAndWait(request, composition, dataset, 0.4, plan)
  const report: Report = await (await request.get(`/api/de/train-runs/${passedId}/report`)).json()
  expect(report.result.validation_verdict).toBe("passed")
  expect(report.result.produced_model_version_id).toBeNull()

  // 1. 받기 — 받은 파일 sha256 = 응답 머리글(엔진 행 해시)
  await page.goto(`/training/runs/${passedId}`)
  await expect(page.getByTestId("train-verdict")).toHaveAttribute("data-kind", "passed", { timeout: 30_000 })
  await expect(page.getByTestId("train-artifacts")).toContainText("「참조」 폴더")
  // 받기 단추는 누를 때 같은 주소를 한 번 먼저 연다(probe: GET 후 몸통 cancel) 다음 앵커로 받는다.
  // 첫 GET 에서 엔진이 실제로 읽은 바이트는 브라우저에서 잴 수 없다(응답의 content-length 는 파일 크기일 뿐 흐른 양이 아니다).
  // 이 시험을 돌린 세션이 시험 스택 엔진 로그 · 저장소 접근 기록에서 이 시각의 GET 둘을 맞대 증거 폴더에 둔다.
  const bytes: Record<string, Buffer> = {}
  const paths: Record<string, string> = {}
  for (const kind of ["bundle", "aasx"] as const) {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId(`train-artifact-${kind}`).click()])
    paths[kind] = (await dl.path())!
    bytes[kind] = await readFile(paths[kind])
    const head = await request.get(`/api/de/train-runs/${passedId}/artifacts/${kind}`)
    expect(head.status()).toBe(200)
    expect(sha256(bytes[kind])).toBe(head.headers()["x-content-sha256"])
    expect(head.headers()["x-train-validation-verdict"]).toBe("passed")
    expect(head.headers()["x-produced-model-version-id"]).toBe("none")
  }
  const reference = readZipJson(paths.bundle, "reference/input.json") as Record<string, unknown>[]
  const expected = readZipJson(paths.bundle, "reference/output.json") as unknown[]
  expect(reference.length).toBeGreaterThan(0)
  expect(expected.length).toBe(reference.length)

  // 2. 「등록」 한 번
  const registered = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith(`/api/train-runs/${passedId}/registration`),
    { timeout: 60_000 },
  )
  await page.getByTestId("train-register").click()
  const res = await registered
  expect(res.status()).toBe(201)
  const body = (await res.json()) as Registered
  expect(body.state).toBe("created")
  expect(body.skipped).toEqual([])
  expect(body.prepare_error).toBeNull()
  const v = body.ai_model_version_id
  versionSeen = v
  await expect(page.getByTestId("train-registered")).toContainText(`등록했습니다 — 모델 버전 ${v}`)
  // 새 모델 이름 = 「원래 모델 이름 · 학습 작업 번호」(학습의 바탕이 된 판의 모델 이름)
  const baseVersion = (report as unknown as { run: { base_ai_model_version_id: number } }).run.base_ai_model_version_id
  const rows = ((await (await request.get("/api/model-registrations?limit=200")).json()) as { items: { ai_model_version_id: number; name: string }[] }).items
  const baseName = rows.find((r) => r.ai_model_version_id === baseVersion)?.name
  expect(baseName).toBeTruthy()
  expect(rows.find((r) => r.ai_model_version_id === v)?.name).toBe(`${baseName} · 학습 ${passedId}`)
  await expect(page.getByTestId("train-register-deploy")).toHaveAttribute("href", `/models/reg-${v}/deploy`)

  // 3. 엔진 쪽 — 학습이 그 판에 이어졌고, 올리기(준비)가 real 로 끝난다
  const after: Report = await (await request.get(`/api/de/train-runs/${passedId}/report`)).json()
  expect(after.result.produced_model_version_id).toBe(v)
  const jobId = body.prepare!.job_id
  const deadline = Date.now() + 60_000
  let prep: { status: string; provenance?: string | null } = { status: "queued" }
  while (Date.now() < deadline) {
    prep = await (await request.get(`/api/de/prep-jobs/${jobId}`)).json()
    if (prep.status === "succeeded" || prep.status === "failed") break
    await new Promise((r) => setTimeout(r, 2000))
  }
  expect(prep.status).toBe("succeeded")
  expect(prep.provenance).toBe("real")
  // 「등록」 뒤 줄은 「시작했습니다」 에서 멈추지 않고 새로고침 없이 준비 판정까지 따라간다
  await expect(page.getByTestId("train-register-readiness")).toHaveText(`추론 준비: ${readinessWord("ready")}`, { timeout: 30_000 })

  // 4. 그 판의 기준 입력 답 = 묶음 reference/output.json
  // 꺼진 모델은 요청이 깨운다(503 + Retry-After). 같은 Idempotency-Key 로 깨어날 때까지 다시 부른다.
  const key = randomUUID()
  const predictDeadline = Date.now() + 60_000
  let predicted = await request.post(`/api/de/model-versions/${v}/predict`, {
    headers: { "Idempotency-Key": key },
    data: { aas_composition_id: body.aas_composition_id, rows: reference },
    timeout: 60_000,
  })
  while (predicted.status() === 503 && Date.now() < predictDeadline) {
    await new Promise((r) => setTimeout(r, Math.max(1, Number(predicted.headers()["retry-after"] ?? 3)) * 1000))
    predicted = await request.post(`/api/de/model-versions/${v}/predict`, {
      headers: { "Idempotency-Key": key },
      data: { aas_composition_id: body.aas_composition_id, rows: reference },
      timeout: 60_000,
    })
  }
  expect(predicted.status()).toBe(200)
  const answer = (await predicted.json()) as { predictions: unknown[]; provenance?: string }
  expect(answer.provenance).toBe("real")
  expect(answer.predictions).toEqual(expected)

  // 5. 새로고침 · 같은 학습 다시 등록 — 같은 판, 새 판 0
  await page.reload()
  await expect(page.getByTestId("train-registered")).toContainText(`등록했습니다 — 모델 버전 ${v}`, { timeout: 30_000 })
  await expect(page.getByTestId("train-register")).toHaveCount(0)
  const again = await register(request, passedId)
  expect(again.status()).toBe(200)
  const againBody = (await again.json()) as Registered
  expect(againBody.state).toBe("already")
  expect(againBody.ai_model_version_id).toBe(v)
})
