import { readFileSync } from "node:fs"

import { expect, test, type Page } from "@playwright/test"

import { INPUTS, OUTPUT, PAGE, SHOTS, answerBody, expectFits, expectNoEnglish, fillRow, mockServing, runButton, stepStates } from "./inference-screen-kit"

// 카드 0192: v1 세 걸음 추론 화면 — 걸음 표시 · 걸음 ③ 이 입력 카드 자리를 대신함 · 다시 실행(입력 남김) · 입력 탭 셋 · 곁칸 · 깨우기 글 · 세 폭 캡처. 모두 (가짜 응답)이다:
//   node e2e/fixtures/fake-engine.mjs 3177 regress
//   DE_API_URL=http://127.0.0.1:3177 REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3177 DE_BINDINGS='{"predictive-maintenance":{"versionId":2,"compositionId":3}}' next start -H 127.0.0.1 -p 3176   (사람 스택 포트에 닿지 않는다)
// 입력 명세는 서버가 가짜 엔진의 회귀 판 23 에서 읽는다(칸 다섯 · 출력 load_ratio). 켜짐 · 추론 답은 page.route 가 흉내 낸다.
// 못 보는 것: 실제 엔진의 답 · 모델을 깨우는 실제 시간(Retry-After 는 시험이 정한 값). 캡처는 E2E_SHOT_DIR(없으면 test-results)에 쓴다.
const VALUES = ["1480", "12.6", "31.2", "4.1", "6210"]
const VALUE = 72.41823456789

async function predictAt(page: Page, gate?: Promise<void>) {
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, async (r) => {
    if (gate) await gate
    await r.fulfill({ json: answerBody(701, [VALUE]) })
  })
}

