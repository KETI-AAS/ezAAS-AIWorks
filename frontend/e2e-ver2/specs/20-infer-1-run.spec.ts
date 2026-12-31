// 확률 모델 추론의 값. 파일 순서(20-infer-1 → 4)가 모델 켜기 · 끄기의 앞뒤다: 추01 이 처음 켠다.
import { expectedOf } from "../lib/csv"
import { BAD, TABLE } from "../lib/data"
import * as infer from "../lib/infer"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"

test("추01 직접 입력 추론 — 모델이 켜지는 동안 지난 시간, 판정 · 확률이 기대 답과 같다", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.fillRow(page, 1)
  const sent = infer.watchSends(page)
  await infer.runButton(page).click()
  const progress = page.getByRole("region", { name: "추론 진행" })
  // 켜져 있던 모델도 「켜는 중」 이 잠깐 지나간다. 켜기 요청이 나갔는지로 꺼져 있었음을 본다.
  await expect.poll(() => sent.some((p) => p.endsWith("/wake")), { message: "켜기 요청" }).toBe(true)
  await expect(progress).toContainText(/모델을 켜는 중.*경과 \d+(\.\d)?초/)
  await infer.waitResult(page, 1)
  await finalCheck(watch, async () => infer.expectPredictions(await infer.downloadResult(page), expectedOf("in-ref").slice(0, 1)))
})

const FILES = [
  { title: "추02 CSV 추론 — 결과 CSV 받기, 판정 · 확률이 기대 답과 같다", file: TABLE.inRef, expected: "in-ref" },
  { title: "추03 CSV 추론 — 열 순서를 바꿔도 판정 · 확률이 같다", file: BAD.reordered, expected: "in-ref" },
  { title: "추05 CSV 추론 — 값을 바꾼 파일의 판정 · 확률이 기대 답과 같다", file: TABLE.inChanged, expected: "in-changed" },
] as const

for (const { title, file, expected } of FILES)
  test(title, async ({ page, watch }) => {
    await infer.openInfer(page, need("probability").version)
    await infer.uploadCsv(page, file)
    await infer.runInfer(page, expectedOf(expected).length)
    await finalCheck(watch, async () => infer.expectPredictions(await infer.downloadResult(page), expectedOf(expected)))
  })

test("추04 CSV 추론 — 옛 한글 인코딩 · 남는 열은 알리고 판정 · 확률은 같다", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.uploadCsv(page, BAD.cp949NoTarget)
  await expect(infer.inputCard(page).getByText("모델 입력이 아니라 쓰지 않는 열 1개", { exact: true })).toBeVisible()
  await infer.runInfer(page, 5)
  await finalCheck(watch, async () => infer.expectPredictions(await infer.downloadResult(page), expectedOf("in-ref")))
})
