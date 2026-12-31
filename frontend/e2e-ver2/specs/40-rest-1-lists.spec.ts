// 목록 찾기 · 거르기 · 정렬, 없는 주소, 머리 메뉴. 앞 등록(등16 · 17 …)이 있어야 한다.
import * as infer from "../lib/infer"
import * as pages from "../lib/pages"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"

test("공10 모델 목록 찾기 → 「검색어 지우기」 — 맞는 것만 보였다가 전체로", async ({ page, watch }) => {
  const { title } = need("probability")
  const total = await pages.openList(page, "/models")
  expect(total).toBeGreaterThan(1)
  await pages.searchBox(page).fill(title)
  await finalCheck(watch, async () => {
    await expect(pages.resultCount(page)).toHaveText(pages.countText(1, total))
    await expect(pages.cardTitles(page)).toHaveText([title])
    await page.getByRole("button", { name: /검색어 지우기$/ }).click()
    await expect(pages.resultCount(page)).toHaveText(pages.countText(total, total))
    await expect(pages.searchBox(page)).toHaveValue("")
  })
})

test("공11 거르기 → 「필터 초기화」 — 거르기 옆 숫자와 같고 0개인 거르기는 꺼짐", async ({ page, watch }) => {
  const total = await pages.openList(page, "/models")
  const labels = page.getByRole("complementary", { name: "필터" }).locator("label").filter({ has: page.locator('input[type="checkbox"]') })
  const countOf = async (i: number) => Number(await labels.nth(i).locator("span").last().innerText())
  const counts: number[] = []
  for (let i = 0; i < (await labels.count()); i++) counts.push(await countOf(i))
  // 수가 줄어드는 거르기가 있으면 그것을 고른다.
  const smallest = Math.min(...counts.filter((c) => c > 0))
  const chosen = counts.indexOf(smallest)
  const box = labels.nth(chosen).locator("input")
  await box.check()
  await finalCheck(watch, async () => {
    await expect(pages.resultCount(page)).toHaveText(pages.countText(smallest, total))
    expect(await countOf(chosen), "거르기 옆 숫자").toBe(smallest)
    let off = 0
    for (let i = 0; i < counts.length; i++) {
      const input = labels.nth(i).locator("input")
      if ((await countOf(i)) === 0 && !(await input.isChecked())) {
        off++
        await expect(input).toBeDisabled()
      } else await expect(input).toBeEnabled()
    }
    expect(off, "0개인 거르기").toBeGreaterThan(0)
    await page.getByRole("button", { name: "필터 초기화", exact: true }).click()
    await expect(pages.resultCount(page)).toHaveText(pages.countText(total, total))
    await expect(box).not.toBeChecked()
  })
})

test("공12 「이름순」 — 줄 순서가 이름순", async ({ page, watch }) => {
  const total = await pages.openList(page, "/models")
  await pages.showAll(page)
  await expect(pages.cardTitles(page)).toHaveCount(total)
  const before = await pages.cardTitles(page).allInnerTexts()
  const sorted = [...before].sort((a, b) => a.localeCompare(b, "ko"))
  // 처음부터 이름순이면 이 시험은 아무것도 보지 않는다.
  expect(before).not.toEqual(sorted)
  await page.getByLabel("정렬").selectOption("name")
  await finalCheck(watch, () => expect(pages.cardTitles(page)).toHaveText(sorted))
})

test("공23 모델 목록에서 준비된 모델 「추론해보기」 — 그 모델의 추론 화면", async ({ page, watch }) => {
  const { title, version } = need("probability")
  await page.goto("/models")
  await pages.card(page, title).getByRole("link", { name: "추론해보기", exact: true }).click()
  await finalCheck(watch, async () => {
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/models/reg-${version}/deploy`)
    await expect(infer.runButton(page)).toBeVisible()
  })
})

test("공24 조합 목록에서 없는 말 찾기 → 「조건 초기화」 — 전체로", async ({ page, watch }) => {
  const total = await pages.openList(page, "/pairs")
  await pages.searchBox(page).fill("e2e 없는 말 zzqx")
  const nothing = page.getByText("조건에 맞는 항목이 없어요", { exact: true })
  await finalCheck(watch, async () => {
    await expect(nothing).toBeVisible()
    await expect(pages.resultCount(page)).toHaveText(pages.countText(0, total))
    await page.getByRole("button", { name: "조건 초기화", exact: true }).click()
    await expect(pages.resultCount(page)).toHaveText(pages.countText(total, total))
    await expect(nothing).toHaveCount(0)
    await expect(pages.searchBox(page)).toHaveValue("")
  })
})

const BACK = [["처음으로", "/"], ["모델 목록", "/models"], ["학습 조합 목록", "/pairs"]] as const

test("공17 없는 주소 · 없는 모델 — 페이지를 찾을 수 없음, 돌아갈 단추가 열림", async ({ page, watch }) => {
  await finalCheck(watch, async () => {
    for (const missing of ["/e2e-no-such-page", "/models/reg-999999"])
      for (const [name, to] of BACK) {
        // 없는 화면 자체의 404 는 이 시험이 일부러 받는 것이다.
        watch.allowOnce(404, missing)
        await page.goto(missing)
        await expect(page.getByText(pages.NOT_FOUND_TITLE, { exact: true }), missing).toBeVisible()
        await pages.action(page.locator("main"), name).click()
        await expect.poll(() => new URL(page.url()).pathname, { message: name }).toBe(to)
        await expect(page.getByText(pages.NOT_FOUND_TITLE, { exact: true }), name).toHaveCount(0)
      }
  })
})

// 메뉴 이름과 탭에 적는 화면 이름이 다른 곳이 있다. 홈은 기본 제목이다.
// 제품 이름이 두 번 붙던 것이 검수에서 나온 결함이라, 탭 제목 전체를 맞댄다.
const MENU = [
  { menu: "AI 학습 조합", path: "/pairs", title: "AI 학습 조합 · AI Works" },
  { menu: "AI 자산 등록", path: "/register", title: "AI 자산 등록 · AI Works" },
  { menu: "내 데이터로 학습", path: "/training", title: "AI 학습 · AI Works" },
  { menu: "관리", path: "/admin", title: "관리 · AI Works" },
  { menu: "홈", path: "/", title: "AI Works — 제조 현장을 위한 AI 자산 플랫폼" },
]

test("공18 머리 메뉴를 차례로 — 탭 제목에 화면 이름이 한 번만", async ({ page, watch }) => {
  await page.goto("/")
  await finalCheck(watch, async () => {
    for (const { menu, path, title } of MENU) {
      await page.getByRole("banner").getByRole("link", { name: menu, exact: true }).click()
      await expect.poll(() => new URL(page.url()).pathname, { message: menu }).toBe(path)
      // 한 화면이 틀려도 나머지를 본다.
      await expect.soft(page, menu).toHaveTitle(title)
    }
  })
})
