import { expect, test } from "@playwright/test"

// 모델 상세의 파일 내려받기 단추(0221) — 고른 판의 모델 · 데이터셋 파일 이름 · 크기 · 꼴이 단추에 보이고,
// 단추가 가리키는 중계가 파일 머리글을 넘기고, 파일 정보가 없는 판은 단추가 막히고 까닭 줄이 보이는지. 값은 지어낸 견본(e2e/fixtures/detail-engine.mjs)이다.
//
//   pnpm 은 쓰지 않는다(node_modules 가 링크일 수 있다). frontend 에서:
//   node_modules/.bin/next build
//   node e2e/fixtures/detail-engine.mjs 3221
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3221 DE_API_URL=http://127.0.0.1:3221 node_modules/.bin/next start -H 127.0.0.1 -p 3220   (사람 스택 포트 3000 · 3100 에 닿지 않는다)
//   E2E_BASE_URL=http://127.0.0.1:3220 node_modules/.bin/playwright test e2e/model-files.spec.ts
//   (브라우저를 띄우는 시험이라 앞뒤로 PC 자리 잠금: test-slot.ps1 acquire / release)
//
// 보는 것: 모델 71 = 단추 둘이 이름 · 크기 · 꼴(CSV)을 보이고 내려받기 요청이 200 · content-disposition · x-content-sha256 으로 오고 중계가 그 밖의 머리글(set-cookie)은 넘기지 않음 ·
//   파일이 실제로 받아짐 / 모델 55 = 데이터셋 단추가 막히고 까닭 줄(「12-07 앞 등록」) · 데이터셋 요청은 404 registration.no_dataset_file /
//   모델 80 = files 칸이 없는 옛 응답이라 둘 다 막힘 / 견본(가짜) 모델 상세에는 단추 영역이 없음 / 좁은 폭 넘침 0.
// 못 보는 것: 진짜 등록 서비스와 객체 저장소 · 공개 범위로 막히는 403 · 큰 파일(수백 MB)을 흘리는 속도 · 받은 파일의 지문(서비스 시험과 검수 방이 본다).

test("모델 상세: 단추 둘에 이름 · 크기 · 꼴이 보이고 내려받기가 파일 머리글과 함께 받아진다", async ({ page }) => {
  await page.goto("/models/reg-71")
  const box = page.getByTestId("model-files")
  await expect(box).toBeVisible()
  await expect(box).toContainText("파일 내려받기")

  const model = page.getByTestId("download-model-file")
  const dataset = page.getByTestId("download-dataset-file")
  await expect(model).toContainText("모델 파일 내려받기")
  await expect(model).toContainText("thickness-model.zip · 5.0 MB")
  await expect(dataset).toContainText("데이터셋 파일 내려받기")
  await expect(dataset).toContainText("두께 학습 데이터.csv · 1.2 MB · CSV")
  await expect(model).toHaveAttribute("href", "/api/model-registrations/71/files/model")
  await expect(dataset).toHaveAttribute("href", "/api/model-registrations/71/files/dataset")
  await expect(page.getByTestId("download-model-file-reason")).toHaveCount(0)
  await expect(page.getByTestId("download-dataset-file-reason")).toHaveCount(0)

  // 중계가 받은 머리글: 파일 이름 · 지문이 오고, 서비스가 보낸 그 밖의 머리글은 넘어오지 않는다
  const res = await page.request.get("/api/model-registrations/71/files/dataset")
  expect(res.status()).toBe(200)
  expect(res.headers()["content-type"]).toBe("text/csv")
  expect(decodeURIComponent(res.headers()["content-disposition"] ?? "")).toBe("attachment; filename*=UTF-8''두께 학습 데이터.csv")
  expect(res.headers()["x-content-sha256"]).toBe("cd".repeat(32))
  expect(res.headers()["set-cookie"]).toBeUndefined()
  expect(await res.text()).toBe("a,b\n1,2\n")
  const modelRes = await page.request.get("/api/model-registrations/71/files/model")
  expect(modelRes.headers()["x-content-sha256"]).toBe("ab".repeat(32))

  // 단추를 누르면 브라우저가 서비스가 정한 이름으로 받는다
  const [download] = await Promise.all([page.waitForEvent("download"), dataset.click()])
  expect(download.suggestedFilename()).toBe("두께 학습 데이터.csv")
})

test("모델 상세: 데이터셋 파일이 없는 판은 데이터셋 단추가 막히고 까닭 줄이 보이며, 요청은 404 로 답한다", async ({ page }) => {
  await page.goto("/models/reg-55")
  await expect(page.getByTestId("download-model-file")).toContainText("fault-model.zip · 20 KB")
  await expect(page.getByTestId("download-model-file")).toHaveAttribute("href", "/api/model-registrations/55/files/model")
  const dataset = page.getByTestId("download-dataset-file")
  await expect(dataset).toBeDisabled()
  await expect(dataset).not.toHaveAttribute("href", /.+/)
  await expect(page.getByTestId("download-dataset-file-reason")).toHaveText("이 등록에는 데이터셋 파일이 없습니다(12-07 앞 등록)")
  await expect(page.getByTestId("download-model-file-reason")).toHaveCount(0)

  const res = await page.request.get("/api/model-registrations/55/files/dataset")
  expect(res.status()).toBe(404)
  expect((await res.json()).error.code).toBe("registration.no_dataset_file")
  // 판 번호 · 종류가 틀리면 서비스까지 가지 않고 400
  expect((await page.request.get("/api/model-registrations/55/files/input")).status()).toBe(400)
})

test("모델 상세: files 칸이 없는 옛 응답은 단추 둘이 모두 막히고 까닭이 보이며, 견본 모델에는 단추 영역이 없다", async ({ page }) => {
  await page.goto("/models/reg-80")
  await expect(page.getByTestId("model-files")).toBeVisible()
  await expect(page.getByTestId("download-model-file")).toBeDisabled()
  await expect(page.getByTestId("download-dataset-file")).toBeDisabled()
  await expect(page.getByTestId("download-model-file-reason")).toContainText("모델 파일 정보가 없습니다")
  await expect(page.getByTestId("download-dataset-file-reason")).toContainText("12-07 앞 등록")

  await page.goto("/models/predictive-maintenance")
  await expect(page.getByTestId("mock-banner")).toBeVisible() // 견본 줄이 실제로 그려졌다
  await expect(page.getByTestId("model-files")).toHaveCount(0)
})

test("모델 상세: 좁은 폭에서도 단추가 가로로 넘치지 않는다", async ({ page }) => {
  await page.goto("/models/reg-71")
  await expect(page.getByTestId("model-files")).toBeVisible()
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect.soft(over, `상세 ${width}`).toBeLessThanOrEqual(0)
  }
})
