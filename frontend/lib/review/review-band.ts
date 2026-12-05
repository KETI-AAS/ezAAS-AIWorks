// 관리 「확인 필요」 탭 안 「검토 대기」 칸의 모양을 정한다. React 없음.
// 승인 기다리는 판이 1 이상이면 노랑 띠(펼침 고정) · 0 이면 한 줄로 접힘(열 수 있음) · 아직 못 읽었으면 접힘 + 읽는 중.
export type ReviewBandMode = "alert" | "quiet" | "loading"

export function reviewBandMode(loaded: boolean, pendingCount: number): ReviewBandMode {
  if (pendingCount >= 1) return "alert"
  return loaded ? "quiet" : "loading"
}

/** 접힌 한 줄 요약 글(제목은 따로). */
export function reviewBandSummary(mode: ReviewBandMode): string {
  return mode === "loading" ? "읽는 중입니다" : "지금 확인할 판이 없습니다."
}
