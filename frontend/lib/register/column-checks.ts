// 앞 물음의 답(AAS 묶음 A3)을 뒤에 올린 파일의 열과 맞대어, 다르면 그 물음에서 바로 알린다(0256 감사 6 · 7). React 없음.
// 파일은 A3 보다 뒤에 묻기 때문에(물음 순서 0224 · 0237) 파일에서 미리 채우고 잠글 수는 없다 — 다르면 보이고, 바꿀 수 있는 것은 한 번 눌러 바꾼다.
// 감사 14: 데이터 카테고리는 올린 데이터셋 파일의 실제 형식이 먼저이고(AAS 파일 형식 칸은 그다음), 입력 모달리티(A2)와 다르면 알린다.
// 맞대기 규칙은 엔진과 같다: 출력 이름 ↔ 답의 열쇠(prep/output_match.py output_names) · 타깃 ↔ 학습 데이터 열(registry training_dataset column_mismatch).
import { dataCategoryFromFileType } from "@/lib/aas/ai-submodel"
import { OTHER_MODEL } from "@/lib/register/bundle/upload-checks"
import { modalityWord } from "@/lib/register/code-words"

/** 기준 답 열 ↔ 출력 이름: 순서는 보지 않고 같은 이름의 모임인가. 다르면 알림 글과 바꿀 값. 답 열을 못 읽었으면 없음. */
export function answerOutputsNote(answerColumns: readonly string[], outputNames: readonly string[]): { text: string; columns: string[] } | null {
  const cols = answerColumns.map((c) => c.trim()).filter(Boolean)
  if (cols.length === 0) return null
  const names = outputNames.map((n) => n.trim()).filter(Boolean)
  const same = cols.length === names.length && cols.every((c) => names.includes(c))
  if (same) return null
  const shown = (xs: readonly string[]) => (xs.length ? xs.join(" · ") : "없음")
  // 하나도 안 겹치면 다른 모델일 수 있다(0237 4-3 · 등록 뒤 판정 0243 과 같은 경우)
  const said = `기준 답의 열은 ${shown(cols)}, 적은 출력 이름은 ${shown(names)} 입니다`
  const other = names.length > 0 && !cols.some((c) => names.includes(c))
  return { text: other ? `${OTHER_MODEL}. ${said}` : `${said} — 다르면 등록 뒤 엔진이 「출력 이름 어긋남」 으로 봅니다`, columns: cols }
}

/** 데이터셋 파일 열 ↔ 타깃 열: 파일 열을 읽었고 타깃이 그 안에 없으면 알림. */
export function datasetTargetNote(columnNames: readonly string[], target: string): string | null {
  const t = target.trim()
  if (!t || columnNames.length === 0 || columnNames.includes(t)) return null
  const shown = columnNames.slice(0, 8).join(" · ") + (columnNames.length > 8 ? ` 외 ${columnNames.length - 8}개` : "")
  return `데이터셋 파일에 타깃 열 〈${t}〉이 없습니다(파일의 열: ${shown}) — 이대로면 이 데이터로 학습할 수 없습니다. 타깃 열 물음에서 고치거나 맞는 파일을 골라 주세요`
}

const OTHER = "기타 데이터"
/** 입력 모달리티(A2) 낱말 → 데이터 카테고리. 엔진이 받는 셋만. */
const MODALITY_CATEGORY: Record<string, string> = { tabular: "표형 데이터", image: "이미지 데이터", audio: "오디오 데이터" }

/** 데이터셋 파일 이름의 확장자로 정한 데이터 카테고리. 모르는 확장자(zip 등)면 null — 그때는 AAS 파일 형식 칸을 따른다. */
export function categoryOfFile(fileName: string): string | null {
  const dot = fileName.lastIndexOf(".")
  if (dot < 0) return null
  const c = dataCategoryFromFileType(fileName.slice(dot + 1))
  return c === OTHER ? null : c
}

/** 입력 모달리티와 데이터 카테고리가 다르면 알림. 어느 한쪽을 모르면 없음. */
export function modalityCategoryNote(modality: string, category: string | null): string | null {
  const expected = MODALITY_CATEGORY[modality.trim()]
  if (!expected || !category || category === expected) return null
  return `입력 모달리티는 ${modalityWord(modality.trim())} 인데 데이터셋 파일은 ${category} 입니다 — 모델이 받는 입력과 같은 데이터인지 확인해 주세요`
}
