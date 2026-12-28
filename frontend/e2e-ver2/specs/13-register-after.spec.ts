// 등록이 생긴 뒤의 1 · 2 · 3단계. 앞 등록(등16 · 17)이 있어야 한다.
import { BUNDLE, DATASET_TITLE, INSTANCE, MODEL_TITLE } from "../lib/data"
import * as reg from "../lib/register"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"

test("등22 이미 등록한 Instance 로 등록하기 — 똑같은 AAS 가 있다고 거절", async ({ page, watch }) => {
  need("normal")
  watch.allowOnce(409, "/api/model-registrations") // 거절이 이 시험의 기대다
  await reg.submitNew(page, INSTANCE.normal, { title: MODEL_TITLE.normal, bundle: BUNDLE.normal })
  const alert = page.getByRole("alert").filter({ hasText: "등록하지 못했어요." })
  await finalCheck(watch, async () => {
    await expect(alert.getByText("등록하지 못했어요.", { exact: true })).toBeVisible()
    await expect(alert.getByText("똑같은 AAS가 이미 등록되어 있어요.", { exact: true })).toBeVisible()
  })
})

test("등23 같은 AAS 의 데이터셋 자리 — 이미 등록됨 안내, 제목 잠김", async ({ page, watch }) => {
  need("normal")
  await reg.pickInstance(page, INSTANCE.normal)
  await finalCheck(watch, async () => {
    await expect(reg.reuseNotice(page)).toContainText("이 AAS 의 데이터셋은 이미 등록돼 있어요")
    await expect(reg.datasetTitle(page)).toHaveAttribute("readonly")
  })
})

test("등24 1단계 목록 — 이미 등록한 줄에 표시", async ({ page, watch }) => {
  need("normal")
  await page.goto("/register")
  const row = reg.instanceRow(page, INSTANCE.normal)
  await expect(row).toBeVisible()
  await finalCheck(watch, () => expect(row.getByText("이미 등록됨", { exact: true })).toBeVisible())
})

test("등29 같은 AAS 의 데이터셋 자리 — 언제 새 버전이 되는지 실제대로 말한다", async ({ page, watch }) => {
  need("normal")
  await reg.pickInstance(page, INSTANCE.normal)
  await expect(reg.reuseNotice(page)).toBeVisible()
  await finalCheck(watch, () =>
    expect(reg.reuseNotice(page)).toContainText(
      "파일과 AAS 의 데이터셋 정보가 모두 같으면 기존 판을 그대로 쓰고, 하나라도 다르면 새 판으로 들어가요.",
    ),
  )
})

test("등32 이미 있는 데이터셋 — 2 · 3단계 모두 어디로 연결되는지 말한다", async ({ page, watch }) => {
  need("normal")
  const text = `등록하면 이미 있는 데이터셋 〈${DATASET_TITLE}〉 에 연결돼요. 데이터셋 제목은 바뀌지 않아요.`
  await reg.pickInstance(page, INSTANCE.normal)
  await reg.fillForm(page, { title: "e2e 연결 안내 확인", bundle: BUNDLE.normal })
  await finalCheck(watch, async () => {
    await expect(reg.reuseNotice(page)).toContainText(text)
    await reg.toReview(page)
    await expect(reg.reuseNotice(page)).toContainText(text)
  })
})

test("등30 2단계 「제목」 이름표를 누름 — 제목 입력 칸에 커서가 간다", async ({ page, watch }) => {
  await reg.pickInstance(page, INSTANCE.normal)
  await finalCheck(watch, async () => {
    for (const [id, input] of [["register-dataset-title", reg.datasetTitle(page)], ["register-model-title", reg.modelTitle(page)]] as const) {
      await page.locator(`label[for="${id}"]`).click()
      await expect(input, id).toBeFocused()
    }
  })
})
