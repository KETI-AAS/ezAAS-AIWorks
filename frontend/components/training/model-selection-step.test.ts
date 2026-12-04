import { readFileSync } from "node:fs"
import path from "node:path"

import ts from "typescript"
import { describe, expect, it } from "vitest"

// 화면 글은 한글만 쓴다. 이 단계 파일들의 JSX 글(태그 사이 글 · {"글"} · 템플릿 글)과
// placeholder · aria-label · title · alt 속성 값에서 라틴 글자를 훑는다. 코드(식 · 이름 · import)는 훑지 않는다.
// 고유명사(프레임워크 · 규격 이름)는 예외 목록으로 허용한다.
const FILES = ["model-selection-step.tsx", "model-selection-card.tsx"]
const ALLOWED = ["CatBoost", "XGBoost", "LightGBM", "AAS"]
const TEXT_ATTRS = new Set(["placeholder", "aria-label", "title", "alt"])

function literalText(n: ts.Node): string[] {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return [n.text]
  if (ts.isTemplateExpression(n)) return [n.head.text, ...n.templateSpans.map((s) => s.literal.text)]
  return []
}

function visibleTexts(src: string): string[] {
  const sf = ts.createSourceFile("x.tsx", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const out: string[] = []
  const walk = (n: ts.Node) => {
    if (ts.isJsxText(n)) out.push(n.text)
    if (ts.isJsxAttribute(n) && TEXT_ATTRS.has(n.name.getText(sf)) && n.initializer) {
      const v = ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer
      if (v) out.push(...literalText(v))
    }
    // 태그 안 {"글"} · {`글 ${x}`} 와 && 뒤 글. JSX 식 아래의 문자열 리터럴을 모두 모은다(속성 값은 위에서 따로).
    if (ts.isJsxExpression(n) && n.expression && !ts.isJsxAttribute(n.parent)) {
      const inner = (m: ts.Node) => {
        if (ts.isJsxElement(m) || ts.isJsxSelfClosingElement(m) || ts.isJsxFragment(m)) return // 안쪽 태그는 walk 가 따로 본다
        out.push(...literalText(m))
        ts.forEachChild(m, inner)
      }
      inner(n.expression)
    }
    ts.forEachChild(n, walk)
  }
  walk(sf)
  return out.map((t) => t.trim()).filter((t) => t !== "")
}

const stripAllowed = (t: string) => ALLOWED.reduce((s, w) => s.split(w).join(""), t)

describe("모델 고르기 화면 글", () => {
  for (const file of FILES) {
    it(`${file} 의 화면 글에 라틴 글자가 없다`, () => {
      const texts = visibleTexts(readFileSync(path.join(__dirname, file), "utf-8"))
      expect(texts.length).toBeGreaterThan(3) // 훑는 틀이 비어 있지 않은지
      expect(texts.map(stripAllowed).filter((t) => /[A-Za-z]/.test(t))).toEqual([])
    })
  }

  it("훑는 틀은 영어 글을 실제로 잡아낸다", () => {
    const src = `const a = <div title="Hello"><b>한글</b>{"English"}<i>{x ? "ok" : "좋음"}</i></div>`
    expect(visibleTexts(src)).toEqual(["Hello", "한글", "English", "ok", "좋음"])
  })
})
