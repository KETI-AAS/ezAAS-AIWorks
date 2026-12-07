import { expect, type Locator, type Page } from "@playwright/test"

// 학습 1단계 「모델 고르기」 카드 도우미. 카드 한 장 = data-testid train-model-card-<모델> + data-composition(짝 번호).
// 고른 카드는 aria-pressed="true". 「다음」 은 train-model-next(눌리면 6단계로 바로 간다).

const CARD = '[data-testid^="train-model-card-"]'

/** 6단계 설정 차례(data · params · split · criterion · summary)를 연다. 「학습 시작」 은 summary 에만 있다. */
export async function openSetting(page: Page, key: "data" | "params" | "split" | "criterion" | "summary"): Promise<void> {
  const tab = page.getByTestId(`train-sub-${key}`)
  await tab.click()
  await expect(tab).toHaveAttribute("aria-current", "step")
}

export const modelCard = (page: Page, composition: string | number): Locator => page.locator(`${CARD}[data-composition="${composition}"]`)

/** 짝 번호의 카드를 눌러 고르고, 고른 표시(aria-pressed)가 선 것까지 기다린다. */
export async function pickModel(page: Page, composition: string | number): Promise<void> {
  const card = modelCard(page, composition)
  await expect(card).toHaveCount(1)
  await card.click()
  await expect(card).toHaveAttribute("aria-pressed", "true")
}

/** 고른 카드가 짝 번호 하나뿐이다(null 이면 고른 카드가 없다). */
export async function expectPicked(page: Page, composition: string | number | null): Promise<void> {
  const pressed = page.locator(`${CARD}[aria-pressed="true"]`)
  if (composition === null) {
    await expect(pressed).toHaveCount(0)
    return
  }
  await expect(pressed).toHaveCount(1)
  await expect(pressed).toHaveAttribute("data-composition", String(composition))
}
