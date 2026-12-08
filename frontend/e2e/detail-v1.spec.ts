import { mkdirSync } from "node:fs"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { MENU_AI, SERVICE_NAME, stripProperNouns } from "./fixtures/proper-nouns"

// 상세 세 화면(0187) — 모델 · 짝 · 데이터셋이 실제로 쓰는 값을 보이는지. 값은 지어낸 견본(e2e/fixtures/detail-engine.mjs)이다.
//
//   node e2e/fixtures/detail-engine.mjs 3187
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3187 DE_API_URL=http://127.0.0.1:3187 next start -H 127.0.0.1 -p 3186   (사람 스택 포트 3000 · 3100 에 닿지 않는다)
//   E2E_BASE_URL=http://127.0.0.1:3186 [E2E_SHOT_DIR=<png 폴더>] playwright test e2e/detail-v1.spec.ts
//
// 보는 것: 입력 표 = 엔진 입력 계약 다섯 칸 · 준비 전 한 줄 · 고친 도구와 출처 줄 · 회귀에는 회귀 지표만 · 분류 값 그대로 · 세 폭 넘침 0.
// 못 보는 것: 진짜 등록 서비스 · 엔진의 값.

const SHOT_DIR = process.env.E2E_SHOT_DIR?.trim() ?? ""
const CLASS_WORDS = ["정확도", "정밀도", "재현율", "F1 점수"]
const COLUMNS = ["X1", "RATIO_2", "MIX3", "IN/OUT GAP", "AMBIENT_TEMP"]

async function shot(page: Page, name: string) {
  if (!SHOT_DIR) return
  mkdirSync(SHOT_DIR, { recursive: true })
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: true })
}

test("모델 상세: 고친 도구 · 회귀 지표 · 명판 출처 · 입력 다섯 칸", async ({ page }) => {
  await page.goto("/models/reg-71")
  await expect(page.getByTestId("supported-framework")).toHaveText("CatBoost")
  await expect(page.getByTestId("framework-source")).toContainText("직접 고침 · AAS 값은 scikit-learn 1.7 · 사용자 43")
  // 고친 값과 출처는 「지원 환경」 한 곳. 위 「직접 고친 칸」 은 무엇을 고쳤는지만 적는다
  // 고친 뒤 추론 가능이면 상자 대신 접힌 한 줄(0243)
  await expect(page.getByTestId("conflict-fixed-line")).toHaveText("직접 고친 칸 1개 — 도구 CatBoost (AAS 값은 scikit-learn 1.7)")
  await expect(page.getByTestId("engine-conflict-panel")).not.toHaveAttribute("open")
  const fixedLine = page.getByTestId("conflict-source-ai_framework")
  await expect(fixedLine).toHaveText("도구직접 고침 — 값과 출처는 「지원 환경」에 있습니다")

  const perf = page.getByTestId("performance")
  for (const text of ["평균 제곱근 오차", "0.0421", "평균 절대 오차", "0.0312", "결정 계수", "수치 없음", "1.25%"]) await expect(perf).toContainText(text)
  for (const word of CLASS_WORDS) await expect(perf).not.toContainText(word)
  await expect(page.getByTestId("metrics-source")).toHaveText("AAS 에 적힌 학습 성능")

  await page.getByRole("tab", { name: "모델 세부 사항" }).click()
  const table = page.getByTestId("input-columns")
  await expect(table.locator("tbody tr")).toHaveCount(5)
  for (const [i, name] of COLUMNS.entries()) {
    await expect(table.locator("tbody tr").nth(i).locator("td")).toHaveText([name, "실수", "필수"])
  }
  await expect(page.getByText("Batch")).toHaveCount(0)
  for (const word of CLASS_WORDS) await expect(page.getByTestId("performance-detail")).not.toContainText(word)
})

test("모델 상세: 분류는 잰 값 그대로이고 출처 줄이 없다", async ({ page }) => {
  await page.goto("/models/reg-55")
  const perf = page.getByTestId("performance")
  for (const text of ["정확도", "99.1%", "ROC-AUC", "98%"]) await expect(perf).toContainText(text)
  await expect(perf).not.toContainText("평균 제곱근 오차")
  await expect(page.getByTestId("metrics-source")).toHaveCount(0)
  await expect(page.getByTestId("framework-source")).toHaveCount(0)
})

test("모델 상세: 준비 전이면 입력 칸을 지어내지 않고 한 줄로 말한다", async ({ page }) => {
  await page.goto("/models/reg-80")
  await page.getByRole("tab", { name: "모델 세부 사항" }).click()
  await expect(page.getByTestId("input-not-ready")).toContainText("아직 실제 입력 칸을 알 수 없습니다")
  await expect(page.getByTestId("input-columns")).toHaveCount(0)
})

