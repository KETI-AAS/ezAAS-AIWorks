import { expect, test, type Page, type Route } from "@playwright/test"

import { fillSteps, mockDatasetUpload } from "./helpers/register-step2"
import { openSetting, pickModel } from "./train-pick"

// 긴 요청(모델 등록 · 학습 시작)을 공급자가 쥐는지: 걸기 → 다른 화면 → 위 띠 칩 → 끝 토스트 → 눌러 결과(등록은 새 주소 /register/result/<판>).
// 엔진 · 등록 서비스의 브라우저 쪽 응답은 모두 page.route 로 흉내 낸다(가짜 응답). 서버가 읽는 등록 행(결과 주소 · 학습 시작의 모델 목록)은 가짜 서버가 받는다:
//   node e2e/fixtures/fake-engine.mjs 3158
//   DE_API_URL=http://127.0.0.1:3158 REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 next start -H 127.0.0.1 -p 3157   (사람 스택 포트에 닿지 않는다)
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })
const emptyJobs = { items: [], next_before: null }

function acceptDialogs(page: Page) {
  page.on("dialog", (d) => void d.accept())
}

const prop = (idShort: string, value: string) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const STRUCTURE = {
  assetAdministrationShells: [
    {
      modelType: "AssetAdministrationShell",
      id: "urn:e2e:aas:1",
      idShort: "StructShell",
      assetInformation: { assetKind: "Instance" },
      submodels: [
        { type: "ModelReference", keys: [{ type: "Submodel", value: "urn:e2e:sm:ds" }] },
        { type: "ModelReference", keys: [{ type: "Submodel", value: "urn:e2e:sm:model" }] },
      ],
    },
  ],
  submodels: [
    { modelType: "Submodel", id: "urn:e2e:sm:ds", idShort: "AIDataset", submodelElements: [prop("DatasetName", "e2e-struct-set"), prop("Version", "5.0")] },
    { modelType: "Submodel", id: "urn:e2e:sm:model", idShort: "AIModelNameplate", submodelElements: [prop("Version", "9.9"), prop("Framework", "torch-e2e")] },
  ],
  conceptDescriptions: [],
}
const HUB_LIST = {
  items: [
    {
      instance_key: 501,
      name: "허브 모터 PdM",
      contains: ["AID", "AIMN"],
      status: "success",
      aas_identifier: "urn:e2e:hub:aas",
      aas_id_short: "HubAAS",
      asset_id: "urn:e2e:hub:asset",
      platform: "ezAAS Hub",
      updated_at: "2026-11-13T05:10:23+00:00",
      submodel_count: 2,
      deleted: false,
    },
  ],
  total: 1,
  total_not_deleted: 1,
  limit: 20,
  offset: 0,
  sync: {
    as_of: "2026-11-13T05:40:17+00:00",
    stalled: false,
    consecutive_failures: 0,
    last_attempt_at: "2026-11-13T05:40:17+00:00",
    last_error: null,
    newest_hub_updated_at: "2026-11-13T05:10:23+00:00",
  },
}

