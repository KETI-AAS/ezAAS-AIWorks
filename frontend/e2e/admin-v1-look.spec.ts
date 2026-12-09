import { mkdirSync } from "node:fs"
import path from "node:path"

import { expect, test, type Page, type Route } from "@playwright/test"

import { MENU_AI, stripProperNouns } from "./fixtures/proper-nouns"

// 관리 화면(0191): 타일 다섯 · AAS 표 · 조치 · 「확인 필요」 탭을 세 폭에서 본다.
// 가짜 응답 — 모델 · 데이터셋 · 짝 · 작업은 모두 지어낸 견본이다(실제 등록 값이 아니다).
//
//   node e2e/fixtures/fake-engine.mjs 3158 list
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 DE_API_URL=http://127.0.0.1:3158 pnpm exec next start -H 127.0.0.1 -p 3157
//   E2E_BASE_URL=http://127.0.0.1:3157 E2E_SHOT_DIR=<png 를 둘 폴더> pnpm exec playwright test e2e/admin-v1-look.spec.ts

const SHOT_DIR = process.env.E2E_SHOT_DIR?.trim() ?? ""

test.beforeAll(() => {
  if (!SHOT_DIR) throw new Error("E2E_SHOT_DIR 이 없다")
  mkdirSync(SHOT_DIR, { recursive: true })
})

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

const view = (id: number, over: Record<string, unknown> = {}) => ({
  ai_model_version_id: id,
  prepare: { job_id: 40 + id, status: "succeeded", error: null, provenance: "real", scan_verdict: "clean" },
  readiness: { state: "ready", missing: null, conflicts: null },
  serving: { state: "off", desired_state: "off", changed_at: null },
  review: null,
  ...over,
})
const FAILED = view(22, {
  prepare: { job_id: 62, status: "failed", error: { code: "prep.trial_failed", message: "시험 실행 실패" }, provenance: "real" },
  readiness: null,
})
const PENDING = view(22, {
  prepare: { job_id: 62, status: "failed", error: { code: "prep.needs_review", message: "사람이 본다 — 의심: executable_name reference/run.sh" }, provenance: "real" },
})

/** 엔진 쪽 답을 브라우저에서 흉내 낸다. 모델 버전 2 는 확인됨, 22 는 second 가 정한다. */
async function fakeEngine(page: Page, second: unknown, jobs: unknown[] = []) {
  await page.route("**/api/admin/jobs*", (r) => json(r, 200, { items: jobs, next_before: null }))
  await page.route("**/api/de/model-versions/2", (r) => json(r, 200, view(2)))
  await page.route("**/api/de/model-versions/22", (r) => json(r, 200, second))
}

const tileCount = (page: Page, id: string) => page.getByTestId(`tile-${id}`).getByTestId("tile-count")
const modelRow = (page: Page, name: string) => page.getByTestId("aas-table").getByRole("row").filter({ hasText: name }).filter({ hasNotText: "+" })

