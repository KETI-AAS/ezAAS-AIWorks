// 안내(info) 상자의 바탕 — 사람 2026-11-25: ver2 노랑(accent)은 단추 · 강조에만 쓰고, 안내 상자는 옅은 바탕 + 진한 테두리.
// 테두리는 대비 3 : 1 을 지키는 공통 테두리 토큰(border)을 쓴다(lib/color-contrast.test.ts 가 그 값을 지킨다).
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const NOTICES = ["catalog-detail-notice.tsx", "registered-models.tsx"]

describe("안내 상자는 노랑 통째 바탕을 쓰지 않는다", () => {
  for (const file of NOTICES) {
    it(file, () => {
      const src = readFileSync(join(__dirname, file), "utf-8")
      const alerts = src.match(/<Alert role="note" className="[^"]*"/g) ?? []
      expect(alerts.length).toBeGreaterThan(0)
      for (const a of alerts) {
        expect(a).not.toMatch(/\bbg-accent\b/)
        expect(a).toMatch(/\bborder-border\b/)
        expect(a).toMatch(/\bbg-primary\/5\b/)
      }
    })
  }
})
