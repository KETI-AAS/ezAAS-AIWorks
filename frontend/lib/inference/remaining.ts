// 큰 추론의 남은 시간 셈. 순수 모듈.
// DeployEngine 이 남은 시간을 주지 않는다. 화면이 센 값이다: 경과 ÷ 처리한 줄 × 남은 줄(지금까지 속도가 계속된다고 보는 선형 추정).
// 경과에는 대기 · 모델 준비 시간이 들어 있어 실제보다 길게 나올 수 있다.

// 처리한 줄이 없거나 다 끝났거나 경과를 모르면 null — 지어내지 않는다.
export function remainingSeconds(processed: number, total: number, elapsedSeconds: number): number | null {
  if (![processed, total, elapsedSeconds].every(Number.isFinite)) return null
  if (processed <= 0 || total <= processed || elapsedSeconds <= 0) return null
  return Math.max(1, Math.round((elapsedSeconds * (total - processed)) / processed))
}

// 「약」을 붙인 글. 큰 값일수록 거칠게(분 · 시간) 보인다.
export function remainingWord(seconds: number): string {
  if (seconds < 60) return `약 ${seconds}초`
  const min = Math.floor(seconds / 60)
  if (min < 60) {
    const sec = seconds % 60
    return sec === 0 ? `약 ${min}분` : `약 ${min}분 ${sec}초`
  }
  const hour = Math.floor(min / 60)
  const rest = min % 60
  return rest === 0 ? `약 ${hour}시간` : `약 ${hour}시간 ${rest}분`
}

export const REMAINING_NOTE = "셈한 값 — 경과 시간과 처리한 줄 수로 센 추정이며 AI 엔진이 준 값이 아닙니다"
