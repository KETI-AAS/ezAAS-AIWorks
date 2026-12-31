// 학습 1 ~ 4단계: 모델 고르기 · 데이터 올리기 · 저장소 연결 · 열 맞추기. 전처리는 하지 않는다.
import { column, parseCsv } from "../lib/csv"
import { BAD, TABLE, TARGET } from "../lib/data"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"
import * as train from "../lib/train"
import fs from "node:fs"

const SAMPLE_FOLDER = "s3://legacy/e2e-ver2/"
const MISSING_FOLDER = "s3://legacy/no-such-folder/"

const headersOf = (file: string) => parseCsv(fs.readFileSync(file, "utf8")).headers

test("학01 준비 실패 모델 — 학습할 수 없다고 알리고 다음이 꺼진다", async ({ page, watch }) => {
  await train.gotoStart(page, need("crash").version)
  await expect(train.heading(page, "모델 선택")).toBeVisible()
  await finalCheck(watch, async () => {
    await expect(page.getByText("등록 검사에 실패해 학습할 수 없습니다.", { exact: true })).toBeVisible()
    await expect(train.proceedButton(page)).toBeDisabled()
  })
})

test("학02 옛 한글 인코딩 CSV — 읽고 한글 열 이름이 깨지지 않는다", async ({ page, watch }) => {
  await train.upload(page, need("normal").version, BAD.cp949NoTarget)
  const headers = await train.previewHeaders(page)
  await finalCheck(watch, () => expect(headers.filter({ hasText: "비고" })).toHaveText("비고"))
})

test("학03 구분자 ; CSV — 열 6 으로 읽는다", async ({ page, watch }) => {
  await train.upload(page, need("normal").version, BAD.semicolon)
  await finalCheck(watch, () => expect(train.summaryValue(page, "컬럼 수")).toHaveText("6"))
})

test("학04 시트 둘인 엑셀 — 학습에 쓸 표를 고르게 한다", async ({ page, watch }) => {
  await train.openUpload(page, need("normal").version)
  await train.sendFile(page, TABLE.twoSheets)
  await finalCheck(watch, () =>
    expect(page.getByRole("heading", { name: "표 구조가 2가지입니다 — 학습에 쓸 표를 고르세요", exact: true })).toBeVisible({
      timeout: train.ANALYZE_WAIT_MS,
    }),
  )
})

test("학05 제목 위 글이 있는 엑셀 — 열 이름이 진짜 제목 줄의 것", async ({ page, watch }) => {
  await train.upload(page, need("normal").version, TABLE.titleRows)
  const headers = await train.previewHeaders(page)
  await finalCheck(watch, () => expect(headers).toHaveText([...headersOf(TABLE.inRef), "date"]))
})

test("학06 답 열 없는 CSV — 확정을 누르면 매핑 미확정을 알리고 전처리를 시작하지 않는다", async ({ page, watch }) => {
  await train.upload(page, need("normal").version, BAD.noTarget)
  await train.toMapping(page)
  await train.toValidation(page)
  const sent = train.watchPosts(page, train.GENERATE_POST)
  await train.confirmButton(page).click()
  await finalCheck(watch, async () => {
    await expect(train.alertIn(page)).toContainText(`[${TARGET}] 필수 입력항목 매핑 미확정`, { timeout: train.ENGINE_WAIT_MS })
    await expect(train.heading(page, "자동 전처리")).toHaveCount(0)
    expect(sent).toEqual([])
  })
})

test("학07 없는 저장소 주소 — 패턴에 맞는 파일이 없다고 그 주소를 알린다", async ({ page, watch }) => {
  await train.openStorage(page, need("normal").version, MISSING_FOLDER, "*.csv")
  await finalCheck(watch, () =>
    expect(train.alertIn(page)).toContainText(`패턴에 맞는 파일이 없습니다: ${MISSING_FOLDER}`, { timeout: train.ANALYZE_WAIT_MS }),
  )
})

test("학08 저장소의 견본 폴더 연결 — 1만 줄 7열", async ({ page, watch }) => {
  await train.openStorage(page, need("normal").version, SAMPLE_FOLDER, "*.csv")
  await train.waitAnalyzed(page)
  await finalCheck(watch, async () => {
    await expect(train.summaryValue(page, "전체 행 수")).toHaveText("10,000")
    await expect(train.summaryValue(page, "컬럼 수")).toHaveText("7")
  })
})

test("학09 학습 CSV 의 열 맞추기 — 자동 연결 7, 검토할 열 없음", async ({ page, watch }) => {
  // 견본이 바뀌면 7 이라는 수가 뜻을 잃는다.
  expect(column(parseCsv(fs.readFileSync(TABLE.training, "utf8")), TARGET).length).toBe(10_000)
  await train.upload(page, need("normal").version, TABLE.training)
  await train.toMapping(page)
  await finalCheck(watch, async () => {
    await expect(page.getByText("자동 연결 7", { exact: true })).toBeVisible()
    await expect(page.getByText("검토 필요 0", { exact: true })).toBeVisible()
  })
})
