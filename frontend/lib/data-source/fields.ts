/**
 * 어느 칸이 진짜 값을 주는지. 출처 하나에 한 벌이고, 어댑터가 응답에 실어 보내면 화면은 그 줄만 본다.
 * 값이 고정값이거나 견본 전용이면 false — 화면은 그 칸을 그리지 않는다(지어낸 값 · 「0」 을 보이지 않는다).
 *
 * 순수 상수이고 견본 값을 담지 않는다. 실제 어댑터 · 견본 어댑터 · 레이아웃(응답 없이 그리는 바닥글)이 모두 부른다.
 */
import type { SourceFields } from "./contract"

/** 견본: 모든 칸이 값이다. */
export const SAMPLE_FIELDS: SourceFields = { industry: true, access: true, status: true, usage: true, demoPanels: true }

/** 실제: 아직 출처가 없는 칸은 false. 산업 분야 · 공개 범위 · 검증 상태는 어댑터가 고정값으로 채우고, 사용 횟수와 체험 패널은 견본 전용이다. */
export const REAL_FIELDS: SourceFields = { industry: false, access: false, status: false, usage: false, demoPanels: false }

/** 응답 없이 그리는 곳(레이아웃)이 현재 출처의 칸을 안다. 빌드 때 박힌 AIWORKS_DATA_SOURCE 를 읽는 곳은 이 함수와 index.ts 둘뿐이다. */
export function sourceFields(): SourceFields {
  return sourceKind() === "real" ? REAL_FIELDS : SAMPLE_FIELDS
}

/** 지금 출처의 이름. 서버가 정해 화면 부품에 내려 준다 — 부품은 환경값을 읽지 않는다. 빌드 때 박힌 AIWORKS_DATA_SOURCE 를 읽는 곳은 이 함수와 index.ts 둘뿐이다. */
export type SourceKind = "sample" | "real"
export function sourceKind(): SourceKind {
  return process.env.AIWORKS_DATA_SOURCE === "real" ? "real" : "sample"
}
