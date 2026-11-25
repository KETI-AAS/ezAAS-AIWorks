// 공통 색 값의 대비를 계산으로 지킨다. 테두리 3 : 1(WCAG 2.1 SC 1.4.11) · 글자 4.5 : 1.
// 색은 ver2 값(app/globals.css 의 :root, oklch — 0142)이 정하고, 테두리 토큰만 app/colors.css 에서 진하게 덮는다(0125 · 0142).
// 값 한 줄을 옅게 되돌리면 여기서 걸린다. 파일을 읽기만 하는 순수 계산이라 1초 안.
import { readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

const colorsCss = readFileSync(path.resolve(__dirname, "../app/colors.css"), "utf-8")
const globalsCss = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf-8")

// 같은 선택자 블록이 여러 개일 수 있다(색 한 벌 + 등록 화면 상태 색). 전부 이어 붙인다.
function block(css: string, selector: string): string {
  let out = ""
  for (let start = css.indexOf(selector + " {"); start >= 0; start = css.indexOf(selector + " {", start + 1)) {
    out += css.slice(start, css.indexOf("\n}", start)) + "\n"
  }
  expect(out, `${selector} 블록`).not.toBe("")
  return out
}

function raw(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of block(css, selector).matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim()
  return out
}

// oklch(L C h) → sRGB #rrggbb (CSS Color 4 변환)
function oklchHex(value: string): string {
  const m = value.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/)
  if (!m) throw new Error(`oklch 가 아님: ${value}`)
  const [L, C, h] = [Number(m[1]), Number(m[2]), (Number(m[3]) * Math.PI) / 180]
  const a = C * Math.cos(h)
  const b = C * Math.sin(h)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s]
  const enc = (x: number) => Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))
  return "#" + lin.map((x) => Math.round(enc(x) * 255).toString(16).padStart(2, "0")).join("")
}

const colors = raw(colorsCss, ":root:not(.dark)")
const base = raw(globalsCss, ":root")

// 토큰 이름 → #rrggbb. colors.css 의 덮어쓰기가 먼저, 없으면 globals.css 의 :root. var() 는 따라간다.
function hexOf(name: string, scope: Record<string, string> = {}): string {
  const v = scope[name] ?? colors[name] ?? base[name]
  if (v === undefined) throw new Error(`토큰 --${name} 없음`)
  if (/^#[0-9a-fA-F]{6}$/.test(v)) return v
  if (v.startsWith("oklch(")) return oklchHex(v)
  const ref = v.match(/^var\(--([\w-]+)\)$/)
  if (ref) return hexOf(ref[1], scope)
  throw new Error(`색을 읽지 못함: --${name}: ${v}`)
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

describe("공통 색 대비(ver2 값 + 진한 테두리)", () => {
  const t = (name: string) => hexOf(name)

  it("테두리 · 칸 테두리가 바탕과 흰 카드에 대해 3 : 1 이상", () => {
    for (const name of ["border", "input"]) {
      expect(ratio(t(name), t("background")), `${name} 대 바탕`).toBeGreaterThanOrEqual(3)
      expect(ratio(t(name), t("card")), `${name} 대 카드`).toBeGreaterThanOrEqual(3)
    }
  })

  it("사이드바 테두리도 같은 값이고(셋이 한 값), 옅은 면(muted · surface) 위에서도 3 : 1 이상", () => {
    expect(t("sidebar-border")).toBe(t("border"))
    for (const face of ["muted", "surface"]) {
      expect(ratio(t("border"), t(face)), `border 대 ${face}`).toBeGreaterThanOrEqual(3)
    }
  })

  it("본문 글 · 주색 글 · 강조 · 상태 색의 글자 대비 4.5 : 1 이상(ver2 값)", () => {
    expect(ratio(t("foreground"), t("background"))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(t("primary"), t("background")), "주색 글(링크) 대 바탕").toBeGreaterThanOrEqual(4.5)
    expect(ratio(t("primary"), t("secondary")), "주색 글 대 옅은 주색 면").toBeGreaterThanOrEqual(4.5)
    expect(ratio(t("muted-foreground"), t("muted")), "흐린 글 대 muted").toBeGreaterThanOrEqual(4.5)
    expect(ratio(t("muted-foreground"), t("surface")), "흐린 글 대 surface").toBeGreaterThanOrEqual(4.5)
    for (const k of ["accent", "warning", "success"]) {
      expect(ratio(t(`${k}-foreground`), t(k)), `${k} 위 글자`).toBeGreaterThanOrEqual(4.5)
    }
    expect(ratio(t("success"), t("card")), "성공 글자 대 카드").toBeGreaterThanOrEqual(4.5)
    expect(ratio(t("destructive"), t("card")), "실패 글자 대 카드").toBeGreaterThanOrEqual(4.5)
  })

  it("흐린 글이 바탕과 흰 카드에 대해 4.5 : 1 이상, 주색 단추의 흰 글자도 4.5 : 1 이상", () => {
    expect(ratio(t("muted-foreground"), t("background"))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(t("muted-foreground"), t("card"))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(t("primary-foreground"), t("primary"))).toBeGreaterThanOrEqual(4.5)
  })

  it("Astryx 쪽 테두리는 앱 테두리와 같은 값이고, 강조 테두리는 더 진하다", () => {
    const a = raw(colorsCss, ":root:not(.dark) [data-astryx-theme]")
    expect(hexOf("color-border", a)).toBe(t("border"))
    expect(ratio(hexOf("color-border-emphasized", a), t("background"))).toBeGreaterThan(ratio(hexOf("color-border", a), t("background")))
    expect(hexOf("color-text-secondary", a)).toBe(t("muted-foreground"))
  })

  it("옛 옅은 테두리 값이 파일에 남지 않았다", () => {
    expect(colorsCss).not.toContain("e2e7ef")
  })

  it("어두운 모드: 주의 알약(옅은 주의 바탕 위 글)의 글자가 카드 · 바탕 위에서 4.5 : 1 이상(0142 검증 알릴 것 A)", () => {
    // StatusTag 주의 꼴 = bg-warning/18 + 어두운 모드 글자 text-warning. 바탕은 카드 · 페이지 위에 주의 색을 18 % 섞은 색
    const dark = raw(globalsCss, ".dark")
    const d = (name: string) => hexOf(name, dark)
    const mix = (fg: string, bg: string, a: number) =>
      "#" + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join("")
    for (const under of ["card", "background"]) {
      const pill = mix(d("warning"), d(under), 0.18)
      expect(ratio(d("warning"), pill), `주의 글 · ${under} 위`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("등록 화면 상태 색: 글자 대 바탕 4.5 : 1 · 테두리 3 : 1 이상", () => {
    for (const k of ["ok", "err", "run", "wait", "warn"]) {
      expect(ratio(t(`reg-${k}-fg`), t(`reg-${k}-bg`)), `${k} 글자`).toBeGreaterThanOrEqual(4.5)
    }
    for (const k of ["ok", "err", "run"]) {
      expect(ratio(t(`reg-${k}-bd`), "#ffffff"), `${k} 테두리`).toBeGreaterThanOrEqual(3)
    }
    expect(ratio(t("reg-dis-fg"), t("reg-dis-bg"))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(t("reg-dis-bd"), "#ffffff")).toBeGreaterThanOrEqual(3)
    expect(ratio(t("reg-req-fg"), t("reg-err-bg"))).toBeGreaterThanOrEqual(4.5)
  })
})