test("(가짜 응답) 걸음 1 → 2 → 3: 걸음 표시가 차례로 바뀌고, 걸음 ③ 에서는 입력 카드가 없고 결과 카드가 있다 · 세 폭 캡처", async ({ page }) => {
  let release: () => void = () => {}
  await mockServing(page)
  await predictAt(page, new Promise<void>((res) => (release = res)))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(PAGE)

  // 걸음 ①
  await expect.poll(() => stepStates(page)).toEqual(["current", "todo", "todo"])
  await expect(page.getByTestId("input-card")).toBeVisible()
  await expect(page.getByTestId("result-step")).toHaveCount(0)
  // 머리 줄: 상세 화면 「지원 환경」 과 같은 값(가짜 엔진이 판 23 에 준 지어낸 값)
  await expect(page.getByTestId("engine-line")).toHaveText("프레임워크 scikit-learn · 알고리즘 RandomForestRegressor")
  // 입력이 다 차기 전에는 실행 단추가 꺼지고 남은 칸을 말한다(v1 그대로). 빈 칸 다섯 → 하나씩 채우면 줄어든다
  await expect(runButton(page)).toBeDisabled()
  await expect(page.getByTestId("run-disabled-reason")).toHaveText("입력 칸을 모두 채우면 추론할 수 있습니다 — 남은 칸 5")
  await page.getByLabel("1번째 줄 회전수").fill(VALUES[0])
  await expect(page.getByTestId("run-disabled-reason")).toHaveText("입력 칸을 모두 채우면 추론할 수 있습니다 — 남은 칸 4")
  await fillRow(page, VALUES)
  await expect(page.getByTestId("run-disabled-reason")).toHaveCount(0)
  await expect(runButton(page)).toBeEnabled()
  await expectNoEnglish(page, "걸음 ①", "모델 입력값을 넣어 주세요")
  for (const w of [1440, 1280, 390]) {
    await page.setViewportSize({ width: w, height: 900 })
    await expectFits(page, w, runButton(page), page.locator("a", { hasText: "이전 단계" }), "걸음 ① 실행")
    // 입력 표 다섯 칸이 가로 끌기 없이 다 보인다(390 은 끌어도 된다)
    if (w >= 1280) {
      const fit = await page.getByTestId("input-table").evaluate((t) => {
        const box = t.parentElement as HTMLElement
        return { scroll: box.scrollWidth, client: box.clientWidth }
      })
      expect(fit.scroll, `${w}px 입력 표 가로 끌기 상자: scrollWidth ${fit.scroll} · clientWidth ${fit.client}`).toBeLessThanOrEqual(fit.client)
    }
    await page.screenshot({ path: `${SHOTS}/0192-걸음1-입력-${w}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 900 })

  // 걸음 ② — 엔진 답을 붙들어 두는 동안
  await runButton(page).click()
  await expect.poll(() => stepStates(page)).toEqual(["done", "current", "todo"])
  await expect(page.getByTestId("preparing")).toContainText("보내는 중입니다")
  await expectNoEnglish(page, "걸음 ②", "보내는 중입니다")
  await page.screenshot({ path: `${SHOTS}/0192-걸음2-실행-1440.png`, fullPage: true })

  // 걸음 ③
  release()
  await expect.poll(() => stepStates(page)).toEqual(["done", "done", "current"])
  await expect(page.getByTestId("result-step")).toBeVisible()
  await expect(page.getByTestId("input-card")).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "예측값을 냈습니다" })).toBeVisible()
  await expect(page.getByTestId("regression-value")).toHaveText(String(VALUE))
  await expectNoEnglish(page, "걸음 ③", "예측값을 냈습니다")
  for (const w of [1440, 1280, 390]) {
    await page.setViewportSize({ width: w, height: 900 })
    await expectFits(page, w, page.getByTestId("result-rerun"), page.getByTestId("provenance-badge"), "걸음 ③ 다시 실행")
    await page.screenshot({ path: `${SHOTS}/0192-걸음3-결과-${w}.png`, fullPage: true })
  }
})

test("(가짜 응답) 「다른 값으로 다시 실행」 은 걸음 ① 로 돌아가 입력 값이 남아 있고, 「입력 지우기」 는 비운다", async ({ page }) => {
  await mockServing(page)
  await predictAt(page)
  await page.goto(PAGE)
  await fillRow(page, VALUES)
  await runButton(page).click()
  await expect(page.getByTestId("result-step")).toBeVisible()

  await page.getByTestId("result-rerun").click()
  await expect.poll(() => stepStates(page)).toEqual(["current", "todo", "todo"])
  await expect(page.getByTestId("result-step")).toHaveCount(0)
  await expect(runButton(page)).toBeEnabled()
  for (const [i, name] of INPUTS.entries()) await expect(page.getByLabel(`1번째 줄 ${name}`), `${name} 값이 남아 있다`).toHaveValue(VALUES[i])

  await page.getByTestId("clear-input").click()
  for (const name of INPUTS) await expect(page.getByLabel(`1번째 줄 ${name}`), `${name} 칸이 비었다`).toHaveValue("")
})

test("(가짜 응답) 입력 탭 셋 「직접 입력 · CSV · JSON」: 표 ↔ JSON 이 옮겨지고, 곁칸에 출력 칸 이름이 있다", async ({ page }) => {
  await mockServing(page)
  await page.goto(PAGE)
  const tabs = page.getByRole("tab")
  await expect(tabs).toHaveText(["직접 입력", "CSV", "JSON"])

  // 곁칸: 모델이 돌려줄 출력 칸(이름 · 설명 원문 · 회귀 한 줄 설명)
  const aside = page.getByTestId("output-aside")
  await expect(aside).toContainText("모델이 반환하는 결과")
  await expect(page.getByTestId("output-aside-item")).toHaveCount(1)
  await expect(aside).toContainText(OUTPUT)
  await expect(aside).toContainText("설비 부하율 예측값")
  await expect(aside).toContainText("숫자 하나")
  // 걸음 ① 맨 아래 「지난 결과」 는 접혀 있고, 펼치기 전에는 이력 표를 그리지 않는다
  const pastFold = page.getByTestId("input-past-fold")
  await expect(pastFold).toHaveJSProperty("open", false)
  await expect(pastFold.getByTestId("run-history")).toHaveCount(0)

  // 표 → JSON: 칸 이름을 키로 쓴 줄 배열
  await fillRow(page, VALUES)
  await page.getByTestId("input-mode-json").click()
  const box = page.getByLabel("입력 JSON")
  const fromTable = JSON.parse(await box.inputValue()) as Record<string, unknown>[]
  expect(fromTable.length).toBe(1)
  expect(Object.keys(fromTable[0])).toEqual([...INPUTS])
  expect(INPUTS.map((n) => Number(fromTable[0][n]))).toEqual(VALUES.map(Number))

  // JSON → 표: 글에서 고친 값이 표에 온다
  await box.fill(JSON.stringify([{ ...fromTable[0], 회전수: 1500 }]))
  await page.getByTestId("input-mode-table").click()
  await expect(page.getByLabel("1번째 줄 회전수")).toHaveValue("1500")
  await expect(page.getByLabel("1번째 줄 공급 전류")).toHaveValue("12.6")

  // CSV 탭: 양식 받기 단추는 이 탭 안에 있다
  await expect(page.getByTestId("csv-template-download")).toBeHidden()
  await page.getByTestId("input-mode-csv").click()
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("csv-template-download").click()])
  expect(download.suggestedFilename()).toContain("reg-23")
  const text = readFileSync(await download.path(), "utf-8").replace(/^\uFEFF/, "")
  expect(text, "CSV 양식은 계약의 입력 이름 머리줄만 든다").toBe(`${INPUTS.join(",")}\r\n`)
})

test("(가짜 응답) 모델을 깨우는 중: 걸음 ② 에 엔진 예상 초가 보이고, 켜지면 저절로 다시 보내 걸음 ③ 이 된다", async ({ page }) => {
  let state = "off"
  let predicts = 0
  await mockServing(page, () => state)
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) => {
    predicts += 1
    if (predicts === 1) {
      state = "waking"
      return r.fulfill({
        status: 503,
        headers: { "Retry-After": "40" },
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "inference.model_waking", message: "모델이 준비 중입니다", retryable: true } }),
      })
    }
    return r.fulfill({ json: answerBody(702, [VALUE]) })
  })
  await page.goto(PAGE)
  await expect(page.getByTestId("serving-status")).toContainText("모델이 꺼져 있습니다. 입력값으로 추론하기를 누르면 켜집니다")
  await fillRow(page, VALUES)
  await runButton(page).click()

  const notice = page.getByTestId("preparing")
  await expect(notice).toContainText("모델을 켜는 중입니다. 엔진 예상 약 40초")
  await expect.poll(() => stepStates(page)).toEqual(["done", "current", "todo"])
  await expectNoEnglish(page, "깨우는 중(걸음 ②)", "엔진 예상 약 40초")

  state = "on" // 켜졌다 — 40초를 기다리지 않고 바로 다시 보낸다
  await expect.poll(() => stepStates(page), { timeout: 15_000 }).toEqual(["done", "done", "current"])
  await expect(page.getByTestId("result-step")).toBeVisible()
  expect(predicts).toBe(2)
})
