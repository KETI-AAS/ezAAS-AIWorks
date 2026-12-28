// 실제 등록. 파일 순서가 곧 앞뒤 관계다: 등18 → 19 → 20 → 21.
import { BUNDLE, INSTANCE, MODEL_TITLE } from "../lib/data"
import * as reg from "../lib/register"
import { failureCard, failureValue, headline, waitPrep, waitResultPage } from "../lib/result"
import { forget, need, save } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"

test("등15 3단계 → 수정하기 → 3단계 — 제목 · 개요 · 파일 이름이 그대로", async ({ page, watch }) => {
  await reg.pickInstance(page, INSTANCE.normal)
  await reg.fillForm(page, { title: "e2e 수정하기 확인", bundle: BUNDLE.normal })
  const inputs = [reg.datasetTitle(page), page.locator("#register-dataset-summary"), reg.modelTitle(page), page.locator("#register-model-summary")]
  const typed = await Promise.all(inputs.map((i) => i.inputValue()))
  const onReview = async () => {
    for (const value of [...typed, "ai4i2020-train-contract55.csv", "910012-bundle.zip"])
      await expect(page.locator("main").getByText(value).filter({ visible: true }).first(), value).toBeVisible()
  }
  await reg.toReview(page)
  await onReview()
  await page.getByRole("button", { name: "수정하기" }).click()
  await finalCheck(watch, async () => {
    for (const [i, input] of inputs.entries()) await expect(input).toHaveValue(typed[i])
    await expect(reg.datasetField(page).getByText("ai4i2020-train-contract55.csv", { exact: true })).toBeVisible()
    await expect(reg.modelField(page).getByText("910012-bundle.zip", { exact: true })).toBeVisible()
    await reg.toReview(page)
    await onReview()
  })
})

test("등16 정상 모델 등록 — 두 번 눌러도 하나", async ({ page, watch }) => {
  forget("normal")
  await reg.pickInstance(page, INSTANCE.normal)
  await reg.fillForm(page, { title: MODEL_TITLE.normal, bundle: BUNDLE.normal })
  await reg.toReview(page)
  await reg.registerButton(page).dblclick()
  const version = await waitResultPage(page)
  save("normal", { version, title: MODEL_TITLE.normal, url: page.url() })
  await waitPrep(page, "ok")
  await expect(headline(page)).toContainText("자산 검증이 완료됐어요")
  await page.goto("/models")
  await finalCheck(watch, () => expect(page.getByRole("heading", { level: 2, name: MODEL_TITLE.normal, exact: true })).toHaveCount(1))
})

test("등17 확률 모델 등록 — 준비 성공, 모델 상세에 추론 가능", async ({ page, watch }) => {
  forget("probability")
  await reg.submitNew(page, INSTANCE.probability, { title: MODEL_TITLE.probability, bundle: BUNDLE.probability })
  const version = await waitResultPage(page)
  save("probability", { version, title: MODEL_TITLE.probability, url: page.url() })
  await waitPrep(page, "ok")
  await page.goto(`/models/reg-${version}`)
  await finalCheck(watch, () => expect(page.locator("main").getByText("추론 가능", { exact: true })).toBeVisible())
})

test("등18 없는 패키지 묶음 — 준비 실패, 멈춘 단계 · 까닭 · 할 일", async ({ page, watch }) => {
  forget("noPackage")
  await reg.submitNew(page, INSTANCE.noPackage, { title: MODEL_TITLE.noPackage, bundle: BUNDLE.noPackage })
  const version = await waitResultPage(page)
  await waitPrep(page, "err")
  await expect(failureCard(page)).toBeVisible()
  const problem = await failureValue(page, "문제가 된 것").innerText()
  save("noPackage", { version, title: MODEL_TITLE.noPackage, url: page.url(), problem })
  await finalCheck(watch, async () => {
    await expect(failureValue(page, "멈춘 단계")).toHaveText(/\S/)
    await expect(failureValue(page, "멈춘 단계")).not.toContainText("알려 주지 않았어요")
    await expect(failureValue(page, "문제가 된 것")).toHaveText(/\S/)
    await expect(failureValue(page, "할 일")).toHaveText(/\S/)
  })
})

test("등19 다시 준비 — 다시 돌고 같은 까닭으로 끝난다", async ({ page, watch }) => {
  const before = need("noPackage")
  await page.goto(before.url)
  await expect(failureValue(page, "문제가 된 것")).toHaveText(before.problem!, { useInnerText: true })
  const asked = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/prepare"))
  await page.getByRole("button", { name: /^다시 준비/ }).click()
  expect((await asked).ok(), "다시 준비 요청").toBe(true)
  await expect(headline(page)).toHaveAttribute("data-tone", "run")
  await waitPrep(page, "err")
  await finalCheck(watch, () => expect(failureValue(page, "문제가 된 것")).toHaveText(before.problem!, { useInnerText: true }))
})

test("등20 고치러 가기 → 고친 묶음 — 옛 주소가 새 버전을 가리킨다", async ({ page, watch }) => {
  forget("fixed")
  const old = need("noPackage")
  await page.goto(old.url)
  await failureCard(page).getByRole("link", { name: "고치러 가기" }).click()
  await page.waitForURL(/\/register$/)
  await reg.continueWith(page, INSTANCE.noPackage)
  await reg.fillForm(page, { title: MODEL_TITLE.fixed, bundle: BUNDLE.fixed })
  await reg.toReview(page)
  await reg.registerButton(page).click()
  const version = await waitResultPage(page)
  save("fixed", { version, title: MODEL_TITLE.fixed, url: page.url() })
  await waitPrep(page, "ok")
  await page.goto(`/models/reg-${old.version}`)
  await finalCheck(watch, async () => {
    await expect(page.getByText(`이 버전(reg-${old.version})은 새 버전으로 바뀌었습니다.`, { exact: true })).toBeVisible()
    await expect(page.getByRole("link", { name: `새 버전 reg-${version} 보기` })).toBeVisible()
  })
})

test("등21 실행하면 바로 멈추는 묶음 — 다른 까닭과 할 일", async ({ page, watch }) => {
  forget("crash")
  const other = need("noPackage")
  await reg.submitNew(page, INSTANCE.crash, { title: MODEL_TITLE.crash, bundle: BUNDLE.crash })
  const version = await waitResultPage(page)
  save("crash", { version, title: MODEL_TITLE.crash, url: page.url() })
  await waitPrep(page, "err")
  await finalCheck(watch, async () => {
    await expect(failureValue(page, "문제가 된 것")).toHaveText(/\S/)
    await expect(failureValue(page, "문제가 된 것")).not.toHaveText(other.problem!, { useInnerText: true })
    await expect(failureValue(page, "문제가 된 것")).toContainText("모델을 읽는 중 오류가 났어요.")
    await expect(failureCard(page)).not.toContainText("AI 엔진이 자세한 까닭을 아직 주지 않아요.")
    await expect(failureValue(page, "할 일")).toHaveText(/\S/)
  })
})