test("등록 중 다른 화면으로 가도 칩에 남아 요청이 이어지고, 끝나면 「결과 보기」 가 새 주소의 결과 화면으로 간다 (가짜 응답)", async ({ page }) => {
  acceptDialogs(page)
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let posts = 0
  await page.route("**/api/admin/jobs*", (r) => json(r, 200, emptyJobs))
  await page.route(/\/api\/hub-instances(\?.*)?$/, (r) => json(r, 200, HUB_LIST))
  await page.route(/\/api\/hub-instances\/\d+\/environment$/, (r) => json(r, 200, { instance_key: 501, deleted: false, environment: STRUCTURE }))
  await page.route("**/api/model-registrations", async (r) => {
    posts += 1
    await gate // 등록이 서버에서 도는 동안(모델 zip 을 올리고 AASX 로 포장하는 동안)
    await json(r, 201, {
      ai_model_id: 11,
      ai_model_version_id: 22,
      aas_composition_id: 33,
      aas_instance_id: 44,
      prepare: { job_id: 7, status: "queued" },
      prepare_error: null,
      skipped: [],
      dataset: { ai_dataset_id: 5, aid_version_id: 8, name: "e2e 데이터", version: "1.0", reused: false, notes: [] },
    })
  })
  // 결과 화면이 읽는 엔진 쪽: 판 22 의 올리기 검사 잡 7(이미 끝남 — 열린 SSE 없이)
  await page.route("**/api/de/model-versions/22", (r) =>
    json(r, 200, { ai_model_version_id: 22, prepare: { job_id: 7, status: "succeeded", error: null }, serving: { state: "off", desired_state: "off", changed_at: null } }),
  )
  await mockDatasetUpload(page) // 「등록」 이 먼저 부르는 데이터셋 파일 올리기
  await page.route("**/api/de/prep-jobs/7", (r) => json(r, 200, { job_id: 7, kind: "prep", status: "succeeded", error: null }))
  await page.route("**/api/model-registrations/22/train-contract", (r) => json(r, 200, { ai_model_version_id: 22, status: "unchanged", notice: null }))

  await page.goto("/register")
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible()
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "bundle.zip", mimeType: "application/zip" } })
  await page.getByTestId("register-final").click()

  // 요청이 나가는 동안 칩에 「등록 중」 · 앱 안 이동 확인은 보통 글
  await expect(page.getByTestId("activity-chip")).toContainText("등록 중")
  await expect(page.getByTestId("register-final")).toBeDisabled()
  await page.getByTestId("main-nav").getByRole("link", { name: "모델 학습" }).click()
  const dialog = page.getByTestId("leave-dialog")
  await expect(dialog).toContainText("이동해도 계속 진행됩니다") // 앱 안 이동은 등록 요청을 끊지 않는다 — 보통 글
  await dialog.getByRole("button", { name: "이동" }).click()
  await expect(page).toHaveURL(/\/training$/)
  await expect(page.getByTestId("activity-chip")).toContainText("등록 중")
  await page.screenshot({ path: "test-results/requests-chip-등록-칩.png" })
  expect(posts).toBe(1)

  // 서버가 등록을 끝낸다 → 화면이 없어도 끝 알림 → 눌러 새 주소의 결과
  release()
  const toast = page.locator("[data-sonner-toast]")
  await expect(toast).toContainText("모델 등록 완료")
  await expect(page.getByTestId("activity-chip")).toHaveCount(0)
  await toast.getByRole("button", { name: "결과 보기" }).click()
  await expect(page).toHaveURL(/\/register\/result\/22$/)
  const result = page.getByTestId("registration-result")
  await expect(result).toContainText("등록했습니다")
  await expect(result).toContainText("22")
  await expect(page.getByTestId("prep-job")).toBeVisible()
  await page.screenshot({ path: "test-results/requests-chip-등록-결과-주소.png" })

  // 주소가 있으니 새로고침해도 같은 결과가 다시 붙는다
  await page.reload()
  await expect(page.getByTestId("registration-result")).toContainText("등록했습니다")
  await expect(page.getByTestId("prep-job")).toBeVisible()
})

test("새로고침이 끊은 등록은 「끊김」 으로 한 번만 알린다 (저장해 둔 줄 · 가짜 응답)", async ({ page }) => {
  acceptDialogs(page)
  await page.route("**/api/admin/jobs*", (r) => json(r, 200, emptyJobs))
  // 등록이 올라가던 중 새로고침한 직후의 화면을 그대로 만든다: 이 탭의 저장소에 요청 몫 「진행 중」 한 줄(처음 한 번만 심는다).
  await page.addInitScript(() => {
    if (sessionStorage.getItem("e2e-seeded")) return
    sessionStorage.setItem("e2e-seeded", "1")
    const job = { id: "register-x", type: "register", status: "running", title: "모터 모델", updatedAt: Date.now(), startedAt: Date.now() - 5000, breaksOnLeave: true }
    sessionStorage.setItem("activity-store-v1", JSON.stringify({ jobs: [job], unread: 0 }))
  })
  await page.goto("/models")
  const toast = page.locator("[data-sonner-toast]")
  await expect(toast).toContainText("모델 등록 끊김")
  await expect(page.getByTestId("activity-chip")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "알림" })).toContainText("1")

  // 한 번만: 다시 새로고침해도 되풀이되지 않는다
  await page.reload()
  await expect(page.getByRole("button", { name: "알림" })).toContainText("1")
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0)
})

