// 0121 — 공통 색 값(app/colors.css)의 대비를 계산으로 지킨다. 테두리 3 : 1(WCAG 2.1 SC 1.4.11) · 글자 4.5 : 1.
// 값 한 줄을 옅게 되돌리면 여기서 걸린다. 파일을 읽기만 하는 순수 계산이라 1초 안.
import { readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

const css = readFileSync(path.resolve(__dirname, "../app/colors.css"), "utf-8")

// 같은 선택자 블록이 여러 개일 수 있다(색 한 벌 + 등록 화면 상태 색). 전부 이어 붙인다.
function block(selector: string): string {
  let out = ""
  for (let start = css.indexOf(selector + " {"); start >= 0; start = css.indexOf(selector + " {", start + 1)) {
    out += css.slice(start, css.indexOf("}", start)) + "\n"
  }
  expect(out, `${selector} 블록`).not.toBe("")
  return out
}

function tokens(selector: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of block(selector).matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2]
  return out
}

function lum(hex: string): number {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = ch.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe("colors.css 공통 색 대비", () => {
  const t = tokens(":root:not(.dark)")

  it("테두리 · 칸 테두리가 바탕과 흰 카드에 대해 3 : 1 이상", () => {
    for (const name of ["border", "input"]) {
      expect(ratio(t[name], t.background), `${name} 대 바탕`).toBeGreaterThanOrEqual(3)
      expect(ratio(t[name], t.card), `${name} 대 카드`).toBeGreaterThanOrEqual(3)
    }
  })

  it("흐린 글이 바탕과 흰 카드에 대해 4.5 : 1 이상, 주색 단추의 흰 글자도 4.5 : 1 이상", () => {
    expect(ratio(t["muted-foreground"], t.background)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(t["muted-foreground"], t.card)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(t["primary-foreground"], t.primary)).toBeGreaterThanOrEqual(4.5)
  })

  it("Astryx 쪽 테두리는 앱 테두리와 같은 값이고, 강조 테두리는 더 진하다", () => {
    const a = tokens(":root:not(.dark) [data-astryx-theme]")
    expect(a["color-border"]).toBe(t.border)
    expect(ratio(a["color-border-emphasized"], t.background)).toBeGreaterThan(ratio(a["color-border"], t.background))
    expect(a["color-text-secondary"]).toBe(t["muted-foreground"])
  })

  it("옛 옅은 테두리 값이 파일에 남지 않았다", () => {
    expect(css).not.toContain("e2e7ef")
  })

  it("등록 화면 상태 색: 글자 대 바탕 4.5 : 1 · 테두리 3 : 1 이상", () => {
    const r = tokens(":root:not(.dark)")
    for (const k of ["ok", "err", "run", "wait", "warn"]) {
      expect(ratio(r[`reg-${k}-fg`], r[`reg-${k}-bg`]), `${k} 글자`).toBeGreaterThanOrEqual(4.5)
    }
    for (const k of ["ok", "err", "run"]) {
      expect(ratio(r[`reg-${k}-bd`], "#ffffff"), `${k} 테두리`).toBeGreaterThanOrEqual(3)
    }
    expect(ratio(r["reg-dis-fg"], r["reg-dis-bg"])).toBeGreaterThanOrEqual(4.5)
    expect(ratio(r["reg-dis-bd"], "#ffffff")).toBeGreaterThanOrEqual(3)
    expect(ratio(r["reg-req-fg"], r["reg-err-bg"])).toBeGreaterThanOrEqual(4.5)
  })
})