test("짝 상세: v1 칸 자리 · 입력 다섯 칸 · 고친 도구 · 회귀 지표 · 이동 단추 둘", async ({ page }) => {
  await page.goto("/pairs/regp-71")
  for (const title of ["적용 환경 및 배경", "세부 정보", "기본 정보", "학습 및 성능 요약", "데이터셋 요약", "입력 · 출력 요약", "데이터셋 자세히 보기", "모델 자세히 보기"]) {
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible()
  }
  await expect(page.getByTestId("input-columns").locator("tbody tr")).toHaveCount(5)
  await expect(page.getByTestId("framework-source")).toContainText("AAS 값은 scikit-learn 1.7")
  await expect(page.getByTestId("performance")).toContainText("평균 제곱근 오차")
  for (const word of CLASS_WORDS) await expect(page.getByTestId("performance")).not.toContainText(word)
  await expect(page.getByRole("link", { name: "모델 화면으로 이동" })).toHaveAttribute("href", "/models/reg-71")
  await expect(page.getByRole("link", { name: "데이터셋 화면으로 이동" })).toHaveAttribute("href", "/datasets/regd-9")
})

test("짝 상세(0233): 적용 환경 묶음은 맨 아래에 접힘 · 파일 단추 · 출력 형태 · 즐겨찾기 줄 없음", async ({ page }) => {
  await page.goto("/pairs/regp-71")
  const context = page.getByTestId("pair-context")
  await expect(context).not.toHaveAttribute("open", /.*/)
  await expect(context.getByText("등장 배경")).toBeHidden()
  const below = (await context.boundingBox())!.y > (await page.getByRole("link", { name: "모델 화면으로 이동" }).boundingBox())!.y
  expect(below).toBe(true)
  await shot(page, "pair-0233-reg71")
  await context.locator("summary").click()
  await expect(context.getByText("등장 배경")).toBeVisible()

  await expect(page.getByTestId("download-model-file")).toHaveAttribute("href", "/api/model-registrations/71/files/model")
  await expect(page.getByTestId("download-dataset-file")).toHaveAttribute("href", "/api/model-registrations/71/files/dataset")
  const main = page.locator("main")
  await expect(main).toContainText("출력 형태회귀")
  await expect(main).not.toContainText("즐겨찾기")
  await expect(page.getByTestId("pair-info")).not.toContainText("공개 범위") // 고르기 전에 등록한 모델은 줄이 없다
  await expect(page.getByTestId("performance")).not.toContainText("수치 없음")
  await expect(page.getByTestId("show-all-rows")).toHaveCount(0) // 다섯 줄은 단추가 없다
})

test("짝 상세(0233): 일곱 칸은 다섯 줄 + 모두 보기 · 공개 범위 값 · 데이터셋 파일이 없으면 단추가 막힘", async ({ page }) => {
  await page.goto("/pairs/regp-55")
  const rows = page.getByTestId("input-columns").locator("tbody tr")
  await expect(rows).toHaveCount(5)
  await shot(page, "pair-0233-reg55")
  await page.getByTestId("show-all-rows").click()
  await expect(rows).toHaveCount(7)
  // 긴 이름은 한 줄 말줄임 + 올리면 전체, 짧은 이름(18자)은 잘리지 않는다 — 좁은 폭에서도 표 밖으로 밀리지 않는다
  const long = "a_very_long_feature_name_that_has_to_be_cut_with_an_ellipsis"
  const cut = (name: string) => page.getByTestId("input-columns").getByTitle(name).evaluate((el) => ({ cut: el.scrollWidth > el.clientWidth, height: el.clientHeight }))
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await cut(long), `긴 이름 ${width}`).toMatchObject({ cut: true })
    expect((await cut(long)).height, `한 줄 ${width}`).toBeLessThan(24)
    expect(await cut("sap_unwind_tension"), `짧은 이름 ${width}`).toMatchObject({ cut: false })
    const hidden = await page.getByTestId("input-columns").evaluate((el) => el.scrollWidth - el.parentElement!.clientWidth)
    expect(hidden, `표가 잘리지 않음 ${width}`).toBeLessThanOrEqual(0)
    await shot(page, `pair-0233-longnames-${width}`)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByTestId("show-all-rows").click()
  await expect(rows).toHaveCount(5)
  await expect(page.getByTestId("pair-info")).toContainText("공개 범위비공개")
  await expect(page.locator("main")).toContainText("출력 형태분류")
  await expect(page.getByTestId("download-dataset-file")).toBeDisabled()
})

