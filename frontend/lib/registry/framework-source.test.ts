// registry 0284 — 프레임워크는 엔진이 모델 파일에서 읽은 값이 먼저고, 명판(AAS) 값과 다르면 그 사실을 한 줄로 보인다.
// 응답(서비스 catalog_view 의 칸 다섯) → parseModel → toModel → frameworkNote 까지 순수 함수로 본다. 이름은 지어낸 것.
import { describe, expect, it } from "vitest"

import { toolNote, TOOLS } from "@/lib/register/bundle/tools"
import { frameworkWord } from "@/lib/register/code-words"

import { toModel } from "./catalog-adapter"
import { parseModel } from "./catalog-parse"
import { frameworkNote, frameworkNoteText } from "./framework-source"

const raw = (extra: Record<string, unknown> = {}) => ({ ai_model_id: 9, first_version_id: 90, name: "지어낸 모델", version_count: 1, ...extra })
// shown: 보이는 값의 출처(서비스 framework_source). 파일 값이 있으면 file, 없으면 명판 쪽(from)
const src = (file: string | null, declared: string | null, checked = true, from = "aas", shown?: string | null) => ({
  framework_source: shown !== undefined ? shown : file !== null ? "file" : declared !== null ? from : null,
  framework_file: file, framework_file_checked: checked, framework_declared: declared, framework_declared_source: from,
})

describe("frameworkNote — 파일 값과 명판 값 맞대기", () => {
  it("다르면 화면 이름 둘을 싣고, 설명 한 줄이 그 둘을 말한다", () => {
    const n = frameworkNote(src("catboost", "scikit-learn 1.7"))
    expect(n).toEqual({ kind: "differs", file: "CatBoost", declared: "scikit-learn 1.7", declaredFrom: "aas" })
    expect(frameworkNoteText(n!)).toBe("AAS 에 적힌 값(scikit-learn 1.7)과 모델 파일(CatBoost)이 다릅니다 — AI 엔진은 모델 파일 값으로 띄웁니다")
  })

  it("명판 글을 이름 하나로 만들어 맞댄다 — 판 꼬리 · 설명 낱말은 다름이 아니다", () => {
    expect(frameworkNote(src("catboost", "CatBoost 1.2.5"))).toBeNull()
    expect(frameworkNote(src("sklearn", "sklearn (joblib)"))).toBeNull()
    expect(frameworkNote(src("onnx", "PyTorch → ONNX"))).toBeNull() // 이름 둘 — 어느 것인지 몰라 말하지 않는다
    expect(frameworkNote(src("catboost", "Tool A 1.0"))?.kind).toBe("differs") // 모르는 이름은 다른 이름
  })

  it("파일 값을 모르면 같다 · 다르다 대신 보이는 값이 AAS 값이라고만 한다", () => {
    expect(frameworkNoteText(frameworkNote(src(null, "Tool A 1.0", false))!)).toBe("AAS 에 적힌 값입니다 — 모델 파일로는 아직 확인 전입니다")
    expect(frameworkNoteText(frameworkNote(src(null, "Tool A 1.0", true))!)).toBe("AAS 에 적힌 값입니다 — 모델 파일 꼴로는 프레임워크를 알 수 없습니다")
    expect(frameworkNote(src(null, null, false))).toBeNull()
    expect(frameworkNote(src("catboost", null))).toBeNull()
    expect(frameworkNote({})).toBeNull() // 옛 응답(칸 없음)
  })

  it("학습 판: 파일 값은 첫 판의 AAS 글과 맞대고, 준비 전에는 학습이 적은 값이라 말한다(AAS 라 하지 않는다)", () => {
    // 서비스: 첫 판 AAS 「scikit-learn 1.7」 · 학습 판(도구 칸 catboost) · 파일 catboost → 맞대는 값은 AAS 글
    expect(frameworkNote(src("catboost", "scikit-learn 1.7"))?.kind).toBe("differs")
    const before = frameworkNoteText(frameworkNote(src(null, "scikit-learn 1.7", false, "aas", "train"))!)
    expect(before).toBe("학습이 적은 값입니다 — 모델 파일로는 아직 확인 전입니다")
    expect(before).not.toContain("AAS 에 적힌 값")
  })

  it("옛 판의 사람 고침과 다르면 「예전에 고친 값」 이라 말한다", () => {
    const n = frameworkNote(src("catboost", "xgboost", true, "override"))!
    expect(frameworkNoteText(n)).toBe("예전에 고친 값(XGBoost)과 모델 파일(CatBoost)이 다릅니다 — AI 엔진은 모델 파일 값으로 띄웁니다")
  })
})

describe("응답 → 화면 줄", () => {
  it("엔진 낱말은 화면 이름으로 바뀌고 다름이 모델 줄까지 온다", () => {
    const m = parseModel(raw({ framework: "catboost", ...src("catboost", "scikit-learn 1.7") }))!
    expect(m.framework).toBe("CatBoost")
    expect(m.framework_file).toBe("catboost")
    const model = toModel(m)
    expect(model.framework).toBe("CatBoost")
    expect(model.frameworkNote?.kind).toBe("differs")
  })

  it("옛 응답은 출처 칸이 없고 알릴 것도 없다 — AAS 글은 그대로", () => {
    const m = parseModel(raw({ framework: "scikit-learn 1.7" }))!
    expect("framework_file_checked" in m).toBe(false)
    expect(m.framework).toBe("scikit-learn 1.7")
    expect(toModel(m).frameworkNote).toBeNull()
  })

  it("프레임워크 낱말 표는 엔진 여덟을 모두 화면 이름으로 바꾸고 모르는 글은 그대로 둔다", () => {
    const codes = ["sklearn", "xgboost", "lightgbm", "catboost", "pytorch", "onnx", "tensorflow", "keras"]
    for (const c of codes) expect(frameworkWord(c)).not.toBe(c)
    expect(frameworkWord("Tool A 1.0")).toBe("Tool A 1.0")
  })

  it("등록 묶음 안내는 없어진 고치는 칸을 가리키지 않는다", () => {
    const cbm = TOOLS.find((t) => t.extension === ".cbm")!
    const text = toolNote(cbm, "scikit-learn 1.7")
    expect(text).toContain("모델 파일 값(CatBoost)으로 띄우고")
    expect(text).not.toContain("고쳐 저장")
  })
})
