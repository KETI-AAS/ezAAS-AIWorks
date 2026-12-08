import { expect, test, type Locator } from "@playwright/test"

import { INPUTS, OUTPUT, PAGE, answerBody, expectNoEnglish, mockServing, runButton, seeded } from "./inference-screen-kit"

// 카드 0192: 회귀 모델 199줄 CSV — 정답 열을 알아봄(모델에는 안 보냄) · 걸음 ③ 요약 넷 · 정답 오차 · 분류 판정 없음 · 값 분포 접힘 · 「엔진 기록 줄」 없음 글. (가짜 응답)
//   node e2e/fixtures/fake-engine.mjs 3177 regress   (회귀 판 23: 입력 다섯 · 출력 load_ratio)
//   DE_API_URL=http://127.0.0.1:3177 REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3177 DE_BINDINGS='{"predictive-maintenance":{"versionId":2,"compositionId":3}}' next start -H 127.0.0.1 -p 3176
// 값은 모두 시드로 지어낸 것이고, 기댓값은 이 시험이 따로 셈한다(화면 셈을 베끼지 않는다). 못 보는 것: 실제 모델의 값 · 엔진이 바로 끝낸 추론의 실제 응답(page.route 가 흉내 낸 답).
const N = 199
const sig6 = (x: number) => String(Number(x.toPrecision(6)))

// 지어낸 표: 입력 다섯 + 정답 열(load_ratio). 예측값은 엔진이 돌려줄 값, 정답은 예측에 흔들림을 더한 글(소수 셋).
function makeData() {
  const rand = seeded(192)
  const inputs = Array.from({ length: N }, () => INPUTS.map((_, c) => (c === 4 ? 1000 + Math.floor(rand() * 9000) : Number((rand() * 100 + 1).toFixed(1)))))
  const preds = Array.from({ length: N }, () => 70 + rand() * 5)
  const answerText = preds.map((p) => (p + (rand() - 0.5) * 2).toFixed(3))
  const csv = [[...INPUTS, OUTPUT].join(","), ...inputs.map((r, i) => [...r, answerText[i]].join(","))].join("\r\n") + "\r\n"
  return { inputs, preds, answerText, answers: answerText.map(Number), csv }
}

// 통계 칸(작은 상자 둘 짜리: 이름 + 값)을 이름 → 글 로 읽는다.
const statsOf = (box: Locator) =>
  box.evaluate((el) =>
    Object.fromEntries(
      Array.from(el.children)
        .filter((c) => c.querySelectorAll("p").length === 2)
        .map((c) => {
          const p = c.querySelectorAll("p")
          return [p[0].textContent?.trim() ?? "", p[1].textContent?.trim() ?? ""]
        }),
    ),
  )

