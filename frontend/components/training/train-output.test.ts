import { describe, expect, it } from "vitest"

import { emptyText } from "./train-output"

// 첫 줄 전 글(0257) — 도는 동안 「아직 출력이 없습니다」 에 멈춰 보이지 않고 준비 중이라고 말한다.
describe("프로그램 출력 칸의 빈 글", () => {
  it("도는 동안은 준비 중이라고 말한다", () => {
    for (const phase of ["idle", "live"] as const) {
      expect(emptyText(phase)).toContain("학습 준비 중입니다")
      expect(emptyText(phase)).not.toContain("아직 출력이 없습니다")
    }
  })

  it("읽는 중 · 끝남 · 지워짐은 그대로다", () => {
    expect(emptyText("loading")).toBe("출력 줄을 읽는 중…")
    expect(emptyText("done")).toBe("프로그램이 남긴 출력 줄이 없습니다.")
    expect(emptyText("expired")).toBe("보존 기간이 지나 줄이 지워졌습니다")
  })
})
