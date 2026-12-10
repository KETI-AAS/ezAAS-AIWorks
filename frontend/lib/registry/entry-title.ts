// 상세 · AAS 수정 페이지의 브라우저 탭 제목 꼴(0294 · 0305). 순수 함수 — 서버 읽기는 페이지가 하고 여기서는 그 결과의 갈래만 가른다.
// 꼴: 살아 있음 「이름 · 끝말」 · 없음(404) 「번호 · 찾을 수 없음 (Not Found) · 끝말」 · 읽기 실패 「번호 · 끝말」 · 견본 없음 「찾을 수 없음 (Not Found) · 끝말」.
// 끝말은 「Model」 · 「Dataset」 · 「AI Asset Pair」 · 「AAS 모델 수정」 · 「AAS 데이터셋 수정」.

export const NOT_FOUND = "찾을 수 없음 (Not Found)"
export const AAS_EDIT_SUFFIX = "AAS 모델 수정"
export const AAS_DATASET_EDIT_SUFFIX = "AAS 데이터셋 수정"

/** 등록된 줄(regd-N · regp-N) 읽기 결과의 갈래. 연결 실패 · 서비스 오류는 모두 읽기 실패. */
export type EntryRead = { kind: "ok"; main: string } | { kind: "not_found" } | { kind: "unread" }

/** 상세 읽기 결과(catalog.ts 의 kind) → 제목 갈래. */
export function entryReadOf<T>(r: { kind: "ok"; data: T } | { kind: "not_found" } | { kind: "unreachable" } | { kind: "error" }, main: (data: T) => string): EntryRead {
  if (r.kind === "ok") return { kind: "ok", main: main(r.data) }
  return r.kind === "not_found" ? { kind: "not_found" } : { kind: "unread" }
}

/** 등록된 줄의 제목. entry 는 화면 번호(regd-7 · regp-3). */
export function catalogEntryTitle(entry: string, suffix: string, r: EntryRead): string {
  switch (r.kind) {
    case "ok":
      return `${r.main} · ${suffix}`
    case "not_found":
      return `${entry} · ${NOT_FOUND} · ${suffix}`
    case "unread":
      return `${entry} · ${suffix}`
  }
}

/** 견본 줄의 제목. 없으면 「찾을 수 없음 (Not Found) · 끝말」. */
export function sampleEntryTitle(name: string | null | undefined, suffix: string): string {
  return name ? `${name} · ${suffix}` : `${NOT_FOUND} · ${suffix}`
}

/**
 * AAS 수정 페이지(/models/[id]/aas/edit · /datasets/[id]/aas/edit) 제목. 등록 서버에 연결되어 있으면 페이지가 늘 404 이므로
 * (등록된 AAS 를 고쳐 저장하는 길이 아직 없다) 이름을 넘기지 않는다 — 제목도 늘 「찾을 수 없음」.
 */
export function aasEditTitle(name: string | null | undefined, kind: "model" | "dataset" = "model"): string {
  return sampleEntryTitle(name, kind === "dataset" ? AAS_DATASET_EDIT_SUFFIX : AAS_EDIT_SUFFIX)
}
