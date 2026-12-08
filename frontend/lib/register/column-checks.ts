// 앞 물음의 답(AAS 묶음 A3)을 뒤에 올린 파일의 열과 맞대어, 다르면 그 물음에서 바로 알린다(0256 감사 6 · 7). React 없음.
// 파일은 A3 보다 뒤에 묻기 때문에(물음 순서 0224 · 0237) 파일에서 미리 채우고 잠글 수는 없다 — 다르면 보이고, 바꿀 수 있는 것은 한 번 눌러 바꾼다.
// 맞대기 규칙은 엔진과 같다: 출력 이름 ↔ 답의 열쇠(prep/output_match.py output_names) · 타깃 ↔ 학습 데이터 열(registry training_dataset column_mismatch).

/** 기준 답 열 ↔ 출력 이름: 순서는 보지 않고 같은 이름의 모임인가. 다르면 알림 글과 바꿀 값. 답 열을 못 읽었으면 없음. */
export function answerOutputsNote(answerColumns: readonly string[], outputNames: readonly string[]): { text: string; columns: string[] } | null {
  const cols = answerColumns.map((c) => c.trim()).filter(Boolean)
  if (cols.length === 0) return null
  const names = outputNames.map((n) => n.trim()).filter(Boolean)
  const same = cols.length === names.length && cols.every((c) => names.includes(c))
  if (same) return null
  const shown = (xs: readonly string[]) => (xs.length ? xs.join(" · ") : "없음")
  return {
    text: `기준 답의 열은 ${shown(cols)}, 적은 출력 이름은 ${shown(names)} 입니다 — 다르면 등록 뒤 엔진이 「출력 이름 어긋남」 으로 봅니다`,
    columns: cols,
  }
}

/** 데이터셋 파일 열 ↔ 타깃 열: 파일 열을 읽었고 타깃이 그 안에 없으면 알림. */
export function datasetTargetNote(columnNames: readonly string[], target: string): string | null {
  const t = target.trim()
  if (!t || columnNames.length === 0 || columnNames.includes(t)) return null
  const shown = columnNames.slice(0, 8).join(" · ") + (columnNames.length > 8 ? ` 외 ${columnNames.length - 8}개` : "")
  return `데이터셋 파일에 타깃 열 〈${t}〉이 없습니다(파일의 열: ${shown}) — 이대로면 이 데이터로 학습할 수 없습니다. 타깃 열 물음에서 고치거나 맞는 파일을 골라 주세요`
}
