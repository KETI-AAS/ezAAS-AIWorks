import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { DeletePreview } from "@/components/admin/pair-delete"
import type { DeletePlan } from "@/lib/admin/pair-delete"

// 가짜로 본 것: 서버 렌더 한 번의 글. 두 번 확인하고 지우는 눌림은 실제 스택에서 headless 로 본다.
const plan: DeletePlan = { whole_pair: true, counts: { aas_instance: 1 }, total: 1, kept_dataset: false, blockers: [], fingerprint: "f" }
const render = (p: DeletePlan, notice?: string) => renderToStaticMarkup(createElement(DeletePreview, { plan: p, notice }))

test("행 수를 보이고, 막는 까닭 · 남기는 것 · 다시 읽음 글은 있을 때만", () => {
  const plain = render(plan)
  expect(plain).toContain("모두 1행을 지웁니다")
  expect(plain).not.toContain("pair-delete-blockers")
  expect(plain).not.toContain("데이터셋은 남깁니다")
  const full = render({ ...plan, whole_pair: false, kept_dataset: true, blockers: [{ code: "serving_on", message: "서빙이 켜져 있다", items: ["7"] }] }, "내용이 바뀌었다.")
  for (const text of ["서빙이 켜져 있다 (7)", "데이터셋은 남깁니다", "마지막 버전만 지우고", "내용이 바뀌었다."]) expect(full).toContain(text)
})

test("서빙이 켜져서 막힐 때만 「서빙 끄기」 단추", () => {
  const draw = (blockers: DeletePlan["blockers"]) => renderToStaticMarkup(createElement(DeletePreview, { plan: { ...plan, blockers }, onSleep: () => {} }))
  expect(draw([{ code: "serving_on", message: "서빙이 켜져 있다", items: ["7"] }])).toContain("서빙 끄기</button>")
  expect(draw([{ code: "train_running", message: "학습 중", items: ["1"] }])).not.toContain("pair-delete-sleep")
  expect(draw([])).not.toContain("pair-delete-sleep")
})