test("(가짜 응답) 회귀 199줄 CSV: 정답 열은 모델에 안 가고, 걸음 ③ 은 요약 넷 · 정답 오차 · 값 분포 접힘 · 기록 줄 없음 글이며 영어가 없다", async ({ page }) => {
  const d = makeData()
  let release: () => void = () => {}
  const gate = new Promise<void>((res) => (release = res))
  let sent: { rows?: Record<string, unknown>[] } | null = null
  await mockServing(page)
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, async (r) => {
    sent = r.request().postDataJSON() as { rows?: Record<string, unknown>[] }
    await gate
    await r.fulfill({ json: answerBody(801, d.preds) })
  })
  await page.goto(PAGE)

  // 걸음 ①: CSV 를 올리면 정답 열을 알아본 한 줄이 나온다.
  await page.getByTestId("input-mode-csv").click()
  await page.getByTestId("csv-file").setInputFiles({ name: "부하-기록.csv", mimeType: "text/csv", buffer: Buffer.from(d.csv) })
  await expect(page.getByTestId("csv-info")).toContainText(`${N}줄`)
  await expect(page.getByTestId("csv-answer")).toHaveText(`정답 열 ${OUTPUT} 로 씁니다 — 모델에는 보내지 않습니다`)
  await expect(page.getByTestId("csv-ignored")).toHaveCount(0)
  await expectNoEnglish(page, "걸음 ① (CSV 올린 뒤)", "정답 열")

  // 걸음 ②: 보낸 본문에 정답 열이 없다.
  await runButton(page).click()
  await expect(page.getByTestId("preparing")).toContainText("보내는 중입니다")
  await expectNoEnglish(page, "걸음 ②", "보내는 중입니다")
  await expect.poll(() => sent !== null).toBe(true)
  const rows = (sent as unknown as { rows: Record<string, unknown>[] }).rows
  expect(rows.length).toBe(N)
  expect(rows.every((r) => Object.keys(r).join("|") === INPUTS.join("|")), "줄마다 입력 다섯 칸만 간다").toBe(true)
  expect(JSON.stringify(sent), "정답 열 이름이 본문 어디에도 없다").not.toContain(OUTPUT)
  expect(rows.map((r) => INPUTS.map((n) => r[n]))).toEqual(d.inputs)

  // 걸음 ③: 요약 넷
  release()
  await expect(page.getByTestId("result-step")).toBeVisible()
  await expect(page.getByRole("heading", { name: `예측값 ${N}개를 냈습니다` })).toBeVisible()
  const nums = d.preds
  const mean = nums.reduce((a, b) => a + b, 0) / N
  expect(await statsOf(page.getByTestId("regression-summary"))).toEqual({
    개수: String(N),
    평균: sig6(mean),
    최소: sig6(Math.min(...nums)),
    최대: sig6(Math.max(...nums)),
  })

  // 정답 오차(예측 − 정답): 정답 있는 줄 · 평균 절대 오차 · 평균 제곱근 오차 · 가장 큰 오차
  const diffs = nums.map((p, i) => p - d.answers[i])
  const mae = diffs.reduce((a, e) => a + Math.abs(e), 0) / N
  const rmse = Math.sqrt(diffs.reduce((a, e) => a + e * e, 0) / N)
  expect(await statsOf(page.getByTestId("regression-errors"))).toEqual({
    "정답 있는 줄": String(N),
    "평균 절대 오차 (MAE)": sig6(mae),
    "평균 제곱근 오차 (RMSE)": sig6(rmse),
    "가장 큰 오차": sig6(Math.max(...diffs.map(Math.abs))),
  })
  await expect(page.getByTestId("regression-non-numeric")).toHaveCount(0)

  // 표: 첫 줄 예측값은 받은 값 그대로(자르지 않음) · 정답 · 오차 칸
  const table = page.getByTestId("result-table")
  const cells = await table.locator("tbody tr").first().locator("td").allTextContents()
  expect(cells[1].trim()).toBe(String(nums[0]))
  expect(cells[2].trim(), "정답 칸은 CSV 글 그대로").toBe(d.answerText[0])
  await expect(page.getByTestId("answer-head")).toHaveText("정답")
  await expect(page.getByTestId("result-pager")).toContainText(`${N}줄 중 1~50줄`)

  // 분류 판정 · 확률 막대는 없다.
  for (const id of ["result-sheet", "result-sheet-verdict", "class-single", "class-verdict", "class-counts", "class-probabilities"]) {
    await expect(page.getByTestId(id), `${id} 는 회귀 결과에 없다`).toHaveCount(0)
  }
  await expectNoEnglish(page, "걸음 ③", "평균 절대 오차")

  // 값 분포는 접혀 있고, 열면 막대 칸이 있다(사람 결정 ②).
  const hist = page.getByTestId("value-histogram")
  await expect(hist).not.toHaveAttribute("open", "")
  await hist.getByText("값 분포 보기").click()
  await expect(hist.getByTestId("histogram-bin").first()).toBeVisible()
  const counts = await hist.getByTestId("histogram-bin").evaluateAll((els) => els.map((e) => Number(e.lastElementChild?.textContent)))
  expect(counts.reduce((a, b) => a + b, 0), "막대 칸의 줄 수를 모으면 199").toBe(N)

  // 엔진 기록 줄: 바로 끝난 추론이라 줄이 없다는 한 줄(사람 결정 ①)
  await page.getByTestId("job-log").getByText("엔진 기록 줄").click()
  await expect(page.getByTestId("job-log-none")).toContainText("기록 줄이 없습니다")
  await expectNoEnglish(page, "걸음 ③ (값 분포 · 엔진 기록 줄 펼침)", "기록 줄이 없습니다")
})