test("짝 상세(0233): 잰 지표가 없으면 「학습 결과 없음」 한 줄이고 「수치 없음」 이 없다", async ({ page }) => {
  await page.goto("/pairs/regp-80")
  await expect(page.getByTestId("performance")).toHaveText("학습 결과 없음")
  await expect(page.locator("main")).not.toContainText("수치 없음")
})

test("짝 목록 카드(0233): 사람이 고친 도구를 상세와 같은 값으로 보인다", async ({ page }) => {
  await page.goto("/pairs")
  const card = page.locator('a[href="/pairs/regp-71"]').first().locator("xpath=ancestor::*[@data-slot='card'][1]")
  await expect(card).toContainText("CatBoost")
  await expect(card).not.toContainText("scikit-learn")
  await shot(page, "pairs-0233-list")
})

test("계보(0233): 학습이 만든 판은 모델 · 짝 상세에 원래 모델 · 학습 데이터셋 · 학습 작업 링크 한 줄, 아닌 판에는 없다", async ({ page }) => {
  for (const url of ["/pairs/regp-55", "/models/reg-55"]) {
    await page.goto(url)
    const line = page.getByTestId("lineage-line")
    await expect(line, url).toContainText("원래 모델 두께 회귀 견본(버전 71)")
    await expect(line, url).toContainText("학습 데이터셋 두께 학습용 자료")
    await expect(line.getByRole("link", { name: "두께 회귀 견본" })).toHaveAttribute("href", "/models/reg-71")
    // 웹 서버를 DE_DEV_ACTOR_USER_ID=43 으로 띄우면 링크, 아니면 「학습한 사람만」 — 둘 중 하나여야 한다
    if (process.env.E2E_VIEWER_ID === "43") await expect(line.getByRole("link", { name: "다시 보기" })).toHaveAttribute("href", "/training/runs/60")
    else await expect(line).toContainText("학습 작업 60 (학습한 사람만 열 수 있음)")
  }
  await shot(page, "model-0233-lineage")
  for (const url of ["/pairs/regp-71", "/models/reg-71"]) {
    await page.goto(url)
    await expect(page.getByTestId("performance").first(), url).toBeVisible()
    await expect(page.getByTestId("lineage-line"), url).toHaveCount(0)
  }
})

test("데이터셋 상세: 작업 종류는 한글, 연결된 회귀 모델에 정확도를 내지 않는다", async ({ page }) => {
  await page.goto("/datasets/regd-9")
  await expect(page.getByTestId("dataset-tiles")).toContainText("태스크 (Task)")
  for (const text of ["4,321", "1.23 MB", "Registry 저장소"]) await expect(page.getByTestId("dataset-tiles")).toContainText(text)
  await expect(page.getByTestId("dataset-summary")).toContainText("열 이름")
  await expect(page.getByTestId("dataset-summary")).not.toContainText("행 수") // 건수 · 형식 · 크기는 타일에 한 번만(0234)
  await expect(page.locator("main")).not.toContainText("나눈 비율")
  await page.getByRole("tab", { name: "출처" }).click()
  await expect(page.locator("main")).toContainText("처음 올린 날")
  await page.getByRole("tab", { name: "버전 기록" }).click()
  await expect(page.locator("main")).toContainText("두께 학습 데이터.csv · 1.23 MB · 4,321행")
  await page.goto("/pairs/regp-71")
  await expect(page.getByTestId("pair-dataset")).toContainText("4,321건 (데이터셋 파일에서)")
  await expect(page.getByTestId("dataset-summary")).toHaveCount(0) // 줄에 값이 있으므로 아래 상자는 없다
  await page.goto("/datasets/regd-9")
  await expect(page.getByText("Task", { exact: true })).toHaveCount(0)
  await expect(page.getByText("Regression", { exact: true })).toHaveCount(0)
  await page.getByRole("tab", { name: "연결된 모델" }).click()
  const card = page.locator('a[href="/models/reg-71"]')
  await expect(card).toContainText("평균 제곱근 오차 (RMSE) 0.0421")
  await expect(card).not.toContainText("정확도")
})