for (const width of [1440, 1280, 390] as const) {
  test(`관리 ${width}px: 타일 수는 목록 응답과 같고 넘침 · 영어 · 화면 밖 단추가 없다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await fakeEngine(page, FAILED)
    await page.goto("/admin")
    for (const kind of ["datasets", "models", "pairs"]) {
      const body = (await (await page.request.get(`/api/catalog/${kind}`)).json()) as { items: unknown[] }
      await expect(tileCount(page, kind)).toHaveText(String(body.items.length))
    }
    await expect(tileCount(page, "pending")).toHaveText("0")
    await expect(tileCount(page, "failed")).toHaveText("1")
    await expect(modelRow(page, "설비 고장 분류 모델").getByTestId("aas-state")).toHaveText("확인됨")
    await expect(modelRow(page, "설비 전력 회귀 모델").getByTestId("aas-state")).toHaveText("검사 실패")
    await expect(page.getByRole("button", { name: "필터" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "편집" })).toHaveCount(0)
    await page.screenshot({ path: path.join(SHOT_DIR, `admin-${width}.png`), fullPage: true })

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, "가로 넘침").toBeLessThanOrEqual(0)
    // 표는 가로로 밀 수 있는 칸 안이라 문서 넘침으로 안 잡힌다 — 단추 · 탭이 화면 안에 있는지 따로 본다
    const outside = await page.getByTestId("aas-table").evaluate((el) =>
      [...el.querySelectorAll('a, button, [role="tab"], input')]
        .filter((n) => n.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
        .map((n) => n.getAttribute("aria-label") ?? n.textContent),
    )
    expect(outside, "화면 밖 단추").toEqual([])

    await page.getByRole("tab", { name: /^확인 필요/ }).click()
    await expect(page.getByTestId("attention-note")).toContainText("허용 · 조치 기능은 뒤에 만듭니다")
    const item = page.getByTestId("attention-list").getByRole("listitem").filter({ hasText: "설비 전력 회귀 모델" }).first()
    await expect(item).toContainText("업로드 검사가 실패했습니다")
    await expect(page.getByTestId("attention-list")).not.toContainText("설비 고장 분류 모델")
    await page.screenshot({ path: path.join(SHOT_DIR, `admin-attention-${width}.png`), fullPage: true })

    const text = await page.locator("main").evaluate((el) => {
      const parts = [...el.querySelectorAll('[data-testid^="tile-"], [data-testid="aas-table"]')]
      return parts.map((n) => `${(n as HTMLElement).innerText} ${[...n.querySelectorAll("input")].map((i) => i.placeholder).join(" ")}`).join(" ")
    })
    // 오류 코드(prep.…)는 값이라 뺀다
    expect(stripProperNouns(text.replace(/prep\.[a-z_]+/g, " "), MENU_AI).match(/[A-Za-z]{2,}/g) ?? [], "영어 낱말").toEqual([])
  })
}

test("조치: 버전 기록은 등록 서버의 버전을 보이고, 다시 검증은 검사가 실패한 줄에만 있어 준비 길을 부른다", async ({ page }) => {
  await fakeEngine(page, FAILED)
  let prepared = ""
  await page.route("**/api/model-registrations/22/prepare", (r) => {
    prepared = r.request().method()
    return json(r, 202, { job_id: 63, status: "queued" })
  })
  await page.goto("/admin")
  // 검색 칸(0241): 치는 대로 걸러지고, 맞는 것이 없으면 한 줄로 말한다
  await page.getByLabel("AAS 검색").fill("없는글")
  await expect(page.getByTestId("aas-table")).toContainText("「없는글」 와 맞는 항목이 없습니다")
  await page.getByLabel("AAS 검색").fill("")
  await expect(modelRow(page, "설비 전력 회귀 모델").getByTestId("aas-state")).toHaveText("검사 실패")

  await modelRow(page, "설비 고장 분류 모델").getByRole("button", { name: "더 보기" }).click()
  await expect(page.getByRole("menuitem", { name: "버전 기록" })).toBeVisible()
  await expect(page.getByRole("menuitem")).toHaveCount(1)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menuitem")).toHaveCount(0)

  // AI 페어 줄의 메뉴는 「삭제」 하나(0254)
  await page.getByTestId("aas-row-pair-3").getByRole("button", { name: "더 보기" }).click()
  await expect(page.getByRole("menuitem")).toHaveText(["삭제"])
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menuitem")).toHaveCount(0)

  await modelRow(page, "설비 전력 회귀 모델").getByRole("button", { name: "더 보기" }).click()
  await page.getByRole("menuitem", { name: "버전 기록" }).click()
  await expect(page.getByTestId("version-dialog").getByTestId("version-line")).toHaveCount(2)
  await page.getByTestId("version-dialog").getByRole("button", { name: "닫기" }).click()

  await modelRow(page, "설비 전력 회귀 모델").getByRole("button", { name: "더 보기" }).click()
  await page.getByRole("menuitem", { name: "다시 검증" }).click()
  await expect.poll(() => prepared).toBe("POST")
})

test("조치: 검토 대기 줄의 승인은 엔진 승인 길을 부르고, 타일 · 탭이 같은 수를 센다", async ({ page }) => {
  const job = {
    job_id: 62, kind: "prep", status: "failed", processed: null, total: null, cancel_requested: false,
    error: { code: "prep.needs_review", message: "사람이 본다 — 의심: executable_name reference/run.sh" },
    created_at: "2026-11-26T02:00:00Z", started_at: null, finished_at: "2026-11-26T02:01:00Z", queue_position: null, user_id: 1, ai_model_version_id: 22,
  }
  await fakeEngine(page, PENDING, [job])
  let approved = ""
  await page.route("**/api/de/model-versions/22/review/approve", (r) => {
    approved = r.request().method()
    return json(r, 200, { ai_model_version_id: 22, review: { decision: "approved", by: 1, at: "2026-11-26T03:00:00Z", reason: null } })
  })
  await page.goto("/admin")
  await expect(tileCount(page, "pending")).toHaveText("1")
  await expect(page.getByRole("tab", { name: "확인 필요 (1)" })).toBeVisible()
  await modelRow(page, "설비 전력 회귀 모델").getByRole("button", { name: "더 보기" }).click()
  await page.getByRole("menuitem", { name: "승인" }).click()
  await expect.poll(() => approved).toBe("POST")
})
