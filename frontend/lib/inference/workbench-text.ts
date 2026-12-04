// 추론 작업대 머리 · 실행 단추 곁의 글을 정하는 순수 함수. React 없음.
import type { ContractResult } from "./contract"
import { provenanceWord } from "./provenance"

const SHOWN_MISSING = 5

// CSV 에 모델의 필수 입력 칸이 없으면 「입력값으로 추론하기」 를 끄는 까닭 한 줄. 없는 칸이 없으면 null.
export function csvMissingReason(missingRequired: string[]): string | null {
  if (missingRequired.length === 0) return null
  const shown = missingRequired.slice(0, SHOWN_MISSING).join(", ")
  const more = missingRequired.length > SHOWN_MISSING ? ` 외 ${missingRequired.length - SHOWN_MISSING}칸` : ""
  return `올린 CSV 에 필수 칸이 없어 추론할 수 없습니다 — 없는 칸: ${shown}${more}`
}

// 머리의 「입력 정보 출처」 줄. 엔진 명세를 못 쓰는 판에는 출처를 쓰지 않는다 — 까닭은 아래 「추론할 수 없습니다」 카드가 말한다.
// (이 줄이 개발 시드로 나오면 같은 화면의 까닭과 어긋난다.)
export function contractSourceLine(result: ContractResult): string | null {
  if (!result.ok) return result.source === "engine" ? null : "입력 정보 출처: 개발 시드(AAS 파일)"
  const c = result.contract
  return c.source === "engine"
    ? `입력 정보 출처: AI 엔진 서빙 명세 · 버전 ${c.versionId} · 출처 ${provenanceWord(c.provenance)}`
    : "입력 정보 출처: 개발 시드(AAS 파일)"
}

// 모델이 꺼져 있을 때의 상태 글. 추론할 수 없는 판에는 「누르면 켜집니다」 를 붙이지 않는다(누를 단추가 없다).
export function servingOffText(canRun: boolean): string {
  return canRun ? "모델이 꺼져 있습니다. 입력값으로 추론하기를 누르면 켜집니다" : "모델이 꺼져 있습니다"
}
