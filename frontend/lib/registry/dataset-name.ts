// 순수 함수. 화면이 데이터셋 이름을 보일 때만 쓴다 — 저장값 · 요청 · 키 · 번호에는 쓰지 않는다(AAS 원본 그대로).
// AAS 의 데이터셋 이름 칸이 「Null」 · 「None」 같은 빈 자리 글이면 이름이 아니라 빈 값으로 읽어 「이름 없음(AAS 값 …)」 으로 보인다.
const PLACEHOLDERS = new Set(["null", "none", "nil", "undefined", "n/a", "na", "-", "--"])

export const NO_DATASET_NAME = "이름 없음"

/** 빈 자리 글(trim 뒤 비었거나 null · none · nil · undefined · n/a · na · - · --, 대소문자 무시)이면 「이름 없음(AAS 값 원문)」, 아니면 원문 그대로. */
export function datasetNameText(raw: string | null | undefined): string {
  if (raw === null || raw === undefined) return NO_DATASET_NAME
  const t = raw.trim()
  if (t === "") return NO_DATASET_NAME
  return PLACEHOLDERS.has(t.toLowerCase()) ? `${NO_DATASET_NAME}(AAS 값 ${t})` : raw
}

/** 화면에 보일 데이터셋 이름 두 줄(0296): main = 앞에 크게, sub = 곁에 작게(없으면 칸 없음). */
export type DatasetNameParts = { main: string; sub?: string }

/**
 * 사람 12-10 「2단계 제목 우선 · urn 은 작은 글자로 곁에」. name = 저장된 이름(AAS 글 · urn 일 수 있음), title = 등록 2단계 제목(서비스 title 칸).
 * - 제목(trim 뒤 비지 않음)이 있고 이름과 다르면 main = 제목, sub = 이름 원문. 이름이 빈 자리 글(「Null」 등)이거나 비었으면 sub 없음(urn 이 아니다).
 * - 제목 = 이름(trim)이거나 제목이 없으면 main = datasetNameText(name) 하나(지금과 같음).
 */
export function datasetNameParts(name: string | null | undefined, title?: string | null): DatasetNameParts {
  const t = title?.trim() ?? ""
  if (t === "") return { main: datasetNameText(name) }
  const raw = name?.trim() ?? ""
  if (raw === "" || raw === t || PLACEHOLDERS.has(raw.toLowerCase())) return { main: t }
  return { main: t, sub: raw }
}

/** 글만 받는 자리(페이지 제목 · 대체 글 · 빵 부스러기)의 꼴: main 만. */
export function datasetNameMain(name: string | null | undefined, title?: string | null): string {
  return datasetNameParts(name, title).main
}

/** 화면 Dataset 줄(name = 보일 이름 · aasName = 곁의 저장 이름)을 두 줄 꼴로. */
export function datasetParts(d: { name: string; aasName?: string }): DatasetNameParts {
  return d.aasName ? { main: d.name, sub: d.aasName } : { main: d.name }
}
