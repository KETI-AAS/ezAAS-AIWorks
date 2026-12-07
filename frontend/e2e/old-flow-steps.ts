import type { Locator, Page } from "@playwright/test"

// 2 · 3 단계를 채우는 줄은 e2e/helpers/register-step2.ts 로 옮겼다(0224 — 한 번에 한 물음). 여기는 AAS 트리를 펴는 도우미만 남는다.

// 0137: AAS 트리는 처음에 모든 마디가 닫혀 있다(뿌리 줄만 보인다). 이름으로 고른 마디를 한 단 펼친다.
export async function expandNode(scope: Page | Locator, label: string) {
  await scope
    .getByText(label, { exact: true })
    .first()
    .locator("xpath=ancestor::div[contains(@class,'group')][1]")
    .getByRole("button", { name: "펼치기" })
    .click()
}

// 보이는 닫힌 마디를 전부 한 단 펼친다 — levels 번 되풀이하면 그만큼 깊이까지 보인다(진짜 자료라 마디 이름을 모를 때).
export async function expandLevels(scope: Page | Locator, levels: number) {
  for (let i = 0; i < levels; i++) {
    const buttons = scope.getByRole("button", { name: "펼치기", exact: true }) // 고를 수 있는 줄(role=button)의 이름에도 「펼치기」 가 든다
    const n = await buttons.count()
    for (let k = 0; k < n; k++) await buttons.first().click()
  }
}
