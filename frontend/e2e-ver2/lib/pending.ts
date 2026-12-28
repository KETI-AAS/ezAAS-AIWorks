// 고침 대기 표: 시험 번호 → 고치는 카드. 고침이 합쳐지면 그 줄만 지운다.
import { test } from "@playwright/test"

export const PENDING: Readonly<Record<string, string>> = {
  등13: "받지 않는 형식의 모델 파일에 실행 코드가 없다고 말함(등록 자동 확인)",
}

/**
 * 동료가 쓴 코드에 걸려 우리가 고치지 않는 것(사람 결정 12-29). 지금 동작을 정답으로 적지 않고 까닭을 달아 건너뛴다.
 * 문제 설명은 카드 0371 의 보고서에 있다. 동료가 고치면 그 줄을 지운다.
 */
export const COLLEAGUE: Readonly<Record<string, string>> = {
  공02: "마이페이지 학습 이력",
  공04: "마이페이지 학습 이력",
  공05: "마이페이지 학습 이력",
  공13: "목록 · 상세의 추론 준비 상태와 단추",
  공20: "마이페이지 학습 이력",
  등04: "등록 2단계 파일 칸이 까닭을 바로 말함",
  등05: "등록 2단계 파일 칸이 까닭을 바로 말함",
  등06: "등록 2단계 파일 칸이 까닭을 바로 말함",
  등07: "등록 2단계 파일 칸이 까닭을 바로 말함",
  등08: "등록 2단계 파일 칸이 까닭을 바로 말함",
  등09: "등록 2단계 파일 칸이 까닭을 바로 말함",
  등10: "등록 2단계 파일 칸이 까닭을 바로 말함",
  등26: "등록 2단계 파일 칸이 까닭을 바로 말함",
  등27: "등록 2단계 파일 칸이 까닭을 바로 말함",
  등30: "등록 2단계 제목의 이름표가 입력 칸에 이어지지 않음",
  등11: "등록 2단계의 엑셀 읽기",
  등12: "등록 2단계의 엑셀 읽기",
  학01: "학습 1단계에서 학습할 수 없는 모델 막기",
  학19: "출력이 둘인 모델의 정답 열(학습한 모델로 다시 학습)",
  공03: "목록 화면의 빈 상태 안내 글",
  학20: "전처리 중 새로 고침",
  학21: "답 열이 없을 때 전처리 단추",
  학22: "빈 파일 · 제목만 있는 파일의 안내",
  학23: "줄이 적은 파일의 안내",
  학24: "글 · 빈칸이 섞인 줄의 안내",
  학25: "학습 중 떠났다가 뒤로",
  공19: "상세에서 뒤로 왔을 때 찾기 말",
  공21: "관리 요약의 준비 실패 셈",
  공22: "직접 등록한 모델의 AASX 받기",
  공26: "마이페이지 탭 제목에 제품 이름이 두 번",
}

export function skipReason(title: string): string | undefined {
  const what = COLLEAGUE[title.split(" ")[0]]
  return what && `동료 확인(카드 0371 보고서) — ${what}`
}

/** 시험 제목의 첫 낱말이 번호다. */
export const cardOf = (title: string): string | undefined => PENDING[title.split(" ")[0]]

/**
 * 지금부터의 실패를 「예상한 실패」 로 친다. 마지막 단언 바로 앞에서만 부른다 —
 * 그 앞의 준비 · 조작이 깨지면 표시가 붙기 전이라 그대로 빨갛다.
 */
export function expectFailureFromHere(): boolean {
  const card = cardOf(test.info().title)
  if (!card) return false
  test.info().annotations.push({ type: "pending-fix", description: card })
  test.fail(true, `고침 대기 — 카드 ${card}`)
  return true
}
