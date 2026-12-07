// 순수 함수. 화면이 데이터셋 이름을 보일 때만 쓴다 — 저장값 · 요청 · 키 · 번호에는 쓰지 않는다(AAS 원본 그대로).
// AAS 의 데이터셋 이름 칸이 「Null」 · 「None」 같은 빈 자리 글이면 이름이 아니라 빈 값으로 읽어 「이름 없음(AAS 값 …)」 으로 보인다.
const PLACEHOLDERS = new Set(["null", "none", "nil", "undefined", "n/a", "na", "-", "--"])

export const NO_DATASET_NAME = "이름 없음"

/** AAS 이름 칸의 글이 「값 없음」 뜻의 빈 자리 글인가. */
export const isNamePlaceholder = (raw: string) => PLACEHOLDERS.has(raw.trim().toLowerCase())

/** 빈 자리 글(trim 뒤 비었거나 null · none · nil · undefined · n/a · na · - · --, 대소문자 무시)이면 「이름 없음(AAS 값 원문)」, 아니면 원문 그대로. */
export function datasetNameText(raw: string | null | undefined): string {
  if (raw === null || raw === undefined) return NO_DATASET_NAME
  const t = raw.trim()
  if (t === "") return NO_DATASET_NAME
  return PLACEHOLDERS.has(t.toLowerCase()) ? `${NO_DATASET_NAME}(AAS 값 ${t})` : raw
}