test("학습을 시작하면 바로 칩에 오르고 주소가 학습 잡 화면이 되며, 다른 화면에서 끝나면 「결과 보기」 가 그 학습 잡 화면으로 간다 (가짜 응답)", async ({ page }) => {
  acceptDialogs(page)
  let done = false
  let started = false
  const job = (o: Record<string, unknown>) => ({
    kind: "train", status: "running", processed: 1, total: 4, cancel_requested: false, error: null,
    created_at: new Date().toISOString(), started_at: new Date().toISOString(), finished_at: null, queue_position: null,
    user_id: 1, ai_model_version_id: 2, job_id: 5, ...o,
  })
  await page.route("**/api/admin/jobs*", (r) =>
    json(r, 200, { items: started ? [done ? job({ status: "succeeded", processed: 4, finished_at: new Date().toISOString() }) : job({})] : [], next_before: null }),
  )
  await page.route("**/api/de/model-versions/2/train-contract", (r) =>
    json(r, 200, {
      ai_model_version_id: 2, trainable: true, reason: null, algorithm: "catboost", framework: null, problem_type: "classification",
      features: [{ name: "x", dtype: "float" }], target: { name: "y", dtype: null, labels: null }, params: [], provenance: "real",
    }),
  )
  await page.route("**/api/de/train-algorithms", (r) => json(r, 200, { algorithms: [] }))
  await page.route("**/api/de/ai-ready-datasets*", (r) =>
    json(r, 200, {
      items: [{ ai_ready_dataset_id: 9, dataset_build_id: 1, name: "e2e 데이터", version: "1", format: "csv", record_count: 10, column_count: 2, build_ai_model_version_id: 2, size_bytes: 10, created_at: new Date().toISOString() }],
      next_before: null,
    }),
  )
  await page.route("**/api/de/train-runs", (r) => {
    started = true
    return json(r, 202, { job_id: 5, kind: "train", status: "queued" })
  })
  await page.route("**/api/de/train-runs/5*", (r) => json(r, 404, {}))

  const stepper = page.getByTestId("train-stepper").getByRole("listitem")
  await page.goto("/training/start")
  // 화면이 살아나기 전에 고르면 다시 비워진다 — 고른 판의 학습 계약이 읽혀 보일 때까지 다시 고른다.
  await expect(async () => {
    await pickModel(page, 3)
    await expect(page.getByTestId("train-contract-trainable")).toBeVisible({ timeout: 1500 })
  }).toPass()
  await stepper.nth(1).getByRole("button").click()
  await page.getByTestId("train-dataset").selectOption("9")
  await stepper.nth(5).getByRole("button").click()
  await openSetting(page, "summary")
  await page.getByTestId("train-submit").click()

  // 시작하는 순간: 칩 · 주소가 학습 잡 화면
  await expect(page.getByTestId("activity-chip")).toContainText("학습 중")
  await expect(page).toHaveURL(/\/training\/runs\/5$/)
  await page.screenshot({ path: "test-results/requests-chip-학습-칩.png" })

  // 다른 화면으로 가고, 거기서 학습이 끝난다 → 끝 알림 → 눌러 학습 잡 화면
  await page.getByTestId("main-nav").getByRole("link", { name: "모델 학습" }).click()
  await page.getByTestId("leave-dialog").getByRole("button", { name: "이동" }).click()
  await expect(page).toHaveURL(/\/training$/)
  done = true
  const toast = page.locator("[data-sonner-toast]")
  await expect(toast).toContainText("모델 학습 완료", { timeout: 6000 })
  await expect(page.getByTestId("activity-chip")).toHaveCount(0)
  await toast.getByRole("button", { name: "결과 보기" }).click()
  await expect(page).toHaveURL(/\/training\/runs\/5$/)
  await expect(page.getByRole("heading", { name: "학습 작업 5" })).toBeVisible()
})