for (const width of [1440, 1280, 390] as const) {
  test(`세 화면 ${width}: 가로 넘침이 없다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const screens: [string, string, string?][] = [
      ["model", "/models/reg-71"],
      ["model-details", "/models/reg-71", "모델 세부 사항"],
      ["pair", "/pairs/regp-71"],
      ["dataset", "/datasets/regd-9"],
      ["home", "/"],
    ]
    for (const [name, url, tab] of screens) {
      await page.goto(url)
      await page.waitForLoadState("networkidle")
      if (tab) await page.getByRole("tab", { name: tab }).click()
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect.soft(over, `${name} ${width}`).toBeLessThanOrEqual(0)
      await shot(page, `${name}-${width}`)
    }
  })
}

test("데이터 유형을 모르면 상세 세 화면은 「정형 데이터」 대신 「—」 이다", async ({ page }) => {
  // 데이터셋 9 는 파일 형식이 없고, 모델 80 은 엔진이 입력 종류를 아직 모른다
  for (const url of ["/datasets/regd-9", "/pairs/regp-80", "/models/reg-80"]) {
    await page.goto(url)
    await page.waitForLoadState("networkidle")
    const tab = page.getByRole("tab", { name: "모델 세부 사항" })
    if (await tab.count()) await tab.click()
    await expect(page.locator("main"), url).not.toContainText("정형 데이터")
  }
})

// 판정이 ready 가 아닌 화면 — 위 훑기는 ready 판만 지나가서 까닭 줄 · 어긋남 판 · 결과 화면의 엔진 낱말을 한 번도 읽지 못했다(0187 · 0188 검증).
// 값(AAS · 파일에서 온 것)만 빼고, 엔진 낱말 · 칸 키(risk · real · running · ai_framework · file_extension …)는 하나라도 남으면 실패다.
const ENGINE_VALUES = ["scikit-learn", "catboost", "onnx", ".pkl", ".cbm"]
async function latinLeft(page: Page): Promise<string[]> {
  let text = await page.locator("main").innerText()
  for (const word of [...DATA_VALUES, ...ENGINE_VALUES]) text = text.split(word).join(" ")
  text = stripProperNouns(text, [...MENU_AI, ...SERVICE_NAME])
  return [...new Set(text.match(/[A-Za-z]{2,}(?:_[A-Za-z]+)*/g) ?? [])]
}

test("영어 훑기: 판정 risk 모델 상세의 까닭 줄 · 어긋남 판에 엔진 낱말이 없다", async ({ page }) => {
  await page.goto("/models/reg-61")
  await expect(page.getByTestId("infer-reason")).toContainText("판정: 엇갈림이 있음")
  await expect(page.getByTestId("conflict-other-model")).toContainText("올린 모델 파일은 .cbm 입니다")
  const locked = page.getByTestId("conflict-locked")
  await locked.locator("summary").click()
  await expect(page.getByTestId("conflict-locked-file_extension")).toContainText("모델 파일 확장자")
  await expect(page.getByTestId("conflict-locked-input_order")).toContainText("1번째 자리: 지금 X1")
  await expect(page.locator("main")).not.toContainText("원값 그대로")
  expect(await latinLeft(page)).toEqual([])
})

test("영어 훑기: 검사 중인 모델 상세의 까닭 줄에 잡 상태 낱말이 없다", async ({ page }) => {
  await page.goto("/models/reg-62")
  await expect(page.getByTestId("infer-reason")).toContainText("모델 올리기가 진행 중")
  expect(await latinLeft(page)).toEqual([])
})

test("영어 훑기: 판정 risk 의 등록 결과 화면에 칸 키 · 출처 낱말이 없다", async ({ page }) => {
  await page.goto("/register/result/61")
  const result = page.getByTestId("registration-result")
  await expect(result).toContainText("출처: 실제 모델")
  await expect(result).toContainText("빠진 것 입력 칸 이름")
  await expect(result).toContainText("도구: 직접 고친 값과 파일 실측이 다르다")
  await expect(result).toContainText("입력 순서: 모델 파일이 받는 입력 순서가 선언과 다르다")
  await expect(result).not.toContainText("원값 그대로")
  expect(await latinLeft(page)).toEqual([])
})

// 영어 훑기 — 세 화면의 모든 탭에서 보이는 글(왼쪽 메뉴 · 위 띠 제외)의 라틴 낱말을 모은다.
// 빼는 것: 고유명사(fixtures/proper-nouns) · 모델과 데이터가 가진 값(칸 이름 · 출력 이름과 뜻 · 식별자) · 공통 출처 배지(DB) · 올린 파일 이름 · 파일 꼴 이름(CSV)(0221 내려받기 단추).
// 데이터셋 상세의 칸 이름은 「한국어 기술 용어 (English)」(사람 12-07) — 괄호째 정한 것만 뺀다.
const PAIRED_NAMES = ["(Task)", "(Classes)", "(Records)", "(Files)", "(Format)", "(Size)", "(Storage)", "(Name)", "(Version)", "(Columns)", "(Path)", "(File)", "(License)", "(Target)", "(Label)", "(Source)", "(Product URI)", "AI-ready", "(Annotation)", "(xlsx)"]
const STORED_VALUES = [`s3://aas-datasets/sha256/${"b".repeat(64)}`] // 올라온 파일의 자리(0234)
const DATA_VALUES = ["IN/OUT GAP", "AMBIENT_TEMP", "RATIO_2", "MIX3", "X1", "Y1", "urn:test:shell:71", "urn:test:shell:55", "urn:test:dataset", "thickness-model.zip", "두께 학습 데이터.csv", "tmp-ann.xlsx"]

test("영어 훑기: 세 화면의 모든 탭에 영어 화면 글이 없다", async ({ page }) => {
  const found: Record<string, string[]> = {}
  for (const url of ["/models/reg-71", "/pairs/regp-71", "/datasets/regd-9"]) {
    await page.goto(url)
    await page.waitForLoadState("networkidle")
    const tabs = await page.getByRole("tab").allInnerTexts()
    for (const tab of tabs.length ? tabs : [""]) {
      if (tab) await page.getByRole("tab", { name: tab.trim(), exact: true }).click()
      let text = await page.locator("main").innerText()
      for (const word of [...STORED_VALUES, ...PAIRED_NAMES, ...DATA_VALUES]) text = text.split(word).join(" ")
      // 데이터셋 화면의 「Registry 저장소」 는 서비스 이름
      text = stripProperNouns(text, [...MENU_AI, "CSV", ...(url.startsWith("/datasets/") ? SERVICE_NAME : [])])
      const words = text.match(/[A-Za-z]{2,}/g)
      if (words) found[`${url} ${tab}`] = [...new Set(words)]
    }
  }
  expect(found).toEqual({})
})

test("빈 칸(0251): 분할 · 하드웨어 까닭 · 입력 설명 · 출력 차원이 그려진다", async ({ page }) => {
  await page.goto("/models/reg-71")
  await expect(page.getByText("60:30:10").first()).toBeVisible()
  await expect(page.getByText("학습/검증/시험 · AAS 에서")).toBeVisible()
  await expect(page.getByText("하드웨어 (AI 엔진이 알려 주지 않음)")).toBeVisible()
  await page.getByRole("tab", { name: "모델 세부 사항" }).click()
  const notes = page.getByTestId("aas-input-notes")
  await expect(notes.locator("li")).toHaveText(["첫째 설명", "둘째 설명"])
  await expect(notes).toContainText("AAS 는 2칸, AI 엔진은 5칸을 받습니다.")
  await expect(page.getByTestId("output-columns").locator("tbody tr").first().locator("td").nth(1)).toHaveText("1")
  await shot(page, "0251-model-details")
  await page.goto("/pairs/regp-71")
  await expect(page.getByTestId("aas-input-notes").locator("li")).toHaveCount(2)
  await expect(page.getByTestId("output-columns").locator("tbody tr").first().locator("td").nth(1)).toHaveText("1")
  await shot(page, "0251-pair")
})

test("주석 파일(0258): 데이터셋 · 짝 상세에 「주석 파일 (Annotation)」 줄과 받기 · 등록 결과에 「담은 첨부」", async ({ page, request }) => {
  for (const url of ["/datasets/regd-9", "/pairs/regp-71"]) {
    await page.goto(url)
    const row = page.getByTestId("annotation-file")
    await expect(row, url).toContainText("tmp-ann.xlsx")
    await expect(row, url).toContainText("엑셀(xlsx) · 2.0 KB")
    await expect(page.getByText("주석 파일 (Annotation)").first(), url).toBeVisible()
    await expect(page.getByTestId("download-annotation-file"), url).toHaveAttribute("href", "/api/model-registrations/71/files/annotation")
  }
  await shot(page, "0258-pair-annotation")
  const r = await request.get("/api/model-registrations/71/files/annotation")
  expect(r.status()).toBe(200)
  expect(r.headers()["content-type"]).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  expect(r.headers()["x-content-type-options"]).toBe("nosniff")
  await page.goto("/register/result/61")
  await expect(page.getByTestId("aasx-attachment-names")).toContainText("tmp-ann.xlsx")
  await expect(page.getByTestId("aasx-attachment-names")).toContainText("담은 첨부")
})
