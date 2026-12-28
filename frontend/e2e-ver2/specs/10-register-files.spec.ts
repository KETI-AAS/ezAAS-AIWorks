// 등록 1단계와 2단계 데이터셋 칸. 등록이 생기기 전에 돈다(등록 뒤에는 데이터셋 제목이 잠긴다).
import { BAD, INSTANCE, TABLE, TARGET } from "../lib/data"
import * as reg from "../lib/register"
import { expect, finalCheck, test } from "../lib/test"

const EMPTY = "빈 파일이에요. 열 이름 줄과 자료 줄이 든 파일을 올려 주세요."
const HEADER_ONLY = "열 이름 줄만 있고 자료 줄이 없어요. 열 이름 줄과 값 줄이 모두 있어야 해요."
const NO_TARGET = `데이터셋에 맞히는 열 「${TARGET}」 이 없어요. 이 열이 있는 데이터셋을 올려 주세요.`
const NOT_TABLE =
  "데이터셋 표가 아니에요. CSV · 엑셀(xlsx)이 아니라 읽지 못했어요. CSV 나 엑셀(xlsx) 파일로 바꿔 올려 주세요."

test("등01 1단계 찾기에 이름 → 가져오기 — 줄 하나 · 가져옴 · AAS 구조", async ({ page, watch }) => {
  await page.goto("/register")
  await reg.searchBox(page).fill(INSTANCE.normal)
  await expect(reg.instanceList(page).getByRole("listitem")).toHaveCount(1)
  await reg.fetchInstance(page, INSTANCE.normal)
  await finalCheck(watch, async () => {
    await expect(reg.instanceRow(page, INSTANCE.normal).getByRole("button", { name: "가져옴 ✓" })).toBeVisible()
    const tree = page.getByRole("region", { name: INSTANCE.normal })
    await expect(tree.getByText("AAS 구조", { exact: true })).toBeVisible()
    await expect(tree.getByText("AssetAdministrationShell").first()).toBeVisible()
  })
})

test("등02 찾기에 없는 말 — 검색 결과가 없다", async ({ page, watch }) => {
  await page.goto("/register")
  await reg.searchBox(page).fill("없는이름-e2e-zzz")
  await finalCheck(watch, () => expect(page.getByText("검색 결과가 없어요.", { exact: true })).toBeVisible())
})

test.describe("2단계 한 화면 — 데이터셋 파일", () => {
  test.beforeEach(async ({ form }) => reg.baseline(form))

  test("등03 정상 CSV — 행 10000 · 열 7 · 입력 열과 맞히는 열이 모두 있다", async ({ form: { page, watch } }) => {
    const read = reg.datasetRead(page)
    await expect(read.getByText(/행 수 \(Rows\)/)).toHaveText("행 수 (Rows) 10000행 · 열 수 (Columns) 7개")
    await finalCheck(watch, () =>
      expect(read.getByText("AAS 와 열이 맞아요", { exact: true })).toBeVisible(),
    )
  })

  // 못 쓰는 파일: 파일 칸에 까닭이 보이고 「다음」 이 꺼진다.
  const REFUSED: [string, string, string][] = [
    ["등04 빈 파일", BAD.empty, EMPTY],
    ["등05 제목만 있는 파일", BAD.headerOnly, HEADER_ONLY],
    ["등06 옛 한글 인코딩(답 열 없음)", BAD.cp949NoTarget, NO_TARGET],
    ["등07 txt", BAD.text, NOT_TABLE],
    ["등08 깨진 aasx", BAD.brokenAasx, NOT_TABLE],
    ["등09 답 열 없는 파일", BAD.noTarget, NO_TARGET],
    ["등10 열 설명표", TABLE.columnNotes, NO_TARGET],
    ["등26 구분자 ; 파일", BAD.semicolon, "열을 「;」 로 나눈 파일이에요. 열 나누는 글자를 쉼표(,)로 바꿔 저장해 올려 주세요."],
  ]
  for (const [title, file, message] of REFUSED) {
    test(title, async ({ form: { page, watch } }) => {
      await reg.chooseDataset(page, file)
      await finalCheck(watch, async () => {
        await expect(reg.datasetError(page)).toHaveText(message)
        await reg.expectNextOff(page)
      })
    })
  }
})
