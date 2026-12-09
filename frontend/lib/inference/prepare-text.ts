// 보내는 중 · 깨우는 중 알림의 글을 정하는 순수 함수. React 없음.
// 엔진이 준 예상 초(Retry-After)는 있을 때만 글에 쓴다 — 없는 값을 지어내지 않는다.

export type PrepareWait = { code: string; message: string; retryAfterSeconds?: number }

export type PrepareView = {
  title: string
  // 제목 아래 본문. 없으면 null.
  body: string | null
  // 「경과 n초」 줄. 본문이 지난 시간을 이미 말하면 null.
  elapsed: string | null
  // 한 줄 더: 오래 걸릴 때의 안내.
  slow: string | null
}

export const SLOW_AFTER_SECONDS = 60
export const SLOW_NOTE = "오래 걸리고 있습니다. 모델을 끄거나 켜는 데 몇 분이 걸릴 수 있습니다."

const WAKING = "inference.model_waking"
const SLEEPING = "inference.model_sleeping"

const expected = (s: number | undefined) => (typeof s === "number" && Number.isFinite(s) && s > 0 ? Math.round(s) : null)

// 처음 받은 「켜는 중」 알림에서 전체 예상 초를 셈한다. 엔진의 Retry-After 는 남은 시간이라 다시 보낼 때마다 줄어든다.
export function expectedTotalSeconds(wait: PrepareWait | null, elapsedSeconds: number): number | null {
  const left = wait?.code === WAKING ? expected(wait.retryAfterSeconds) : null
  return left === null ? null : left + Math.max(0, Math.floor(elapsedSeconds))
}

function wakingBody(wait: PrepareWait, seconds: number, total: number | null): string {
  const n = total ?? expected(wait.retryAfterSeconds)
  return `모델을 켜는 중입니다. ${n !== null ? `엔진 예상 약 ${n}초 · ` : ""}지난 시간 ${seconds}초. 켜지면 저절로 다시 보냅니다.`
}

export function prepareView(wait: PrepareWait | null, seconds: number, uploading = false, expectedTotal: number | null = null): PrepareView {
  const elapsed = `경과 ${seconds}초`
  if (uploading) return { title: "파일을 올리는 중입니다", body: null, elapsed, slow: null }
  if (!wait) return { title: "보내는 중입니다", body: null, elapsed, slow: null }
  const warming = wait.code.startsWith("inference.model_")
  const slow = warming && seconds >= SLOW_AFTER_SECONDS ? SLOW_NOTE : null
  if (wait.code === WAKING) return { title: "모델이 준비 중입니다", body: wakingBody(wait, seconds, expectedTotal), elapsed: null, slow }
  if (wait.code === SLEEPING) {
    return { title: "모델이 준비 중입니다", body: `모델을 끄는 중이라 끝난 뒤 다시 켭니다. 지난 시간 ${seconds}초.`, elapsed: null, slow }
  }
  return { title: warming ? "모델이 준비 중입니다" : "다시 시도하는 중입니다", body: wait.message, elapsed, slow }
}
