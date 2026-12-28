// 넣는 값이 틀렸을 때와 줄 늘리기, 추론할 수 없는 모델.
import { BAD, TABLE } from "../lib/data"
import * as infer from "../lib/infer"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"

test("추11 직접 입력 추론 — 빈 칸을 알리고 추론 요청을 보내지 않는다", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.fillRow(page, 1, "Air temperature [K]")
  const sent = infer.watchSends(page)
  await infer.runButton(page).click()
  await finalCheck(watch, async () => {
    await expect(page.getByText("1번째 줄 Air temperature [K]: 비워 둘 수 없어요.", { exact: true })).toBeVisible()
    expect(sent).toEqual([])
  })
})

test("추12 CSV 추론 — 숫자 칸의 글을 줄 · 칸 이름으로 알린다", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.uploadCsv(page, BAD.textInNumber)
  await infer.runButton(page).click()
  await finalCheck(watch, () =>
    expect(page.getByText("1번째 줄 Air temperature [K]: 숫자로 입력해 주세요.", { exact: true })).toBeVisible(),
  )
})

test("추13 CSV 추론 — txt 는 CSV 만 올릴 수 있다고 알린다", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.chooseCsv(page, BAD.text)
  await finalCheck(watch, () =>
    expect(page.getByText("이 형식은 올릴 수 없어요 — CSV 파일만 올릴 수 있어요", { exact: true })).toBeVisible(),
  )
})

test("추16 직접 입력 추론 — 줄 추가해 두 줄 추론, 줄 지우면 한 줄", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.fillRow(page, 1)
  await page.getByRole("button", { name: "줄 추가" }).click()
  await infer.fillRow(page, 2)
  await infer.runInfer(page, 2)
  await page.getByRole("button", { name: "2번째 줄 지우기" }).click()
  await finalCheck(watch, async () => {
    await expect(page.getByLabel("2번째 줄 Type", { exact: true })).toHaveCount(0)
    await expect(page.getByLabel("1번째 줄 Type", { exact: true })).toBeVisible()
  })
})

const UNSENDABLE = [
  { title: "추14 CSV 추론 — 빠진 열을 고르자마자 알리고 「추론하기」 꺼짐", file: BAD.torqueMissingNoTarget, text: "필수 칸이 없어요: Torque [Nm]" },
  { title: "추15 CSV 추론 — 구분자 ; 를 고르자마자 알린다", file: BAD.semicolon, text: "열이 「;」 로 나뉘어 있어요. 쉼표(,)로 나눈 CSV로 저장해 올려 주세요." },
]

for (const { title, file, text } of UNSENDABLE)
  test(title, async ({ page, watch }) => {
    await infer.openInfer(page, need("probability").version)
    const sent = infer.watchSends(page)
    await expect(infer.runButton(page)).toBeEnabled()
    await infer.uploadCsv(page, file)
    await finalCheck(watch, async () => {
      await expect(page.getByText(text, { exact: true })).toBeVisible()
      await expect(infer.runButton(page)).toBeDisabled()
      expect(sent).toEqual([])
    })
  })

test("추20 CSV 추론 — 빈 파일 · 제목만 있는 파일을 고르자마자 알리고 「추론하기」 꺼짐", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  const sent = infer.watchSends(page)
  await expect(infer.runButton(page)).toBeEnabled()
  await infer.uploadCsv(page, BAD.empty)
  await finalCheck(watch, async () => {
    await expect(page.getByText("빈 파일이에요. 내용이 있는 CSV를 골라 주세요.", { exact: true })).toBeVisible()
    await expect(infer.runButton(page)).toBeDisabled()
    await infer.uploadCsv(page, BAD.headerOnly)
    await expect(page.getByText("제목 줄만 있고 읽을 줄이 없어요.", { exact: true })).toBeVisible()
    await expect(infer.runButton(page)).toBeDisabled()
    expect(sent).toEqual([])
  })
})

test("추26 CSV 추론 — 고른 CSV 뒤에 엑셀을 고르면 까닭을 말하고 「추론하기」 꺼짐", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  const sent = infer.watchSends(page)
  await infer.uploadCsv(page, TABLE.inRef)
  await expect(infer.runButton(page)).toBeEnabled()
  await infer.chooseCsv(page, TABLE.twoSheets)
  await finalCheck(watch, async () => {
    await expect(page.getByText("이 형식은 올릴 수 없어요 — CSV 파일만 올릴 수 있어요", { exact: true })).toBeVisible()
    await expect(infer.runButton(page)).toBeDisabled()
    expect(sent).toEqual([])
  })
})

// 「없는 패키지」 판은 등20 이 새 판으로 바꿔 추론 주소가 없는 쪽(404)이 된다. 바뀌지 않는 준비 실패 판을 쓴다.
test("추19 준비 실패 모델의 추론 화면 — 까닭이 보이고 「추론하기」 를 누를 수 없다", async ({ page, watch }) => {
  await page.goto(`/models/reg-${need("crash").version}/deploy`)
  await finalCheck(watch, async () => {
    await expect(page.getByRole("heading", { name: "이 AI는 아직 추론할 수 없어요", exact: true })).toBeVisible()
    await expect(page.getByText(/^지금은 추론할 수 없어요 — \S/)).toBeVisible()
    await expect(infer.runButton(page)).toHaveCount(0)
  })
})

test("추23 정답과 비교 — 비교 수가 있으면 「답 대조 안 함」 이 없다", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.uploadCsv(page, TABLE.answers)
  await infer.runInfer(page, 20)
  await expect(page.getByRole("heading", { name: "정답과 비교 (20줄)", exact: true })).toBeVisible()
  await finalCheck(watch, () => expect(page.getByText(/대조 안 함$/)).toHaveCount(0))
})
