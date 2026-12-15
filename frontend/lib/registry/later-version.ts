// 학습으로 생긴 뒤 판의 글과 풀이(0171). 순수 모듈 — 서버 · 브라우저 어디서나 쓴다.
// 등록 행은 모델의 첫 판에만 있다. 뒤 판은 그 모델의 등록(이름 · 짝 · 데이터셋)을 쓰고, 등록을 보이는 자리에는 아래 글 한 줄을 붙인다.
// 등록 서비스가 뒤 판 번호의 한 건 읽기에 첫 판 행을 뒤 판 번호로 돌려주고(registered_version_id · later_version),
// 목록은 첫 판 행 하나에 뒤 판 번호(later_versions)만 알린다.
import { registrationResultHref } from "@/lib/jobs/request-activity"

import type { RegistrationRow } from "./registrations"

/** 뒤 판을 보이는 자리(상세 · 추론 작업대)의 한 줄. 이 글은 여기 한 곳이다. */
export const laterVersionLine = (registeredVersionId: number): string => `학습으로 생긴 버전 · 등록은 버전 ${registeredVersionId}`

/** 등록 결과 주소를 뒤 판 번호로 열었을 때의 글(빈 화면 대신). */
export const laterResultText = (registeredVersionId: number): string => `이 버전은 학습으로 생겼습니다 — 등록 결과는 버전 ${registeredVersionId}`

/** 등록 결과 쪽으로 가는 주소(등록한 판). 주소 만들기는 request-activity 의 도우미 하나를 쓴다. */
export const laterResultHref = (registeredVersionId: number): string => registrationResultHref(registeredVersionId)

/** 한 건 읽기 행이 뒤 판이면 등록한 판 번호, 아니면 null. */
export function registeredVersionOfLater(row: Pick<RegistrationRow, "ai_model_version_id" | "registered_version_id" | "later_version">): number | null {
  return row.later_version === true && typeof row.registered_version_id === "number" && row.registered_version_id !== row.ai_model_version_id
    ? row.registered_version_id
    : null
}

/** 모델 상세에서 고른 판이 등록한 판이 아니면 한 줄, 아니면 null. */
export const laterVersionLineFor = (registeredVersionId: number, selectedVersionId: number | undefined): string | null =>
  selectedVersionId === undefined || selectedVersionId === registeredVersionId ? null : laterVersionLine(registeredVersionId)

/** 판 번호 → 모델 이름. 등록한 판과 그 모델의 뒤 판(later_versions)이 같은 이름을 가진다. */
export function versionNames(rows: readonly RegistrationRow[]): Record<number, string> {
  const out: Record<number, string> = {}
  for (const r of rows) {
    for (const v of r.later_versions ?? []) out[v] = r.name
    out[r.ai_model_version_id] = r.name
  }
  return out
}
