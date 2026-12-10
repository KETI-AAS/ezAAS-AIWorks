import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { DataPreprocessingStep } from "./data-preprocessing-step"
import { SemanticMappingStep } from "./semantic-mapping-step"
import { ValidationStep } from "./validation-step"
import { fileColumnOptions, mappingRowsFromInputs, sourceColumnsCard } from "@/lib/training/mapping-view"

// 카드 0301 — 학습 3 · 4 · 5단계(견본 길)를 서버에서 그려 값을 본다. 오류-패턴 2: 「없어야 할 낱말」 전에
// 그 갈래가 그리는 한글 줄을 먼저 단언한다. 시험 자료의 열 · 입력 이름은 지어낸 것뿐이다.
const NOOP = () => undefined
// 지운 견본 값(견본 짝짓기 열 이름 · 꾸민 경고 · 영어 Mock · 가짜 완료)
const SAMPLE_WORDS = ["TEMP_01", "VIB_VEL", "RPM_ACT", "MOTOR_A", "AIR_PRESS", "DEFECT_LABEL", "TIMESTAMP", "IDTA:Property", "Mock", "전처리 완료", "결측치 비율 높음", "0.75"]
const noSample = (html: string) => {
  for (const w of SAMPLE_WORDS) expect(html, w).not.toContain(w)
}
const preview = { ok: true as const, columns: ["col_x", "col_y"], rows: [["1", "2"]] }
const file = { columnCount: 2, rowCount: 1, preview }

describe("3단계 — 줄은 모델 입력, 목록은 올린 파일 머리줄", () => {
  it("입력 줄 · 머리줄 고르기 · 아직 없음 배지 · 사람이 고름", () => {
    const rows = mappingRowsFromInputs([{ name: "in_speed", description: "속도" }, { name: "in_load" }])
    rows[1] = { ...rows[1], columnIndex: 1 }
    const html = renderToStaticMarkup(
      createElement(SemanticMappingStep, { mappingRows: rows, columns: fileColumnOptions(file), onMappingRowsChange: NOOP, onBack: NOOP, onNext: NOOP }),
    )
    expect(html).toContain("모델 입력 컬럼")
    expect(html).toContain("in_speed")
    expect(html).toContain("속도")
    expect(html).toContain(">col_x</option>")
    expect(html).toContain(">col_y</option>")
    expect(html).toContain("자동 매핑 아직 없음")
    expect(html).toContain("사람이 고름")
    expect(html).toContain("다음: 데이터 검증")
    // 글도 지금 하는 일만 말한다 — 자동 짝짓기 · 신뢰도 구간을 말하지 않는다
    expect(html).toContain("자동 짝짓기는 아직 없습니다")
    expect(html).toContain("신뢰도는 자동 짝짓기가 생기면 나옵니다")
    expect(html).not.toContain("자동으로 매핑합니다")
    expect(html).not.toContain("0.80–1.00")
    noSample(html)
  })

  it("입력 정의가 없거나 머리줄을 못 읽으면 그 까닭", () => {
    const empty = renderToStaticMarkup(
      createElement(SemanticMappingStep, { mappingRows: [], columns: fileColumnOptions(file), onMappingRowsChange: NOOP, onBack: NOOP, onNext: NOOP }),
    )
    expect(empty).toContain("모델 입력 정의 아직 없음")
    noSample(empty)
    const xlsx = renderToStaticMarkup(
      createElement(SemanticMappingStep, {
        mappingRows: mappingRowsFromInputs([{ name: "in_a" }]),
        columns: fileColumnOptions({ preview: { ok: false, reason: "XLSX 까닭" } }),
        onMappingRowsChange: NOOP,
        onBack: NOOP,
        onNext: NOOP,
      }),
    )
    expect(xlsx).toContain("XLSX 까닭")
    expect(xlsx).not.toContain("<select")
  })
})

describe("4단계 — 검토 결과 아직 없음", () => {
  it("검토 · 정상 · 제외가 아직 없음이고 꾸민 경고가 없다", () => {
    const html = renderToStaticMarkup(createElement(ValidationStep, { onReupload: NOOP, onNext: NOOP }))
    expect(html).toContain("검토 결과 아직 없음")
    expect(html).toContain("검토 필요 아직 없음")
    expect(html).toContain("정상 컬럼 (아직 없음)")
    expect(html).toContain("제외 컬럼 (아직 없음)")
    expect(html).toContain("다음: 자동 전처리 실행")
    expect(html).toContain("지금은 검토 결과가 아직 없습니다")
    expect(html).not.toContain("적용 여부를 결정합니다")
    noSample(html)
  })
})

describe("5단계 — 진행 판과 결과 판을 함께, 진행률 아직 없음", () => {
  it("배지 · 진행 판 · 원본 컬럼 = 머리줄 열 수 · 다음 단추 켜짐", () => {
    const html = renderToStaticMarkup(
      createElement(DataPreprocessingStep, {
        sourceColumns: sourceColumnsCard(file),
        sourceRowCount: 1,
        preview,
        onBack: NOOP,
        onReupload: NOOP,
        onNext: NOOP,
      }),
    )
    expect(html).toContain("전처리 아직 없음")
    expect(html).toContain("전처리는 아직 하지 않았습니다")
    expect(html).toContain("진행률 아직 없음")
    expect(html).toContain("대상 컬럼 아직 없음")
    expect(html).toContain("올린 파일 머리줄의 열 수")
    expect(html).toContain("전처리 결과 요약")
    expect(html).toContain('data-testid="preprocess-preview-table"')
    expect(html).not.toContain("% 처리됨")
    expect(html).not.toContain("animate-spin")
    // 다음 단추(「다음: AI Training 실행」)는 꺼지지 않는다 — e2e train-pcb 가 기댄다
    const next = /<button[^>]*>(?:(?!<\/button>)[\s\S])*다음: AI Training 실행/.exec(html)?.[0] ?? ""
    expect(next).toContain("다음: AI Training 실행")
    expect(next).not.toMatch(/\sdisabled(=|\s|>)/)
    noSample(html)
  })
})
