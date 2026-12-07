import ts from "typescript"

// 화면 글 훑기 도우미(시험 전용). 파일 하나의 JSX 글(태그 사이 글 · {"글"} · 템플릿 글)과
// placeholder · aria-label · title · alt 속성 값을 모은다. 코드(식 · 이름 · import)는 훑지 않는다.
// 고유명사(프레임워크 · 규격 이름)는 ALLOWED_NAMES 로 걸러 낸다.
export const ALLOWED_NAMES = ["CatBoost", "XGBoost", "LightGBM", "AAS"]
const TEXT_ATTRS = new Set(["placeholder", "aria-label", "title", "alt"])

function literalText(n: ts.Node): string[] {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return [n.text]
  if (ts.isTemplateExpression(n)) return [n.head.text, ...n.templateSpans.map((s) => s.literal.text)]
  return []
}

export function visibleTexts(src: string): string[] {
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

// 사람 결정(12-07 16:0x): 칸 이름은 「한국어 기술 용어 (English)」 — 괄호 안 영어 병기는 허용한다(괄호 밖 영어 낱말만 잡는다).
const stripGloss = (t: string): string => t.replace(/\([A-Za-z][A-Za-z \-]*\)/g, "")
export const stripAllowed = (t: string): string => ALLOWED_NAMES.reduce((s, w) => s.split(w).join(""), stripGloss(t))

// 라틴 글자가 남은 화면 글만 돌려준다. 비어 있어야 통과.
export const latinTexts = (src: string): string[] => visibleTexts(src).map(stripAllowed).filter((t) => /[A-Za-z]/.test(t))
